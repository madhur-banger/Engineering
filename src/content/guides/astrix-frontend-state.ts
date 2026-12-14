import type { Guide } from '../guide-schema'

// Grounded in Desktop/astrix/docs/interview-guide/04-frontend-architecture-state-data.md and re-read against client/src on
// 2026-12-14. Library behaviour was checked against the current official docs listed in `sources`. Anything marked "derived
// from reading" was not reproduced in a browser.
export const guide: Guide = {
  slug: 'astrix-frontend-state',
  intro: `This chapter explains how the AstriX React single-page app boots, routes, talks to its API, and keeps data in memory. It is written for someone who has used React but has not yet built an authenticated client that survives token expiry, two open tabs and a flaky network. You will learn what each tool is for (React Router, axios interceptors, TanStack Query, Zustand, nuqs), the mechanism behind each pattern, the exact code AstriX uses with file and line references, and the places where the code is still wrong. The honest gaps are part of the lesson: a design you can defend is one where you know what breaks. Nothing here claims production traffic; AstriX is a project, and every scale number below is arithmetic on the code, not a measurement.`,
  readingMinutes: 40,
  sections: [
    {
      id: 'orientation',
      title: '1. What this layer is and why it exists',
      blocks: [
        {
          type: 'p',
          text: `A single-page application (SPA) loads one HTML document and one JavaScript bundle, then changes what is on screen without asking the server for a new page. Everything the user sees after the first load is the result of JavaScript calling an API, getting JSON back and rendering it. That makes the client a small distributed system: it holds a cached copy of data owned by someone else, it holds a credential that expires, and it has to cope with the network failing in the middle of all of that.`,
        },
        {
          type: 'p',
          text: `AstriX's client has four jobs. It decides which screen to show for a URL and who may see it (routing and guards). It sends authenticated requests and quietly renews the credential when it expires (the axios client). It keeps a cache of server data and refreshes it at the right moments (TanStack Query). And it holds the little state that is not server data: the access token, which filters are applied, whether a dialog is open. The most important idea in the whole chapter is that these are different kinds of state and each belongs in a different place.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: `client/src, reduced to the files this chapter touches. Names are from the repo.`,
          source: `client/src
  main.tsx                  StrictMode > QueryProvider > NuqsAdapter > App (+ Toaster)
  App.tsx                   ErrorBoundary > AppRoutes
  routes/
    index.tsx               BrowserRouter + Suspense + route tree
    common/routePaths.ts    path constants, isAuthRoute, getWorkspaceHomePath
    common/routes.tsx       lazy() page imports and three route tables
    protected.route.tsx     guard: must be logged in
    auth.route.tsx          guard: must be logged out
  layout/                   base.layout.tsx (public shell), app.layout.tsx (AuthProvider + sidebar)
  context/                  query-provider.tsx, auth-provider.tsx
  store/store.ts            Zustand: accessToken (memory only)
  lib/                      axios-client.ts, api.ts, access-token.ts, helper.ts
  hooks/                    api/use-auth.tsx, use-permissions.ts, use-task-table-filter.ts ...
  types/api.type.ts         hand-written response types`,
        },
        {
          type: 'p',
          text: `The stack, from \`client/package.json\`: React 18.3, TypeScript 5.6 in strict mode, Vite 6, \`react-router-dom\` 7 used in declarative \`BrowserRouter\` mode (no loaders), TanStack Query 5, Zustand 4 with immer and devtools middleware, nuqs 2 for URL state, and axios 1. React Router 7 collapsed its packages into \`react-router\`; \`react-router-dom\` still exists only as a re-export, so importing from it is fine.`,
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Read this chapter with the source open',
          text: `Every snippet was compared with the files in the repo on 2026-12-14: axios-client, query-provider, use-auth, use-get-projects, use-get-workspace, the two guards, the store, with-permission, helper, nav-projects, logout-dialog and auth-provider all matched the written guide. The repo is read-only for this project, so nothing was run; claims marked "derived from reading" are conclusions from the code, not observed behaviour.`,
        },
      ],
    },
    {
      id: 'vocabulary',
      title: '2. Vocabulary you need first',
      blocks: [
        {
          type: 'terms',
          items: [
            { term: 'Server state', meaning: `Data owned by the backend that the client only caches. It can change without the client knowing, so the copy can be stale. Workspaces, projects and tasks are server state.` },
            { term: 'Client state', meaning: `State that exists only in the browser: which dialog is open, which tab is selected, the in-memory access token.` },
            { term: 'Access token', meaning: `A short-lived credential (a JWT in AstriX, 15 minutes by default) sent in the Authorization header on every API call.` },
            { term: 'Refresh token', meaning: `A long-lived credential (7 days) used only to get a new access token. In AstriX it lives in an httpOnly cookie and is rotated on every use.` },
            { term: 'httpOnly cookie', meaning: `A cookie the browser will not expose to JavaScript. The browser still attaches it to matching requests, so a script cannot read it but can cause requests that carry it.` },
            { term: 'Interceptor', meaning: `An axios hook that runs on every request or response. Request interceptors can add headers; response interceptors can inspect errors and retry.` },
            { term: 'Single-flight', meaning: `Many callers need the same slow operation; one runs it and the rest wait for its result. AstriX uses it so that ten failing requests cause one token refresh.` },
            { term: 'Stale-while-revalidate', meaning: `Show cached data immediately, fetch fresh data in the background, then update the screen. TanStack Query does this by default once data is stale.` },
            { term: 'staleTime / gcTime', meaning: `staleTime is how long fetched data counts as fresh. gcTime is how long data nobody is using stays in memory before it is deleted. Defaults are 0 and 5 minutes.` },
            { term: 'Query key', meaning: `An array that identifies a cached query, such as ["workspace", "abc"]. Invalidation matches keys by prefix.` },
            { term: 'Invalidation', meaning: `Marking cached queries stale so the active ones refetch. It is how a successful write reaches the screen.` },
            { term: 'Layout route', meaning: `A route that renders shared chrome and an Outlet where the matched child appears. It stays mounted while the child changes.` },
            { term: 'CSRF', meaning: `Cross-site request forgery: another site makes the victim's browser send a request that carries the victim's cookies. Cookie-authenticated endpoints are exposed; header-authenticated ones are not.` },
            { term: 'Open redirect', meaning: `Sending the user to a URL chosen by an attacker through a parameter such as returnUrl. It turns your trusted login page into a phishing launch pad.` },
          ],
        },
        {
          type: 'p',
          text: `One more distinction that trips up newcomers: **site** is not **origin**. An origin is scheme, host and port. A site is scheme plus the registrable domain, so \`app.example.com\` and \`api.example.com\` are different origins but the same site. Cookie rules (SameSite) work on sites; CORS works on origins. Most confusion about cookies and CORS comes from mixing the two.`,
        },
      ],
    },
    {
      id: 'boot-routing',
      title: '3. Boot, routing, guards and lazy pages',
      blocks: [
        {
          type: 'p',
          text: `The entry file mounts the providers in an order that follows their dependencies. \`QueryProvider\` is outermost because every component below uses queries. The nuqs adapter sits above App because nuqs needs to read and write the URL. The Toaster is mounted once at the root, so a toast outlives route changes and an error boundary swapping out a page.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/main.tsx. StrictMode double-invokes renders and, in development, effects, to expose impure code. VerifyEmail guards its one-shot POST with a useRef for exactly this reason.`,
          source: `createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryProvider>
      <NuqsAdapter>
        <App />
      </NuqsAdapter>
      <Toaster />
    </QueryProvider>
  </StrictMode>
)`,
        },
        {
          type: 'p',
          text: `Routes come in three families, each a plain object of path strings in \`routePaths.ts\`. Public routes (landing page, invite link, terms) need no guard. Auth routes (sign-in, sign-up, forgot and reset password) are for logged-out users only. Protected routes (everything under \`/workspace/:workspaceId\`) need a user. Each family has its own layout, and the two guarded families are wrapped by a guard that is itself a layout route.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/routes/index.tsx, trimmed. Both guards use path "/" with a pathless layout route below; React Router ranks matches by segment specificity, not declaration order, so they do not clash.`,
          source: `<BrowserRouter>
  <Suspense fallback={<DashboardSkeleton />}>
    <Routes>
      <Route element={<BaseLayout />}>{/* public pages */}</Route>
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
        {
          type: 'p',
          text: `A route with no \`path\` and an \`element\` is a layout route: it adds nesting without adding URL segments, and the matched child renders where the layout places an \`Outlet\`. That is why the sidebar does not remount when you move from tasks to members: the layout stays, only the Outlet content changes. A guard is the same idea with logic in front of the Outlet.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/routes/protected.route.tsx. Three states, handled exactly. replace swaps the history entry so Back does not return to the guarded URL.`,
          source: `const ProtectedRoute = () => {
  const { data: authData, isLoading } = useAuth()
  const user = authData && authData.user

  if (isLoading) {
    return <DashboardSkeleton />
  }
  return user ? <Outlet /> : <Navigate to={"/sign-in"} replace />
}`,
        },
        {
          type: 'p',
          text: `\`useAuth\` is not a custom auth system. It is one \`useQuery\` call on \`GET /user/current\` with key \`["authUser"]\`. "Logged in" means "that query has a user". \`AuthRoute\` is the inverse, with one deliberate wrinkle: on a real auth route it renders the form while the query is still loading instead of a skeleton, because most visitors to sign-in are logged out and should not wait for a refresh round trip. The cost is a brief form flash for a logged-in user who opens sign-in by hand.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Guards are user experience, not security',
          text: `The bundle is public. Anyone can edit it, skip \`ProtectedRoute\` or call the API with curl. The guard's only job is to avoid showing a broken page. Real enforcement is the backend: it verifies the JWT, looks up the user and session, and checks the role per workspace. The same goes for \`RolePermissions\` on the client, which is a copy of the server's role map used to hide buttons.`,
        },
        {
          type: 'p',
          text: `Every page is \`React.lazy(() => import(...))\`. A dynamic import tells Vite and Rollup to emit that module as a separate chunk fetched the first time the route renders. \`lazy\` suspends rendering until the promise resolves, and the nearest Suspense boundary shows its fallback meanwhile. If the import rejects, React throws the rejection to the nearest error boundary, not to Suspense. React's docs also require the module's default export, and ask you to declare lazy components at module top level so they are not recreated on each render.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the React docs say about lazy',
          text: `The react.dev reference for lazy states that the load function must resolve to a module whose default export is a component, that both the promise and the resolved value are cached so load is called once, and that a rejected promise goes to the nearest error boundary. A stale tab after a deploy is the common real-world cause of a rejection: the old hashed chunk is gone. AstriX shows a Reload screen from its keyed boundary; it has no automatic one-time reload or chunk prefetch, which is the first improvement worth making.`,
        },
        {
          type: 'p',
          text: `Two layout details are worth copying. First, \`AuthProvider\` lives only in \`AppLayout\`, not at the root, because it depends on the workspace id in the URL and only makes sense for authenticated pages. Second, the layout wraps the Outlet in \`<ErrorBoundary key={pathname}>\`. The layout stays mounted across navigations, so without a key the boundary's \`hasError\` state would survive and keep showing the crash screen on a healthy page. A changed key makes React unmount and remount the boundary, resetting it with no effect needed.`,
        },
      ],
    },
    {
      id: 'http-client',
      title: '4. The HTTP client: one axios instance and a refresh interceptor',
      blocks: [
        {
          type: 'p',
          text: `Components never call axios directly. \`lib/api.ts\` exports one function per endpoint, each returning \`response.data\` with a hand-written type, and every function uses one shared instance from \`lib/axios-client.ts\`. URL shapes live in one place, and tests can mock one module. The instance sets \`withCredentials: true\` so the browser attaches cookies to cross-origin calls and honours Set-Cookie from the API, and \`timeout: 10000\` so a hung request fails after ten seconds.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/lib/axios-client.ts: instance, queue state and the request interceptor. The token is read with getState() at request time, so a refreshed token is used automatically by every later call.`,
          source: `const API = axios.create({ baseURL, withCredentials: true, timeout: 10000 })

let isRefreshing = false
let failedQueue: Array<{
  resolve: (token: string) => void
  reject: (error: unknown) => void
}> = []

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((p) => {
    if (error) p.reject(error)
    else p.resolve(token!)
  })
  failedQueue = []
}

API.interceptors.request.use((config) => {
  const accessToken = useStoreBase.getState().accessToken
  if (accessToken) {
    config.headers["Authorization"] = "Bearer " + accessToken
  }
  return config
})`,
        },
        {
          type: 'p',
          text: `Why \`getState()\` and not a hook: an interceptor is plain TypeScript, not a component. React hooks only work during rendering. Zustand's store hook carries the vanilla API (\`getState\`, \`setState\`, \`subscribe\`) for exactly this case; the Zustand README documents it under reading and writing state outside components.`,
        },
        {
          type: 'p',
          text: `Now the part interviewers care about. The access token lives 15 minutes. When it expires, every request in flight fails with 401 at about the same moment, because React Query fires several queries in parallel on a page. Each failure needs a new token, and the server rotates the refresh token on every use, treating a second use of the same token as theft. So the client must refresh exactly once and let everyone else wait. The response interceptor implements a leader and followers.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/lib/axios-client.ts, the response interceptor (logic unchanged, formatting condensed). Read it in four steps: normalise the error, guard against loops, park followers, lead the refresh.`,
          source: `API.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    const data = error.response && (error.response.data as { errorCode?: string })
    const customError: CustomError = {
      ...error,
      errorCode: (data && data.errorCode) || "UNKNOWN_ERROR",
    }

    if (!error.response || error.response.status !== 401) {
      return Promise.reject(customError)
    }
    if (originalRequest.url && originalRequest.url.includes("/auth/refresh")) {
      useStoreBase.getState().clearAuth()
      window.location.href = "/sign-in"
      return Promise.reject(customError)
    }
    if (originalRequest._retry) return Promise.reject(customError)

    if (isRefreshing) {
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
    isRefreshing = true
    try {
      const response = await axios.post(baseURL + "/auth/refresh", {}, { withCredentials: true })
      const { access_token } = response.data
      useStoreBase.getState().setAccessToken(access_token)
      processQueue(null, access_token)
      originalRequest.headers.Authorization = "Bearer " + access_token
      return API(originalRequest)
    } catch (refreshError) {
      processQueue(refreshError, null)
      useStoreBase.getState().clearAuth()
      const currentPath = window.location.pathname
      if (!currentPath.includes("/sign-in") && !currentPath.includes("/sign-up")) {
        window.location.href = "/sign-in"
      }
      return Promise.reject(refreshError)
    } finally {
      isRefreshing = false
    }
  }
)`,
        },
        {
          type: 'list',
          items: [
            `**Normalise.** The error is spread into a plain object and given an \`errorCode\` from the backend body, or UNKNOWN_ERROR. I checked the installed axios source: it makes \`message\` explicitly enumerable and sets \`isAxiosError\` as an own property, so both survive the spread. The result is not an \`Error\` instance and loses prototype methods like \`toJSON\`, which is why \`getErrorMessage\` checks \`isAxiosError\` before \`instanceof Error\`.`,
            `**Only 401 is special.** Timeouts, 5xx and validation errors are rejected unchanged. An axios timeout has code ECONNABORTED and a message like "timeout of 10000ms exceeded"; it is not the "Network Error" message that React Query's retry rule looks for.`,
            `**Two loop guards.** A 401 from the refresh URL, or a request already carrying \`_retry\`, is rejected, so the interceptor cannot chase its own tail. The first guard is effectively dead code today, because the refresh uses bare axios, but it protects a future caller.`,
            `**Followers park, the leader refreshes.** The leader uses the bare \`axios\` module, not \`API\`, so its own 401 does not recurse and the request interceptor does not attach the expired bearer. Followers return a promise whose resolve and reject are stored in \`failedQueue\`.`,
            `**Replay.** After a refresh the leader stores the token, releases the queue (each follower sets the new header and calls \`API(originalRequest)\`) and replays itself. \`finally\` always resets the flag, so a failed refresh cannot wedge the queue.`,
          ],
        },
        {
          type: 'p',
          text: `Why is a plain boolean safe without a lock. JavaScript runs one task at a time, and a callback can only be interleaved with another at an \`await\` or promise boundary. The check \`if (isRefreshing)\` and the assignment \`isRefreshing = true\` have no \`await\` between them, so no other callback can slip in. This is true inside one tab. It is not true across tabs, which are separate JavaScript realms with separate memory; that is the multi-tab problem in section 10.`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: six requests, one refresh',
          text: `The dashboard fires 6 queries when the access token has just expired. Without single-flight: 6 requests fail (6 calls), then 6 refresh calls. Rotation accepts the first and sees the other five present an already-rotated token, which the backend treats as reuse and answers by revoking the session. Result: 6 + 6 = 12 calls, the session is revoked, so the replays fail and the user is signed out. With single-flight: 6 requests fail (6), 1 refresh (1), 6 replays (6) = 13 calls and the user notices nothing. One more call in total buys the difference between a seamless refresh and a forced logout. Notice what the numbers say: single-flight is not an optimisation, it is a correctness requirement once refresh tokens rotate.`,
        },
        {
          type: 'p',
          text: `Replaying is only safe because of the status. A 401 means the server rejected the credentials before running the handler, so the write did not happen and replaying a POST cannot duplicate it. The interceptor replays only on 401, never on a timeout or 5xx, where the server may have done the work and lost the response. A replayed follower does not carry \`_retry\`, so if it 401s again it can become a leader and try one more refresh; if the session was revoked that refresh fails and ends in the redirect. There is no infinite loop because every leader sets \`_retry\` first.`,
        },
        {
          type: 'p',
          text: `The same logic is shorter written around a shared promise. Keep one variable holding the in-flight refresh, let every 401 await it, and clear it when it settles. It is the same single-flight semantics with no manual queue.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `A compact alternative, not in the repo. The same promise could also be awaited by a startup refresh, which removes the wasted first 401 on every cold boot.`,
          source: `let refreshPromise: Promise<string> | null = null

export function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(baseURL + "/auth/refresh", {}, { withCredentials: true })
      .then((res) => res.data.access_token as string)
      .finally(() => {
        refreshPromise = null
      })
  }
  return refreshPromise
}`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Where refresh rotation is documented in the wild',
          text: `Auth0's refresh-token rotation docs describe the same server contract AstriX implements: each exchange issues a new refresh token, a used token is invalidated, and presenting an invalidated token revokes the whole token family. Auth0 also documents a rotation overlap period (the leeway setting, "disabled by default" on the API) to avoid false positives when a token is exchanged several times in a short window; only the previous token is accepted during it. That overlap is the standard answer to the multi-tab race, and its cost is a narrow window where a stolen previous token also works once.`,
        },
      ],
    },
    {
      id: 'tokens-cookies',
      title: '5. Where the tokens live, and what that does and does not protect',
      blocks: [
        {
          type: 'p',
          text: `AstriX uses the two-token hybrid. The access token (15 minutes, from \`JWT_ACCESS_TOKEN_EXPIRES_IN\`) lives in a Zustand store with no \`persist\` middleware, so it exists only in JavaScript memory. The refresh token (7 days) lives in a cookie named \`refresh_token\` that is \`httpOnly\`, \`secure\` outside development, \`sameSite: "lax"\` and \`path: "/"\`. After a reload memory is empty, so the client mints a new access token from the cookie; the interceptor from the last section does that on the first 401.`,
        },
        {
          type: 'table',
          caption: `Storage options for a browser credential. Based on the guide's matrix, re-checked against MDN's cookie documentation.`,
          head: ['Where', 'Can XSS read it', 'CSRF-able', 'Survives reload', 'Notes'],
          rows: [
            ['localStorage', 'Yes, and it sits at rest', 'No, not auto-sent', 'Yes', 'Simplest, worst XSS posture'],
            ['sessionStorage', 'Yes', 'No', 'Per tab', 'Same XSS posture, shorter life'],
            ['JS memory (AstriX access token)', 'Only while a script runs and can reach the module', 'No, header set by code', 'No', 'Needs a way to mint a new one'],
            ['httpOnly cookie (AstriX refresh token)', 'Cannot read it, can still use it', 'Yes unless mitigated', 'Yes', 'Needs CORS with credentials and CSRF thought'],
            ['Server session behind a BFF', 'Not applicable', 'Yes, mitigate', 'Yes', 'Strongest, most infrastructure'],
          ],
        },
        {
          type: 'p',
          text: `Be exact about what this buys. MDN describes HttpOnly as preventing JavaScript from reading the cookie, while the cookie is still attached to requests made with fetch or XHR; it mitigates cookie theft through XSS but does not stop an attacker script from making authenticated requests while the page is open. So in-memory storage plus an httpOnly refresh cookie reduces the lifetime and the blast radius of a stolen credential. It does not make XSS harmless: a script in the page can call the API with credentials, call \`/auth/refresh\`, or reach the in-memory token through the module graph. The first defence is not having XSS; React escapes interpolated text, and a search of \`client/src\` finds no \`dangerouslySetInnerHTML\`.`,
        },
        {
          type: 'p',
          text: `CSRF is the cookie's weakness, because the browser attaches it automatically. AstriX's business endpoints authenticate with the Authorization header, which another site's form or request cannot set, so they are not CSRF-able at all. Only refresh and logout use the cookie, and both are POST. MDN's description of SameSite=Lax is that the cookie is sent on same-site requests and on cross-site requests only for top-level navigations with safe methods; it is not sent on cross-site fetch or XHR, subresources or iframes. A forged logout would at worst log someone out. A forged refresh returns a token to a page that CORS stops from reading.`,
        },
        {
          type: 'table',
          caption: `How the cookie behaves under different deployments. The last two rows are why the real topology matters.`,
          head: ['SPA and API', 'Same site', 'Lax cookie on the SPA fetch', 'What you need'],
          rows: [
            ['app.example.com and api.example.com', 'Yes (same registrable domain)', 'Sent', 'Optional COOKIE_DOMAIN for sharing; consider a custom-header check on refresh because sibling subdomains are same-site'],
            ['example.com both, different ports', 'Yes, ports do not matter to site', 'Sent', 'CORS allow-list with credentials'],
            ['app-a.com and api-b.io', 'No', 'Not sent on cross-site XHR', 'SameSite=None; Secure, which widens CSRF exposure and needs an explicit defence'],
            ['localhost:5173 and localhost:8000 in development', 'Yes', 'Sent', 'Specific origin in FRONTEND_ORIGIN, never a wildcard with credentials'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'MDN on cookies, and why subdomains matter',
          text: `MDN's Set-Cookie page says Lax withholds cookies on cross-site fetch and XHR, and that "site" is scheme plus registrable domain (eTLD+1), ignoring port, so \`app.example.com\` and \`example.com\` are the same site while \`http\` and \`https\` are not. It also notes that browsers that default to Lax apply a more permissive variant for two minutes after the cookie is set. Practical effect for AstriX: if the SPA and API share a parent domain, a compromised sibling subdomain is same-site and can send credentialed requests, so a custom header on refresh (which forces a CORS preflight) or an Origin check is worth adding. Which case AstriX is in depends on the deployed topology; check it before claiming either.`,
        },
        {
          type: 'p',
          text: `A small helper shows how far client-side trust goes. \`access-token.ts\` decodes the JWT payload to read the \`sessionId\` claim, so the sessions list can mark "this device". It never verifies the signature: the client has no secret, the data is only for display, and the server verifies the real token on every request. The detail worth knowing is base64url. JWT segments use \`-\` and \`_\` instead of \`+\` and \`/\` and drop the \`=\` padding, so \`atob\` needs the characters mapped back and the padding restored.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/lib/access-token.ts. Display only, never authorisation.`,
          source: `const decodeBase64Url = (segment: string): string => {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/")
  const padding = (4 - (base64.length % 4)) % 4
  return atob(base64 + "=".repeat(padding))
}

export const getSessionIdFromAccessToken = (accessToken: string | null): string | null => {
  if (!accessToken) return null
  const payloadSegment = accessToken.split(".")[1]
  if (!payloadSegment) return null
  try {
    const claims = JSON.parse(decodeBase64Url(payloadSegment))
    return typeof claims.sessionId === "string" ? claims.sessionId : null
  } catch {
    return null
  }
}`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: decoding a payload by hand',
          text: `Take the claims {"userId":"u1","sessionId":"s1"}. That JSON is 32 bytes. Base64 encodes 3 bytes into 4 characters, so 32 bytes need ceil(32 / 3) = 11 groups, which is 44 characters, the last one being a single padding character because 32 leaves a remainder of 2. The unpadded base64url form is eyJ1c2VySWQiOiJ1MSIsInNlc3Npb25JZCI6InMxIn0, which is 43 characters. The helper computes padding = (4 - (43 mod 4)) mod 4 = (4 - 3) mod 4 = 1, appends one "=", and atob returns the 32-character JSON. Now try {"a":"??>>"}: standard base64 gives eyJhIjoiPz8+PiJ9 with a plus sign, but base64url gives eyJhIjoiPz8-PiJ9 with a hyphen. Feeding that hyphen straight to atob throws, which is why the replace step exists. A length of 16 means padding = 0.`,
        },
      ],
    },
    {
      id: 'server-state',
      title: '6. Server state with TanStack Query',
      blocks: [
        {
          type: 'p',
          text: `Writing server state by hand with \`useEffect\` and \`useState\` means re-implementing, per endpoint: loading and error flags, ignoring out-of-order responses, cancellation, de-duplication when three components want the same data, caching across navigations, retries and invalidation after writes. TanStack Query does all of that, keyed by a serialisable array. A \`QueryCache\` maps hashed keys to query objects holding the data, the error, timestamps and a set of observers (each \`useQuery\` call site is one observer). Two components using the same key share one entry and one request.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/context/query-provider.tsx. The only global overrides: no refetch on window focus, retry only axios "Network Error" at most twice, with zero delay. Note the client is created in the render body, a latent bug discussed in section 10.`,
          source: `export default function QueryProvider({ children }: Props) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (failureCount < 2 && error.message === "Network Error") {
            return true
          }
          return false
        },
        retryDelay: 0,
      },
    },
  })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}`,
        },
        {
          type: 'p',
          text: `Two clocks control everything. \`staleTime\` is how long fetched data is fresh; fresh data is served from cache and not refetched by mount, focus or reconnect triggers. Once stale it is still served instantly but refetched on the next trigger, which is stale-while-revalidate. The default is 0, meaning data is stale the moment it arrives. \`gcTime\` (called \`cacheTime\` in v4) is the memory clock: how long a query with zero observers stays cached before garbage collection. The default is 5 minutes, and \`Infinity\` disables collection. A mounted component keeps its query active, so gc only runs once the last observer leaves.`,
        },
        {
          type: 'p',
          text: `AstriX picks a policy per query instead of one global one. Where staleness matters, \`staleTime: 0\`: the authenticated user, the workspace with its member list (permissions are derived from it), tasks, analytics and sessions. Where the client invalidates after its own writes, \`staleTime: Infinity\`: the project list, a single project and members. The first policy buys correctness, the second buys fewer requests, and it assumes nobody else writes.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/hooks/api/use-get-projects.tsx. Infinity, a key that carries every parameter the response depends on, a placeholder so the old list stays visible while a bigger page loads, and a skip switch.`,
          source: `const useGetProjectInWorkspace = ({ workspaceId, pageSize, pageNumber, skip = false }: AllProjectPayloadType) => {
  const query = useQuery({
    queryKey: ["allProjects", workspaceId, pageNumber, pageSize],
    queryFn: () => getProjectsInWorkspaceQueryFn({ workspaceId, pageSize, pageNumber }),
    staleTime: Infinity,
    placeholderData: skip ? undefined : keepPreviousData,
    enabled: !skip,
  })
  return query
}`,
        },
        {
          type: 'p',
          text: `Query keys follow one convention: a resource name first, then every scope id and parameter the response depends on. Keys are hashed deterministically, so object property order does not matter, and invalidation matches by array prefix. Because the workspace id is in every workspace-scoped key, switching workspaces is just a different key: no manual purge, and flipping back shows the earlier workspace's cached data instantly. Because the task filters are in the task key, a filter change is a new entry and going back to a previous filter shows cached rows while a refetch runs.`,
        },
        {
          type: 'table',
          caption: `The AstriX key catalogue (verified by grep in the written guide), condensed.`,
          head: ['Key', 'staleTime', 'Invalidated or reset by'],
          rows: [
            ['["authUser"]', '0', 'update profile; queryClient.clear() on logout, delete account, own-session revoke'],
            ['["workspace", wsId]', '0 (retry 2)', 'reset invite code; edit workspace by prefix'],
            ['["userWorkspaces"]', '1 ms', 'resetQueries on create or join; invalidate on edit, delete, leave'],
            ['["allProjects", wsId, page, size]', 'Infinity', 'project create, edit, delete via the prefix ["allProjects", wsId]'],
            ['["members", wsId]', 'Infinity', 'role change, remove member'],
            ['["all-tasks", wsId, ...filters]', '0', 'task create, edit, delete via the prefix ["all-tasks", wsId]'],
            ['["project-analytics", projectId]', '0', 'task create and delete only'],
            ['["workspace-analytics", wsId]', '0', 'never invalidated'],
          ],
        },
        {
          type: 'p',
          text: `Four flags confuse everyone because v5 renamed them. \`status\` answers whether you have data: pending, error or success. \`fetchStatus\` answers whether a request is running: fetching, paused or idle. \`isPending\` means no data yet. \`isFetching\` means a request is in flight, including background refetches. \`isLoading\` is both at once, \`isPending && isFetching\`, the first load actually happening. The TanStack v5 migration guide records the rename (v4's isLoading became isPending, and a new isLoading was added).`,
        },
        {
          type: 'table',
          caption: `Which flag fits which use. A disabled query with no data is pending forever but never loading.`,
          head: ['Situation', 'status', 'fetchStatus', 'isPending', 'isFetching', 'isLoading'],
          rows: [
            ['First load in flight', 'pending', 'fetching', 'true', 'true', 'true'],
            ['Disabled, no data (enabled: false)', 'pending', 'idle', 'true', 'false', 'false'],
            ['Have data, background refetch', 'success', 'fetching', 'false', 'true', 'false'],
            ['Have data, idle', 'success', 'idle', 'false', 'false', 'false'],
            ['Key changed, placeholderData showing', 'success', 'fetching', 'false', 'true', 'false'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: how staleTime changes request counts',
          text: `A user opens the projects list every 2 minutes for 30 minutes: visits at t = 0, 2, 4, ... 28, which is 15 visits. The list is unmounted between visits for under 5 minutes, so gcTime (5 minutes) does not delete it. With staleTime 0, every visit finds stale data and refetches: 15 requests, though the cached rows still show instantly. With staleTime 5 minutes: fetch at t = 0, fresh at 2 and 4, stale at 6 so fetch, fresh at 8 and 10, fetch at 12, 18 and 24: 5 requests. With Infinity: 1 request, plus one per invalidation. The trade for Infinity is that a teammate's new project is never seen until the entry is invalidated, or is garbage collected (after 5 idle minutes) and remounted. A 60 second window would land between: at 2-minute visits it behaves like 0, and it only helps for bursts of navigation within a minute.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'v5 details that match this code',
          text: `The v5 migration guide records that keepPreviousData as an option was removed in favour of passing it to placeholderData, and that placeholderData always gives you the success state with dataUpdatedAt left at 0. QueryClient reference: invalidateQueries marks matching queries invalid and refetches the active ones by default (refetchType defaults to 'active'). The render-optimisations guide says structural sharing keeps references intact when a refetch returns deep-equal data, which is what lets AstriX's useMemo over the workspace stay valid across refetches.`,
        },
      ],
    },
    {
      id: 'mutations-invalidation',
      title: '7. Writes: mutations, invalidation and optimistic updates',
      blocks: [
        {
          type: 'p',
          text: `\`useMutation\` has no cache. It is a small state machine (idle, pending, success or error) plus callbacks. What ties writes to reads is invalidation after success. Every AstriX mutation uses one recipe: call the endpoint, invalidate the prefixes the write affects, toast, close the dialog or navigate. On error it toasts a message.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `client/src/components/workspace/project/create-project-form.tsx (shape). The key must match the list query's key by prefix.`,
          source: `mutate(payload, {
  onSuccess: (data) => {
    queryClient.invalidateQueries({ queryKey: ["allProjects", workspaceId] })
    toast({ title: "Success", description: "Project created", variant: "success" })
    navigate("/workspace/" + workspaceId + "/project/" + data.project.id)
  },
  onError: (error) => {
    toast({ title: "Error", description: getErrorMessage(error), variant: "destructive" })
  },
})`,
        },
        {
          type: 'list',
          items: [
            `**invalidateQueries** marks matches stale and refetches the active ones (mounted observers). Inactive ones refetch on next mount. It is the right default.`,
            `**resetQueries** resets matches to their initial state, dropping data, and refetches active ones. AstriX uses it for the workspace switcher after creating or joining a workspace, so the old list cannot render.`,
            `**queryClient.clear()** empties the whole cache. It is the security-relevant one: on logout, account deletion and revoking your own session it stops the next user on a shared browser from briefly seeing cached data.`,
            `**Per-call versus options callbacks.** Callbacks passed to \`mutate(vars, { onSuccess })\` do not run if the component unmounts before the mutation settles; callbacks on \`useMutation({ onSuccess })\` do. AstriX's logout dialog puts them on \`useMutation\` because it unmounts the dialog.`,
          ],
        },
        {
          type: 'p',
          text: `There are no optimistic updates in the app; a grep for onMutate, setQueryData and cancelQueries finds nothing. That is defensible. The forms are dialogs that close on success. The task list is filtered, sorted and paginated by the server, so predicting the new list on the client means reimplementing that logic, and a task whose new status falls outside the active filter would show in a list it does not belong in. The refetch is one fast round trip. An optimistic update earns its cost on high-frequency, low-risk interactions, such as dragging a card between columns.`,
        },
        {
          type: 'code',
          lang: 'tsx',
          caption: `The canonical optimistic pattern from the TanStack v5 docs, adapted to AstriX names. Not in the repo. Recent v5 minors also pass a context argument with the client to these callbacks; the useQueryClient form works in all v5.`,
          source: `const queryClient = useQueryClient()

useMutation({
  mutationFn: editTaskMutationFn,
  onMutate: async (vars) => {
    await queryClient.cancelQueries({ queryKey })
    const previous = queryClient.getQueryData(queryKey)
    queryClient.setQueryData(queryKey, (old) => applyEdit(old, vars))
    return { previous }
  },
  onError: (_err, _vars, ctx) => {
    queryClient.setQueryData(queryKey, ctx && ctx.previous)
  },
  onSettled: () => queryClient.invalidateQueries({ queryKey }),
})`,
        },
        {
          type: 'p',
          text: `Each line has a job. \`cancelQueries\` stops an in-flight refetch whose late response would overwrite your prediction. \`getQueryData\` takes a snapshot you return as context. \`setQueryData\` writes the prediction. \`onError\` restores the snapshot. \`onSettled\` invalidates so the server's real answer wins whether or not the prediction was right. The v5 docs also describe a lighter variant: \`useMutation\` returns \`variables\` while pending, so one component can render the pending item from those variables, with no cache write and nothing to roll back. It is best when only one place needs to show the optimistic state.`,
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Invalidation fails silently when a key is wrong',
          text: `Three real holes in AstriX come from hand-typed keys. Editing a task's status invalidates all-tasks but not the analytics keys, so the completed counter is stale until it remounts. CreateTaskForm invalidates ["project-analytics", projectId] where projectId is an optional prop that is undefined when the dialog opens from the sidebar; the key ["project-analytics", undefined] matches nothing and no error is raised. And workspace analytics is never invalidated. A fourth was a real bug fixed in commit f401f96: three call sites invalidated "allprojects" while the query key was "allProjects", so creating a project never refreshed the sidebar. Keys are case-sensitive, and a miss is silent.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `The structural fix, not in the repo: a key factory plus one dependency helper per write type. A typo becomes a compile error and the rule "a task write touches these keys" lives in one tested place.`,
          source: `export const keys = {
  tasks: { all: (ws: string) => ["all-tasks", ws] as const },
  analytics: {
    project: (id: string) => ["project-analytics", id] as const,
    workspace: (ws: string) => ["workspace-analytics", ws] as const,
  },
}

export const invalidateTaskDependents = (qc: QueryClient, ws: string, projectId: string | undefined) => {
  const calls = [
    qc.invalidateQueries({ queryKey: keys.tasks.all(ws) }),
    qc.invalidateQueries({ queryKey: keys.analytics.workspace(ws) }),
  ]
  if (projectId) calls.push(qc.invalidateQueries({ queryKey: keys.analytics.project(projectId) }))
  return Promise.all(calls)
}`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What TanStack recommends for the client object',
          text: `TanStack ships an ESLint rule, stable-query-client, whose documentation shows the correct form: const [queryClient] = useState(() => new QueryClient()). AstriX's QueryProvider builds the client in the render body instead. It works today only because the component renders once from main.tsx with no state or changing parent; the moment someone adds state to it, every render creates a new client with an empty cache and the whole app refetches. The mechanism is simple (new object per render), and the fix is one line.`,
        },
      ],
    },
    {
      id: 'client-state',
      title: '8. Client state: Zustand, Context, derived permissions and the URL',
      blocks: [
        {
          type: 'p',
          text: `Once server data lives in the query cache, very little state is left. AstriX sorts what remains by who needs to read it. The access token must be readable by non-React code, so it goes in Zustand. The session context (user, workspace, \`hasPermission\`) is shared widely and changes rarely, so it is a React Context that stores nothing and derives everything from two queries. UI state that should survive a reload or be shareable goes in the URL through nuqs. Everything else is \`useState\`.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/store/store.ts, state shape and creation (trimmed). Devtools only in development, immer for draft-style actions, and a deliberate absence of persist.`,
          source: `export const useStoreBase = create<StoreType>()(
  devtools(
    immer((...a) => ({
      ...createAuthSlice(...a),
    })),
    { name: "auth-store", enabled: process.env.NODE_ENV === "development" }
  )
  // NOTE: No persist middleware! This is intentional for security.
)

// inside the auth slice
setAuth: (token, user) =>
  set(
    (state) => {
      state.accessToken = token
      state.user = user
    },
    false,
    "setAuth"
  ),`,
        },
        {
          type: 'p',
          text: `Honest accounting: only \`accessToken\` has real consumers (the request interceptor and the sessions card). The \`user\`, \`isAuthChecking\` and \`isInitialized\` fields, the \`createSelectors\` helper and its \`.use.<field>()\` hooks have no call sites. The true source of "who is logged in" is the \`["authUser"]\` query. That leaves two places that look authoritative, and a profile edit invalidates only one of them. Three components also call the store hook with no selector, which subscribes them to every field; harmless with four fields, but it defeats the purpose of selectors. The cleanup is to keep \`accessToken\`, \`setAccessToken\` and \`clearAuth\` and delete the rest.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'What the Zustand README documents',
          text: `The Zustand README (main branch) shows the store hook carrying getState, setState and subscribe for use outside components, documents the immer middleware for draft-style updates, shows a third argument to set to name an action for Redux DevTools, and shows persist defaulting to localStorage with createJSONStorage as the way to choose sessionStorage. AstriX uses the first three and deliberately skips the fourth. Note that sessionStorage narrows the lifetime to a tab but is still readable by any script, so it does not change the XSS posture.`,
        },
        {
          type: 'p',
          text: `React Context has no selectors: when the provider's value changes identity, every consumer re-renders. \`AuthProvider\` memoises its value and \`hasPermission\`, and a test pins that \`hasPermission\` keeps its identity when \`isFetching\` flips. But \`isFetching\` is in the value and in the memo's dependency list, so the value itself changes on every background fetch. The fix is to remove volatile flags or split the context into a stable half and a volatile half. The consumer set is small here, so this is a note, not an emergency.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/hooks/use-permissions.ts. Computed during render from the user and the workspace members, never stored.`,
          source: `const usePermissions = (
  user: UserType | undefined,
  workspace: WorkspaceWithMembersType | undefined
): PermissionType[] =>
  useMemo(() => {
    if (!user || !workspace) return []

    const member = workspace.members && workspace.members.find((m) => m.user.id === user.id)

    if (!member) return []
    return RolePermissions[member.role.name] || []
  }, [user, workspace])`,
        },
        {
          type: 'p',
          text: `The comment above the real hook explains why: "switching workspaces recomputes this on the same render as the new workspace arrives, so the previous workspace's permissions can never leak into the new one". Commit f401f96 replaced a \`useEffect\` plus \`useState\` version with this \`useMemo\`. The effect version rendered once with the new workspace and the old permissions before the effect ran. React's own guidance on this is direct: when something can be calculated from existing props or state, do not put it in state, calculate it during rendering. Here \`useMemo\` is for referential stability (a new array every render would defeat downstream memos) more than for cost.`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Derive during render, not in an effect',
          text: `The react.dev page "You might not need an effect" uses a fullName example: storing a derived value in state and syncing it with an effect causes a render with a stale value, then another render. Its stated rule is to calculate from props and state during rendering, and to reach for useMemo only when the calculation is genuinely expensive. AstriX's permissions bug in commit f401f96 was this exact shape, with permissions in place of fullName and a workspace switch in place of a keystroke.`,
        },
        {
          type: 'p',
          text: `URL state is the fourth bucket. The task table's filters use \`useQueryStates\` with typed parsers, and three dialogs use \`useQueryState(name, parseAsBoolean.withDefault(false))\`. A parser validates: an invalid enum value in the URL parses to \`null\`, so a hand-edited \`?status=banana\` cannot reach the API. The filters are also part of the React Query key, so changing a filter is a new cache entry. nuqs's default history mode is replace, so Back does not undo a filter or close a dialog; \`history: "push"\` is the opt-in for that.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/hooks/use-task-table-filter.ts. Parsers are the validation layer for URL input.`,
          source: `const useTaskTableFilter = () => {
  return useQueryStates({
    status: parseAsStringEnum<TaskStatusEnumType>(Object.values(TaskStatusEnum)),
    priority: parseAsStringEnum<TaskPriorityEnumType>(Object.values(TaskPriorityEnum)),
    keyword: parseAsString,
    projectId: parseAsString,
    assigneeId: parseAsString,
  })
}`,
        },
        {
          type: 'p',
          text: `Known rough edges, all derived from reading: page number and page size are \`useState\`, so pagination is not shareable although filters are; changing a filter does not reset the page, so you can sit on page 5 of a result that now has two pages and see an empty list; and \`useConfirmDialog\` keeps its payload in \`useState\`, so reloading on \`?confirm-dialog=true\` opens a dialog with no context (the handlers guard with \`if (!context) return\`). The fix for the first two is to put page in the same \`useQueryStates\` and set \`page: 1\` in the same update as any filter change. nuqs documents a \`limitUrlUpdates\` option with a \`debounce\` helper for the keyword input.`,
        },
      ],
    },
    {
      id: 'errors-contracts',
      title: '9. Errors, contracts and the tests that pin them',
      blocks: [
        {
          type: 'p',
          text: `Errors travel through three layers. The backend's global error handler returns JSON with \`message\`, sometimes \`errors[]\` for validation, and an \`errorCode\` from an enum. The response interceptor stamps that \`errorCode\` onto every rejection (UNKNOWN_ERROR when absent). \`getErrorMessage\` turns whatever was thrown into text. The rule is to branch on stable codes and display human messages, never branch on message text. In AstriX exactly one place branches on a code: \`AuthProvider\` navigates to \`/unauthorized\` when the workspace query fails with \`ACCESS_UNAUTHORIZED\`.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/lib/helper.ts. It accepts unknown, narrows, and prefers the backend's own message over axios's generic one.`,
          source: `export const getErrorMessage = (error: unknown, fallback = "Something went wrong"): string => {
  if (isAxiosError<{ message?: string }>(error)) {
    return (error.response && error.response.data && error.response.data.message) || error.message || fallback
  }
  if (error instanceof Error) {
    return error.message || fallback
  }
  return fallback
}`,
        },
        {
          type: 'p',
          text: `Order matters because of the interceptor's spread: the rejected value is a plain object, not an \`Error\`, so an \`instanceof Error\` check first would send it past the useful branch. axios's own error page lists the codes that go with failures: ERR_NETWORK for network problems (in a browser it can also be a CORS or mixed-content violation, which the browser will not detail), ECONNABORTED for the XHR timeout, ERR_BAD_RESPONSE for 5xx and ERR_BAD_REQUEST for 4xx. Remember that a timeout is not the "Network Error" message React Query's retry rule matches, so it is not retried.`,
        },
        {
          type: 'p',
          text: `The contract between client and server is the weakest typed seam. TypeScript types are erased at runtime, and \`response.data\` is \`any\`, so \`return response.data\` under \`Promise<LoginResponseType>\` is an assertion, not a check. There is no shared package and no code generation; \`types/api.type.ts\` is hand-written to mirror what the Drizzle and Postgres backend sends. The repo paid for this twice. Commit f401f96 fixed a login redirect to \`/workspace/[object Object]\`; commit 6c162d2 found the client still read Mongo-era shapes after the backend moved to Postgres, so login redirected to \`/workspace/undefined\`, member removal sent the wrong id, and permissions came from a \`role.permissions\` array the backend never sends. Its message ends with the line that matters: the tests mocked the old shapes, so they kept passing.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `The protective ladder, cheapest first. The last rung is a sketch (not in the repo): parse at the boundary in development so drift throws immediately and production pays nothing.`,
          source: `// 1. typed fixtures (in the repo): changing a type breaks the mocks at compile time
// 2. e2e tests on the API that pin the response shapes the client depends on (in the repo)
// 3. validate at the boundary, development only (sketch)
const LoginResponse = z.object({
  access_token: z.string(),
  user: z.object({ id: z.string(), currentWorkspaceId: z.string().nullable() }),
})

export const loginMutationFn = async (data: loginType) => {
  const res = await API.post("/auth/login", data)
  if (import.meta.env.DEV) return LoginResponse.parse(res.data)
  return res.data as z.infer<typeof LoginResponse>
}`,
        },
        {
          type: 'p',
          text: `If you share schemas between server and client, share response DTO schemas, not the Drizzle table types; otherwise the client couples to persistence details that change for reasons unrelated to the API. The backend already has OpenAPI config, so generated types are the other route.`,
        },
        {
          type: 'p',
          text: `Redirect handling is the other boundary where client code receives hostile input. A \`returnUrl\` query parameter is attacker-controlled. \`getSafeReturnUrl\` decodes it inside a try/catch, requires a single leading slash not followed by another slash, and rejects \`/\\\` because some browsers normalise that to \`//\`. That is an allow-list by shape, so absolute URLs and \`javascript:\` fail the same test, and decoding before testing closes the encoded bypass: \`%2F%2Fevil.com\` decodes to \`//evil.com\` and is rejected. The OWASP cheat sheet's advice is to avoid user-controlled redirects, or to validate and allow-list; it recommends framework helpers for local return URLs.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `client/src/lib/helper.ts, getSafeReturnUrl. Only Sign-in reads returnUrl; Sign-up ignores it and ProtectedRoute does not produce one, so the feature is under-used.`,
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
        {
          type: 'p',
          text: `How the interceptor is tested is instructive. \`axios-client.test.ts\` mocks the \`axios\` module so \`axios.create()\` returns a fake callable instance that captures the callbacks registered through \`interceptors.request.use\` and \`interceptors.response.use\`. The tests then call those callbacks directly with crafted error objects, so there is no HTTP stack. It covers the header being set and omitted, a non-401 passing through with UNKNOWN_ERROR, one refresh for one 401, one refresh for two concurrent 401s, a 401 from the refresh URL, a failed refresh, and a request already marked \`_retry\`. Two technical details matter: \`vi.mock\` factories are hoisted above top-level constants, so shared mock state is created with \`vi.hoisted\`; and the module is imported statically once so the test and the interceptor share a single Zustand store instance.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `The capture technique, simplified. Add a second case for a 503 from refresh and assert that the token is kept; that is the test the repo lacks.`,
          source: `const h = vi.hoisted(() => ({ onRejected: null as null | ((e: unknown) => Promise<unknown>) }))

vi.mock("axios", () => {
  const instance = Object.assign(vi.fn(), {
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn((_ok, bad) => { h.onRejected = bad }) },
    },
  })
  return { default: { create: () => instance, post: vi.fn() }, isAxiosError: () => true }
})

import "@/lib/axios-client"

it("keeps the session when refresh fails with 503", async () => {
  // arrange: store has a token, axios.post rejects with { response: { status: 503 } }
  // act: call h.onRejected with a 401 error for a normal URL
  // assert: store token still set, window.location untouched, original request rejected
})`,
        },
      ],
    },
    {
      id: 'failure-walkthroughs',
      title: '10. How it fails: four debugging walk-throughs',
      blocks: [
        {
          type: 'p',
          text: `These are written the way you would work them: symptom, hypothesis from the code, evidence you would collect, fix. Items one to three were found by reading and have not been reproduced in a browser; treat them as hypotheses until you have run them. Item four is a real bug that was fixed in the repo.`,
        },
        {
          type: 'p',
          text: `**One. Two tabs, forced logout at the 15-minute mark.** Symptom: a user with two tabs open is signed out about 15 minutes after sign-in; one tab alone is fine. Hypothesis: \`isRefreshing\` and \`failedQueue\` are module variables, so each tab has its own. The refresh cookie is shared. Both tabs hold access tokens issued at about the same time, both expire together, each runs its own refresh with the same cookie value. The backend's compare-and-rotate accepts the first and treats the second as reuse, invalidating the whole session. Evidence to collect: set the access-token TTL to a few seconds in a dev environment, open two tabs, issue a request in each after expiry, and look for one rotation and one reused outcome in the backend log. Fix: a cross-tab lock and a broadcast.`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: `Sketch, not in the repo: Web Locks give mutual exclusion across tabs of one origin; BroadcastChannel carries the new access token to the tabs that waited.`,
          source: `const channel = new BroadcastChannel("auth")
channel.onmessage = (e) => {
  if (e.data.type === "token") useStoreBase.getState().setAccessToken(e.data.token)
  if (e.data.type === "logout") useStoreBase.getState().clearAuth()
}

export async function refreshAcrossTabs(): Promise<string> {
  return navigator.locks.request("auth-refresh", async () => {
    const current = useStoreBase.getState().accessToken
    if (current && !isExpired(current)) return current
    const res = await axios.post(baseURL + "/auth/refresh", {}, { withCredentials: true })
    const token = res.data.access_token as string
    useStoreBase.getState().setAccessToken(token)
    channel.postMessage({ type: "token", token })
    return token
  })
}`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Web Locks is the right primitive, with caveats',
          text: `MDN describes the Web Locks API as letting scripts in one tab or worker acquire a named lock that is shared across all tabs and workers of the same origin, released when the callback's promise settles, with exclusive as the default mode, plus ifAvailable, steal and an AbortSignal option. It is marked widely available since March 2022 and works only in secure contexts. Leader election across tabs is the use case MDN gives. The access token is per-tab memory, so the lock alone is not enough: the waiting tab needs the new token by broadcast, or a server overlap window that tolerates the just-rotated token.`,
        },
        {
          type: 'p',
          text: `**Two. Users signed out during an API blip.** Symptom: after a deploy that returned 503s for half a minute, many users had to sign in again. Hypothesis: the refresh \`catch\` clears auth and redirects for any error, so a 503, a timeout or a 429 on refresh is treated like a revoked session. Evidence: API logs for refresh requests with 5xx in that window, matched to users who then signed in again, plus a failing test where refresh rejects with 503 and the token must survive. Fix: end the session only when refresh answers 401 or 403; otherwise reject the original request with the error and keep the session so a retry can succeed.`,
        },
        {
          type: 'p',
          text: `**Three. Anonymous visitors bounced off /forgot-password.** Symptom: people click "Forgot password" and land back on sign-in. Hypothesis: the page sits under \`AuthRoute\`, which calls \`useAuth\`, so an anonymous visit fires \`GET /user/current\`, a 401, then \`POST /auth/refresh\`, another 401. The refresh \`catch\` skips its redirect only when the path includes \`/sign-in\` or \`/sign-up\`; forgot-password and reset-password are not in that list, so it sets \`window.location.href\`. Invite links have the same shape. Fix: the repo's \`isAuthRoute\` helper already lists all four auth paths with exact matching and could replace the substring check, but the better fix is to stop the interceptor knowing about routes at all. It should refresh once, clear the token when the session is dead, and reject; the guards already render the right thing when \`useAuth\` ends with no user. To keep the cache-clearing side effect of the hard reload, move the QueryClient out of the component and call \`queryClient.clear()\`.`,
        },
        {
          type: 'p',
          text: `**Four. The sidebar never shows a new project (real, fixed).** Symptom: success toast, project exists, sidebar list unchanged until reload. Reasoning: the write worked, so look at the read side. The list query has \`staleTime: Infinity\`, so only an explicit invalidation can refresh it; the mutation invalidated \`["allprojects", workspaceId]\` while the query key is \`["allProjects", ...]\`. Key matching is case-sensitive, so it matched nothing and raised nothing. Evidence in React Query devtools: the entry never flips to fetching. Fix, as shipped in f401f96: correct the key at three call sites. Prevention: a key factory so the string is typed once.`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: retry arithmetic for a deterministic 403',
          text: `A non-member opens /workspace/x. useGetWorkspaceQuery sets retry: 2, which overrides the global predicate, and the global retryDelay is 0. Failures: the initial request (failureCount 0 to 1), retry 1, retry 2: three requests in total, back to back, all returning 403 ACCESS_UNAUTHORIZED, before AuthProvider sees the error and navigates. With the library's default retryDelay, the wait is min(1000 x 2^attempt, 30000) ms: 1000 ms and 2000 ms between the three attempts, 3 seconds of delay for the same useless result. With a predicate that stops on ACCESS_UNAUTHORIZED, the cost is 1 request and 0 delay. The general rule: do not retry deterministic 4xx; retry network errors and 5xx with backoff and jitter.`,
        },
      ],
    },
    {
      id: 'ship-checklist',
      title: '11. Scale, a shipping checklist, common mistakes and what to remember',
      blocks: [
        {
          type: 'p',
          text: `What follows is reasoning about the code, not measured traffic. At 100 times the users, the first thing to move is request volume. Most queries use \`staleTime: 0\`, so every mount refetches, and the dashboard mounts the workspace, analytics, recent tasks, recent projects, members and the sidebar queries together. The backend's \`authenticate\` middleware looks up the user and session on every request, so client volume multiplies server cost. Second, access tokens expire 15 minutes after issue and many clients log in at similar times, so refreshes cluster; the refresh endpoint has a rate limiter and the interceptor treats any refresh failure, including a 429, as sign-out. Third, data size: the sidebar's More button grows \`pageSize\` by 5 and re-requests page 1, so each click downloads the first N rows again, and the members list is not paginated.`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the cost of the More button',
          text: `The sidebar fetches projects with pageSize 5, then 10, then 15, each with pageNumber 1. If a workspace has 40 projects and a user clicks More 7 times to see them all, the rows downloaded are 5 + 10 + 15 + 20 + 25 + 30 + 35 + 40 = 180, against 40 for a cursor or infinite query: 4.5 times the data for the same screen. It also leaves one cache entry per size, each held until gcTime (5 minutes) after the sidebar stops using it. For ten projects it does not matter. For hundreds, useInfiniteQuery with getNextPageParam from the pagination object transfers only new rows and keeps one entry.`,
        },
        {
          type: 'p',
          text: `The cheapest lever is raising \`staleTime\` to 30 to 60 seconds on read-heavy, slowly changing keys. It is a one-line change per query. Measure before and after with React Query devtools refetch counts, the network panel for duplicates, and per-endpoint request rates on the server. Realtime, if the product needed it, fits the architecture without changing components: open one WebSocket or SSE connection after authentication, call \`invalidateQueries\` for the affected prefix on each event, invalidate everything relevant on reconnect, and coalesce bursts. That also makes \`staleTime: Infinity\` correct again for shared data.`,
        },
        {
          type: 'list',
          ordered: true,
          items: [
            `Classify every piece of state before choosing a tool: backend data in the query cache, token in a store the interceptor can reach, derived session in context, shareable UI in the URL.`,
            `Create the QueryClient once (useState initialiser or module scope), never in the render body.`,
            `Give each query a deliberate staleTime and write down who else can change that data; avoid Infinity unless you are the only writer or events drive invalidation.`,
            `Put query keys in one factory; write one invalidation helper per write type and test which keys each mutation touches.`,
            `Refresh once per burst, share the promise, and end the session only on 401 or 403 from the refresh endpoint.`,
            `Coordinate refresh across tabs (Web Locks plus BroadcastChannel) or add a short server overlap, and decide which cost you accept.`,
            `Clear the query cache, the token and the server session on every logout path, and surface a failed logout instead of pretending.`,
            `Treat every URL parameter, including returnUrl and filters, as hostile: parse with allow-lists.`,
            `Keep interceptors out of routing; let guards render the unauthenticated state.`,
            `Type the API boundary honestly: typed fixtures, response-shape e2e tests and, ideally, shared DTO schemas or validation in development.`,
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Common mistakes',
          text: `Copying server data into Zustand or Context, so you own a second copy. Using isPending for a spinner on a query that can be disabled. Putting the QueryClient inside a component body. Retrying deterministic errors with zero delay. Typing a query key by hand at several call sites. Calling a store hook inside an interceptor instead of getState(). Checking instanceof Error before isAxiosError on a spread error. Claiming a client-side guard protects data. Writing tests whose mocks encode the same wrong shape as the code under test.`,
        },
        {
          type: 'p',
          text: `**If you only remember five things.** One: server state is not client state, so cache it once and derive everything else. Two: when refresh tokens rotate, single-flight is a correctness requirement, not an optimisation, and it is per tab until you add a cross-tab lock. Three: staleTime is freshness and gcTime is memory; Infinity plus manual invalidation assumes you are the only writer. Four: keys are your cache's API, and a typo fails silently, so centralise them. Five: guards and permission maps are user experience; the server enforces, and you should say so first.`,
        },
      ],
    },
  ],
  sources: [
    {
      title: 'TanStack Query v5: useQuery reference (staleTime, gcTime defaults)',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/framework/react/reference/useQuery.md',
      note: 'Read via Context7. Confirms staleTime default 0, gcTime default 5 minutes and that gcTime Infinity disables collection.',
    },
    {
      title: 'TanStack Query v5 migration guide (isPending, isLoading, keepPreviousData)',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/framework/react/guides/migrating-to-v5.md',
      note: 'Read via Context7. Status loading renamed to pending, new isLoading is isPending and isFetching, keepPreviousData replaced by placeholderData, variables-based optimistic updates.',
    },
    {
      title: 'TanStack Query: optimistic updates guide',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/framework/react/guides/optimistic-updates.md',
      note: 'Read via Context7. The onMutate, cancelQueries, getQueryData, setQueryData, onError rollback and onSettled invalidate pattern.',
    },
    {
      title: 'TanStack Query: QueryClient reference (invalidateQueries)',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/reference/QueryClient.md',
      note: 'Read via Context7. invalidateQueries marks matches invalid and refetches active ones by default; refetchType options.',
    },
    {
      title: 'TanStack Query: query retries and mutations guide',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/framework/react/guides/query-retries.md',
      note: 'Read via Context7. Default retryDelay doubles from 1000 ms up to 30 seconds.',
    },
    {
      title: 'TanStack Query: mutations guide (side effects on mutate)',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/framework/react/guides/mutations.md',
      note: 'Read via Context7. Callbacks passed to mutate do not run if the component unmounts before the mutation finishes; mutation retry defaults to 0.',
    },
    {
      title: 'TanStack Query ESLint rule: stable-query-client',
      url: 'https://github.com/tanstack/query/blob/v5.90.3/docs/eslint/stable-query-client.md',
      note: 'Read via Context7. Shows the useState initialiser form for creating a QueryClient once.',
    },
    {
      title: 'Zustand README: reading and writing state outside components, immer, persist',
      url: 'https://github.com/pmndrs/zustand/blob/main/README.md',
      note: 'Read via Context7 (main branch). getState, setState, subscribe, immer middleware, devtools action names and persist defaults.',
    },
    {
      title: 'React Router: declarative routing and the v7 changelog',
      url: 'https://github.com/remix-run/react-router/blob/main/docs/start/declarative/routing.md',
      note: 'Read via Context7. Pathless layout routes; the v7 changelog states react-router-dom is kept as a re-export of react-router.',
    },
    {
      title: 'axios error handling and AxiosError reference',
      url: 'https://github.com/axios/axios/blob/v1.x/docs/pages/advanced/error-handling.md',
      note: 'Read via Context7. Error codes (ERR_NETWORK, ECONNABORTED, ERR_BAD_RESPONSE), AxiosError properties including isAxiosError. The installed axios source in the repo was also read directly.',
    },
    {
      title: 'nuqs README: history mode, throttling, debounce',
      url: 'https://github.com/47ng/nuqs/blob/next/README.md',
      note: 'Read via Context7. Default history is replace, push is opt-in, limitUrlUpdates with debounce for typing.',
    },
    {
      title: 'MDN: Web Locks API',
      url: 'https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API',
      note: 'Opened. Origin-scoped named locks across tabs and workers, request options, secure contexts only, widely available since March 2022.',
    },
    {
      title: 'MDN: Set-Cookie (SameSite, HttpOnly)',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie',
      note: 'Opened. Lax semantics, what a site is, and that HttpOnly stops reading but not use of the cookie.',
    },
    {
      title: 'Auth0: refresh token rotation and its configuration',
      url: 'https://auth0.com/docs/secure/tokens/refresh-tokens/configure-refresh-token-rotation',
      note: 'Opened, together with the rotation overview page. Reuse detection revokes the token family; the rotation overlap (leeway) setting is disabled by default on the API.',
    },
    {
      title: 'OWASP: Unvalidated Redirects and Forwards cheat sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html',
      note: 'Opened. Avoid user-controlled redirects, otherwise validate and allow-list; framework helpers for local return URLs.',
    },
    {
      title: 'React docs: lazy',
      url: 'https://react.dev/reference/react/lazy',
      note: 'Opened. lazy needs a default export, caches the load, sends rejections to the nearest error boundary, and should be declared at module top level.',
    },
    {
      title: 'React docs: You Might Not Need an Effect',
      url: 'https://react.dev/learn/you-might-not-need-an-effect',
      note: 'Opened. Derived values belong in render, not in state set by an effect; useMemo is for genuinely expensive calculations.',
    },
  ],
}
