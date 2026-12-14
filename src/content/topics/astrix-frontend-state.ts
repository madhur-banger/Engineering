import type { Topic } from '../schema'

// Source: Desktop/astrix/docs/interview-guide/04-frontend-architecture-state-data.md. Snippets were spot-checked against
// client/src on 2026-12-14 (axios-client, query-provider, use-auth, use-get-projects, use-get-workspace, protected and auth
// routes, store, with-permission, helper, nav-projects, logout-dialog, auth-provider). Library claims (TanStack Query v5,
// Zustand, React Router 7, axios 1.x, nuqs, Web Locks) were re-checked against current official docs. Two chains describe bugs
// that were really fixed in the repo (commits f401f96 and 6c162d2); the others are "derived from reading the code, not reproduced".
export const topic: Topic = {
  slug: 'astrix-frontend-state',
  number: 52,
  title: 'AstriX 4: Frontend architecture, state and data',
  tier: 'Projects',
  emoji: '⚛️',
  blurb: 'Routing, Zustand, TanStack Query and axios interceptors in the React SPA.',
  chains: [
    // ───────────── 1. Boot and session restore ─────────────
    {
      id: 'fs-boot',
      title: 'Boot sequence and silent session restore',
      level: 'warmup',
      setup: `AstriX's client is a Vite React SPA. The access token lives only in memory, the refresh token is an httpOnly cookie, and there is no AuthInitializer component. The interviewer wants to know whether you understand what actually happens on a hard reload.`,
      steps: [
        {
          id: 'fs-boot-1',
          kind: 'open',
          interviewer: `A user opens /workspace/abc/tasks in a fresh tab, already signed in yesterday. Walk me through everything that happens until they see their tasks.`,
          modelAnswer: `The entry is \`main.tsx\`: StrictMode, my QueryProvider, the nuqs adapter, then App, which wraps a plain BrowserRouter in an error boundary. The URL matches the protected branch, so \`ProtectedRoute\` calls \`useAuth\`, which is a React Query hook hitting \`GET /user/current\`.

The access token was never persisted, so that first request has no Authorization header and the API returns 401. My axios response interceptor catches it, makes one \`POST /auth/refresh\` with credentials so the browser sends the httpOnly cookie, stores the new access token in Zustand and replays the original request. React Query only sees the final success, so \`isLoading\` stays true the whole time and the guard shows a skeleton. Then it renders the Outlet, which mounts AppLayout and AuthProvider, and those fetch the workspace.

There is no bootstrap step. Restoring the session is an emergent property of "first request 401s, interceptor refreshes, replays". If the refresh fails, the interceptor clears auth and hard-redirects to sign-in.`,
          keyPoints: [
            `Token is memory-only, so the first request always has no Authorization header and 401s`,
            `Interceptor does one refresh with the cookie, stores the token, replays the request`,
            `React Query sees only the final result, so isLoading covers the whole dance`,
            `No explicit bootstrap component: one mechanism renews tokens, including mid-session expiry`,
            `Failure path: clearAuth and window.location redirect to /sign-in`,
          ],
        },
        {
          id: 'fs-boot-2',
          kind: 'mcq',
          bridge: `You said the first request always 401s. I want to be sure you know why.`,
          interviewer: `Why does the very first GET /user/current on a cold boot return 401 even though the user's refresh cookie is valid?`,
          options: [
            { text: `The access JWT expired while the tab was closed`, why: `Possible in general, but on a cold boot there is no JWT at all: memory is empty. Expiry is the mid-session case, not this one.` },
            { text: `There is no access token in memory, so no Authorization header is sent`, why: `Correct. The store has no persist middleware by design, so a reload empties it. The cookie is only used by /auth/refresh, not by business endpoints.` },
            { text: `The browser blocks the request because of CORS preflight`, why: `A CORS failure would show as a network error with no response status, not a 401 from the API.` },
            { text: `The refresh cookie is not sent on GET requests`, why: `The business endpoints do not read the cookie at all. They authenticate with the bearer header, which is why they are not CSRF-able.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-boot-3',
          kind: 'open',
          bridge: `So every load wastes a round trip and puts a 401 in the logs. Why not just refresh at startup?`,
          interviewer: `You could call /auth/refresh before rendering anything. Why didn't you, and would you now?`,
          modelAnswer: `It would save the wasted 401 and make the boot sequence explicit, so I think it is a reasonable improvement. I did not do it because I would then have two code paths that renew tokens, the startup call and the interceptor, and they would have to share the same single-flight state or they could race.

If I add it, I route both through one \`refreshPromise\`. Startup calls it before the first query, an early 401 awaits the same promise, so there is still exactly one refresh in flight.

What I would not do is put the refresh in a \`useEffect\` inside a component. The guards would render before it finished. It belongs in module code that runs before \`createRoot().render\`, or the guard waits on it.

If pushed: the cost of the lazy approach is one extra request and a noisy 401 per page load. It is not a correctness problem, so I ranked it fourth in my weak-spots list, behind the multi-tab race and the sign-out-on-any-failure bug.`,
          keyPoints: [
            `Names the trade-off: one wasted 401 vs two token-renewal paths`,
            `If added, both paths must share one refresh promise (single-flight)`,
            `Not an effect in a component: the guards would render first`,
            `Ranks it honestly as a nuisance, not a correctness bug`,
          ],
          code: {
            lang: 'typescript',
            caption: `Sketch: one shared promise that both the startup call and the interceptor await. Not in the repo.`,
            source: `let refreshPromise: Promise<string> | null = null

export function refreshAccessToken(): Promise<string> {
  refreshPromise ??= axios
    .post(baseURL + "/auth/refresh", {}, { withCredentials: true })
    .then((res) => res.data.access_token as string)
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}`,
          },
        },
        {
          id: 'fs-boot-4',
          kind: 'code-fill',
          bridge: `Show me the shape of that shared promise.`,
          interviewer: `Fill in the two missing pieces so concurrent callers share one in-flight refresh and the slot is cleared afterwards.`,
          lang: 'typescript',
          template: `let refreshPromise: Promise<string> | null = null

export function refreshAccessToken() {
  refreshPromise ___ doRefresh().___(() => {
    refreshPromise = null
  })
  return refreshPromise
}`,
          blanks: [[`??=`, `||=`], [`finally`]],
          explanation: `\`??=\` assigns only when the slot is null or undefined, so a second caller reuses the pending promise. \`.finally\` clears the slot on both success and failure, so a failed refresh cannot wedge future attempts. This is the same semantics as the module-level isRefreshing flag plus failedQueue, with less state.`,
        },
      ],
      takeaway: `Session restore is "401, refresh once, replay". Say why the first request 401s, that React Query only sees the replayed result, and that a startup refresh is fine as long as it shares the single-flight promise.`,
    },

    // ───────────── 2. The state buckets ─────────────
    {
      id: 'fs-state-buckets',
      title: 'Where each kind of state lives',
      level: 'warmup',
      setup: `The brief for the data layer is "server state is not client state". AstriX uses TanStack Query, Zustand, React Context, nuqs and plain useState, each for one thing.`,
      steps: [
        {
          id: 'fs-state-buckets-1',
          kind: 'open',
          interviewer: `Your client uses five different state tools. Why, and how do you decide which one a new piece of state goes in?`,
          modelAnswer: `I sort by who owns the data and who needs to read it. Anything the backend owns, workspaces, projects, tasks, members, the current user, is server state and goes in the TanStack Query cache, because it needs staleness, dedup, refetching and invalidation.

The one thing that has to be readable outside React is the access token, because the axios interceptor is plain TypeScript. That is the only thing in Zustand, in memory, no persist.

The session context, user, workspace and \`hasPermission\`, is a React Context, but it stores nothing: it derives everything from two queries. Shareable UI state, task filters and whether a dialog is open, goes in the URL through nuqs. Throwaway state like the page size is \`useState\`.

The rule I would tell a new teammate: never copy server data into Zustand or Context. If I do, I own a second copy and have to keep it fresh myself.`,
          keyPoints: [
            `Decides by ownership: backend-owned data is server state in the query cache`,
            `Zustand only for the token, because non-React code (interceptor) must read it`,
            `Context derives from queries, stores nothing`,
            `URL for shareable or reload-surviving UI state, useState for the rest`,
            `Never mirror server data into a second store`,
          ],
        },
        {
          id: 'fs-state-buckets-2',
          kind: 'oneword',
          bridge: `Fine. Give me the name for the thing a query cache actually holds.`,
          interviewer: `What do we call data that is owned by the backend and merely cached, possibly stale, on the client?`,
          accepted: [`server state`, `serverstate`, `remote state`],
          explanation: `Server state: you do not own it, it can change without you knowing, and your copy can go stale. That is why it needs staleness rules, dedup and invalidation, which a query cache provides and a plain useState does not.`,
        },
        {
          id: 'fs-state-buckets-3',
          kind: 'mcq',
          bridge: `Now apply it. A teammate asks where to put a few new things.`,
          interviewer: `Which of these would you put in the Zustand store?`,
          options: [
            { text: `The list of workspaces the user belongs to`, why: `That is server state. It belongs in the query cache under a key like userWorkspaces so it can be invalidated after create or join.` },
            { text: `The in-memory access token`, why: `Correct. It is the only value that non-React code, the axios interceptor, must read synchronously through getState().` },
            { text: `The task table's status and priority filters`, why: `Those are shareable and should survive reload, so they belong in the URL through nuqs.` },
            { text: `The current user's computed permissions`, why: `Derived data. It is computed with useMemo from the user and the workspace members and never stored.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-state-buckets-4',
          kind: 'open',
          bridge: `But the store also has a user field. Explain that.`,
          interviewer: `Your own store has a \`user\` field, \`isAuthChecking\` and \`isInitialized\`. If server data never goes in Zustand, what are they doing there?`,
          modelAnswer: `They are dead state. The store was written when it was meant to be the auth source of truth. After I moved to React Query for the user, those fields stayed. A repo-wide grep shows nothing reads \`user\`, \`isAuthChecking\` or \`isInitialized\`, and the \`createSelectors\` helper has no call sites either. Only \`accessToken\` has consumers.

The danger is two places that look authoritative. If someone edits their profile, I invalidate the \`authUser\` query, but nothing updates \`store.user\`. Today no component reads it, so it has not bitten, but the first person who does will show a stale name.

What I would do is trim the store to \`accessToken\`, \`setAccessToken\` and \`clearAuth\`. That is a small cleanup PR. I say it first in interviews because naming a weakness before the interviewer finds it is stronger than defending it.`,
          keyPoints: [
            `Admits the fields are unused, backed by a grep rather than a guess`,
            `Explains the history: store was the auth source before React Query took over`,
            `Names the failure mode of two sources of truth with a concrete example`,
            `Proposes the trimmed store and a separate cleanup PR`,
          ],
        },
      ],
      takeaway: `Classify by owner and reader: backend data in the query cache, token in Zustand, derived session in Context, shareable UI in the URL. Admit the dead store fields before anyone asks.`,
    },

    // ───────────── 3. Single-flight refresh ─────────────
    {
      id: 'fs-single-flight',
      title: 'The refresh interceptor and many 401s at once',
      level: 'core',
      setup: `\`lib/axios-client.ts\` holds module-level \`isRefreshing\` and \`failedQueue\`. When the 15-minute access token expires, React Query has several requests in flight and they all 401 together.`,
      steps: [
        {
          id: 'fs-single-flight-1',
          kind: 'open',
          interviewer: `Explain your refresh-token interceptor. Specifically, what happens when five requests fail with 401 in the same second?`,
          modelAnswer: `The interceptor only acts on 401s. If the failing request is the refresh endpoint itself, or already carries my \`_retry\` flag, it rejects instead of looping.

The first 401 becomes the leader: it sets \`_retry\` and \`isRefreshing = true\`, and calls \`axios.post\` for \`/auth/refresh\` using the bare axios module, so it skips my own interceptors and does not attach the expired bearer. The other four see \`isRefreshing\` and return a new promise, pushing their resolve and reject into \`failedQueue\`.

When the refresh succeeds I store the token and call \`processQueue(null, token)\`. Each parked entry sets the fresh header and re-issues its own request. The leader replays its request too. On failure I reject everyone parked, clear auth and redirect.

It matters because my backend rotates refresh tokens and treats reuse as theft. Five parallel refreshes would mean one winner and four rejected, possibly a killed session.

If pushed: \`finally\` resets the flag in both paths so a failed refresh cannot wedge the queue.`,
          keyPoints: [
            `Leader/follower: first 401 refreshes, the rest park in a queue`,
            `Refresh uses bare axios to avoid recursion and the stale bearer header`,
            `Guards against loops: refresh URL check and the _retry flag`,
            `Ties it to server-side rotation with reuse detection: parallel refreshes would be rejected`,
            `finally resets isRefreshing so failure cannot wedge the queue`,
          ],
          code: {
            lang: 'typescript',
            caption: `client/src/lib/axios-client.ts, the queue branch and the leader branch (trimmed).`,
            source: `if (isRefreshing) {
  return new Promise((resolve, reject) => {
    failedQueue.push({
      resolve: (token: string) => {
        originalRequest.headers.Authorization = "Bearer " + token
        resolve(API(originalRequest))
      },
      reject: (err: unknown) => reject(err),
    })
  })
}

originalRequest._retry = true
isRefreshing = true`,
          },
        },
        {
          id: 'fs-single-flight-2',
          kind: 'code-bug',
          bridge: `A teammate "tidied" the interceptor and opened a PR. Look at it.`,
          interviewer: `This version no longer behaves as single-flight. Which line is wrong?`,
          code: {
            lang: 'typescript',
            caption: `Simplified refactor of the leader path.`,
            source: `API.interceptors.response.use(undefined, async (error) => {
  if (error.response?.status !== 401) return Promise.reject(error)
  if (isRefreshing) {
    return new Promise((resolve, reject) => failedQueue.push({ resolve, reject }))
  }
  const res = await axios.post(baseURL + "/auth/refresh", {}, { withCredentials: true })
  isRefreshing = true
  useStoreBase.getState().setAccessToken(res.data.access_token)
  processQueue(null, res.data.access_token)
  isRefreshing = false
})`,
          },
          bugLines: [7],
          explanation: `The flag is set after the await. While the first refresh is in flight, isRefreshing is still false, so every sibling 401 also becomes a leader and fires its own refresh, which the server's reuse detection will reject. The check and the set must happen with no await between them: set the flag before the first await.`,
          fixedSource: `API.interceptors.response.use(undefined, async (error) => {
  if (error.response?.status !== 401) return Promise.reject(error)
  if (isRefreshing) {
    return new Promise((resolve, reject) => failedQueue.push({ resolve, reject }))
  }
  isRefreshing = true
  try {
    const res = await axios.post(baseURL + "/auth/refresh", {}, { withCredentials: true })
    useStoreBase.getState().setAccessToken(res.data.access_token)
    processQueue(null, res.data.access_token)
  } finally {
    isRefreshing = false
  }
})`,
        },
        {
          id: 'fs-single-flight-3',
          kind: 'mcq',
          bridge: `Right. And the reason a plain boolean is safe in the real code?`,
          interviewer: `The real interceptor uses a plain boolean, no mutex. Why is that safe inside one tab?`,
          options: [
            { text: `Axios serialises all response interceptors automatically`, why: `Axios chains interceptors as promises but does not serialise separate requests. Two failures can interleave at await points.` },
            { text: `JavaScript is single-threaded and there is no await between reading and setting the flag`, why: `Correct. Callbacks only interleave at await or promise boundaries, so the check-and-set is atomic within one tab. It is not atomic across tabs, which have separate memory.` },
            { text: `The browser queues XHR responses one at a time`, why: `Responses can arrive in any order and their callbacks run as separate tasks. The safety comes from the synchronous check-and-set, not from the network layer.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-single-flight-4',
          kind: 'open',
          bridge: `Last one on this. You replay requests after a 401. Is that always safe?`,
          interviewer: `You replay a POST, say create task, after the refresh. Isn't that dangerous? What about a replay that 401s again?`,
          modelAnswer: `Replaying is safe here because a 401 means the server rejected the credentials before running the handler, so the write did not happen. I only replay on 401, never on timeouts or 5xx, where the server might have done the work and the response was lost. A blind replay there could create a duplicate task.

For a replay that 401s again: requests that were parked in the queue are re-issued without my \`_retry\` flag. If one 401s again, it can become a leader and try one more refresh. If the session was revoked in between, that refresh fails and ends in clear-auth and redirect. There is no infinite loop because every leader sets \`_retry\` before replaying, but the parked requests do get one extra refresh attempt in that edge case.

If I wanted it tighter I would set \`_retry\` on parked requests when they are released.`,
          keyPoints: [
            `401 means the handler did not run, so replay is idempotent-safe for this status only`,
            `Never replay on timeout or 5xx: the side effect may have happened`,
            `Parked replays lack _retry, so one extra refresh attempt is possible in an edge case`,
            `No infinite loop because the leader sets _retry; offers a small tightening`,
          ],
        },
      ],
      takeaway: `Leader refreshes with bare axios, followers park in a queue, everyone replays with the new header. Safe because check-and-set has no await; replay only on 401.`,
    },

    // ───────────── 4. Debug: refresh failure signs out ─────────────
    {
      id: 'fs-refresh-failure',
      title: 'Debug: users signed out during a brief API outage',
      level: 'core',
      setup: `Scenario built from a weak spot documented in the code (derived from reading, not reproduced in production): the refresh \`catch\` block clears auth and redirects no matter why the refresh failed.`,
      steps: [
        {
          id: 'fs-refresh-failure-1',
          kind: 'open',
          interviewer: `During a deploy the API returned 503s for about thirty seconds. Afterwards support says a lot of users were logged out and had to sign in again. Where do you look first and what is your hypothesis?`,
          modelAnswer: `I start from what ends a session on the client. There is exactly one place that signs people out without a click: the \`catch\` in the response interceptor's refresh path. Reading it, any error from the refresh call lands there, and it clears auth and sets \`window.location.href\` to sign-in. It does not look at the status code.

So the hypothesis is: an access token expired during the outage, the refresh got a 503 or a network error, and the catch treated a transient failure like a revoked session. Their refresh cookie was still perfectly valid.

To confirm, I would check the API logs for refresh requests with 5xx in that window and match them to users who then signed in again. I have not reproduced this in a browser, it is derived from reading the code, so I would write a failing test first: mock the refresh to return 503 and assert the token is not cleared.

The fix is to end the session only when refresh answers 401 or 403.`,
          keyPoints: [
            `Starts from the single code path that logs users out silently`,
            `Hypothesis is specific: transient 5xx or network error treated as revoked session`,
            `Says plainly it is derived from reading code, not reproduced [confirm: whether you have seen this in a real deploy]`,
            `Evidence plan: API logs for refresh 5xx plus failing test first`,
            `Fix: only 401/403 from refresh ends the session`,
          ],
        },
        {
          id: 'fs-refresh-failure-2',
          kind: 'code-bug',
          bridge: `Here is the block. Point at the line.`,
          interviewer: `Which line turns a transient failure into a forced logout?`,
          code: {
            lang: 'typescript',
            caption: `Refresh failure path, reduced from client/src/lib/axios-client.ts.`,
            source: `} catch (refreshError) {
  processQueue(refreshError, null)
  useStoreBase.getState().clearAuth()
  window.location.href = "/sign-in"
  return Promise.reject(refreshError)
} finally {
  isRefreshing = false
}`,
          },
          bugLines: [3],
          explanation: `clearAuth runs for every error: 503, timeout, offline, 429. A 5xx during a deploy is not evidence that the session is dead. Only a 401 or 403 from the refresh endpoint means the cookie is invalid or the session was revoked. Gate both the clear and the redirect on that status and reject the original request with the error otherwise.`,
          fixedSource: `} catch (refreshError) {
  processQueue(refreshError, null)
  const status = (refreshError as AxiosError).response?.status
  if (status === 401 || status === 403) {
    useStoreBase.getState().clearAuth()
    window.location.href = "/sign-in"
  }
  return Promise.reject(refreshError)
} finally {
  isRefreshing = false
}`,
        },
        {
          id: 'fs-refresh-failure-3',
          kind: 'mcq',
          bridge: `Which statuses count as "session is dead" then?`,
          interviewer: `After a refresh call fails, which outcome should end the session on the client?`,
          options: [
            { text: `Any error, because we cannot get a token`, why: `That is the current behaviour and the bug: a blip during a deploy signs everyone out.` },
            { text: `A 401 or 403 from the refresh endpoint`, why: `Correct. These mean the cookie is missing, expired, rotated away or revoked. Other failures leave the session intact so a retry can succeed.` },
            { text: `A timeout only`, why: `A timeout says nothing about the session. It is transient and should not sign anyone out.` },
            { text: `Any 5xx`, why: `The opposite of right: 5xx means the server is struggling, not that the session is invalid.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-refresh-failure-4',
          kind: 'open',
          bridge: `You'd write the test first. How, given the interceptor is module state?`,
          interviewer: `How do you test this interceptor without a real network?`,
          modelAnswer: `The existing test mocks \`axios\` so \`axios.create()\` returns a fake callable instance that captures the callbacks registered with \`interceptors.request.use\` and \`interceptors.response.use\`. The tests call those callbacks directly with crafted error objects, so there is no HTTP stack.

Two details matter. \`vi.mock\` factories are hoisted above top-level consts, so shared state is created with \`vi.hoisted\`. And the module is imported statically once, so the test and the interceptor share one Zustand store instance.

For this bug I add: refresh mock rejects with a 503, assert the store token is still set, \`window.location\` was not assigned, and the original request is rejected with the 503. Then a second case with a 401 from refresh asserting the old behaviour.

What the mock can hide is whether the replay really re-sends with the updated header, so I would add one integration test with MSW against a real axios instance as a second tier.`,
          keyPoints: [
            `Mock axios.create to capture interceptor callbacks and call them directly`,
            `vi.hoisted for shared mock state; static import so one store instance`,
            `Concrete cases: 503 keeps token, 401 clears it, window.location stubbed`,
            `Knows the mock's blind spot and proposes MSW as a second tier`,
          ],
        },
      ],
      takeaway: `Sign out only on 401/403 from the refresh endpoint. State that your diagnosis is from reading the code, and lead with the failing test.`,
    },

    // ───────────── 5. Debug: two tabs ─────────────
    {
      id: 'fs-multitab',
      title: 'Debug: two tabs, one logout at the 15-minute mark',
      level: 'deep',
      setup: `The single-flight flag is per tab, but the refresh cookie is shared. The backend rotates refresh tokens and revokes the whole session if a rotated-away token is presented again. This is the weakest point of the refresh design, found by reading the code paths (not reproduced).`,
      steps: [
        {
          id: 'fs-multitab-1',
          kind: 'open',
          interviewer: `A user complains that with two AstriX tabs open, they get logged out roughly fifteen minutes after signing in. One tab only: never. Why?`,
          modelAnswer: `That matches the weakest part of my refresh design. \`isRefreshing\` and \`failedQueue\` are module variables, so they exist once per tab. The refresh cookie is shared across tabs, but each tab has its own in-memory access token.

Both tabs got tokens at about the same time, so both expire together. Each tab's next request 401s and each runs its own refresh, presenting the same cookie value within milliseconds. The server rotates on the first one. The second presents a token that has already been rotated away, which my backend treats as reuse, so it invalidates the whole session and returns 401. The losing tab clears auth and redirects, and the winning tab's next refresh fails too.

It fails in the safe direction, a stolen token is also cut off, but it is bad UX. I derived this from the code, so before claiming it I would reproduce with a few-seconds access-token TTL in dev and two tabs, and look for one rotation and one reused outcome in the backend log.`,
          keyPoints: [
            `Single-flight is per JS realm, the cookie is shared across tabs`,
            `Both tabs refresh with the same cookie, the second looks like reuse`,
            `Server kills the whole session on reuse, so both tabs end up signed out`,
            `Honest that it is derived from code; gives a reproduction plan [confirm: whether you have reproduced it]`,
          ],
        },
        {
          id: 'fs-multitab-2',
          kind: 'mcq',
          bridge: `Why does the backend punish the second tab at all?`,
          interviewer: `Why does the server revoke the entire session instead of just rejecting the second request?`,
          options: [
            { text: `Because rotation makes each refresh token single-use, so a stale one means two parties hold tokens for the same session, which could be theft`, why: `Correct. Reuse detection cannot tell a stolen token from a benign race, so it fails safe and ends the session.` },
            { text: `Because Redis cannot handle two concurrent refreshes`, why: `Concurrency is handled with a compare-and-rotate. The revocation is a deliberate security policy, not a capacity limit.` },
            { text: `Because the access token for the second tab is invalid`, why: `The second tab's access token is just expired. What the server rejects is the refresh token, which was already rotated.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'fs-multitab-3',
          kind: 'code-fill',
          bridge: `How do you stop two tabs refreshing at the same moment?`,
          interviewer: `Complete a cross-tab lock around the refresh using the Web Locks API.`,
          lang: 'typescript',
          template: `await navigator.___.___("auth-refresh", async () => {
  if (isTokenFresh()) return
  const token = await doRefresh()
  useStoreBase.getState().setAccessToken(token)
})`,
          blanks: [[`locks`], [`request`]],
          explanation: `\`navigator.locks.request(name, callback)\` grants an exclusive lock shared by all tabs and workers of the same origin and releases it when the callback's promise settles. The second tab waits, then re-checks whether the token is already fresh. But the access token is per-tab memory, so the waiter still needs the new token: either broadcast it with BroadcastChannel or let the server accept the just-rotated token for a short grace window.`,
        },
        {
          id: 'fs-multitab-4',
          kind: 'open',
          bridge: `A grace window sounds like it weakens your own reuse detection.`,
          interviewer: `So what do you actually ship, and what does it cost you security-wise?`,
          modelAnswer: `Two layers. On the client, a Web Locks lock named for the refresh, so only one tab at a time refreshes, and a BroadcastChannel so the winner posts the new access token and the other tab calls \`setAccessToken\` instead of refreshing. Web Locks works across tabs of one origin and is widely available, but it needs HTTPS.

On the server, a small grace window where the immediately previous refresh token is still accepted for a few seconds and returns a fresh pair for the same session. Auth0 documents the same idea as a rotation overlap period, off by default.

It does weaken reuse detection slightly: for those seconds a stolen previous token also works once. I accept that narrow window to avoid false positives from benign races, and only the previous token counts. A second-to-last token still triggers revocation.

I would write the failing two-tab test first, roll the change out in staging, and watch refresh success and 401 rates.`,
          keyPoints: [
            `Client: Web Locks for mutual exclusion plus BroadcastChannel to share the new token`,
            `Server: short overlap window for only the previous token, scoped to the same session`,
            `States the cost: a narrow window where a stolen previous token works`,
            `Cites Auth0's overlap setting as precedent without overclaiming a default`,
            `Test first, staged rollout, metrics to watch`,
          ],
        },
      ],
      takeaway: `Single-flight is per tab; rotation with reuse detection is per session. Fix with a cross-tab lock and broadcast, optionally a small server grace window, and say what that window costs.`,
    },

    // ───────────── 6. Token storage and CSRF ─────────────
    {
      id: 'fs-token-csrf',
      title: 'Token storage, XSS, CSRF and cookie topology',
      level: 'core',
      setup: `AstriX keeps a 15-minute access JWT in memory and a 7-day refresh token in an httpOnly, SameSite=Lax cookie. Expect a security-minded interviewer to probe each half.`,
      steps: [
        {
          id: 'fs-token-csrf-1',
          kind: 'open',
          interviewer: `Why is the access token in memory and the refresh token in a cookie? What does that buy you and what does it cost?`,
          modelAnswer: `It is the standard two-token hybrid for SPAs. The access token is a short-lived JWT held only in a Zustand store with no persist, attached as a bearer header. The refresh token is the powerful long-lived credential, kept in an httpOnly cookie that JavaScript cannot read.

The reasoning is XSS. If the token were in localStorage, an injected script can read it and the attacker uses it from their own machine until it expires. In memory there is no at-rest copy to harvest, and the lifetime is capped at fifteen minutes.

I will be honest that this does not make XSS harmless. A script in my page can still call the API with credentials, call \`/auth/refresh\`, or reach the in-memory token. It reduces blast radius and lifetime, it does not prevent in-page abuse. The first defence is not having XSS: React escapes text, and there is no \`dangerouslySetInnerHTML\` in \`client/src\`.

The costs: every reload does a refresh round trip, tabs share the cookie but not memory, and the cookie side needs CSRF thinking and CORS with credentials.`,
          keyPoints: [
            `Hybrid: short-lived bearer in memory, long-lived refresh in httpOnly cookie`,
            `Memory removes the at-rest copy and caps lifetime; does not stop in-page XSS abuse`,
            `Verified claim: no dangerouslySetInnerHTML in client/src (grep)`,
            `Costs: refresh on every reload, multi-tab race, CSRF and CORS-with-credentials care`,
          ],
        },
        {
          id: 'fs-token-csrf-2',
          kind: 'mcq',
          bridge: `Let's pin down what httpOnly really protects.`,
          interviewer: `What does the httpOnly flag on the refresh cookie actually prevent?`,
          options: [
            { text: `JavaScript reading the cookie value, for example through document.cookie`, why: `Correct, and that is all. The browser still attaches it to requests, so an XSS script can still cause authenticated calls while the page is open.` },
            { text: `An XSS script making authenticated requests`, why: `It does not. HttpOnly stops reading the cookie, not using it. Requests from the page still carry it.` },
            { text: `Cross-site request forgery`, why: `CSRF is addressed by SameSite, tokens and header requirements. HttpOnly is irrelevant to whether the browser attaches the cookie.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'fs-token-csrf-3',
          kind: 'open',
          bridge: `So what is your CSRF exposure, given the cookie is attached automatically?`,
          interviewer: `Walk me through your CSRF posture. Where could SameSite=Lax not be enough?`,
          modelAnswer: `Business endpoints authenticate with the Authorization header, which a cross-site form or request cannot set, so they are not CSRF-able at all. The only cookie-authenticated endpoints are refresh and logout, both POST. With SameSite=Lax the browser does not send the cookie on cross-site XHR or fetch or on POST subresource requests, so a forged call does not carry it. A forged logout would at worst log someone out, and a forged refresh returns a token to a page that CORS stops from reading.

Where Lax is not enough: SameSite is about site, not origin. A sibling subdomain, say a compromised blog under the same registrable domain, is same-site with the app and the API. If I deploy under one parent domain with a shared cookie domain, a takeover there can send credentialed requests. I would then require a custom header on refresh, which forces a preflight, or check the Origin header.

I would confirm the real deployed topology before claiming which case applies.`,
          keyPoints: [
            `Bearer-header endpoints are not CSRF-able; cookie endpoints are only refresh and logout, both POST`,
            `Lax withholds the cookie on cross-site fetch/XHR and subresource POSTs`,
            `Site is not origin: sibling subdomains are same-site`,
            `Mitigations: custom header requirement (forces preflight) or Origin check`,
            `Defers to the deployed topology [confirm: SPA and API domains in the real deployment]`,
          ],
        },
        {
          id: 'fs-token-csrf-4',
          kind: 'mcq',
          bridge: `And if the SPA and API sit on completely different domains?`,
          interviewer: `Suppose the SPA is on app-example.com and the API on api-other.io, both HTTPS. What happens to the SameSite=Lax refresh cookie on the SPA's fetch to the API?`,
          options: [
            { text: `It is sent, because withCredentials is true`, why: `withCredentials only tells the browser to include credentials where cookie policy allows. SameSite policy is checked first and wins.` },
            { text: `It is not sent on that cross-site XHR, so refresh silently fails`, why: `Correct. Lax withholds cookies on cross-site fetch/XHR. You would need SameSite=None with Secure, which widens the CSRF surface and needs a real CSRF defence.` },
            { text: `It is sent only if the API sets Access-Control-Allow-Origin: *`, why: `A wildcard origin is rejected by browsers when credentials are involved, and CORS headers do not override SameSite.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-token-csrf-5',
          kind: 'open',
          bridge: `If cookies are this much trouble, why not skip the bearer token entirely?`,
          interviewer: `Be honest: would cookie-only sessions or a BFF have been simpler than your hybrid?`,
          modelAnswer: `Yes, and I would say so. A server-side session in an httpOnly cookie removes the token in JS, the interceptor, the refresh queue and the multi-tab race. It then needs real CSRF protection because every request is cookie-authenticated, SameSite plus a token or custom header.

I chose a bearer access token because the API is a separate origin and could be used by non-browser clients later. I also have to admit the stateless-JWT benefit is not realised: my \`authenticate\` middleware looks up the user and the session on every request anyway.

What the hybrid does give me: an explicit per-request credential that is not CSRF-able, a short in-memory exposure window, and session features, listing devices, revoking one session, rotation with reuse detection. Those exist server-side in Redis either way.

So I would keep the hybrid only if mobile or third-party clients are on the roadmap. A BFF would be the strongest posture at the cost of another service.`,
          keyPoints: [
            `Concedes cookie-only sessions would remove the whole refresh machinery`,
            `Names what cookie-only needs instead: CSRF defences on every request`,
            `Admits authenticate hits the DB and Redis per request, so statelessness is not realised`,
            `Keeps the hybrid only for portability to non-browser clients`,
          ],
        },
      ],
      takeaway: `httpOnly stops reading, not using. Bearer endpoints are not CSRF-able; cookie endpoints rely on SameSite and POST. Site is not origin, and the hybrid is only worth it if non-browser clients matter.`,
    },

    // ───────────── 7. Zustand ─────────────
    {
      id: 'fs-zustand',
      title: 'Why Zustand, and why only for the token',
      level: 'warmup',
      setup: `\`store/store.ts\` is a Zustand store with immer and devtools middleware, no persist, holding \`accessToken\` plus some unused fields. The axios interceptor reads it from outside React.`,
      steps: [
        {
          id: 'fs-zustand-1',
          kind: 'open',
          interviewer: `You have TanStack Query and React Context already. Why bring in Zustand, and why is it holding only the token?`,
          modelAnswer: `Because the consumer is the axios request interceptor, which is plain TypeScript, not a React component. It needs the token synchronously at request time. A hook cannot be called there, and Context cannot be read from non-React code without mirroring it into a module variable inside an effect, which is racy and a render behind.

Zustand gives both worlds. Components use the hook with a selector, and plain modules call \`useStoreBase.getState()\`. Because the interceptor reads at request time, a freshly refreshed token is picked up by every later request automatically.

I layered immer so actions are draft mutations and devtools gated to development with named actions. The file has a comment that there is deliberately no persist middleware, so the token never touches storage.

The store has one real job. Everything else that looks like state is server state in React Query, URL state in nuqs or derived.`,
          keyPoints: [
            `The interceptor is outside React, so it needs getState() synchronously`,
            `Context would require an effect-based mirror: racy and one render behind`,
            `Reading at request time means refreshed tokens are used automatically`,
            `No persist middleware is intentional and documented in the file`,
          ],
        },
        {
          id: 'fs-zustand-2',
          kind: 'code-bug',
          bridge: `A new teammate wired the request interceptor like this.`,
          interviewer: `It throws at runtime. What is wrong?`,
          code: {
            lang: 'typescript',
            caption: `A request interceptor reading the store.`,
            source: `API.interceptors.request.use((config) => {
  const accessToken = useStoreBase((s) => s.accessToken)
  if (accessToken) config.headers["Authorization"] = "Bearer " + accessToken
  return config
})`,
          },
          bugLines: [2],
          explanation: `useStoreBase(selector) is a React hook. Interceptors run outside the render of any component, so calling it breaks the Rules of Hooks and throws an invalid hook call error. Outside React use the store's vanilla API: useStoreBase.getState().accessToken, which reads the current value synchronously at request time.`,
          fixedSource: `API.interceptors.request.use((config) => {
  const accessToken = useStoreBase.getState().accessToken
  if (accessToken) config.headers["Authorization"] = "Bearer " + accessToken
  return config
})`,
        },
        {
          id: 'fs-zustand-3',
          kind: 'mcq',
          bridge: `Three of your components call the store with no selector. Does that matter?`,
          interviewer: `What does \`const { setAuth } = useStoreBase()\` with no selector do to the component?`,
          options: [
            { text: `Nothing, Zustand tracks which fields you destructure`, why: `Zustand does not track property access. With no selector the hook returns the whole state and the component re-renders on any change to it.` },
            { text: `It subscribes the component to the entire store, so any field change re-renders it`, why: `Correct. It is harmless with four fields but defeats the selector model. A selector like (s) => s.setAuth would subscribe to just that.` },
            { text: `It throws unless a selector is provided`, why: `It works fine, it just subscribes broadly. Selectors are an optimisation, not a requirement.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-zustand-4',
          kind: 'open',
          bridge: `Why not persist the token so reloads don't need a refresh?`,
          interviewer: `Persisting would delete a whole round trip on every reload. Argue against it, and tell me what you would trim from the store.`,
          modelAnswer: `A persisted token sits in localStorage by default, readable by any script that runs in my origin. One XSS payload could copy it and use it elsewhere until it expires. Memory-only means a reload costs one refresh request, and in exchange there is nothing at rest to steal. Fifteen minutes of lifetime plus no storage is the trade.

The Zustand docs do offer persist with sessionStorage as an option. That narrows the lifetime to the tab but it is still readable by script, so it has the same XSS posture. I would not take it for a credential.

For trimming: keep \`accessToken\`, \`setAccessToken\` and \`clearAuth\`. Remove \`user\`, \`isAuthChecking\`, \`isInitialized\`, the selector helper and probably immer, since a flat store with one field does not need draft mutations. That also saves a dependency.`,
          keyPoints: [
            `Persisted tokens are script-readable: XSS can exfiltrate and reuse them`,
            `Reload cost is one refresh round trip, which the interceptor already handles`,
            `sessionStorage shortens lifetime but not the XSS posture`,
            `Concrete cleanup list: keep three members, drop the rest, maybe drop immer`,
          ],
        },
      ],
      takeaway: `Zustand is there because non-React code needs getState(). One real field, no persist, and a trim list ready.`,
    },

    // ───────────── 8. Guards and layouts ─────────────
    {
      id: 'fs-guards-layouts',
      title: 'Route guards, layout routes and the keyed error boundary',
      level: 'core',
      setup: `\`routes/index.tsx\` uses a declarative BrowserRouter with three route families. React Router 7 is installed through \`react-router-dom\`, which in v7 simply re-exports \`react-router\`. ProtectedRoute and AuthRoute are layout routes that render an Outlet.`,
      steps: [
        {
          id: 'fs-guards-layouts-1',
          kind: 'open',
          interviewer: `How do ProtectedRoute and AuthRoute work, and how is the route tree put together?`,
          modelAnswer: `The tree has three families. Public routes, like the invite page, sit under a pathless \`BaseLayout\` route. Logged-out-only routes sit under \`<Route path="/" element={<AuthRoute />}>\` and then a pathless BaseLayout. Logged-in routes sit under ProtectedRoute and a pathless AppLayout. Both guards are layout routes that render an \`Outlet\` for the matched child.

ProtectedRoute reads \`useAuth\`, which is a React Query hook on \`GET /user/current\`. While it is loading it shows a skeleton, with a user it renders the Outlet, and otherwise \`Navigate to="/sign-in" replace\`. AuthRoute is the inverse: logged-in users hitting sign-in are bounced to their workspace home. One nuance is that on a real auth route it renders the form while loading instead of a skeleton, favouring the common logged-out visitor.

Two parent routes both have path slash, but React Router ranks by segment specificity, not declaration order, so they do not conflict. A layout stays mounted across navigations, so the sidebar does not remount between tasks and members.`,
          keyPoints: [
            `Guards are layout routes rendering Outlet; BaseLayout and AppLayout are pathless layout routes`,
            `Three states in ProtectedRoute: loading skeleton, user, redirect`,
            `AuthRoute skips the skeleton on auth routes to favour the logged-out visitor`,
            `Ranking is by specificity, not order; layouts persist across navigations`,
          ],
          code: {
            lang: 'tsx',
            caption: `client/src/routes/index.tsx, trimmed. Both guards wrap a pathless layout route.`,
            source: `<BrowserRouter>
  <Suspense fallback={<DashboardSkeleton />}>
    <Routes>
      <Route path="/" element={<AuthRoute />}>
        <Route element={<BaseLayout />}>{/* sign-in, sign-up, ... */}</Route>
      </Route>
      <Route path="/" element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>{/* workspace pages */}</Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  </Suspense>
</BrowserRouter>`,
          },
        },
        {
          id: 'fs-guards-layouts-2',
          kind: 'code-fill',
          bridge: `Write the heart of the guard for me.`,
          interviewer: `Fill in the guard so it renders the matched child when logged in and does not leave the guarded URL in history otherwise.`,
          lang: 'tsx',
          template: `return user ? <___ /> : <Navigate to="/sign-in" ___ />`,
          blanks: [[`Outlet`], [`replace`]],
          explanation: `Outlet renders whichever child route matched under the guard. The replace prop swaps the current history entry instead of pushing, so pressing Back does not return to the guarded URL and bounce straight back into the redirect.`,
        },
        {
          id: 'fs-guards-layouts-3',
          kind: 'open',
          bridge: `Is that a security boundary?`,
          interviewer: `A pentester says they bypassed your ProtectedRoute by editing the JS bundle. Is that a vulnerability?`,
          modelAnswer: `No. The guard is a UX mechanism, not an authorisation layer. The bundle is public, so anyone can bypass the component or call the API with curl. The guard's job is to keep well-behaved users from seeing a broken page.

The enforcement is on the backend. \`authenticate\` verifies the JWT and then looks up the user and the session, and role and permission checks apply per workspace. What the pentester gets by editing the bundle is an empty shell: every data request still 401s or 403s.

The same goes for the permission map. \`RolePermissions\` in the client is a copy of the server's map used to hide controls. If it drifts the UI over-promises or under-promises, which is a maintainability risk, not a security hole.

What would be a vulnerability is a backend endpoint that skips the check. That is what I would ask them to test.`,
          keyPoints: [
            `Client guards decide what renders, the API decides what data is reachable`,
            `Bundle is public: bypassing the component yields only an empty shell`,
            `Server authenticate and per-workspace permission checks are the enforcement`,
            `Redirects the pentester's energy to the real target: missing server-side checks`,
          ],
        },
        {
          id: 'fs-guards-layouts-4',
          kind: 'code-bug',
          bridge: `Back to the layout. Someone removed a prop from AppLayout.`,
          interviewer: `After a page crashes, users stay stuck on the error screen even after clicking to another page. Which line is the problem?`,
          code: {
            lang: 'tsx',
            caption: `AppLayout main area after a refactor.`,
            source: `const AppLayout = () => {
  const { pathname } = useLocation()
  return (
    <AuthProvider>
      <Header />
      <ErrorBoundary>
        <Outlet />
      </ErrorBoundary>
    </AuthProvider>
  )
}`,
          },
          bugLines: [6],
          explanation: `The layout stays mounted across navigations, so the same ErrorBoundary instance, and its hasError state, survives route changes. Without a key, once a page crashes the boundary keeps showing the fallback on healthy pages. Keying it by pathname forces React to unmount and remount the boundary on every navigation, which resets its state without needing an effect.`,
          fixedSource: `const AppLayout = () => {
  const { pathname } = useLocation()
  return (
    <AuthProvider>
      <Header />
      <ErrorBoundary key={pathname}>
        <Outlet />
      </ErrorBoundary>
    </AuthProvider>
  )
}`,
        },
      ],
      takeaway: `Guards are layout routes using Outlet and Navigate replace; they are UX, not security. Persistent layouts need a keyed error boundary or a crash stays tripped.`,
    },

    // ───────────── 9. Lazy loading and Suspense ─────────────
    {
      id: 'fs-lazy-suspense',
      title: 'Code splitting, Suspense and chunk failures',
      level: 'core',
      setup: `All 16 pages are \`React.lazy\`; \`NotFound\` is imported eagerly. One \`Suspense\` with a dashboard skeleton wraps the whole \`Routes\` tree. There is no chunk-error recovery.`,
      steps: [
        {
          id: 'fs-lazy-suspense-1',
          kind: 'open',
          interviewer: `How does code splitting work in your app, and what are the failure modes?`,
          modelAnswer: `Each page is \`React.lazy(() => import("..."))\`. Vite and Rollup turn every dynamic import into its own chunk, fetched the first time the route renders. \`lazy\` works by throwing a promise during render; the nearest Suspense boundary catches it and shows its fallback until the chunk loads, then React retries the render.

Benefits: sign-in and the landing page do not download the task table or dialogs. Costs: a waterfall, main bundle then page chunk then API data, and a skeleton flash on first navigation to each page. Because I have one Suspense around all Routes, the fallback replaces the whole router tree, including the sidebar shell, even on public pages where a dashboard-shaped skeleton looks wrong.

The failure mode is a chunk that fails to load, for example a stale tab after a deploy deleted the old hashed file. The promise rejects, and the error goes to the nearest error boundary, not to Suspense. My keyed boundaries show Reload, which fixes it. I have no automatic one-time reload or prefetching.`,
          keyPoints: [
            `Dynamic import becomes a chunk; lazy throws a promise that Suspense catches`,
            `Names the waterfall and the single whole-tree fallback`,
            `Rejected import goes to the error boundary, not Suspense`,
            `Stale-deploy chunk 404 is the realistic cause; honest that recovery is manual`,
          ],
        },
        {
          id: 'fs-lazy-suspense-2',
          kind: 'oneword',
          bridge: `A small one. Why are all your page components default exports?`,
          interviewer: `React.lazy expects the dynamically imported module to expose the component as which kind of export?`,
          accepted: [`default`, `default export`, `the default export`],
          explanation: `React.lazy takes a function returning a promise of a module whose \`default\` export is the component. Named exports need a small adapter like import(...).then((m) => ({ default: m.Page })).`,
        },
        {
          id: 'fs-lazy-suspense-3',
          kind: 'mcq',
          bridge: `You ship a deploy while a user has a tab open.`,
          interviewer: `The user clicks to a new page and the lazy chunk 404s because the old build's hashed file is gone. What happens in your app?`,
          options: [
            { text: `Suspense keeps showing the skeleton forever`, why: `Suspense only handles a pending promise. A rejected one is an error, so it propagates upwards.` },
            { text: `The thrown error reaches the nearest error boundary, which shows its fallback with a Reload button`, why: `Correct. The keyed ErrorBoundary in the layout catches it. Reload fetches the new index.html and fixes it, but nothing does it automatically.` },
            { text: `React retries the import three times by default`, why: `React.lazy has no built-in retry. A rejection is thrown to the nearest error boundary, and any retry logic is yours to wrap around the import.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-lazy-suspense-4',
          kind: 'open',
          bridge: `What would you add?`,
          interviewer: `Give me the three smallest improvements you would make to this setup, in order.`,
          modelAnswer: `One, recover from a stale chunk: wrap the import so a rejection triggers a single guarded reload. I would store a flag in sessionStorage so it cannot loop. That removes the most visible failure.

Two, nest a Suspense boundary inside the layouts around the Outlet, so the shell stays visible while a page chunk loads, and wrap navigation in \`startTransition\` so the old page stays until the new chunk is ready.

Three, prefetch: keep the import functions in a map and call them on link hover or on idle after first paint. The browser caches the module, so \`lazy\` resolves instantly.

I would measure first with the bundle analyser and a trace, because splitting finer is not free: each extra chunk is an extra request.`,
          keyPoints: [
            `Guarded one-time reload on chunk load failure, flagged to prevent loops`,
            `Nested Suspense inside layouts plus startTransition keeps the shell and old page visible`,
            `Prefetch on hover or idle; the module cache makes lazy resolve instantly`,
            `Measures before splitting more`,
          ],
          code: {
            lang: 'tsx',
            caption: `Sketch: one guarded reload when a lazy chunk fails. Not in the repo.`,
            source: `const lazyWithReload = (load: () => Promise<{ default: React.ComponentType }>) =>
  lazy(async () => {
    try {
      return await load()
    } catch (err) {
      if (!sessionStorage.getItem("chunk-reloaded")) {
        sessionStorage.setItem("chunk-reloaded", "1")
        window.location.reload()
      }
      throw err
    }
  })`,
          },
        },
      ],
      takeaway: `lazy plus Suspense for loading, error boundary for failure. Know the waterfall, the whole-tree fallback and the stale-deploy chunk 404, and have a three-step fix list.`,
    },

    // ───────────── 10. staleTime and gcTime ─────────────
    {
      id: 'fs-stale-gc',
      title: 'staleTime, gcTime and the Infinity trade-off',
      level: 'core',
      setup: `The app mixes \`staleTime: 0\` for auth user, workspace, tasks and analytics with \`staleTime: Infinity\` plus explicit invalidation for projects, single project and members. \`gcTime\` is untouched, and \`refetchOnWindowFocus\` is off globally.`,
      steps: [
        {
          id: 'fs-stale-gc-1',
          kind: 'open',
          interviewer: `Explain staleTime versus gcTime in TanStack Query v5 and how you chose values per query.`,
          modelAnswer: `\`staleTime\` is how long fetched data counts as fresh. While fresh, it is served from cache and not refetched on mount, focus or reconnect. After that it is stale: still served instantly but refetched on the next trigger, which is stale-while-revalidate. The default is zero. \`gcTime\`, called \`cacheTime\` in v4, is about memory: how long a query with no observers stays in the cache before garbage collection, default five minutes. I never changed it.

I use two policies. Where staleness is user-visible or security-relevant, \`staleTime: 0\`: the authenticated user, the workspace with its member list used for permissions, tasks, analytics. For things I invalidate after my own writes, \`Infinity\`: the project list, a single project and the members list. That cuts requests because the sidebar, forms and tables share one copy.

The downside of Infinity is that it assumes I am the only writer. A teammate's new project will not appear until the entry is garbage collected and remounted, or I reload.`,
          keyPoints: [
            `staleTime = freshness window, default 0; gcTime = unused-entry lifetime, default 5 minutes`,
            `Stale data is served instantly and refetched on the next trigger`,
            `Two policies: 0 for correctness-sensitive, Infinity plus invalidation for self-written data`,
            `Names the weakness: Infinity assumes a single writer`,
          ],
        },
        {
          id: 'fs-stale-gc-2',
          kind: 'mcq',
          bridge: `Let's test that last claim.`,
          interviewer: `A teammate creates a project. Your sidebar entry has \`staleTime: Infinity\` and the sidebar stays mounted. When do you see the new project?`,
          options: [
            { text: `On the next window focus`, why: `refetchOnWindowFocus is disabled globally, and fresh data is never refetched by focus triggers anyway.` },
            { text: `After about 5 minutes, automatically`, why: `gcTime only applies to entries with no observers. The sidebar is mounted, so the entry is active and never collected.` },
            { text: `Only after a reload, a manual invalidation, or the entry being garbage collected and remounted`, why: `Correct. Infinity means never stale, so no trigger refetches it. The entry has to be invalidated or removed first.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'fs-stale-gc-3',
          kind: 'code-fill',
          bridge: `Show me the project query's cache settings.`,
          interviewer: `Fill in the options that make the projects list never go stale and keep showing the previous page while a new page size loads.`,
          lang: 'tsx',
          template: `useQuery({
  queryKey: ["allProjects", workspaceId, pageNumber, pageSize],
  queryFn: () => getProjectsInWorkspaceQueryFn({ workspaceId, pageSize, pageNumber }),
  staleTime: ___,
  placeholderData: ___,
})`,
          blanks: [[`Infinity`], [`keepPreviousData`]],
          explanation: `\`staleTime: Infinity\` means the data is never considered stale, so only explicit invalidation refetches it. In v5, \`keepPreviousData\` is a function you pass to \`placeholderData\` (v4's boolean option was removed): while the new key loads, data is the previous key's data and \`isPlaceholderData\` is true.`,
        },
        {
          id: 'fs-stale-gc-4',
          kind: 'open',
          bridge: `So what would you do instead for a collaborative tool?`,
          interviewer: `Your product is collaborative. Is Infinity the right default for shared data?`,
          modelAnswer: `Not for data other people can change. I would use a finite value like thirty to sixty seconds for projects and members, so a remount after that window revalidates in the background while the cached list shows instantly. Or keep Infinity and re-enable focus refetch for just those keys, or push invalidations from the server.

The most honest answer depends on how collaborative workspaces really are. AstriX is low-frequency project management, not chat, so a short staleTime is probably enough.

If I had a realtime channel, Infinity becomes correct again because events drive invalidation: on an event I call \`invalidateQueries\` for the prefix and every mounted observer refetches.

I would also measure: React Query devtools for refetch counts and the network panel for duplicates, so I know what the change costs in requests.`,
          keyPoints: [
            `Finite staleTime (30-60 s) is the pragmatic middle`,
            `Alternatives: focus refetch on selected keys, or server-pushed invalidation`,
            `Ties the decision to how collaborative the product really is`,
            `Measures request volume before and after`,
          ],
        },
      ],
      takeaway: `staleTime is freshness, gcTime is memory for unused entries. Infinity plus invalidation is only correct when you are the sole writer; otherwise use a short finite value or server events.`,
    },

    // ───────────── 11. isLoading vs isPending ─────────────
    {
      id: 'fs-query-flags',
      title: 'isLoading, isPending, isFetching and disabled queries',
      level: 'core',
      setup: `TanStack Query v5 renamed the old \`loading\` status to \`pending\` and redefined \`isLoading\` as \`isPending && isFetching\`. AstriX has a \`skip\` option on the projects hook that disables the query.`,
      steps: [
        {
          id: 'fs-query-flags-1',
          kind: 'mcq',
          interviewer: `In TanStack Query v5, what does \`isLoading\` mean?`,
          options: [
            { text: `There is no data yet`, why: `That is \`isPending\` in v5. In v4 it was \`isLoading\`, which is the source of the confusion.` },
            { text: `A request is in flight and there is no data yet, that is isPending and isFetching`, why: `Correct. It is the first load actually happening. A disabled query without data is pending but not loading.` },
            { text: `A background refetch is running`, why: `That is \`isFetching\`, which is also true while stale data is showing.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-query-flags-2',
          kind: 'code-bug',
          bridge: `This is the exact trap in my own code base, if someone changed one flag.`,
          interviewer: `The task form shows a spinner forever whenever a project id is already known. Which line?`,
          code: {
            lang: 'tsx',
            caption: `CreateTaskForm, skipping the project list when a projectId prop is present.`,
            source: `const { data, isPending } = useGetProjectInWorkspace({
  workspaceId, pageSize: 10, pageNumber: 1, skip: !!projectId,
})
if (isPending) return <Spinner />
return <ProjectSelect projects={data?.projects ?? []} />`,
          },
          bugLines: [4],
          explanation: `With skip the query is disabled (enabled: false). A disabled query with no data has status pending and fetchStatus idle, so isPending stays true forever while isFetching is false. isLoading, which is isPending && isFetching, is false, so it is the right flag for "show a spinner while the first fetch runs". The repo's CreateTaskForm uses isLoading for this reason.`,
          fixedSource: `const { data, isLoading } = useGetProjectInWorkspace({
  workspaceId, pageSize: 10, pageNumber: 1, skip: !!projectId,
})
if (isLoading) return <Spinner />
return <ProjectSelect projects={data?.projects ?? []} />`,
        },
        {
          id: 'fs-query-flags-3',
          kind: 'oneword',
          bridge: `What is the fetchStatus of that disabled query?`,
          interviewer: `A query with \`enabled: false\` and no cached data: what is its \`fetchStatus\`?`,
          accepted: [`idle`],
          explanation: `fetchStatus is fetching, paused or idle, and describes whether a request is running. A disabled query that is not fetching is idle, while status stays pending because there is no data. That split is why isPending and isLoading differ.`,
        },
        {
          id: 'fs-query-flags-4',
          kind: 'open',
          bridge: `Where did each flag matter in your code?`,
          interviewer: `Walk me through which flag you use where, and why.`,
          modelAnswer: `\`status\` answers whether I have data: pending, error or success. \`fetchStatus\` answers whether a request is running: fetching, paused or idle. The flags are derived from those two.

In \`ProtectedRoute\` I use \`isLoading\` for the skeleton: that query is always enabled, so it means the first load is in flight. \`CreateTaskForm\` uses \`isLoading\` for the project select because the query can be skipped, and \`isPending\` would hang. In the sidebar, the More button disables itself with \`isFetching\`, since background refetches should also block a double click.

I also use \`placeholderData: keepPreviousData\` on the projects query, so changing the key keeps the old list visible with \`isPlaceholderData\` true. I do not dim the UI with it yet.

One weak spot: the analytics cards use \`isPending\` with \`enabled: !!workspaceId\`, which could hang if the id were ever empty. The route guarantees it today.`,
          keyPoints: [
            `Separates status (data?) from fetchStatus (request running?)`,
            `isLoading for always-enabled or skippable queries; isPending would hang when disabled`,
            `isFetching to block double clicks during background refetches`,
            `keepPreviousData and isPlaceholderData for key changes; names an honest weak spot`,
          ],
        },
      ],
      takeaway: `isPending is "no data", isFetching is "request running", isLoading is both. Disabled queries are pending forever, so use isLoading for spinners.`,
    },

    // ───────────── 12. Invalidation ─────────────
    {
      id: 'fs-invalidation',
      title: 'Keeping the cache consistent after writes',
      level: 'core',
      setup: `Every mutation follows one recipe: call the API, invalidate the affected key prefixes, toast, close or navigate. Keys are hand-typed strings with no central factory, which has produced real holes: analytics not invalidated on task edit, and an optional prop that makes an invalidation a no-op.`,
      steps: [
        {
          id: 'fs-invalidation-1',
          kind: 'open',
          interviewer: `After a write, how do you keep the cache consistent? Show me one example and the gaps you know about.`,
          modelAnswer: `After success I invalidate the key prefixes the write affects. Creating a project invalidates \`["allProjects", workspaceId]\`, which matches every page size and page number because invalidation matches by array prefix. Editing a task invalidates \`["all-tasks", workspaceId]\`, which covers every filter and pagination combination because the filters are part of the key.

I use three tools. \`invalidateQueries\` marks matches stale and refetches the active ones. \`resetQueries\` drops the data and refetches, which I use after creating or joining a workspace so the switcher cannot render the old list. \`queryClient.clear()\` wipes everything on logout, account deletion and revoking my own session.

The gaps: editing a task's status does not invalidate analytics, so the completed counter is stale until it remounts. \`CreateTaskForm\` invalidates the project analytics key with an optional \`projectId\` prop that is undefined from the sidebar, so it matches nothing. And workspace analytics is never invalidated. They self-heal because analytics use \`staleTime: 0\`.`,
          keyPoints: [
            `Prefix matching lets one call cover every page/filter variant`,
            `Three tools: invalidate (refetch active), reset (drop and refetch), clear (all)`,
            `Names three specific, verified gaps`,
            `Explains why the gaps self-heal, and what users would still see`,
          ],
        },
        {
          id: 'fs-invalidation-2',
          kind: 'code-bug',
          bridge: `Look at this one carefully; it is a real shape from my code.`,
          interviewer: `Creating a task from the sidebar dialog never refreshes the project's analytics card. Why?`,
          code: {
            lang: 'tsx',
            caption: `Reduced from CreateTaskForm. projectId is an optional prop.`,
            source: `function CreateTaskForm({ projectId }: { projectId?: string }) {
  const queryClient = useQueryClient()
  const { mutate } = useMutation({ mutationFn: createTaskMutationFn })
  const onSubmit = (payload: CreateTaskPayload) => mutate(payload, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-analytics", projectId] })
      queryClient.invalidateQueries({ queryKey: ["all-tasks", workspaceId] })
    },
  })
}`,
          },
          bugLines: [6],
          explanation: `When the dialog is opened from the sidebar, projectId is undefined, so the key is ["project-analytics", undefined]. Query keys are hashed as JSON, where undefined in an array serialises as null, and no real key matches it, so nothing is invalidated and no error is raised. Invalidate the broader prefix ["project-analytics"], or make sure the id comes from data that is always defined, such as the form payload or the server response.`,
          fixedSource: `onSuccess: () => {
  queryClient.invalidateQueries({ queryKey: ["project-analytics"] })
  queryClient.invalidateQueries({ queryKey: ["all-tasks", workspaceId] })
}`,
        },
        {
          id: 'fs-invalidation-3',
          kind: 'mcq',
          bridge: `Which of the three tools belongs at logout?`,
          interviewer: `On logout, which call correctly prevents the next user on a shared browser from seeing cached data?`,
          options: [
            { text: `invalidateQueries() with no filters`, why: `It marks everything stale and refetches active queries, but the old data is still in the cache and briefly rendered while refetching.` },
            { text: `queryClient.clear()`, why: `Correct. It removes every query and mutation from the cache, so nothing from the previous user can render.` },
            { text: `resetQueries({ queryKey: ["authUser"] })`, why: `That only resets one key. Workspaces, projects and tasks would remain cached.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-invalidation-4',
          kind: 'open',
          bridge: `How do you stop these holes systematically?`,
          interviewer: `String keys at twenty call sites will keep biting. What do you do about it, without a giant refactor?`,
          modelAnswer: `I would write down the dependency graph once. A small \`queries/keys.ts\` factory, like \`keys.tasks.all(ws)\` and \`keys.analytics.project(id)\`, so a typo is a compile error rather than a silent no-op. In v5, \`queryOptions()\` goes further: one object holds key and function, and \`useQuery\`, \`invalidateQueries\`, \`getQueryData\` and \`ensureQueryData\` all use it with correct types.

Then a helper like \`invalidateTaskDependents(ws, projectId)\` called from every task mutation, so the rule "a task write touches the task list, project analytics and workspace analytics" lives in one tested function.

For rollout I start with the new endpoint and migrate others opportunistically. A mechanical rename across twenty files is its own PR with its own risk. And I add one test per mutation asserting which keys it invalidates.`,
          keyPoints: [
            `Central key factory turns typos into compile errors`,
            `queryOptions() shares key and fn across useQuery, invalidate and getQueryData`,
            `One dependency-aware helper per write type, unit tested`,
            `Incremental migration; mechanical rename is a separate PR`,
          ],
          code: {
            lang: 'typescript',
            caption: `Sketch of a key factory plus a dependency helper. Not in the repo.`,
            source: `export const keys = {
  tasks: { all: (ws: string) => ["all-tasks", ws] as const },
  analytics: {
    project: (id: string) => ["project-analytics", id] as const,
    workspace: (ws: string) => ["workspace-analytics", ws] as const,
  },
}

export const invalidateTaskDependents = (qc: QueryClient, ws: string, projectId?: string) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: keys.tasks.all(ws) }),
    qc.invalidateQueries({ queryKey: keys.analytics.workspace(ws) }),
    projectId ? qc.invalidateQueries({ queryKey: keys.analytics.project(projectId) }) : undefined,
  ])`,
          },
        },
      ],
      takeaway: `Invalidate by prefix after every write, reset when stale data must not render, clear on logout. Put the key dependency graph in one tested place instead of at twenty call sites.`,
    },

    // ───────────── 13. Optimistic updates ─────────────
    {
      id: 'fs-optimistic',
      title: 'Why no optimistic updates, and how you would add one',
      level: 'deep',
      setup: `A grep for onMutate, setQueryData and cancelQueries in client/src returns nothing. Every mutation invalidates and waits for the refetch. The interviewer wants to know whether that was a decision or an omission.`,
      steps: [
        {
          id: 'fs-optimistic-1',
          kind: 'open',
          interviewer: `There are no optimistic updates anywhere in the app. Was that deliberate? When would you add one?`,
          modelAnswer: `It is deliberate, and I would defend it for these screens. The forms are modal dialogs that close on success. The task list is server-filtered and paginated, so predicting the new list on the client means reimplementing filter, sort and page logic. And the refetch after invalidation is one quick round trip. Optimistic updates would add \`onMutate\`, snapshot and rollback code for very little perceived gain.

I would add them for high-frequency, low-risk interactions: dragging a task between status columns, or a checkbox toggle, where waiting for a round trip feels sluggish and the prediction is trivial.

The pattern I would use is the one in the TanStack docs: \`onMutate\` cancels in-flight queries for the key, snapshots with \`getQueryData\`, writes the predicted value with \`setQueryData\` and returns the snapshot. \`onError\` restores it. \`onSettled\` invalidates so the server's answer wins.`,
          keyPoints: [
            `Deliberate: dialogs close on success, server-side filter and paging, one fast refetch`,
            `Would add it for drag-and-drop status changes and toggles`,
            `Names the full pattern: cancel, snapshot, set, rollback, settle with invalidate`,
            `Does not apologise: states the cost of complexity vs gain`,
          ],
        },
        {
          id: 'fs-optimistic-2',
          kind: 'code-fill',
          bridge: `Write the first half of that for me.`,
          interviewer: `Complete \`onMutate\` so a refetch cannot overwrite the optimistic value, and so you can roll back.`,
          lang: 'typescript',
          template: `onMutate: async (vars) => {
  await queryClient.___({ queryKey })
  const previous = queryClient.___(queryKey)
  queryClient.setQueryData(queryKey, (old) => applyEdit(old, vars))
  return { previous }
},`,
          blanks: [[`cancelQueries`], [`getQueryData`]],
          explanation: `\`cancelQueries\` stops any in-flight refetch for that key, otherwise its response could land after your optimistic write and overwrite it. \`getQueryData\` takes the snapshot you return as context, which \`onError\` receives and writes back with \`setQueryData\`. \`onSettled\` then calls \`invalidateQueries\` to reconcile with the server.`,
        },
        {
          id: 'fs-optimistic-3',
          kind: 'mcq',
          bridge: `Why do you avoid it specifically on the task table?`,
          interviewer: `The task table has an active filter \`status=TODO\`. A user flips one task to DONE optimistically. What goes wrong with a naive \`setQueryData\`?`,
          options: [
            { text: `Nothing, the row just updates in place`, why: `The row would show DONE inside a list that only contains TODO tasks, which the server would never return.` },
            { text: `The client must replicate server filter semantics, otherwise a row that no longer belongs stays visible until the refetch`, why: `Correct. Filtering, sorting and pagination are server decisions, so a client-side prediction can diverge. That is the main reason to avoid it on the table.` },
            { text: `React Query forbids setQueryData on keys that contain filters`, why: `It does not. setQueryData works on any key, the problem is correctness of the predicted data, not the API.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-optimistic-4',
          kind: 'open',
          bridge: `Is there a lighter way to get the speed without cache surgery?`,
          interviewer: `Cache edits sound heavy. In v5 is there something simpler for a single list or card?`,
          modelAnswer: `Yes. v5's docs describe a simpler approach that uses the variables of the pending mutation. \`useMutation\` returns \`isPending\` and \`variables\`, so the component that shows the list can render the pending item with those variables, perhaps dimmed, while the mutation runs. There is no cache write, so nothing to roll back; when the mutation settles I still invalidate and the real data replaces it.

It works best when only one place needs to show the optimistic state. If several components must see it, I fall back to the cache pattern with \`onMutate\`.

For AstriX I would still not use either on the filtered task table. I would use the variables approach for something like a status drag between columns on a board view, where the card moves immediately and a failed request snaps it back.`,
          keyPoints: [
            `Uses mutation variables and isPending to render the pending item without touching the cache`,
            `No rollback needed; invalidate on settle`,
            `Limit: best when one component shows the optimistic state`,
            `Applies it only where the prediction is trivial`,
          ],
          code: {
            lang: 'tsx',
            caption: `Sketch of the variables-based approach. Names are illustrative.`,
            source: `const { mutate, isPending, variables } = useMutation({
  mutationFn: createTaskMutationFn,
  onSettled: () => queryClient.invalidateQueries({ queryKey: ["all-tasks", workspaceId] }),
})

return (
  <ul>
    {tasks.map((t) => <TaskRow key={t.id} task={t} />)}
    {isPending && <TaskRow task={{ ...variables, id: "pending" }} dimmed />}
  </ul>
)`,
          },
        },
      ],
      takeaway: `No optimistic updates is a decision: server-driven lists make predictions risky. Know the cancel, snapshot, set, rollback, settle pattern and the lighter variables-based option.`,
    },

    // ───────────── 14. Retry policy ─────────────
    {
      id: 'fs-retry',
      title: 'Debug: an unauthorised workspace costs three requests',
      level: 'core',
      setup: `The global default retries only axios "Network Error", at most twice, with \`retryDelay: 0\`. But \`useGetWorkspaceQuery\` sets \`retry: 2\`, which overrides the predicate for that query, so it retries any failure, including a 403 \`ACCESS_UNAUTHORIZED\`. The delay stays 0. (Derived from reading the code.)`,
      steps: [
        {
          id: 'fs-retry-1',
          kind: 'open',
          interviewer: `Backend logs show three identical GET /workspace/:id requests, back to back, every time a non-member opens a workspace URL. What is going on?`,
          modelAnswer: `That is my own retry configuration. The global \`retry\` predicate in QueryProvider only retries when the message is "Network Error" and fewer than two failures so far. But \`useGetWorkspaceQuery\` sets \`retry: 2\` on the query, and per-query options override the global default. So that query retries any failure twice, including a 403 with \`ACCESS_UNAUTHORIZED\`, which is deterministic and will never succeed.

And \`retryDelay: 0\` is global and the per-query \`retry\` does not override it, so all three attempts fire immediately, one initial plus two retries. Only after the last one fails does \`AuthProvider\` see the error code and navigate to \`/unauthorized\`.

The fix is a retry function that skips deterministic errors: \`retry: (n, err) => err.errorCode !== "ACCESS_UNAUTHORIZED" && n < 2\`. I would also give retryDelay a backoff. I read this from the code rather than from a trace, so I would confirm with the network panel first.`,
          keyPoints: [
            `Per-query retry overrides the global predicate`,
            `retryDelay 0 is global, so the three attempts are back-to-back`,
            `A 403 is deterministic; retrying multiplies load for nothing`,
            `Fix as a predicate on errorCode, plus backoff; confirms with network panel [confirm: you saw this in a trace]`,
          ],
        },
        {
          id: 'fs-retry-2',
          kind: 'code-bug',
          bridge: `This is the hook. Which line?`,
          interviewer: `Which line causes the extra requests?`,
          code: {
            lang: 'tsx',
            caption: `client/src/hooks/api/use-get-workspace.tsx, trimmed.`,
            source: `const useGetWorkspaceQuery = (workspaceId: string) =>
  useQuery<WorkspaceByIdResponseType, CustomError>({
    queryKey: ["workspace", workspaceId],
    queryFn: () => getWorkspaceByIdQueryFn(workspaceId),
    staleTime: 0,
    retry: 2,
    enabled: !!workspaceId,
  })`,
          },
          bugLines: [6],
          explanation: `A numeric retry: 2 retries every failure type twice. A 403 for a non-member can never succeed, so these are pure waste, and with the global retryDelay of 0 they hit the API in a burst. Use a function that stops on deterministic errors.`,
          fixedSource: `const useGetWorkspaceQuery = (workspaceId: string) =>
  useQuery<WorkspaceByIdResponseType, CustomError>({
    queryKey: ["workspace", workspaceId],
    queryFn: () => getWorkspaceByIdQueryFn(workspaceId),
    staleTime: 0,
    retry: (failureCount, error) =>
      error.errorCode !== "ACCESS_UNAUTHORIZED" && failureCount < 2,
    enabled: !!workspaceId,
  })`,
        },
        {
          id: 'fs-retry-3',
          kind: 'mcq',
          bridge: `What is the library default, so we know what you overrode?`,
          interviewer: `With no retry options configured at all, what does TanStack Query v5 do for a failing query on the client?`,
          options: [
            { text: `No retries`, why: `That is the default for mutations. Queries retry by default.` },
            { text: `Retries 3 times with exponential backoff, starting at 1 second and capped at 30 seconds`, why: `Correct. The default retryDelay doubles each attempt from 1000 ms and does not exceed 30 seconds. Setting retryDelay: 0 removes that backoff.` },
            { text: `Retries forever until the component unmounts`, why: `Infinite retry exists only if you set retry: true. The default is a finite count.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-retry-4',
          kind: 'open',
          bridge: `So what policy would you actually ship?`,
          interviewer: `Design a sane retry policy for this app in a minute.`,
          modelAnswer: `Retry only what is transient: network errors and 5xx, with exponential backoff and jitter, two or three attempts. Never retry 4xx: 400, 403, 404 and validation failures are deterministic. For 401 the interceptor already did the one meaningful retry.

One detail in my code: a timeout is not "Network Error". Axios gives it a different message and code, so my predicate would not retry it. Whether it should be retried depends on whether the request is a safe read.

Mutations keep their default of no retry, because a retried write can duplicate a side effect. That is also why the interceptor replays only on 401.

On top of retries, I would add one \`QueryCache onError\` that raises a single deduplicated "API is down" toast, instead of six identical toasts from six failed queries.`,
          keyPoints: [
            `Retry transient errors only (network, 5xx) with backoff and jitter`,
            `Never retry deterministic 4xx; 401 is handled by the interceptor`,
            `Notes that an axios timeout is not "Network Error"`,
            `Mutations do not retry by default; avoid duplicate side effects`,
            `One global QueryCache onError for a deduplicated banner`,
          ],
        },
      ],
      takeaway: `A per-query retry overrides the global predicate. Retry only transient failures, with backoff, and never retry a deterministic 403.`,
    },

    // ───────────── 15. QueryClient in render ─────────────
    {
      id: 'fs-queryclient',
      title: 'Debug: the whole cache vanishes after a re-render',
      level: 'warmup',
      setup: `\`context/query-provider.tsx\` calls \`new QueryClient(...)\` in the component body. Today the component renders once at the root with no state or changing props, so it does not bite. The TanStack ESLint rule for stable query clients documents the \`useState\` initialiser as the correct form.`,
      steps: [
        {
          id: 'fs-queryclient-1',
          kind: 'open',
          interviewer: `Someone adds a piece of state to QueryProvider for a feature flag, and afterwards every page flashes spinners and refetches everything on any toggle. What happened, and why did it work before?`,
          modelAnswer: `The QueryClient is constructed inside the component body, so every render of QueryProvider builds a brand new client with an empty cache. Before the change the component had no state and rendered once from \`main.tsx\`, so there was only ever one client and it lived for the page's lifetime. It worked by accident.

Once state was added, each state change re-rendered QueryProvider, created a new client, and QueryClientProvider swapped it in. Every \`useQuery\` below now looks at an empty cache, shows loading and refetches. That is the whole-page spinner storm.

The fix is \`const [queryClient] = useState(() => new QueryClient({...}))\`, or a module-level constant. I would flag it in review and add a test that re-renders the provider and asserts the same client instance. A module-level client has a second benefit: the interceptor could call \`queryClient.clear()\` before redirecting.`,
          keyPoints: [
            `Explains the mechanism: new client per render means empty cache`,
            `Explains why it worked: the component never re-rendered`,
            `Fix: useState initialiser or module-level singleton`,
            `Proposes a regression test asserting the instance is stable`,
          ],
        },
        {
          id: 'fs-queryclient-2',
          kind: 'code-bug',
          bridge: `Spot it in the code.`,
          interviewer: `Which line is the latent bug?`,
          code: {
            lang: 'tsx',
            caption: `Reduced from client/src/context/query-provider.tsx.`,
            source: `export default function QueryProvider({ children }: Props) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, retryDelay: 0 } },
  })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}`,
          },
          bugLines: [2],
          explanation: `Line 2 creates a new QueryClient on every render of the provider. Any re-render discards the cache. Create it once with a useState initialiser, or at module scope.`,
          fixedSource: `export default function QueryProvider({ children }: Props) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retryDelay: 0 } },
      })
  )
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}`,
        },
        {
          id: 'fs-queryclient-3',
          kind: 'code-fill',
          bridge: `Write the fix.`,
          interviewer: `Fill in the hook that guarantees one client for the component's lifetime.`,
          lang: 'tsx',
          template: `const [queryClient] = ___(() => new QueryClient({ defaultOptions }))`,
          blanks: [[`useState`]],
          explanation: `A lazy useState initialiser runs once on mount, and the setter is not used, so the stored client is stable across re-renders. useRef with a manual null check also works, but useState is the form the TanStack docs show.`,
        },
        {
          id: 'fs-queryclient-4',
          kind: 'open',
          bridge: `Module-level or useState? Defend one.`,
          interviewer: `Would you rather use a module-level client or the useState form?`,
          modelAnswer: `For this client-only SPA I would take a module-level singleton, mostly because it lets non-React code use it. On refresh failure the axios interceptor could call \`queryClient.clear()\` before redirecting, and I could do soft redirects without a full reload if I wanted.

The downsides are test isolation, so I need to clear or rebuild it between tests, and SSR, where a module singleton would leak data across requests. Neither matters here beyond tests, and my test helper already builds a fresh client per test.

If the app ever added SSR or tests that mount the provider repeatedly, I would go back to the \`useState\` form. Either is fine as long as it is created once. What I would not do is leave it in the render body.`,
          keyPoints: [
            `Module singleton lets the interceptor use the cache`,
            `Names the downsides: test isolation and SSR leakage`,
            `Says when it would switch back to useState`,
            `Principle: create once, never in the render body`,
          ],
        },
      ],
      takeaway: `Create the QueryClient once. A render-body client works only until the provider re-renders, then it silently wipes the cache.`,
    },

    // ───────────── 16. URL state ─────────────
    {
      id: 'fs-url-state',
      title: 'URL state with nuqs: filters, dialogs and pagination',
      level: 'core',
      setup: `Task filters use \`useQueryStates\` with typed parsers, three dialogs use \`useQueryState(..., parseAsBoolean.withDefault(false))\`, and \`NuqsAdapter\` from \`nuqs/adapters/react\` wraps App. Page number and size are plain \`useState\`.`,
      steps: [
        {
          id: 'fs-url-state-1',
          kind: 'open',
          interviewer: `Why did you put filters and even dialog open-state in the URL?`,
          modelAnswer: `State that should survive a reload, be shareable and work with browser history belongs in the URL. The task filters, status, priority, keyword, project and assignee, are bound with \`useQueryStates\`, so a link carries the filtered view.

Typed parsers help: \`parseAsStringEnum\` parses an invalid value to null instead of a bogus string, so a hand-edited URL cannot inject an arbitrary status into the API call. Because the filter object is part of the React Query key, changing a filter is just a different cache entry, and going back to a previous filter shows cached rows instantly.

The dialog flags, like new-project, make dialogs deep-linkable and survive a refresh. The cost is a mutated URL, and since nuqs defaults to replace history, Back does not close a dialog.

A subtlety: the confirm dialog's payload is in \`useState\`, so reloading on \`?confirm-dialog=true\` opens a dialog with no context. The handlers guard with \`if (!context) return\`.`,
          keyPoints: [
            `URL for shareable, reload-surviving, history-aware state`,
            `Enum parser turns invalid values into null, so hand-edited URLs cannot inject values`,
            `Filters in the query key give per-filter cache entries`,
            `Honest edge: dialog context is not in the URL, so reload opens an empty dialog`,
          ],
        },
        {
          id: 'fs-url-state-2',
          kind: 'mcq',
          bridge: `What happens with a garbage URL?`,
          interviewer: `A user opens \`/tasks?status=banana\`. With \`parseAsStringEnum\` over the task statuses, what does the hook return for \`status\`?`,
          options: [
            { text: `The string "banana", which the API then rejects`, why: `That is what a plain string parser would do. The enum parser validates against the allowed values.` },
            { text: `null, as if the parameter were absent`, why: `Correct. Invalid values fail to parse and come back as null, so the query function skips the filter instead of sending garbage.` },
            { text: `The hook throws and the error boundary shows`, why: `Parsers return null on failure; they do not throw for a user-controlled string.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-url-state-3',
          kind: 'code-fill',
          bridge: `Write the filter hook.`,
          interviewer: `Fill in the parsers so status is validated against an enum and keyword is a free string.`,
          lang: 'typescript',
          template: `useQueryStates({
  status: ___<TaskStatusEnumType>(Object.values(TaskStatusEnum)),
  keyword: ___,
})`,
          blanks: [[`parseAsStringEnum`], [`parseAsString`]],
          explanation: `\`parseAsStringEnum\` takes the list of allowed values and returns null for anything else. \`parseAsString\` is the plain parser. Both live in the nuqs package and serialise to and from the query string.`,
        },
        {
          id: 'fs-url-state-4',
          kind: 'open',
          bridge: `You said page number is not in the URL. That seems inconsistent.`,
          interviewer: `Filters are shareable but pagination isn't, and I notice you do not reset the page on filter change. What bug does that cause, and how do you fix it?`,
          modelAnswer: `Right, it is inconsistent. If I am on page five and then apply a filter that returns two pages, the page number stays at five, so the server returns an empty list until the user clicks back. That is a real bug from reading the code.

The fix is to move page and size into the same \`useQueryStates\`, with \`parseAsInteger.withDefault(1)\`, and have every filter change set the page back to one in the same update, so there is one URL write and one query key change.

Two product choices follow. History: nuqs defaults to replace, so Back does not undo a filter change. For filters I might choose push, so Back undoes it. And the keyword input updates on every keystroke, so I would debounce the URL update; nuqs has a \`limitUrlUpdates\` option with a \`debounce\` helper for that.`,
          keyPoints: [
            `Names the bug: stale page number after a filter shrinks the result set`,
            `Fix: one useQueryStates, reset page in the same setter call`,
            `History mode is a product choice: replace by default, push for Back-to-undo`,
            `Debounce the keyword so typing does not hammer history updates`,
          ],
          code: {
            lang: 'typescript',
            caption: `Sketch: page in the URL and reset together with the filter. Not in the repo.`,
            source: `const [filters, setFilters] = useQueryStates({
  status: parseAsStringEnum<TaskStatusEnumType>(Object.values(TaskStatusEnum)),
  keyword: parseAsString,
  page: parseAsInteger.withDefault(1),
})

const onStatusChange = (status: TaskStatusEnumType | null) =>
  setFilters({ status, page: 1 })`,
          },
        },
      ],
      takeaway: `Put shareable state in the URL with validated parsers; keep related params in one hook so filter changes reset the page in one update.`,
    },

    // ───────────── 17. Permissions ─────────────
    {
      id: 'fs-permissions',
      title: 'Debug: the previous workspace\'s permissions flash after a switch',
      level: 'core',
      setup: `Real history: commit f401f96 changed \`usePermissions\` from \`useEffect\` plus \`useState\` to \`useMemo\`, with the message "so a workspace switch can't transiently show the previous workspace's permissions". Commit 6c162d2 later made the hook derive from the member's role name, because the backend never sent a permissions array.`,
      steps: [
        {
          id: 'fs-permissions-1',
          kind: 'open',
          interviewer: `After switching from workspace A, where I am owner, to workspace B, where I am a member, the Delete button for B appears for a split second. Diagnose it.`,
          modelAnswer: `That is the classic derived-state-in-an-effect bug, and I actually fixed it in this repo. The old hook kept permissions in \`useState\` and filled them in a \`useEffect\` that ran after the new workspace arrived. React renders first and runs effects after, so for at least one render the new workspace was in props but the permissions state was still A's.

The fix was to stop storing permissions. \`usePermissions\` is now a \`useMemo\` over user and workspace: find the user's membership in \`workspace.members\`, read the role name, and look it up in \`RolePermissions\`. It is computed during the same render the new workspace arrives, so no stale frame can exist.

The general rule: if a value can be computed from props and state, compute it during render, do not copy it into state with an effect. I have a unit test that the hook resolves permissions from the current user's membership, not another member's.`,
          keyPoints: [
            `Names the pattern: derived state copied into state by an effect lags one render`,
            `Fix is real, in commit f401f96: useMemo over user and workspace`,
            `Compute-during-render rule of thumb`,
            `Mentions the test that pins the correctness property`,
          ],
        },
        {
          id: 'fs-permissions-2',
          kind: 'code-bug',
          bridge: `Here is the old version.`,
          interviewer: `Which line introduces the stale frame?`,
          code: {
            lang: 'typescript',
            caption: `The pre-fix shape of usePermissions, reconstructed from the commit message.`,
            source: `const usePermissions = (user?: UserType, workspace?: WorkspaceWithMembersType) => {
  const [permissions, setPermissions] = useState<PermissionType[]>([])
  useEffect(() => {
    const member = workspace?.members.find((m) => m.user.id === user?.id)
    setPermissions(member ? RolePermissions[member.role.name] ?? [] : [])
  }, [user, workspace])
  return permissions
}`,
          },
          bugLines: [5],
          explanation: `The state is set inside an effect, which runs after the render that received the new workspace. During that render the hook returns the old permissions. Derive the array with useMemo instead, so it is computed in the same render.`,
          fixedSource: `const usePermissions = (user?: UserType, workspace?: WorkspaceWithMembersType) =>
  useMemo(() => {
    if (!user || !workspace) return []
    const member = workspace.members?.find((m) => m.user.id === user.id)
    return member ? RolePermissions[member.role.name] ?? [] : []
  }, [user, workspace])`,
        },
        {
          id: 'fs-permissions-3',
          kind: 'mcq',
          bridge: `The Settings page has its own timing issue.`,
          interviewer: `\`withPermission\` shows "Loading..." while \`isLoading\` is true, then redirects if permission is missing. A workspace owner hard-reloads \`/workspace/x/settings\` and lands on the dashboard. Why?`,
          options: [
            { text: `isLoading is the auth-user flag, so once the user resolves but the workspace has not, permissions are [] and the effect redirects`, why: `Correct. Permissions need both the user and the workspace members. The HOC should also wait on workspaceLoading before deciding. This is derived from reading, to be reproduced before citing as confirmed.` },
            { text: `The OWNER role does not have MANAGE_WORKSPACE_SETTINGS`, why: `OWNER and ADMIN both have it, which is why the redirect for an owner is a bug rather than expected behaviour.` },
            { text: `React Query refetches the user and loses the session`, why: `Nothing here loses the session. The issue is a decision made before the workspace query finished.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'fs-permissions-4',
          kind: 'open',
          bridge: `And that map is duplicated on the client.`,
          interviewer: `You copied the role-to-permission map from the backend into the client. How do you live with that?`,
          modelAnswer: `The member endpoints return only \`role: { id, name }\`, not permissions, so to hide controls without a request per button I derive them from a client copy of the backend's map. The comment in the file says to keep the two in sync, which is a weak mechanism, and I admit that.

It is safe because the server still re-authorises every request. The worst drift does is make the UI over-promise, a button that the server rejects with a toast, or under-promise, a hidden control.

The better design is for the API to return the caller's effective permissions with the workspace payload, so the client stops computing them. I would choose that over a shared package, because it also supports custom per-workspace roles later without a client release.

Until then I rely on the typed fixtures and the e2e tests that pin the response shapes the client depends on.`,
          keyPoints: [
            `Explains why the copy exists: endpoints return role name only`,
            `Server remains the authority; drift is a UX risk, not a security hole`,
            `Preferred fix: API returns effective permissions`,
            `Mitigation today: typed fixtures and e2e tests`,
          ],
        },
      ],
      takeaway: `Derive, do not store: useMemo over user and workspace removes the stale-permission frame. The client permission map is UX only, and the clean fix is for the API to send effective permissions.`,
    },

    // ───────────── 18. Errors and types ─────────────
    {
      id: 'fs-errors-types',
      title: 'Error normalisation and the unchecked type contract',
      level: 'core',
      setup: `The response interceptor spreads the AxiosError into a plain object and adds \`errorCode\`. \`getErrorMessage(error: unknown)\` extracts the display text. Response types in \`types/api.type.ts\` are hand-written and \`response.data\` is trusted. I checked the installed axios source: \`message\` is explicitly made enumerable and \`isAxiosError\` is an own property, so the spread keeps them.`,
      steps: [
        {
          id: 'fs-errors-types-1',
          kind: 'open',
          interviewer: `How do errors travel from the API to the UI in your app?`,
          modelAnswer: `Three layers. The backend's global error handler returns JSON with a \`message\`, sometimes an \`errors\` array and an \`errorCode\` from an enum. In the axios response interceptor I spread the AxiosError into a plain object and stamp \`errorCode\`, defaulting to UNKNOWN_ERROR. That is the single normalisation point, and it gives me a stable machine code for control flow. The one place I branch on it is AuthProvider: ACCESS_UNAUTHORIZED navigates to the unauthorized page.

For display, \`getErrorMessage\` takes \`unknown\` and narrows: axios error first, preferring \`response.data.message\`, then \`error.message\`; then a plain Error; then a fallback. That surfaces the backend's actionable reason instead of "Request failed with status code 409".

Render errors are separate: class error boundaries at the root and keyed inside layouts. Inconsistencies I would clean up: older forms use \`error.message\` directly, and validation \`errors\` are not mapped onto form fields.`,
          keyPoints: [
            `Single normalisation point in the response interceptor; errorCode for control flow, message for display`,
            `getErrorMessage takes unknown and narrows, with a fallback`,
            `Render errors handled by separate error boundaries`,
            `Names two inconsistencies honestly`,
          ],
        },
        {
          id: 'fs-errors-types-2',
          kind: 'code-bug',
          bridge: `A teammate wrote a helper for a logger.`,
          interviewer: `Errors rejected by your interceptor produce "Something went wrong" in the logger even when the API returned a clear message. Why?`,
          code: {
            lang: 'typescript',
            caption: `Helper written against the interceptor's rejected values.`,
            source: `export const toMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (typeof error === "object" && error !== null && "response" in error) {
    return (error as { response?: { data?: { message?: string } } }).response?.data?.message ?? "Request failed"
  }
  return "Something went wrong"
}`,
          },
          bugLines: [2],
          explanation: `The interceptor rejects {...error, errorCode}, a plain object copied from the AxiosError. It is not an instance of Error and has lost prototype members like toJSON. Checking instanceof Error first sends those errors past the useful branch. getErrorMessage in the repo checks isAxiosError first, which only needs the own isAxiosError property, and then falls back to instanceof Error.`,
          fixedSource: `export const toMessage = (error: unknown): string => {
  if (isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message || "Request failed"
  }
  if (error instanceof Error) return error.message
  return "Something went wrong"
}`,
        },
        {
          id: 'fs-errors-types-3',
          kind: 'mcq',
          bridge: `What should callers branch on?`,
          interviewer: `Which of these is the right thing to branch control flow on when an API call fails?`,
          options: [
            { text: `The text of error.message`, why: `Message text is for people and changes with wording or locale. Branching on it is brittle.` },
            { text: `The stable machine code, errorCode, or the HTTP status`, why: `Correct. Branch on stable codes, display human messages.` },
            { text: `Whether error is an instance of Error`, why: `That says nothing about what went wrong, and the interceptor's rejected objects are not Error instances anyway.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-errors-types-4',
          kind: 'open',
          bridge: `And the types are not checked at runtime?`,
          interviewer: `\`return response.data\` under \`Promise<LoginResponseType>\`. What does the compiler actually guarantee there, and what would you do about drift?`,
          modelAnswer: `Nothing at runtime. Axios gives me \`any\` for \`response.data\`, so the return type is an assertion. If the backend changes shape, the compiler cannot know, and the failure shows up as a wrong render or an \`undefined\`.

I have already paid for this once: the backend moved to Postgres and the client still read the old shapes, which is the redirect bug I fixed in 6c162d2. What protects me now is typed fixtures, so a type change breaks the mocks at compile time, plus e2e tests that pin the response shapes.

For stronger guarantees I would pick one of: share the backend's response schemas, as zod inferred types, in a workspace package; generate types from the OpenAPI config the backend already has; or parse at the boundary in \`lib/api.ts\` with zod and fail loudly in development. I would share response DTO schemas, not Drizzle table types, so the client does not couple to persistence.`,
          keyPoints: [
            `response.data is any: return types are assertions, not validation`,
            `Cites the real incident (Mongo-era shapes after the Postgres move)`,
            `Current protection: typed fixtures plus e2e response-shape tests`,
            `Options: shared zod DTOs, OpenAPI codegen, boundary parse; share DTOs not DB row types`,
          ],
          code: {
            lang: 'typescript',
            caption: `Sketch of boundary validation in lib/api.ts, enabled in development only. Not in the repo.`,
            source: `const LoginResponse = z.object({
  access_token: z.string(),
  user: z.object({ id: z.string(), currentWorkspaceId: z.string().nullable() }),
})

export const loginMutationFn = async (data: loginType) => {
  const res = await API.post("/auth/login", data)
  return import.meta.env.DEV ? LoginResponse.parse(res.data) : (res.data as z.infer<typeof LoginResponse>)
}`,
          },
        },
      ],
      takeaway: `Normalise errors once, branch on stable codes, display backend messages, and be upfront that response types are assertions unless you validate at the boundary.`,
    },

    // ───────────── 19. returnUrl and open redirects ─────────────
    {
      id: 'fs-return-url',
      title: 'Preventing open redirects with returnUrl',
      level: 'core',
      setup: `\`getSafeReturnUrl\` in \`lib/helper.ts\` decodes the value, requires it to match \`/^\\/(?!\\/)/\` and rejects a leading \`/\\\`. Sign-in uses it; the commit that added same-origin validation (f401f96) says the previous code was an open redirect.`,
      steps: [
        {
          id: 'fs-return-url-1',
          kind: 'open',
          interviewer: `Your sign-in page honours a returnUrl query parameter. Why is that dangerous, and how do you make it safe?`,
          modelAnswer: `A returnUrl is attacker-controlled. Someone can send a victim to \`/sign-in?returnUrl=https://evil.com\`. The page looks legitimate, the user logs in, and a naive \`navigate(returnUrl)\` sends them to a lookalike site that asks them to sign in again. That is an open redirect, and it was a real bug in this repo until commit f401f96.

\`getSafeReturnUrl\` decodes the value in a try/catch for malformed escapes, then requires it to match a single leading slash that is not followed by another slash. It also rejects a leading backslash, because some browsers normalise \`/\\evil.com\` to \`//evil.com\`, a protocol-relative URL. Anything else returns null and the user lands on their workspace home.

It is an allow-list by shape, not a block-list, so \`javascript:\` and absolute URLs fail the same test. The producer side matters too: the invite page encodes the code into the path, then encodes the whole path again as the returnUrl value.`,
          keyPoints: [
            `Explains the attack: phishing via a trusted login page`,
            `Single leading slash, not followed by slash; backslash variant rejected`,
            `Allow-list by shape rather than block-list`,
            `Real history: the bug existed before commit f401f96`,
          ],
          code: {
            lang: 'typescript',
            caption: `client/src/lib/helper.ts, verified against the repo.`,
            source: `const SAFE_RELATIVE_PATH = /^\\/(?!\\/)/

export const getSafeReturnUrl = (returnUrl: string | null): string | null => {
  if (!returnUrl) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(returnUrl)
  } catch {
    return null
  }
  if (!SAFE_RELATIVE_PATH.test(decoded) || decoded.startsWith("/\\\\")) return null
  return decoded
}`,
          },
        },
        {
          id: 'fs-return-url-2',
          kind: 'oneword',
          bridge: `Name the vulnerability class for me.`,
          interviewer: `What is the one-or-two-word name for letting an attacker choose where your app sends the user after login?`,
          accepted: [`open redirect`, `openredirect`, `unvalidated redirect`],
          explanation: `An open redirect: the application redirects to a URL taken from user input without validating it. It is listed under unvalidated redirects and forwards in OWASP guidance, and it is a phishing enabler because the first URL the victim sees is yours.`,
        },
        {
          id: 'fs-return-url-3',
          kind: 'mcq',
          bridge: `Try a bypass.`,
          interviewer: `What does \`getSafeReturnUrl("%2F%2Fevil.com")\` return?`,
          options: [
            { text: `"//evil.com", since it starts with an encoded slash`, why: `The function decodes first and then tests, so the decoded value is what is checked, and it fails the test.` },
            { text: `null, because it decodes to //evil.com, which fails the single-leading-slash test`, why: `Correct. The decode-then-test order closes the encoded bypass. A value encoded twice decodes to %2F%2F..., which does not start with a slash, so it is rejected too.` },
            { text: `"/evil.com", because it normalises the double slash`, why: `The function does not rewrite input. It either returns the decoded string unchanged or null.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-return-url-4',
          kind: 'open',
          bridge: `You mentioned the feature is under-used.`,
          interviewer: `A logged-out user opens a deep link, signs in and lands on the dashboard, not the page they wanted. Why, and what is the fix?`,
          modelAnswer: `Because ProtectedRoute redirects to a bare \`/sign-in\`, so there is no returnUrl to carry. Sign-in already supports it and validates it, so the missing half is producing it. Also, Sign-up never reads returnUrl, so an invitee who creates an account loses the invite context.

The fix is small. In the guard, build the destination from the router's \`useLocation\`, pathname plus search only, never a full URL, and pass it through \`encodeURIComponent\` into the sign-in link. Sign-in already runs it back through \`getSafeReturnUrl\`, so the safety check stays in one place. Then do the same in Sign-up so it forwards the parameter to sign-in.

I would write the guard test first: unauthenticated visit to \`/workspace/abc/tasks\` renders a redirect to sign-in with the encoded returnUrl.`,
          keyPoints: [
            `Guard drops intent: redirect lacks returnUrl; Sign-up also ignores it`,
            `Build from pathname plus search only, encode it`,
            `Validation stays centralised in getSafeReturnUrl`,
            `Test-first: guard redirects with the encoded value`,
          ],
          code: {
            lang: 'tsx',
            caption: `Sketch of ProtectedRoute carrying the destination. Not in the repo.`,
            source: `const ProtectedRoute = () => {
  const { data, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <DashboardSkeleton />
  if (data?.user) return <Outlet />
  const returnUrl = encodeURIComponent(location.pathname + location.search)
  return <Navigate to={"/sign-in?returnUrl=" + returnUrl} replace />
}`,
          },
        },
      ],
      takeaway: `Treat returnUrl as hostile: decode once, allow only a single leading slash, reject backslash forms. Then actually carry the destination from the guard and sign-up.`,
    },

    // ───────────── 20. Logout ─────────────
    {
      id: 'fs-logout',
      title: 'Logout: clearing every layer, and what leaks',
      level: 'core',
      setup: `\`logout-dialog.tsx\` runs \`POST /auth/logout\`, then clears the query cache, the Zustand auth state and navigates to sign-in. \`onError\` does the same local clearing, so a failed request still "logs out" locally.`,
      steps: [
        {
          id: 'fs-logout-1',
          kind: 'open',
          interviewer: `Walk me through logout and make sure nothing leaks.`,
          modelAnswer: `Logout has to clear three places: the server session, the in-memory token, and the cache of API data. \`LogoutDialog\` runs the logout mutation, which invalidates the session by its refresh cookie and clears the cookie. In \`onSuccess\` it calls \`queryClient.clear()\`, \`clearAuth()\`, shows a toast and navigates to sign-in with replace.

\`queryClient.clear()\` is the part people forget. Without it, a second user on a shared browser could briefly see the first user's workspaces from cache before the refetch.

The same triple runs when I revoke my own session from the sessions list, detected by comparing the session id decoded from my access token with the row, and after account deletion. After a password reset only \`clearAuth()\` runs, since the user arrived through an email link while logged out.

The callbacks are on \`useMutation\` itself, not on \`mutate()\`, so they still run after the dialog unmounts. Per-call callbacks do not fire if the component unmounts first.`,
          keyPoints: [
            `Three layers: server session, in-memory token, query cache`,
            `queryClient.clear() prevents cross-user cache leak on shared browsers`,
            `Same recipe for own-session revoke and account delete; reset-password only needs clearAuth`,
            `Callbacks on useMutation survive unmount; per-call mutate callbacks do not`,
          ],
        },
        {
          id: 'fs-logout-2',
          kind: 'code-bug',
          bridge: `A new teammate rewrote it.`,
          interviewer: `Users report that after logout and login as someone else, the first page briefly shows the previous account's data. Which line?`,
          code: {
            lang: 'tsx',
            caption: `Logout dialog, simplified.`,
            source: `const { mutate } = useMutation({
  mutationFn: logoutMutationFn,
  onSuccess: () => {
    clearAuth()
    toast({ title: "Logged out" })
    navigate("/sign-in", { replace: true })
  },
})`,
          },
          bugLines: [4],
          explanation: `Only the in-memory token is cleared. The TanStack Query cache still holds the previous user's workspaces, projects and tasks, and with a staleTime of 0 or Infinity those entries render instantly for the next user until refetched, or forever for Infinity keys. Add queryClient.clear() next to clearAuth().`,
          fixedSource: `onSuccess: () => {
  queryClient.clear()
  clearAuth()
  toast({ title: "Logged out" })
  navigate("/sign-in", { replace: true })
},`,
        },
        {
          id: 'fs-logout-3',
          kind: 'open',
          bridge: `Now the case where the logout request itself fails.`,
          interviewer: `Your onError still clears local state and shows "Logged out". What does the user actually have after a network failure on logout?`,
          modelAnswer: `A lie, and it is a gap I would flag first. If the POST fails, the server session stays alive and, more to the point, the httpOnly refresh cookie stays in the browser. Only the server's response can clear that cookie. So the next navigation to a protected page runs the cold-boot path: a 401, a silent refresh with the cookie, and the user is back in. They believe they logged out.

I chose local clearing because a stuck logout button feels worse, and the server session expires on its own after seven days. But on a shared computer the trade-off is wrong.

I would surface the failure and offer a retry, and only clear locally once the server confirms. Or, if the request cannot be made, tell the user they are only logged out of this page and that the session remains active. Either is more honest than "Logged out".

This one I read from the code, not from a repro.`,
          keyPoints: [
            `Failed logout leaves the httpOnly refresh cookie intact, so the session silently returns`,
            `Honest about the trade-off the original code chose`,
            `Better: surface failure with retry, or tell the user the truth`,
            `Flagged as derived from reading [confirm: whether you tested a failed logout]`,
          ],
        },
        {
          id: 'fs-logout-4',
          kind: 'mcq',
          bridge: `And other tabs?`,
          interviewer: `You log out in tab 1. What state is tab 2 in, and how would you fix it?`,
          options: [
            { text: `Tab 2 is logged out immediately because the cookie is shared`, why: `Tab 2 keeps its in-memory access token and its query cache. Nothing notifies it until a request 401s.` },
            { text: `Tab 2 keeps its token and cache until its next 401, and a BroadcastChannel logout message would sync it`, why: `Correct. Each tab has its own JS memory. Broadcasting a logout event lets other tabs clear their store and cache and redirect.` },
            { text: `Tab 2 crashes with an error boundary`, why: `It keeps working with its current token until that token expires, then the refresh fails and it redirects.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Clear server session, token and cache, in all paths. Admit that a failed logout call leaves the refresh cookie alive, and that other tabs need a broadcast to follow.`,
    },

    // ───────────── 21. Debug: key casing ─────────────
    {
      id: 'fs-debug-keycase',
      title: 'Debug: the sidebar never shows a newly created project',
      level: 'core',
      setup: `Real bug, fixed in commit f401f96: "Project create/edit/delete never refreshed the sidebar project list due to a query-key casing typo ('allprojects' vs 'allProjects') at three call sites." The cause is hand-typed string keys with no factory.`,
      steps: [
        {
          id: 'fs-debug-keycase-1',
          kind: 'open',
          interviewer: `Users create a project, get a success toast, and the sidebar list does not change until they reload. The API call clearly worked. Debug it.`,
          modelAnswer: `The write succeeded and the toast fires, so the problem is on the read side: the sidebar list is cached and nothing told it to refetch. With \`staleTime: Infinity\` on that query, the only thing that can refresh it is an explicit invalidation.

So I check the mutation's \`onSuccess\`. I compare the key it invalidates with the key the sidebar query uses. If they differ by even one character, \`invalidateQueries\` matches nothing, raises no error, and does nothing. That is exactly what happened: the query key was \`["allProjects", workspaceId, ...]\` but three call sites invalidated \`["allprojects", workspaceId]\`. Keys are case-sensitive.

I confirm in React Query devtools: the invalidation happens, but the entry stays fresh and never goes to fetching. The fix is to correct the three keys, and the lasting fix is a key factory so a typo becomes a compile error.`,
          keyPoints: [
            `Isolates read side vs write side from the evidence (toast fired, API worked)`,
            `Links the symptom to staleTime Infinity: only invalidation can refresh`,
            `Mechanism: invalidate matches by key prefix; a typo matches nothing silently`,
            `Verifies with devtools; proposes the factory as the root-cause fix`,
          ],
        },
        {
          id: 'fs-debug-keycase-2',
          kind: 'code-bug',
          bridge: `Here is the mutation.`,
          interviewer: `Which line is the bug?`,
          code: {
            lang: 'tsx',
            caption: `Project creation, reduced. The list query key is ["allProjects", workspaceId, pageNumber, pageSize].`,
            source: `mutate(payload, {
  onSuccess: (data) => {
    queryClient.invalidateQueries({ queryKey: ["allprojects", workspaceId] })
    toast({ title: "Success", description: "Project created" })
    navigate("/workspace/" + workspaceId + "/project/" + data.project.id)
  },
})`,
          },
          bugLines: [3],
          explanation: `"allprojects" and "allProjects" are different keys. Matching is by exact element equality over the prefix, so nothing matches, nothing is marked stale and the Infinity-fresh sidebar entry is not refetched. Use the exact key, ideally from a shared factory.`,
          fixedSource: `mutate(payload, {
  onSuccess: (data) => {
    queryClient.invalidateQueries({ queryKey: ["allProjects", workspaceId] })
    toast({ title: "Success", description: "Project created" })
    navigate("/workspace/" + workspaceId + "/project/" + data.project.id)
  },
})`,
        },
        {
          id: 'fs-debug-keycase-3',
          kind: 'oneword',
          bridge: `What is the pattern that makes this class of bug impossible?`,
          interviewer: `What do we call a small module that exports functions returning your query keys, so call sites never type the strings?`,
          accepted: [`key factory`, `query key factory`, `keys factory`, `factory`],
          explanation: `A query key factory (or queryOptions objects in v5) is the single place that spells each key. Components and mutations both import from it, so a typo becomes a compile error instead of a silent invalidation no-op.`,
        },
        {
          id: 'fs-debug-keycase-4',
          kind: 'open',
          bridge: `How do you stop it coming back?`,
          interviewer: `What test or guardrail would have caught this before it shipped?`,
          modelAnswer: `A test per mutation that asserts which keys it invalidates. I render the form with a real QueryClient, seed the list query with data, submit through a mocked API, and assert the list query's \`isInvalidated\` state or that its fetch function is called again. That fails for a mistyped key because the query never goes stale.

The structural guardrail is the key factory, so tests and code import the same constant. The commit that fixed this also added tests for the auth-gating routes and the interceptor, because the audit found bugs in exactly the paths with no coverage.

I would also keep React Query devtools on in development, since an invalidation that does not turn a query to fetching is visible there at once.

I am describing the plan; I would only claim the test exists once it is in the repo [confirm: whether a keys test exists today].`,
          keyPoints: [
            `Test asserts the observable effect: the seeded list refetches or becomes invalidated`,
            `Key factory so code and tests share the constant`,
            `Devtools as a dev-time tripwire`,
            `Does not claim the test exists unless confirmed`,
          ],
        },
      ],
      takeaway: `Silent invalidation no-ops are a typo problem. Diagnose from read versus write side, then fix with a key factory and a per-mutation invalidation test.`,
    },

    // ───────────── 22. Debug: contract drift ─────────────
    {
      id: 'fs-debug-contract',
      title: 'Debug: login redirects to /workspace/undefined',
      level: 'core',
      setup: `Real history. Commit f401f96 fixed a post-login redirect to \`/workspace/[object Object]\` ("currentWorkspace is an object, not a string"). Commit 6c162d2 later found that after the backend moved to Drizzle and Postgres the client still read Mongo-era shapes, so login redirected to \`/workspace/undefined\`, member removal sent the wrong id, and permissions were read from a \`role.permissions\` array the backend never sends. "The tests mocked the old shapes, so they kept passing."`,
      steps: [
        {
          id: 'fs-debug-contract-1',
          kind: 'open',
          interviewer: `After the database migration, sign-in succeeds but sends users to /workspace/undefined, even though your unit tests are green. Walk me through the diagnosis.`,
          modelAnswer: `Sign-in succeeded, so the API works; the bad value is in the client's navigation. The redirect is built from a field on the login response. I open the network tab and read the actual JSON: the user object now has \`currentWorkspaceId\`, a string or null, and the client code is reading a Mongo-era field that no longer exists, so it reads \`undefined\`.

Why the tests stayed green: they mocked the old response shape, so they exercised the stale assumption and passed. The mocks were as wrong as the code.

The fix I made was to rewrite the types to the real responses, use \`currentWorkspaceId\`, and add a \`getWorkspaceHomePath\` helper that falls back to home when it is null. Then I added typed fixtures so a contract change fails at compile time, and e2e tests that pin the response shapes the client depends on.

Earlier, the same kind of bug showed as \`[object Object]\` in the URL, which tells you the same thing: a field was the wrong type.`,
          keyPoints: [
            `Compares the real JSON in the network tab with what the code reads`,
            `Explains why green tests were meaningless: mocks encoded the old shape`,
            `Fix has three parts: real types, null-safe helper, typed fixtures`,
            `Adds e2e tests pinning response shapes`,
          ],
        },
        {
          id: 'fs-debug-contract-2',
          kind: 'code-bug',
          bridge: `Here is the old sign-in success handler.`,
          interviewer: `Which line produces /workspace/undefined?`,
          code: {
            lang: 'tsx',
            caption: `Reconstructed shape of the pre-fix handler.`,
            source: `onSuccess: (data) => {
  setAuth(data.access_token, data.user)
  toast({ title: "Success", description: "Logged in successfully" })
  navigate("/workspace/" + data.user.currentWorkspace)
},`,
          },
          bugLines: [4],
          explanation: `The backend no longer sends currentWorkspace. It sends currentWorkspaceId, a string or null. Reading the missing field gives undefined, and string concatenation produces /workspace/undefined. Use the typed field through the null-safe helper getWorkspaceHomePath(data.user.currentWorkspaceId).`,
          fixedSource: `onSuccess: (data) => {
  setAuth(data.access_token, data.user)
  toast({ title: "Success", description: "Logged in successfully" })
  navigate(getWorkspaceHomePath(data.user.currentWorkspaceId))
},`,
        },
        {
          id: 'fs-debug-contract-3',
          kind: 'mcq',
          bridge: `Why did TypeScript not stop this?`,
          interviewer: `The code was strictly typed, yet this shipped. What is the most accurate explanation?`,
          options: [
            { text: `TypeScript strict mode was off`, why: `Strict mode was on. The issue is not strictness, it is what the types describe.` },
            { text: `The types were hand-written assumptions about the response, and response.data is any at the axios boundary, so nothing checks them against reality`, why: `Correct. Types are erased at runtime and the compiler trusts the return annotation. Stale types plus stale mocks agree with each other and disagree with the server.` },
            { text: `React Query strips unknown fields from responses`, why: `React Query returns what the queryFn returns. It does no shape validation.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-debug-contract-4',
          kind: 'open',
          bridge: `Pick the structural fix.`,
          interviewer: `How do you make contract drift between this SPA and the API fail loudly, rather than after a user reports it?`,
          modelAnswer: `I would layer it. Cheapest first: typed fixtures, which the repo has, so a type change breaks mocks at compile time. Next, response-shape e2e tests on the backend that pin exactly what the client depends on, which also exist now.

For the real fix I would share the response schemas. Define each response DTO as a zod schema in a workspace package, infer the types from it, and use the same schema to parse in \`lib/api.ts\` in development builds so drift throws immediately. Production can skip parsing to save CPU. The backend already has OpenAPI config, so generating types from it is the alternative.

One caution: share response DTOs, not the Drizzle table types, otherwise the client couples to persistence details that change for reasons unrelated to the API.

Today the process is the safety net, not tooling, and I say that openly.`,
          keyPoints: [
            `Layered defence: fixtures, e2e response pins, then shared schemas or codegen`,
            `Parse at the boundary in development to fail loudly`,
            `Share response DTOs, not DB row types`,
            `Honest that current protection is process, not tooling`,
          ],
        },
      ],
      takeaway: `Green tests with mocks of the old shape prove nothing. Compare real JSON with what the code reads, then add typed fixtures, response-shape e2e tests and, ideally, shared schemas.`,
    },

    // ───────────── 23. Debug: forgot-password ─────────────
    {
      id: 'fs-debug-forgot',
      title: 'Debug: anonymous visitors bounced off /forgot-password',
      level: 'deep',
      setup: `Derived from reading the code, not reproduced in a browser. \`AuthRoute\` wraps \`/forgot-password\` and \`/reset-password\` and calls \`useAuth()\`. For an anonymous visitor that means \`GET /user/current\` 401, then \`POST /auth/refresh\` 401. The refresh \`catch\` only skips its hard redirect when the path includes \`/sign-in\` or \`/sign-up\`.`,
      steps: [
        {
          id: 'fs-debug-forgot-1',
          kind: 'open',
          interviewer: `Support says people click "Forgot password" and immediately end up back on the sign-in page, so they cannot reset. Reproduce it on paper from the code.`,
          modelAnswer: `Reading the code, I think this is a defect. \`/forgot-password\` is under \`AuthRoute\`, which calls \`useAuth\`. For a logged-out visitor that fires \`GET /user/current\`, which 401s, which makes the interceptor try \`POST /auth/refresh\`, which also 401s because there is no cookie.

The refresh \`catch\` clears auth and then checks \`window.location.pathname\`. It only skips the redirect if the path includes \`/sign-in\` or \`/sign-up\`. \`/forgot-password\` includes neither, so it sets \`window.location.href\` to sign-in. The visitor gets bounced, and a user following a reset link from their email could be too.

The same applies to invite links, since \`InviteUser\` also calls \`useAuth\` and \`/invite/...\` is not excluded.

I have not reproduced this in a browser, so I would confirm it first. Then I would fix it, not by adding more path strings, but by taking route knowledge out of the interceptor.`,
          keyPoints: [
            `Traces the chain: useAuth, 401 on current user, refresh 401, catch branch`,
            `Identifies the substring check as the cause, and that it misses other public routes`,
            `Says plainly it is derived from reading, to be reproduced [confirm: whether you verified it in a browser]`,
            `Proposes removing route knowledge from the interceptor`,
          ],
        },
        {
          id: 'fs-debug-forgot-2',
          kind: 'code-bug',
          bridge: `This is the condition.`,
          interviewer: `Which line decides who gets bounced?`,
          code: {
            lang: 'typescript',
            caption: `Refresh failure path of the response interceptor, reduced.`,
            source: `} catch (refreshError) {
  processQueue(refreshError, null)
  useStoreBase.getState().clearAuth()
  const currentPath = window.location.pathname
  if (!currentPath.includes("/sign-in") && !currentPath.includes("/sign-up")) window.location.href = "/sign-in"
  return Promise.reject(refreshError)
} finally {
  isRefreshing = false
}`,
          },
          bugLines: [5],
          explanation: `The allow-list of paths that must not be redirected contains only two substrings. Other logged-out pages, forgot-password, reset-password and invite links, are not excluded, so an anonymous visit to them ends in a hard redirect. Also, substring matching via includes is loose: any path containing those substrings matches.`,
          fixedSource: `} catch (refreshError) {
  processQueue(refreshError, null)
  useStoreBase.getState().clearAuth()
  if (!isPublicPath(window.location.pathname)) window.location.href = "/sign-in"
  return Promise.reject(refreshError)
} finally {
  isRefreshing = false
}`,
        },
        {
          id: 'fs-debug-forgot-3',
          kind: 'code-fill',
          bridge: `The repo already has a helper for auth paths.`,
          interviewer: `Use it so all four auth routes are excluded from the hard redirect.`,
          lang: 'typescript',
          template: `if (!___(window.location.pathname)) {
  window.location.href = "/sign-in"
}`,
          blanks: [[`isAuthRoute`]],
          explanation: `\`isAuthRoute\` in routePaths.ts checks the pathname against all AUTH_ROUTES values: sign-in, sign-up, forgot-password and reset-password. It uses exact matching rather than substring matching. It would still not cover invite links, so a complete fix also considers the base public routes, or removes the redirect.`,
        },
        {
          id: 'fs-debug-forgot-4',
          kind: 'open',
          bridge: `You said remove the redirect altogether. Defend that.`,
          interviewer: `Is it right for an HTTP interceptor to navigate the whole page? What would you do instead?`,
          modelAnswer: `No, it is a cross-cutting concern leaking route knowledge into the transport layer, which is how this bug exists. The guards already redirect: when \`useAuth\` ends with no user, ProtectedRoute renders a Navigate to sign-in.

So the interceptor should do only what it owns: try one refresh, clear the token if the session is truly dead, and reject. The router decides what that means for the current page, and public pages simply render.

The trade-off is that the hard navigation currently does something useful, it throws away the whole in-memory query cache. I can keep that by calling \`queryClient.clear()\` from a module-level client, which is another reason to move the client out of the component body.

I would add the test the existing file lacks: stub \`window.location\` and assert the behaviour on public paths. The current interceptor tests do not cover the redirect branch.`,
          keyPoints: [
            `Interceptor should own transport concerns, not routes`,
            `Guards already handle the unauthenticated render`,
            `Preserve cache-clearing by clearing a module-level QueryClient`,
            `Adds the missing test with window.location stubbed`,
          ],
        },
      ],
      takeaway: `Global side effects in an interceptor need to know about routes, and they forget some. Prefer rejecting and letting guards render, and be clear when a diagnosis is from reading, not a repro.`,
    },

    // ───────────── 24. Weakest part and scale ─────────────
    {
      id: 'fs-weakest-scale',
      title: 'Weakest spot, 100x scale and adding realtime',
      level: 'deep',
      setup: `Curveball territory. The strongest answers name weaknesses first, rank them, and say what they would fix in a week. Never claim production traffic or scale AstriX has not had; these are reasoning exercises about the code.`,
      steps: [
        {
          id: 'fs-weakest-scale-1',
          kind: 'open',
          interviewer: `What is the weakest part of your frontend data layer?`,
          modelAnswer: `Three candidates, and I rank the refresh design first. One, the multi-tab refresh race that server-side reuse detection turns into a forced logout, plus the fact that any refresh failure, even a 503, signs the user out. Two, cache consistency: invalidation is hand-written with string keys, which produced real holes, analytics not invalidated on task edit, an undefined project id making an invalidation a no-op, and \`staleTime: Infinity\` on shared data other users can change. Three, the contract: hand-written types with no runtime validation and a client copy of server permissions.

There is also dead code, the unused store fields, and UX defects around guards and returnUrl. None are exotic. They are the normal debt of a project that grew quickly and was then hardened.

What I am comfortable defending: token storage is deliberate and documented in the code, the interceptor is unit tested, state is categorised sensibly, and permissions are derived rather than stored.

If I had a week: a key factory with dependency helpers, Web Locks for refresh, classified refresh failures, a trimmed store, and returnUrl through the guard.`,
          keyPoints: [
            `Ranks weaknesses: refresh design, cache consistency, contract`,
            `Backs each with a concrete example from the code`,
            `Names what is solid so it is balanced, not self-flagellating`,
            `Gives a one-week plan in priority order`,
            `Claims no users or traffic [confirm: whether AstriX has any real users; claim none if not]`,
          ],
        },
        {
          id: 'fs-weakest-scale-2',
          kind: 'open',
          bridge: `Say traffic grew a hundredfold. What breaks on the client side first?`,
          interviewer: `Reason about 100x users. What breaks first, and what is the single cheapest improvement?`,
          modelAnswer: `I want to be clear this is reasoning from the code, not measured traffic. First, request volume. Most queries use \`staleTime: 0\`, so every mount refetches: the dashboard mounts analytics, recent tasks, recent projects, members and the workspace, plus the sidebar queries. And \`authenticate\` hits Postgres and Redis on every request, so client volume multiplies server cost.

Second, synchronised refreshes. Access tokens last fifteen minutes and many clients log in around the same time, so refreshes cluster. The refresh endpoint is rate limited, and my interceptor treats any refresh failure, including a 429, as sign-out.

Third, data size: the More button re-downloads the first N rows each click, and the members list is not paginated.

The cheapest win is raising \`staleTime\` to thirty to sixty seconds on read-heavy, slow-changing keys. It is a config change. I would measure with devtools refetch counts, the network panel, and server per-endpoint request rates before and after.`,
          keyPoints: [
            `Labels it as reasoning, not measured traffic`,
            `Request volume from staleTime 0 times a per-request DB and Redis lookup`,
            `Refresh storm plus 429 treated as logout`,
            `Cheapest change: staleTime on read-heavy keys; names how to measure`,
          ],
        },
        {
          id: 'fs-weakest-scale-3',
          kind: 'mcq',
          bridge: `Pick the single highest-leverage change.`,
          interviewer: `Of these, which one change removes the most client-originated API load for the least effort?`,
          options: [
            { text: `Rewrite routing as a data router with loaders`, why: `It changes when fetching starts, not how often. It helps waterfalls, not request volume, and it is a large change.` },
            { text: `Raise staleTime on read-heavy, slowly changing queries`, why: `Correct. Mounts and navigations stop refetching data that is still fresh, and it is a one-line option per query.` },
            { text: `Move the access token to localStorage`, why: `It would save a refresh per reload but make theft easier, and it does not touch normal read traffic.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'fs-weakest-scale-4',
          kind: 'open',
          bridge: `A product manager asks for live updates when a teammate creates a task.`,
          interviewer: `How would you add realtime to this architecture without rewriting components?`,
          modelAnswer: `React Query makes it natural: the transport just tells the cache what is stale. After the user is authenticated and the workspace is known, I open one WebSocket or SSE connection and, on an event, call \`invalidateQueries\` for the affected prefix, like \`["all-tasks", workspaceId]\`. Components do not change, because they already subscribe to the cache.

Details that need care. The browser WebSocket API cannot set an Authorization header, so I would obtain a short-lived ticket over the authenticated REST API. On reconnect I invalidate everything relevant, since events may have been missed. I coalesce bursts for the same prefix over a few hundred milliseconds so a bulk import does not trigger a refetch per event. And on token expiry the socket closes with an auth error, the interceptor refreshes, and the client reconnects with a new ticket.

I invalidate rather than patch for lists, because the server owns filter and paging semantics. Realtime also makes \`staleTime: Infinity\` correct again for shared data.

If realtime is not justified, the cheap version is focus refetch on a few keys.`,
          keyPoints: [
            `Events drive invalidateQueries by prefix; components unchanged`,
            `Socket auth via short-lived ticket, not a header`,
            `Invalidate on reconnect, coalesce bursts`,
            `Invalidate lists, patch only single-entity detail; Infinity becomes safe`,
            `Names the cheap alternative`,
          ],
        },
        {
          id: 'fs-weakest-scale-5',
          kind: 'oneword',
          bridge: `Last one, a rapid-fire.`,
          interviewer: `What is the one-word name for the technique where many callers share a single underlying operation, which is what your refresh queue does?`,
          accepted: [`single-flight`, `singleflight`, `single flight`, `coalescing`, `request coalescing`, `promise coalescing`, `deduplication`, `dedup`],
          explanation: `Single-flight (also called promise or request coalescing): many callers, one underlying operation, all awaiting the same result. The interceptor's isRefreshing flag plus failedQueue is a manual version; a shared refreshPromise is the compact version.`,
        },
      ],
      takeaway: `Rank your weaknesses before the interviewer does, label scale talk as reasoning, and know the cheapest levers: staleTime, a key factory, Web Locks and classified refresh failures.`,
    },
  ],
}
