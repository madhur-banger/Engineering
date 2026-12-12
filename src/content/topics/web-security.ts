import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'web-security',
  number: 23,
  title: 'Web platform security',
  tier: 'Tier 5 · Frontend depth',
  emoji: '🍪',
  blurb: 'CORS, cookies, CSP, XSS, accessibility.',
  chains: [
    // ───────────────────────── A. SOP and preflight ─────────────────────────
    {
      id: 'ws-sop-preflight',
      title: 'Same-origin policy, CORS and preflight',
      level: 'warmup',
      setup:
        'You are interviewing for a frontend-leaning full-stack role. The interviewer opens with the error every web developer has screenshotted at least once.',
      steps: [
        {
          id: 'ws-sop-preflight-1',
          kind: 'open',
          interviewer:
            'Your React app on app.example.com calls an API on api.example.com and the console says the request was blocked by CORS. Explain what is actually happening, and what CORS is and is not protecting.',
          modelAnswer:
            "The same-origin policy is the browser rule that a page can only read responses from its own origin, meaning scheme, host and port. app.example.com and api.example.com are different origins, so by default my JavaScript can send the request but cannot read the response.\n\nCORS is the opt-in relaxation. The server answers with `Access-Control-Allow-Origin` naming my origin, and the browser then lets my script read the body. The enforcement is entirely in the browser. So CORS protects the user's browser from a malicious page reading data from another site using the user's credentials. It does not protect the server: curl, a backend job or an attacker's script ignores it completely, so it is not an authentication or rate-limiting mechanism.\n\nOne subtlety people miss is that a simple cross-origin request, say a form-style POST, still reaches the server and its side effects happen even if I cannot read the answer. That is why CORS is not a CSRF defence either. When I debug, I look at the network tab first to see whether it was a blocked preflight or a missing header on the actual response.",
          keyPoints: [
            'Origin is scheme plus host plus port',
            'SOP blocks reading the response, not always sending the request',
            'CORS is a server opt-in enforced only by the browser',
            'CORS is not server-side access control and not a CSRF defence',
            'Debugs by checking preflight versus actual response headers',
          ],
          code: {
            lang: 'typescript',
            caption: 'The response header that grants one origin read access.',
            source:
              "// Express: allow exactly one known origin to read responses\napp.use((req, res, next) => {\n  if (req.headers.origin === 'https://app.example.com') {\n    res.setHeader('Access-Control-Allow-Origin', 'https://app.example.com')\n    res.setHeader('Vary', 'Origin')\n  }\n  next()\n})",
          },
        },
        {
          id: 'ws-sop-preflight-2',
          kind: 'mcq',
          bridge: 'Good. Now the part that confuses people: why does one request trigger an extra OPTIONS call and another does not?',
          interviewer:
            'Which of these cross-origin requests will make the browser send a preflight OPTIONS request first?',
          options: [
            {
              text: 'GET with no custom headers',
              why: 'GET with only safelisted headers is a simple request. The browser sends it directly and only checks the response headers.',
            },
            {
              text: 'POST with Content-Type: application/x-www-form-urlencoded',
              why: 'Form-encoded POST is one of the three safelisted content types, so it is a simple request with no preflight.',
            },
            {
              text: 'POST with Content-Type: application/json',
              why: 'application/json is not a safelisted content type, so the request is non-simple and the browser preflights it first.',
            },
            {
              text: 'HEAD with no custom headers',
              why: 'HEAD is one of the safelisted methods (GET, HEAD, POST), so without custom headers it is simple and not preflighted.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ws-sop-preflight-3',
          kind: 'oneword',
          bridge: 'Right, JSON bodies and Authorization headers are the usual triggers. What do we call that extra request?',
          interviewer: 'What is the name for the automatic OPTIONS request a browser sends before a non-simple cross-origin request?',
          accepted: ['preflight', 'preflight request', 'cors preflight'],
          explanation:
            'The preflight asks the server whether the real method and headers are allowed. The server answers with Access-Control-Allow-Methods and Access-Control-Allow-Headers, and Access-Control-Max-Age lets the browser cache the answer, up to a browser-defined cap.',
        },
        {
          id: 'ws-sop-preflight-4',
          kind: 'code-fill',
          bridge: 'Last one. You cannot reproduce it in the browser, so you reproduce the preflight by hand.',
          interviewer: 'Fill in the curl command that simulates the browser preflight for a JSON PUT.',
          lang: 'bash',
          template:
            "curl -i -X ___ https://api.example.com/orders/1 \\\n  -H 'Origin: https://app.example.com' \\\n  -H 'Access-Control-Request-Method: PUT' \\\n  -H 'Access-Control-Request-___: content-type'",
          blanks: [['OPTIONS'], ['Headers']],
          explanation:
            'A preflight is an OPTIONS request carrying Origin, Access-Control-Request-Method and Access-Control-Request-Headers. Look for a 2xx status and matching Access-Control-Allow-* headers in the response.',
        },
      ],
      takeaway:
        'CORS is a browser-enforced, server-declared read permission. Know what triggers preflight, and never mistake it for server-side security.',
    },

    // ───────────────────────── B. Credentialed CORS ─────────────────────────
    {
      id: 'ws-cors-credentials',
      title: 'Credentialed CORS and common misconfigurations',
      level: 'core',
      setup:
        'The interviewer is reviewing a security finding on your API: it was flagged for "overly permissive CORS". They want to see whether you understand why.',
      steps: [
        {
          id: 'ws-cors-credentials-1',
          kind: 'open',
          interviewer:
            'Your SPA sends cookies to the API with fetch and credentials: include. Walk me through what the server must send for that to work, and which CORS configurations are dangerous.',
          modelAnswer:
            "For a credentialed request, the response needs `Access-Control-Allow-Credentials: true` and an `Access-Control-Allow-Origin` that is one specific origin. The browser rejects a wildcard `*` for Allow-Origin when credentials are included, and the same goes for wildcards in the allowed headers and methods lists.\n\nThe dangerous pattern is what developers do to get around that error: they read the Origin request header and echo it back, often with credentials enabled. That is equivalent to a wildcard with cookies. Any attacker site can then make the victim's browser call the API and read the authenticated response. Variants are a sloppy regex such as a suffix match that accepts evil-example.com, trusting the literal string null, and allowing every subdomain when one of them hosts user content.\n\nMy approach is an explicit allowlist per environment, exact string match, and `Vary: Origin` so a shared cache does not serve one origin's headers to another. Even better, I avoid CORS entirely by serving the API under the same origin through the CDN. I would verify with a test that sends a hostile Origin and asserts no Allow-Origin comes back.",
          keyPoints: [
            'Needs Allow-Credentials true plus a specific origin, never *',
            'Echoing the Origin header with credentials is the classic vulnerability',
            'Weak regex or suffix matching and trusting null origin',
            'Exact allowlist per environment plus Vary: Origin',
            'Prefers same-origin deployment so CORS is not needed',
          ],
        },
        {
          id: 'ws-cors-credentials-2',
          kind: 'code-bug',
          bridge: 'You described it well. Here is the middleware that got flagged. Find the line that makes it exploitable.',
          interviewer: 'Click the line that turns this into a credentialed-CORS vulnerability.',
          code: {
            lang: 'typescript',
            source:
              "const allowed = new Set(['https://app.example.com'])\n\napp.use((req, res, next) => {\n  const origin = req.headers.origin\n  res.setHeader('Access-Control-Allow-Origin', origin ?? 'https://app.example.com')\n  res.setHeader('Access-Control-Allow-Credentials', 'true')\n  next()\n})",
          },
          bugLines: [5],
          explanation:
            'The allowlist is declared but never consulted. Line 5 reflects whatever Origin the request carries, and line 6 enables credentials, so any site can read authenticated responses. The reflected value also needs Vary: Origin.',
          fixedSource:
            "const allowed = new Set(['https://app.example.com'])\n\napp.use((req, res, next) => {\n  const origin = req.headers.origin\n  if (origin && allowed.has(origin)) {\n    res.setHeader('Access-Control-Allow-Origin', origin)\n    res.setHeader('Access-Control-Allow-Credentials', 'true')\n    res.setHeader('Vary', 'Origin')\n  }\n  next()\n})",
        },
        {
          id: 'ws-cors-credentials-3',
          kind: 'mcq',
          bridge: 'Fixed. A colleague proposes a quick alternative to avoid maintaining the allowlist.',
          interviewer:
            'The colleague says: set Access-Control-Allow-Origin to * and keep cookie auth, since the API checks the session anyway. What happens?',
          options: [
            {
              text: 'It works, and the session check keeps it secure',
              why: 'The browser does send the cookies, but it refuses to hand the response to your script when Allow-Origin is *. So the app breaks, and the session check does not change that.',
            },
            {
              text: 'Browsers refuse to expose the response to credentialed requests, so the app breaks',
              why: 'Correct. With credentials: include, a wildcard Allow-Origin makes the browser block the read. The fix is a specific origin, not removing credentials.',
            },
            {
              text: 'Browsers silently drop the cookies but the call still succeeds',
              why: 'The failure is on the response side: the browser blocks script access to the response. It is not a silent downgrade to an anonymous call.',
            },
            {
              text: 'It works but only in Chrome',
              why: 'This rule is part of the Fetch standard and enforced by every major browser, not a Chrome quirk.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-cors-credentials-4',
          kind: 'open',
          bridge: 'So how would you stop having this conversation every release?',
          interviewer:
            'You have app.example.com, preview deployments on random hostnames, and a mobile webview. Design the CORS strategy so it stays safe and does not break previews.',
          modelAnswer:
            "First choice: remove cross-origin from the design. If the CDN serves the SPA at `/` and routes `/api/*` to the backend, the browser sees one origin and CORS is irrelevant. That also lets cookies stay SameSite and first-party.\n\nWhere cross-origin is unavoidable, I make the allowlist configuration, not code: a list of exact origins per environment from an environment variable. For previews, I would not use a wildcard. Either the preview hostname is registered in the list when the preview is created, or previews call a preview API on the same origin. A pattern match is acceptable only if it is anchored and strict, for example a fixed prefix and my own domain, because a loose suffix regex is how evil-example.com gets in.\n\nFor non-credentialed public endpoints, a wildcard is fine, since there are no cookies to steal. I would split those routes from the authenticated ones. Then I add an integration test with a hostile origin and monitor for 4xx on OPTIONS after deploys.",
          keyPoints: [
            'Prefers same-origin via CDN path routing',
            'Allowlist as per-environment config, exact matches',
            'No wildcard for credentialed routes, anchored pattern at most',
            'Wildcard acceptable only for public non-credentialed endpoints',
            'Tests with a hostile origin',
          ],
        },
      ],
      takeaway:
        'Credentialed CORS needs one exact origin. Reflecting Origin is a wildcard in disguise. The safest CORS config is no CORS, via same-origin routing.',
    },

    // ───────────────────────── C. Cookie attributes ─────────────────────────
    {
      id: 'ws-cookie-attrs',
      title: 'Cookie attributes for session cookies',
      level: 'warmup',
      setup:
        'The interviewer is hardening login for a web app. They start by looking at the Set-Cookie header your framework emits by default.',
      steps: [
        {
          id: 'ws-cookie-attrs-1',
          kind: 'open',
          interviewer:
            'You issue a session ID in a cookie after login. Which attributes do you set, what does each one defend against, and what do the __Host- and __Secure- prefixes add?',
          modelAnswer:
            "I set `HttpOnly` so JavaScript cannot read the cookie, which limits what an XSS bug can steal. I set `Secure` so it is only sent over HTTPS. `SameSite=Lax` or `Strict` controls whether it rides along on cross-site requests, which is my first layer against CSRF. I set `Path=/` and a sensible expiry, and for a session I would prefer a short idle timeout with a server-side revocable session.\n\nOn Domain: if I omit it, the cookie is host-only and goes only to the exact host that set it. Setting `Domain=example.com` shares it with every subdomain, which widens the blast radius if any subdomain is compromised or takes user content.\n\nThe prefixes are enforced by the browser. `__Secure-` requires the Secure attribute. `__Host-` is stricter: Secure, Path=/, and no Domain attribute, so it is locked to one host and a sibling subdomain cannot overwrite it. For a session cookie I would name it `__Host-sid`.\n\nHttpOnly does not stop XSS itself. An attacker script can still make authenticated requests in the page. It only prevents exfiltrating the raw token.",
          keyPoints: [
            'HttpOnly limits token theft by XSS, not XSS itself',
            'Secure for HTTPS only, SameSite for cross-site sending',
            'Omit Domain for host-only cookies',
            '__Host- needs Secure, Path=/, no Domain',
            'Short, server-revocable sessions',
          ],
          code: {
            lang: 'text',
            caption: 'A hardened session cookie.',
            source: 'Set-Cookie: __Host-sid=9f2c...; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=28800',
          },
        },
        {
          id: 'ws-cookie-attrs-2',
          kind: 'oneword',
          bridge: 'Good. Quick one to check the vocabulary.',
          interviewer: 'Which cookie attribute stops document.cookie from returning the value?',
          accepted: ['HttpOnly', 'http only', 'http-only'],
          explanation:
            'HttpOnly hides the cookie from document.cookie and other script APIs while still sending it on requests. It reduces token theft after an XSS but does not prevent the attacker from acting as the user in the page.',
        },
        {
          id: 'ws-cookie-attrs-3',
          kind: 'code-bug',
          bridge: 'Here is the login handler from a teammate. One option undoes your CSRF layer.',
          interviewer: 'Which line weakens the cookie for a normal first-party app?',
          code: {
            lang: 'typescript',
            source:
              "res.cookie('__Host-sid', sessionId, {\n  httpOnly: true,\n  secure: true,\n  sameSite: 'none',\n  path: '/',\n  maxAge: 1000 * 60 * 60 * 8,\n})",
          },
          bugLines: [4],
          explanation:
            'SameSite=None makes the cookie go on every cross-site request, removing the browser-level CSRF protection. A first-party session should use Lax, or Strict if the UX allows. None is only for deliberate cross-site embeds, and it requires Secure.',
          fixedSource:
            "res.cookie('__Host-sid', sessionId, {\n  httpOnly: true,\n  secure: true,\n  sameSite: 'lax',\n  path: '/',\n  maxAge: 1000 * 60 * 60 * 8,\n})",
        },
        {
          id: 'ws-cookie-attrs-4',
          kind: 'mcq',
          bridge: 'Right. Last, the Domain trap.',
          interviewer:
            'Your session cookie is set with Domain=example.com. A marketing team launches blog.example.com with user comments. What is the new risk?',
          options: [
            {
              text: 'None, because the cookie is HttpOnly',
              why: 'HttpOnly blocks script reads, but the browser still sends the cookie to every subdomain, so a request from the blog origin or a compromised subdomain still carries it.',
            },
            {
              text: 'The blog receives the session cookie on its requests, and a compromised subdomain can also set or overwrite cookies for the parent domain',
              why: 'Correct. A domain cookie is shared with all subdomains, widening the trust boundary. A host-only __Host- cookie avoids that and blocks overwrite from siblings.',
            },
            {
              text: 'The cookie stops working because subdomains cannot read it',
              why: 'The opposite is true: Domain=example.com is what makes it readable by sibling subdomains. The risk is over-sharing, not breakage.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Session cookies: __Host- prefix, HttpOnly, Secure, SameSite=Lax, no Domain. HttpOnly limits theft, not the damage an XSS can do in-page.',
    },

    // ───────────────────────── D. SameSite and third-party cookies ─────────────────────────
    {
      id: 'ws-samesite',
      title: 'SameSite semantics and third-party cookies',
      level: 'deep',
      setup:
        'The interviewer works on an embedded checkout widget and has been burned by browser cookie changes. They want precise answers.',
      steps: [
        {
          id: 'ws-samesite-1',
          kind: 'open',
          interviewer:
            'People mix up same-origin and same-site. Explain the difference, how SameSite=Strict, Lax and None behave, and how third-party cookie restrictions affect an embedded widget.',
          modelAnswer:
            "Same-origin compares scheme, host and port. Same-site is looser: it compares the registrable domain, the eTLD+1, so app.example.com and api.example.com are cross-origin but same-site. Browsers also take the scheme into account for schemeful same-site. That is why a cookie with SameSite can still go to a sibling subdomain.\n\n`Strict` sends the cookie only on same-site requests, so even clicking a link from another site arrives logged out. `Lax` additionally sends it on top-level navigations with safe methods, so a link click works, but a cross-site POST form, fetch or iframe does not. Modern browsers treat a cookie with no SameSite attribute as Lax. `None` sends it everywhere but must also be Secure.\n\nFor an embedded widget, the cookie is third-party, so it needs `SameSite=None; Secure`. Safari and Firefox block third-party cookies by default, and Chrome's plans have shifted several times, so I would design as if they are unavailable: use CHIPS with the `Partitioned` attribute for per-embedding-site state, the Storage Access API where a user gesture is possible, or a redirect and token flow instead of ambient cookies.",
          keyPoints: [
            'Same-site is registrable domain, same-origin is scheme+host+port',
            'Strict versus Lax: top-level GET navigation difference',
            'Missing attribute behaves as Lax in modern browsers',
            'None requires Secure and is the third-party case',
            'Plans for blocked third-party cookies: Partitioned, Storage Access, token flow',
          ],
        },
        {
          id: 'ws-samesite-2',
          kind: 'mcq',
          bridge: 'Good. Apply it. A user is on evil.test and the cookie is SameSite=Lax for bank.example.',
          interviewer: 'Which request from evil.test will still carry the bank.example Lax cookie?',
          options: [
            {
              text: 'An auto-submitted hidden form POST to bank.example',
              why: 'A cross-site POST is not a top-level GET navigation, so the Lax cookie is withheld.',
            },
            {
              text: 'An img tag loading a URL on bank.example',
              why: 'Subresource requests like images, scripts and iframes are cross-site subrequests, so Lax cookies are not sent.',
            },
            {
              text: 'The user clicking a normal link to a GET URL on bank.example',
              why: 'Correct. A top-level navigation with a safe method sends Lax cookies. That is why state-changing GET endpoints are still dangerous.',
            },
            {
              text: 'A fetch with credentials: include to bank.example',
              why: 'A cross-site fetch is a subrequest, not a top-level navigation, so a Lax cookie is not attached.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ws-samesite-3',
          kind: 'oneword',
          bridge: 'Exactly, and that GET case is where teams get hurt. What does the browser do when the attribute is missing?',
          interviewer: 'In modern browsers, which SameSite mode is applied to a cookie that does not specify one?',
          accepted: ['Lax', 'SameSite=Lax'],
          explanation:
            'Browsers default unspecified cookies to Lax. Chrome historically carved out a short grace period for POST on new cookies, but you should always set the attribute explicitly rather than rely on the default.',
        },
        {
          id: 'ws-samesite-4',
          kind: 'code-fill',
          bridge: 'So for the widget, how do you keep state per embedding site without a shared third-party cookie?',
          interviewer: 'Fill in the Set-Cookie header for a partitioned third-party cookie.',
          lang: 'text',
          template: 'Set-Cookie: __Host-widget=abc123; Path=/; Secure; SameSite=___; ___',
          blanks: [['None'], ['Partitioned']],
          explanation:
            'CHIPS cookies use SameSite=None; Secure; Partitioned. The browser keys the cookie by the top-level site, so the widget gets separate storage per embedding site and cannot be used for cross-site tracking.',
        },
      ],
      takeaway:
        'Same-site is eTLD+1, not origin. Lax allows top-level GET navigations. Design embeds for a world without shared third-party cookies.',
    },

    // ───────────────────────── E. CSRF ─────────────────────────
    {
      id: 'ws-csrf',
      title: 'CSRF defences for cookie-authenticated apps',
      level: 'core',
      setup:
        'The interviewer is asking you to move an SPA from tokens in localStorage to cookies, and wants to know how you keep CSRF out.',
      steps: [
        {
          id: 'ws-csrf-1',
          kind: 'open',
          interviewer:
            'Explain how CSRF works, why cookie auth is exposed to it and header-token auth is not, and what layers you use to defend against it.',
          modelAnswer:
            "CSRF happens because browsers attach cookies automatically. If I am logged in to a bank and visit a hostile page, that page can make my browser send a request to the bank, and the cookie rides along. The attacker cannot read the response, but the state change, such as a transfer or email change, happens. Auth sent by JavaScript in an Authorization header is not attached automatically, so it is not exposed to CSRF, though it is exposed to XSS theft instead.\n\nI defend in layers. First, `SameSite=Lax` or `Strict` on the session cookie removes most cross-site sending. Second, state changes only on POST, PUT, PATCH or DELETE, never GET. Third, a synchronizer token or a signed double-submit token that the SPA reads and echoes in a custom header. Fourth, server-side checks of the `Origin` header, or Fetch Metadata `Sec-Fetch-Site`, rejecting cross-site unsafe requests.\n\nI would not rely on one thing. SameSite alone has gaps for sibling subdomains and older browsers, and a CORS config does not stop simple requests from being sent. I would test it by replaying a request from a different origin and expecting a 403.",
          keyPoints: [
            'Browser attaches cookies automatically, so cross-site requests are authenticated',
            'Header-based tokens are not ambient, but are exposed to XSS',
            'SameSite plus no state change on GET',
            'Synchronizer or signed double-submit token in a custom header',
            'Origin or Sec-Fetch-Site validation, defence in depth',
          ],
        },
        {
          id: 'ws-csrf-2',
          kind: 'code-bug',
          bridge: 'Good list. Here is a handler from the codebase. What does the Lax cookie not protect?',
          interviewer: 'Click the line that creates a CSRF hole even with SameSite=Lax cookies.',
          code: {
            lang: 'typescript',
            source:
              "app.get('/account/email/change', requireSession, async (req, res) => {\n  await users.updateEmail(req.session.userId, String(req.query.email))\n  res.redirect('/account')\n})",
          },
          bugLines: [1],
          explanation:
            'A state-changing GET is sent with Lax cookies when the victim clicks a link or is redirected, because it is a top-level navigation. Make it a POST with a CSRF token or Origin check. Safe methods must be side-effect free.',
          fixedSource:
            "app.post('/account/email/change', requireSession, verifyCsrf, async (req, res) => {\n  await users.updateEmail(req.session.userId, String(req.body.email))\n  res.redirect(303, '/account')\n})",
        },
        {
          id: 'ws-csrf-3',
          kind: 'mcq',
          bridge: 'Right. A teammate proposes a shortcut for the JSON API.',
          interviewer:
            'They say: our API only accepts JSON, and HTML forms cannot send JSON, so we do not need CSRF protection. What is the best response?',
          options: [
            {
              text: 'Correct, a JSON-only API is immune to CSRF',
              why: 'Forms cannot send application/json, but they can send text/plain with a JSON-looking body, and servers that parse leniently or skip the Content-Type check are exposed.',
            },
            {
              text: 'Not reliable: enforce the content type strictly, but still use SameSite plus a token or Origin check',
              why: 'Correct. Content-Type enforcement helps, but it is an incidental property that breaks with lenient parsers or later changes. Defence in depth is the safe answer.',
            },
            {
              text: 'Wrong, because JSON bodies are always sent without preflight',
              why: 'application/json cross-origin requests do trigger a preflight, which is exactly why strict content-type checks help. The claim is backwards.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-csrf-4',
          kind: 'open',
          bridge: 'So give me the concrete design for the SPA.',
          interviewer:
            'Sketch the CSRF flow for an SPA on app.example.com talking to /api on the same origin, using an HttpOnly session cookie. What is the token flow, and how do you handle logout and token rotation?',
          modelAnswer:
            "On login the server creates the session and sets the HttpOnly `__Host-sid` cookie with SameSite=Lax. Along with it, it returns a CSRF token. That token is tied to the session, for example an HMAC of the session ID with a server secret, and is delivered either in the login response body or in a non-HttpOnly cookie that the SPA can read.\n\nThe SPA stores it in memory and sends it on every unsafe request in a header like `X-CSRF-Token`. The server recomputes or looks it up and rejects with 403 on mismatch. A cross-site attacker cannot read my cookie or response because of the same-origin policy, so they cannot forge the header, and a custom header would also trigger a preflight that fails.\n\nI rotate the token with the session on login and privilege change, and delete both on logout. On top of that I check `Origin` or `Sec-Fetch-Site` on unsafe methods as a second gate, and I keep GET free of side effects. I would log CSRF rejections: a spike means either a bug in a client or an attack.",
          keyPoints: [
            'Token bound to the session, not just a random cookie value',
            'Sent via custom header on unsafe methods only',
            'Attacker cannot read the token because of the same-origin policy',
            'Rotate on login and privilege change, clear on logout',
            'Origin or Fetch Metadata check as second layer, log rejections',
          ],
          code: {
            lang: 'typescript',
            caption: 'Session-bound token verification.',
            source:
              "import { createHmac, timingSafeEqual } from 'node:crypto'\n\nexport function csrfToken(sessionId: string, secret: string) {\n  return createHmac('sha256', secret).update(sessionId).digest('base64url')\n}\n\nexport function verifyCsrf(sessionId: string, secret: string, supplied = '') {\n  const a = Buffer.from(csrfToken(sessionId, secret))\n  const b = Buffer.from(supplied)\n  return a.length === b.length && timingSafeEqual(a, b)\n}",
          },
        },
      ],
      takeaway:
        'Cookies are ambient, so layer SameSite, no side-effecting GETs, a session-bound token in a custom header, and Origin checks.',
    },

    // ───────────────────────── F. Security headers ─────────────────────────
    {
      id: 'ws-sec-headers',
      title: 'HSTS, nosniff, Referrer-Policy and framing',
      level: 'warmup',
      setup:
        'A pen-test report on your site lists missing security headers. The interviewer asks you to explain, not just list, them.',
      steps: [
        {
          id: 'ws-sec-headers-1',
          kind: 'open',
          interviewer:
            'The report says we are missing HSTS, X-Content-Type-Options, Referrer-Policy and framing protection. What does each one do, and what value would you ship?',
          modelAnswer:
            "`Strict-Transport-Security` tells the browser to only talk to this host over HTTPS for the max-age period. That blocks SSL-stripping downgrade attacks after the first visit. I would ship `max-age=63072000; includeSubDomains; preload`, but only after making sure every subdomain really supports HTTPS, because includeSubDomains and preload are hard to undo.\n\n`X-Content-Type-Options: nosniff` stops the browser from guessing a MIME type, so an uploaded file served as text cannot be executed as a script or style. It is cheap and has no downside when Content-Type headers are correct.\n\n`Referrer-Policy` controls how much of the URL is leaked in the Referer header. `strict-origin-when-cross-origin` is the sensible default: full URL for same-origin, origin only cross-site, and nothing on a downgrade to HTTP. That keeps tokens or IDs in paths and query strings from leaking to third parties.\n\nFor framing, the modern control is CSP `frame-ancestors`, for example `'none'` or `'self'`, which prevents clickjacking. X-Frame-Options is the legacy equivalent I would add for old browsers. I would check the result with a header scanner and in the browser dev tools.",
          keyPoints: [
            'HSTS forces HTTPS, with caution around includeSubDomains and preload',
            'nosniff prevents MIME sniffing execution',
            'Referrer-Policy limits URL leakage, strict-origin-when-cross-origin',
            'frame-ancestors for clickjacking, X-Frame-Options as legacy fallback',
            'Verifies with a scanner or dev tools',
          ],
          code: {
            lang: 'text',
            caption: 'A reasonable baseline set.',
            source:
              'Strict-Transport-Security: max-age=63072000; includeSubDomains; preload\nX-Content-Type-Options: nosniff\nReferrer-Policy: strict-origin-when-cross-origin\nContent-Security-Policy: frame-ancestors \'none\'',
          },
        },
        {
          id: 'ws-sec-headers-2',
          kind: 'mcq',
          bridge: 'Fine. Now what exactly does HSTS protect, and what does it not?',
          interviewer: 'A user types example.com for the very first time on a hostile Wi-Fi. HSTS has never been seen by their browser. What happens?',
          options: [
            {
              text: 'HSTS applies immediately because the server sends the header on every response',
              why: 'The browser only learns the policy from a response, and that first response could have been tampered with over HTTP. HSTS protects visits after the first.',
            },
            {
              text: 'The first plain-HTTP request is still vulnerable, which is the gap that the preload list closes',
              why: 'Correct. Trust on first use is the weakness. Preloading the domain in browsers lets them upgrade even the first visit.',
            },
            {
              text: 'HSTS is ignored because it is sent over HTTP',
              why: 'HSTS is in fact ignored when received over plain HTTP, but the point of the question is the first visit, where the risk comes from the unprotected initial request.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-sec-headers-3',
          kind: 'code-fill',
          bridge: 'Good. Write the header you would put on the production domain.',
          interviewer: 'Complete the HSTS header with the two directives that cover subdomains and the preload list.',
          lang: 'text',
          template: 'Strict-Transport-Security: max-age=63072000; ___; ___',
          blanks: [['includeSubDomains'], ['preload']],
          explanation:
            'includeSubDomains extends the policy to every subdomain, and preload signals consent to be included in the browser preload list. Both are hard to reverse, so verify all subdomains serve HTTPS first.',
        },
        {
          id: 'ws-sec-headers-4',
          kind: 'oneword',
          bridge: 'Last one: the clickjacking piece.',
          interviewer: 'Which CSP directive controls which sites may embed your page in a frame, replacing X-Frame-Options?',
          accepted: ['frame-ancestors', 'frame ancestors', 'frameancestors'],
          explanation:
            'frame-ancestors lists the origins allowed to embed the page. It must be delivered as an HTTP header, as it is ignored in a meta tag. frame-src is the opposite direction: what your page may embed.',
        },
      ],
      takeaway:
        'HSTS forces HTTPS (mind subdomains and preload), nosniff stops MIME guessing, Referrer-Policy limits leakage, frame-ancestors prevents clickjacking.',
    },

    // ───────────────────────── G. CSP ─────────────────────────
    {
      id: 'ws-csp',
      title: 'Designing a strict Content Security Policy',
      level: 'deep',
      setup:
        'The interviewer owns a SPA whose CSP is currently "allow everything inline" and wants you to make it genuinely protective.',
      steps: [
        {
          id: 'ws-csp-1',
          kind: 'open',
          interviewer:
            'What does CSP actually protect against, why do allowlist-based policies with host names tend to fail, and what does a strict policy look like?',
          modelAnswer:
            "CSP is a defence in depth layer: if an attacker manages to inject markup, the policy stops the browser from running inline scripts or loading scripts from places I did not approve. It reduces XSS impact. It does not fix the injection.\n\nHost-based allowlists fail in practice. Allowing a big CDN or a JSONP-capable domain lets an attacker find a script gadget or a library hosted there that executes arbitrary code. And `unsafe-inline` for scripts removes most of the value, because injected inline scripts are exactly the attack.\n\nA strict policy is nonce or hash based. Each response gets a fresh unguessable nonce, the policy says `script-src 'nonce-R4nd0m' 'strict-dynamic'`, and only script tags carrying that nonce run. `strict-dynamic` lets those trusted scripts load further scripts without host lists. I add `object-src 'none'` and `base-uri 'none'`, plus `frame-ancestors` for framing. For a static SPA served from a CDN without a per-request server, I use hashes of the inline scripts, because a nonce only works if the HTML is rewritten per response, which defeats caching unless you add an edge function. I roll it out report-only first.",
          keyPoints: [
            'CSP limits impact of injection, it is not a fix for XSS',
            'Host allowlists are bypassable through JSONP and gadgets',
            'unsafe-inline defeats script protection',
            'Nonce or hash plus strict-dynamic, object-src none, base-uri none',
            'Rollout through report-only mode',
          ],
          code: {
            lang: 'text',
            caption: 'A strict, nonce-based policy.',
            source:
              "Content-Security-Policy: script-src 'nonce-R4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
          },
        },
        {
          id: 'ws-csp-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the policy that shipped last quarter. Where is the hole?',
          interviewer: 'Click the directive that guts the script protection.',
          code: {
            lang: 'typescript',
            source:
              "const csp = [\n  \"default-src 'self'\",\n  \"script-src 'self' 'unsafe-inline' https://cdn.example.com\",\n  \"object-src 'none'\",\n  \"base-uri 'none'\",\n].join('; ')",
          },
          bugLines: [3],
          explanation:
            "'unsafe-inline' allows any injected inline script or event handler to run, which negates CSP for XSS. The host allowlist does not help either, since any script gadget on an allowed host is a bypass. Replace it with a per-response nonce (or hashes) plus strict-dynamic. Note that browsers ignore unsafe-inline when a nonce or hash is present, so the nonce alone also disarms it in modern browsers, but drop it anyway for clarity.",
          fixedSource:
            "const csp = (nonce: string) => [\n  \"default-src 'self'\",\n  \"script-src 'nonce-\" + nonce + \"' 'strict-dynamic'\",\n  \"object-src 'none'\",\n  \"base-uri 'none'\",\n].join('; ')",
        },
        {
          id: 'ws-csp-3',
          kind: 'code-fill',
          bridge: 'Now write the strict one from memory.',
          interviewer: 'Fill in the directives that make a nonce-based policy trust dynamically loaded scripts and kill plugins.',
          lang: 'text',
          template:
            "Content-Security-Policy: script-src 'nonce-R4nd0m' ___; object-src ___; base-uri 'none'",
          blanks: [["'strict-dynamic'"], ["'none'"]],
          explanation:
            "'strict-dynamic' lets a nonced script load further scripts without host allowlists. object-src 'none' blocks legacy plugin content, a classic bypass vector. Together with base-uri 'none' it closes the usual gaps.",
        },
        {
          id: 'ws-csp-4',
          kind: 'open',
          bridge: 'Good. Now the rollout. A broken CSP takes the site down for users.',
          interviewer:
            'How do you roll out a strict CSP on a production SPA with several third-party scripts, without breaking checkout?',
          modelAnswer:
            "I start by shipping `Content-Security-Policy-Report-Only` with the target policy and a reporting endpoint, so violations are logged but nothing is blocked. I let that run through a full business cycle, group the reports by directive and blocked URL, and filter out noise from browser extensions.\n\nThen I fix the real findings: remove inline handlers, add nonces to legitimate inline scripts, and move third-party tags behind a nonced loader or a tag manager that I control. Anything I cannot justify, such as an old analytics script, gets removed or isolated.\n\nFor a static SPA behind a CDN, there is no server to mint nonces, so I would use script hashes for the few inline blocks, or rewrite HTML with nonces at the edge if hashes do not fit. Then I enforce on a small percentage of traffic or one route first, keeping the report-only header on the stricter policy in parallel. I measure the violation rate and checkout conversion before widening. Rollback is a header change, so I keep it a config toggle, not a code deploy. Finally, I keep reporting on permanently, since new third-party scripts are the regression risk.",
          keyPoints: [
            'Report-Only first with a reporting endpoint',
            'Triage violations, ignore extension noise',
            'Nonces or hashes, third-party tags under control',
            'Build-time hashes for static hosting, edge nonce rewriting only if needed',
            'Staged enforcement, rollback as config, ongoing monitoring',
          ],
        },
      ],
      takeaway:
        'CSP limits XSS impact. Use nonces plus strict-dynamic, avoid unsafe-inline and host allowlists, and roll out in report-only mode first.',
    },

    // ───────────────────────── H. XSS in React ─────────────────────────
    {
      id: 'ws-xss-react',
      title: 'XSS in React apps: where escaping stops',
      level: 'core',
      setup:
        'A candidate on the team said "React is immune to XSS". The interviewer wants you to take that claim apart.',
      steps: [
        {
          id: 'ws-xss-react-1',
          kind: 'open',
          interviewer:
            'Is React immune to XSS? Explain what it does by default, and list the places where an injection still gets through.',
          modelAnswer:
            "No. React escapes values embedded in JSX text and attribute values, so rendering `{user.name}` produces a text node, not markup. That kills the classic reflected and stored script-in-text case by default.\n\nThe holes are where I opt out or where escaping does not apply. First, `dangerouslySetInnerHTML`: whatever string I give it is parsed as HTML. If it comes from a user or a CMS I must sanitize it with something like DOMPurify, ideally with a strict allowlist. Second, URL-bearing attributes: `href={user.website}` with a `javascript:` URL executes on click, because escaping text does not validate a scheme. I validate to http or https. Third, third-party scripts and tags, which run with full page privileges, so a compromised vendor is my XSS. Fourth, server rendering: embedding JSON into a script tag without escaping `<` lets `</script>` break out. There are also direct DOM writes like `innerHTML`, `eval`, and libraries that use them.\n\nMy mitigations are sanitization at the boundary, URL scheme checks, a strict CSP, and Trusted Types where supported.",
          keyPoints: [
            'JSX escapes text and attribute values by default',
            'dangerouslySetInnerHTML needs a sanitizer such as DOMPurify',
            'javascript: URLs in href are not blocked by escaping',
            'Third-party scripts and SSR JSON embedding are injection paths',
            'CSP and Trusted Types as defence in depth',
          ],
        },
        {
          id: 'ws-xss-react-2',
          kind: 'code-bug',
          bridge: 'Good list. Here is a profile card from our codebase. One line is exploitable.',
          interviewer: 'Click the line that lets a user run script by clicking their own profile link.',
          code: {
            lang: 'tsx',
            source:
              "function Profile({ user }: { user: { name: string; website: string } }) {\n  return (\n    <div>\n      <a href={user.website}>{user.name}</a>\n    </div>\n  )\n}",
          },
          bugLines: [4],
          explanation:
            'A value such as javascript:alert(document.cookie) in href is not escaped away and runs when clicked. Validate the URL scheme against an allowlist of http and https before rendering, and fall back to no link.',
          fixedSource:
            "function safeHref(url: string) {\n  try {\n    const u = new URL(url)\n    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined\n  } catch {\n    return undefined\n  }\n}\n\nfunction Profile({ user }: { user: { name: string; website: string } }) {\n  const href = safeHref(user.website)\n  return (\n    <div>\n      {href ? <a href={href}>{user.name}</a> : user.name}\n    </div>\n  )\n}",
        },
        {
          id: 'ws-xss-react-3',
          kind: 'mcq',
          bridge: 'Right. Now a CMS case. The marketing team sends HTML snippets.',
          interviewer: 'You must render CMS-authored HTML. Which approach is the safest?',
          options: [
            {
              text: 'Strip script tags with a regex and then use dangerouslySetInnerHTML',
              why: 'Regex sanitizing is famously bypassable: event handlers, SVG, malformed tags and encoding tricks all get past it. Use a maintained parser-based sanitizer.',
            },
            {
              text: 'Sanitize with an allowlist-based library such as DOMPurify on the trusted boundary, then render, with a strict CSP behind it',
              why: 'Correct. A parser-based sanitizer with a tag and attribute allowlist, plus CSP as defence in depth, is the standard approach. Prefer sanitizing when it is stored or just before render, consistently.',
            },
            {
              text: 'Escape the HTML with encodeURIComponent and render it',
              why: 'URL encoding does not make HTML safe, and it would just display garbage. HTML escaping would show the tags as text instead of rendering them.',
            },
            {
              text: 'Trust it because only employees can edit the CMS',
              why: 'Accounts get phished and CMS pages get pasted from elsewhere. Insider-authored does not mean safe, and a compromised editor becomes site-wide XSS.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-xss-react-4',
          kind: 'open',
          bridge: 'Fine. Zoom out to the supply side. Our page loads six vendor scripts.',
          interviewer:
            'How do you manage the XSS risk from third-party scripts such as analytics, chat widgets and tag managers?',
          modelAnswer:
            "A third-party script runs with the full authority of my origin, so I treat each one as code I am shipping. First I question whether it is needed. Each vendor gets an owner and a reason, and unused tags are removed.\n\nWhere possible, I isolate. A chat widget can often live in a sandboxed iframe served from a different origin, so it cannot touch my DOM or cookies. For scripts that must run in the page, I load them with a nonce under a strict CSP and use `Subresource Integrity` for pinned, versioned files, which protects against a CDN being tampered with. SRI does not work for scripts the vendor changes in place, so for those I rely on a contract, monitoring and limiting what they can reach: connect-src and form-action restrict where data can be sent.\n\nI keep sensitive pages, like checkout and login, free of marketing tags where the business allows. I would also monitor with CSP reports and a periodic inventory comparison, so a new third-party domain showing up is noticed. The tag manager deserves special care, because whoever can edit it can inject arbitrary code into production.",
          keyPoints: [
            'Treats every third-party script as first-party code risk',
            'Sandboxed cross-origin iframes where possible',
            'Nonce under strict CSP and SRI for pinned files',
            'connect-src and form-action limit exfiltration',
            'Keeps sensitive pages clean, monitors new domains, locks down tag manager access',
          ],
          code: {
            lang: 'yaml',
            caption: 'Illustrative: pinned third-party script with SRI (HTML shown as text).',
            source:
              '# <script src="https://cdn.vendor.com/lib@1.4.2/lib.min.js"\n#   integrity="sha384-BASE64HASH"\n#   crossorigin="anonymous" nonce="R4nd0m"></script>',
          },
        },
      ],
      takeaway:
        'React escapes text and attributes, not HTML you opt into, URL schemes, SSR JSON or third-party scripts. Sanitize, validate URLs, and back it with CSP.',
    },

    // ───────────────────────── I. Storage and tokens ─────────────────────────
    {
      id: 'ws-storage-tokens',
      title: 'Browser storage and where tokens belong',
      level: 'core',
      setup:
        'The interviewer inherits an SPA that stores a JWT in localStorage and wants your recommendation.',
      steps: [
        {
          id: 'ws-storage-tokens-1',
          kind: 'open',
          interviewer:
            'Compare localStorage, sessionStorage, cookies and IndexedDB. What is each one for, and what are the security and performance trade-offs?',
          modelAnswer:
            "`localStorage` is a synchronous key-value store, roughly 5 MB per origin, persistent across tabs and restarts. It is easy, but it blocks the main thread, holds only strings, and is readable by any script on the page, so it is a poor place for secrets. `sessionStorage` has the same API, scoped to one tab and cleared when it closes. Good for wizard state.\n\n`Cookies` are the only one sent to the server automatically, which is what makes them right for sessions. They are small, around 4 KB each, and add bytes to every matching request. With HttpOnly, Secure and SameSite they are the best place for a session credential, with CSRF as the price.\n\n`IndexedDB` is asynchronous, transactional, handles structured data and blobs, and has much larger quotas. It suits offline data, caches and drafts. It is also script-readable, so no secrets.\n\nMy rule: credentials in HttpOnly cookies, user preferences in localStorage, large or offline data in IndexedDB, and ephemeral per-tab state in sessionStorage. I also assume anything in web storage can be wiped by the browser or user.",
          keyPoints: [
            'localStorage is synchronous, string-only, script-readable',
            'sessionStorage is per-tab',
            'Cookies are sent automatically, size-limited, can be HttpOnly',
            'IndexedDB is async, large, structured, still script-readable',
            'Rule of thumb: credentials in HttpOnly cookies',
          ],
        },
        {
          id: 'ws-storage-tokens-2',
          kind: 'mcq',
          bridge: 'Good. Now let us argue about the JWT in localStorage.',
          interviewer: 'What is the strongest argument against keeping a long-lived access token in localStorage?',
          options: [
            {
              text: 'It is not encrypted on disk',
              why: 'Disk encryption is an OS-level concern and not the main issue. The practical threat is script access, not someone reading the browser profile.',
            },
            {
              text: 'Any XSS, including one in a third-party script, can read and exfiltrate it, and the stolen token works from the attacker machine',
              why: 'Correct. HttpOnly cookies cannot be read by script. A bearer token in localStorage can be copied out and reused elsewhere until it expires.',
            },
            {
              text: 'It is slower than cookies',
              why: 'Performance is not the deciding factor. Synchronous storage reads are small, and cookies add bytes to every request.',
            },
            {
              text: 'It is cleared when the tab closes',
              why: 'That describes sessionStorage. localStorage persists across restarts, which actually lengthens the theft window.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-storage-tokens-3',
          kind: 'oneword',
          bridge: 'Agreed. Name the pattern where the browser never holds the token at all.',
          interviewer: 'In an architecture where a server-side component holds the OAuth tokens and gives the browser only a session cookie, what is that component usually called? (Three letters.)',
          accepted: ['BFF', 'backend for frontend', 'backend-for-frontend'],
          explanation:
            'A backend-for-frontend terminates the OAuth flow, stores tokens server-side, and exposes a same-origin API to the SPA protected by an HttpOnly session cookie. The tokens never reach JavaScript.',
        },
        {
          id: 'ws-storage-tokens-4',
          kind: 'open',
          bridge: 'So plan the migration for us.',
          interviewer:
            'We have 200k logged-in users with tokens in localStorage. How do you migrate to HttpOnly cookie auth without logging everyone out or breaking mobile clients?',
          modelAnswer:
            "I would make the server accept both for a transition window. Step one: add cookie-based session support alongside the existing Authorization header, so old clients keep working. Mobile clients keep using bearer tokens, since they have secure storage and no cookie jar semantics to rely on.\n\nStep two: ship the SPA change. On load, if a legacy token exists in localStorage, the SPA calls a one-time exchange endpoint, sending the token. The server validates it, sets the `__Host-sid` HttpOnly cookie, and returns a CSRF token. The SPA then deletes the localStorage token. Users stay logged in with no prompt.\n\nStep three: add CSRF defence before enabling cookie auth, since that is the new risk: SameSite=Lax, a token header and an Origin check. Step four: after most clients have migrated, measure the share of requests using the legacy header on the web audience and turn off the localStorage path.\n\nI would roll out behind a flag at one percent, watch error rates, 401s and login funnel, and keep a rollback. I would also shorten token lifetime and add server-side revocation, since the old tokens are exposed until they expire.",
          keyPoints: [
            'Dual-accept window so old clients keep working',
            'One-time exchange endpoint, then delete the localStorage token',
            'CSRF protection added before cookie auth is enabled',
            'Mobile clients stay on bearer tokens',
            'Feature flag rollout, metrics, rollback, revocation',
          ],
        },
      ],
      takeaway:
        'Keep credentials out of script-readable storage. HttpOnly cookies (or a BFF) trade XSS theft for CSRF, which you can defend against.',
    },

    // ───────────────────────── J. HTTP cache and ETag ─────────────────────────
    {
      id: 'ws-http-cache',
      title: 'HTTP cache headers and ETag revalidation',
      level: 'core',
      setup:
        'After a deploy, some users still see the old UI. The interviewer asks you to reason about caching headers.',
      steps: [
        {
          id: 'ws-http-cache-1',
          kind: 'open',
          interviewer:
            'Users report seeing a stale version of the app for hours after a deploy. Explain how the HTTP cache decides, how ETag revalidation works, and what headers you would set for HTML versus hashed JS bundles.',
          modelAnswer:
            "The browser stores a response and, while it is fresh according to `Cache-Control: max-age`, reuses it without contacting the server. Once stale, it can revalidate. If the response had an `ETag`, the browser sends `If-None-Match` with that value. If the resource is unchanged, the server returns `304 Not Modified` with no body, and the browser reuses its copy. That saves bandwidth, not a round trip.\n\nThe stale UI is almost always the HTML or entry file having a long max-age, so the browser never learns about the new hashed bundle names. My policy: hashed, content-addressed assets such as `app.3f9a1c.js` get `Cache-Control: public, max-age=31536000, immutable`, because a changed file has a new URL. The HTML shell and anything not fingerprinted get `Cache-Control: no-cache`, which means store but always revalidate, so they cost a cheap 304 and deploys appear immediately.\n\nI would verify in dev tools that the HTML shows a revalidation and the bundles come from cache. If a CDN sits in front, I also check the CDN cache key and invalidate the HTML path on deploy.",
          keyPoints: [
            'max-age freshness, then revalidation with ETag and If-None-Match',
            '304 saves bandwidth but still costs a round trip',
            'Stale UI usually caused by long-cached HTML or unhashed assets',
            'Immutable long max-age for fingerprinted files, no-cache for HTML',
            'Checks CDN cache behaviour and invalidation',
          ],
          code: {
            lang: 'text',
            caption: 'Revalidation exchange.',
            source:
              'GET /index.html\nIf-None-Match: "v42"\n\nHTTP/1.1 304 Not Modified\nETag: "v42"\nCache-Control: no-cache',
          },
        },
        {
          id: 'ws-http-cache-2',
          kind: 'mcq',
          bridge: 'Good. These two directives are constantly confused.',
          interviewer: 'What is the difference between Cache-Control: no-cache and Cache-Control: no-store?',
          options: [
            {
              text: 'They are synonyms',
              why: 'They differ. no-cache allows storing but forces revalidation. no-store forbids storing at all.',
            },
            {
              text: 'no-cache means the response can be stored but must be revalidated before reuse. no-store means it must not be stored',
              why: 'Correct. Use no-cache for HTML that should stay fresh yet benefit from 304s, and no-store for sensitive responses that should not be written to caches.',
            },
            {
              text: 'no-cache forbids storing and no-store forces revalidation',
              why: 'This is the reverse of the real behaviour, a very common misreading because of the names.',
            },
            {
              text: 'no-store only affects CDNs, no-cache only affects browsers',
              why: 'Both directives apply to browser and shared caches. The distinction is store-then-revalidate versus never store.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-http-cache-3',
          kind: 'code-fill',
          bridge: 'Right. Now write the two policies.',
          interviewer: 'Complete the headers for a fingerprinted bundle and for the HTML shell.',
          lang: 'text',
          template:
            'app.3f9a1c.js  ->  Cache-Control: public, max-age=31536000, ___\nindex.html     ->  Cache-Control: ___',
          blanks: [['immutable'], ['no-cache']],
          explanation:
            'immutable tells the browser not to revalidate during the freshness window; Firefox honours it on reload, while Chrome already avoids revalidating subresources on reload, so check your target browsers. The HTML must be revalidated each time so it can point at the new hashed bundles, which no-cache achieves.',
        },
        {
          id: 'ws-http-cache-4',
          kind: 'oneword',
          bridge: 'Last check: the status on a cache hit after revalidation.',
          interviewer: 'Which HTTP status code does the server return when the ETag in If-None-Match still matches?',
          accepted: ['304', '304 not modified', 'not modified'],
          explanation:
            '304 Not Modified has no body. The browser keeps using its stored copy and updates its freshness. A 200 with a new ETag means the content changed.',
        },
      ],
      takeaway:
        'Fingerprinted assets: long max-age plus immutable. HTML: no-cache with ETag so deploys show up. no-store is for never storing.',
    },

    // ───────────────────────── K. Service workers ─────────────────────────
    {
      id: 'ws-service-worker',
      title: 'Service workers: lifecycle and caching pitfalls',
      level: 'deep',
      setup:
        'The interviewer owns a PWA where a bad release stuck some users on a broken version for days.',
      steps: [
        {
          id: 'ws-service-worker-1',
          kind: 'open',
          interviewer:
            'Walk me through the service worker lifecycle, how updates reach users, and why a broken worker is more dangerous than a broken page.',
          modelAnswer:
            "A service worker is a script the browser registers for a scope, running between the page and the network. It must be served over HTTPS. The lifecycle is install, then waiting, then activate. On install I usually precache. A new version installs in the background but waits while pages controlled by the old worker are still open, unless I call `skipWaiting()`. On activate I delete old caches and optionally call `clients.claim()`.\n\nThe browser checks for a new worker file on navigation, comparing bytes, and by default it bypasses the HTTP cache for the worker script itself, with a hard cap of 24 hours if you opt into caching it. I still serve `sw.js` with `no-cache` so a CDN in front does not hold an old copy.\n\nIt is more dangerous than a broken page because it sits in front of every request, including the page load. If my worker serves a cached HTML cache-first and the cached HTML references files that no longer exist, users are stuck on the old version even after I fix the server. A page bug is fixed by deploying. A worker bug requires the worker to update first, and a faulty worker can block that path.\n\nSo I design for recovery: network-first for navigations, versioned caches, and a kill switch worker that unregisters itself and clears caches.",
          keyPoints: [
            'HTTPS, scope, install/waiting/activate lifecycle',
            'skipWaiting and clients.claim trade-offs',
            'sw.js must not be long-cached, byte-compare update check',
            'A faulty worker can serve a stale shell and delay its own fix',
            'Network-first navigations, versioned caches, kill-switch plan',
          ],
        },
        {
          id: 'ws-service-worker-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the worker that shipped. Find the root of the stuck-version bug.',
          interviewer: 'Click the line responsible for users being stuck on old HTML.',
          code: {
            lang: 'typescript',
            source:
              "const CACHE = 'app-v1'\nself.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/app.js']))))\nself.addEventListener('fetch', (e) => { e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request))) })",
          },
          bugLines: [3],
          explanation:
            'Cache-first for every request, including navigations and unhashed files, means the precached HTML and app.js are served forever because the cache name never changes and there is no activate cleanup or network-first path for HTML. Use network-first for navigations, version the cache name per release and delete old caches.',
          fixedSource:
            "const CACHE = 'app-v2'\nself.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/offline.html']))))\nself.addEventListener('fetch', (e) => {\n  if (e.request.mode === 'navigate') {\n    e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')))\n  }\n})",
        },
        {
          id: 'ws-service-worker-3',
          kind: 'mcq',
          bridge: 'Right. Which strategy fits which content?',
          interviewer: 'Which caching strategy suits an authenticated JSON API response such as a user dashboard feed?',
          options: [
            {
              text: 'Cache-first with a one-year lifetime',
              why: 'Dynamic, per-user data would become stale and might even leak to a different user on a shared device. Cache-first is for immutable assets.',
            },
            {
              text: 'Network-first with a short cache fallback for offline, keyed per user and cleared on logout',
              why: 'Correct. Fresh when online, usable when offline, and clearing on logout prevents data from lingering on shared devices.',
            },
            {
              text: 'Precache it at install',
              why: 'Install-time precache suits static shell files. It cannot hold user-specific data that does not exist yet at install.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-service-worker-4',
          kind: 'open',
          bridge: 'So how do you recover a fleet of browsers that already run the bad worker?',
          interviewer:
            'The bad worker is already live on 50k browsers and it intercepts every request. How do you recover, and what do you change in the process?',
          modelAnswer:
            "The browser still checks the worker script URL for updates, even if the worker is misbehaving, as long as no CDN or proxy is holding an old copy of it. So the first thing is to confirm `/sw.js` is served `no-cache` at every layer, including the CDN, and purge it if not.\n\nThen I deploy a replacement worker at the same URL: a kill switch. On install it calls `skipWaiting()`. On activate it deletes every cache, calls `self.registration.unregister()`, and tells open clients to reload. After that, users are back to plain network behaviour. I watch the metrics for the share of sessions running the old version drop.\n\nOnce stable, I reintroduce a worker with safer rules: network-first navigations, versioned cache names, precache only fingerprinted files, a version check endpoint, and a small client-side guard that unregisters it on repeated failures. I also add a release checklist item: test a deploy from the previous worker to the new one, not just a clean install, since the update path is where it fails. And I record the active worker version in telemetry.",
          keyPoints: [
            'Worker script URL must be revalidated, so serve sw.js no-cache',
            'Kill-switch worker: skipWaiting, clear caches, unregister, reload clients',
            'Monitor the share of old-version sessions',
            'Safer design: network-first navigations, versioned caches',
            'Test update-from-previous-version path and log worker version',
          ],
          code: {
            lang: 'typescript',
            caption: 'Kill-switch worker.',
            source:
              "self.addEventListener('install', () => self.skipWaiting())\nself.addEventListener('activate', (event) => {\n  event.waitUntil((async () => {\n    for (const key of await caches.keys()) await caches.delete(key)\n    await self.registration.unregister()\n    const clients = await self.clients.matchAll({ type: 'window' })\n    clients.forEach((c) => c.navigate(c.url))\n  })())\n})",
          },
        },
      ],
      takeaway:
        'A service worker is code in front of your whole site. Keep sw.js uncacheable, use network-first for navigations, and always have a kill switch.',
    },

    // ───────────────────────── L. Semantic HTML ─────────────────────────
    {
      id: 'ws-a11y-semantics',
      title: 'Semantic HTML, ARIA and contrast',
      level: 'warmup',
      setup:
        'The interviewer mentions that accessibility has become a legal and procurement requirement for their customers.',
      steps: [
        {
          id: 'ws-a11y-semantics-1',
          kind: 'open',
          interviewer:
            'Why prefer semantic HTML over divs with ARIA, and what is your rule for when to use ARIA at all?',
          modelAnswer:
            "Native elements come with behaviour built in. A `button` is focusable, activates on Enter and Space, exposes the right role and state to assistive technology, and works with voice control. A `div` with a click handler has none of that, so I would have to rebuild all of it, and usually I get something wrong.\n\nSo my rule is the first rule of ARIA: if a native element does the job, use it. Real headings in order, landmarks like `nav`, `main` and `header`, lists for lists, labels tied to inputs, `a` for navigation and `button` for actions. This gives screen reader users a structure they can jump around by.\n\nI reach for ARIA only to fill gaps HTML cannot: `aria-expanded` on a disclosure button, `aria-live` for status messages, `aria-label` for an icon-only button, or a custom widget like a combobox where I then must implement the full keyboard pattern. Wrong ARIA is worse than none, because it makes false promises to users.\n\nI also check colour contrast: 4.5 to 1 for normal text and 3 to 1 for large text at WCAG AA, and I never rely on colour alone to convey meaning.",
          keyPoints: [
            'Native elements give focus, keyboard, role and state for free',
            'First rule of ARIA: use native when possible',
            'Landmarks, heading order, labels tied to inputs',
            'ARIA only to fill gaps, with the full keyboard pattern',
            'Contrast ratios and not relying on colour alone',
          ],
        },
        {
          id: 'ws-a11y-semantics-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a component from the design system. What is wrong?',
          interviewer: 'Click the line that makes this control inaccessible to keyboard and screen reader users.',
          code: {
            lang: 'tsx',
            source:
              "function SaveBar({ onSave }: { onSave: () => void }) {\n  return (\n    <div className=\"toolbar\">\n      <div className=\"btn\" onClick={onSave}>Save</div>\n    </div>\n  )\n}",
          },
          bugLines: [4],
          explanation:
            'A clickable div is not focusable, has no button role, and does not respond to Enter or Space. Use a real button element, which provides all of that and keeps the same styling via the class.',
          fixedSource:
            "function SaveBar({ onSave }: { onSave: () => void }) {\n  return (\n    <div className=\"toolbar\">\n      <button type=\"button\" className=\"btn\" onClick={onSave}>Save</button>\n    </div>\n  )\n}",
        },
        {
          id: 'ws-a11y-semantics-3',
          kind: 'mcq',
          bridge: 'Right. Now an icon-only control.',
          interviewer: 'A button shows only a trash-can SVG. What is the best way to give it an accessible name?',
          options: [
            {
              text: 'Add a title attribute on the SVG only',
              why: 'Support for title as an accessible name is inconsistent, and it is not visible to keyboard or touch users. It is not a dependable primary technique.',
            },
            {
              text: 'Add aria-label="Delete item" on the button and mark the decorative SVG aria-hidden',
              why: 'Correct. The button gets a clear name, and the decorative icon is hidden from the accessibility tree. Visually hidden text works as well.',
            },
            {
              text: 'Rely on the filename of the icon',
              why: 'Assistive technology does not read file names. Without a name the button is announced as just a button, or as unlabeled.',
            },
            {
              text: 'Add role="button" to the SVG and no label',
              why: 'A role without a name does not tell the user what the control does, and a native button is better than adding roles to graphics.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-a11y-semantics-4',
          kind: 'oneword',
          bridge: 'Last, a number you should know cold.',
          interviewer: 'What is the minimum contrast ratio, as a single number to one, that WCAG AA requires for normal-size body text?',
          accepted: ['4.5', '4.5:1', '4.5 to 1', '4.5 1', '45'],
          explanation:
            'WCAG 2 AA requires 4.5:1 for normal text and 3:1 for large text and UI components. Stricter AAA asks for 7:1 for normal text.',
        },
      ],
      takeaway:
        'Use native elements first, ARIA only for gaps, give every control a name, and meet 4.5:1 text contrast.',
    },

    // ───────────────────────── M. Focus and keyboard ─────────────────────────
    {
      id: 'ws-a11y-focus',
      title: 'Keyboard navigation, focus management and audits',
      level: 'core',
      setup:
        'The interviewer demos the app with only a keyboard and the focus disappears after every navigation.',
      steps: [
        {
          id: 'ws-a11y-focus-1',
          kind: 'open',
          interviewer:
            'In a single-page app, what accessibility problems come from client-side routing and modals, and how do you handle focus?',
          modelAnswer:
            "In a normal page load the browser resets focus to the top and screen readers announce the new page. A client-side route change does neither, so a keyboard user stays focused on a link that no longer exists, and a screen reader user hears nothing. After navigation I move focus to a meaningful target, usually the page `h1` with `tabIndex={-1}`, and update `document.title`. Some teams also use a polite live region to announce the new view.\n\nFor modals, three rules. On open, move focus inside, to the dialog or its first control. Trap Tab within it so focus does not escape to the page behind, and make the background inert. On close, return focus to the element that opened it. Escape must close it. I prefer the native `dialog` element with `showModal()`, which handles much of this, or a well-tested library.\n\nGenerally: every interactive element must be reachable and operable with the keyboard, the tab order follows the visual order, I never remove focus outlines without a visible replacement, and I avoid positive `tabindex` values, which create a confusing separate order. I verify by unplugging the mouse and doing the main flows.",
          keyPoints: [
            'Route changes need explicit focus move and title update',
            'Modal: focus in, trap, inert background, Escape, restore focus',
            'Prefer native dialog showModal or a tested library',
            'Visible focus indicator, tab order follows visual order',
            'Avoids positive tabindex, tests with keyboard only',
          ],
        },
        {
          id: 'ws-a11y-focus-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the route-change piece.',
          interviewer: 'Fill in the blanks so the heading can receive programmatic focus after navigation.',
          lang: 'tsx',
          template:
            "const headingRef = useRef<HTMLHeadingElement>(null)\nuseEffect(() => {\n  headingRef.current?.___()\n}, [pathname])\n\nreturn <h1 ref={headingRef} tabIndex={___}>Orders</h1>",
          blanks: [['focus'], ['-1', '{-1}']],
          explanation:
            'tabIndex of -1 makes a non-interactive element focusable by script without adding it to the Tab order. Calling focus() on route change gives keyboard and screen reader users a stable starting point.',
        },
        {
          id: 'ws-a11y-focus-3',
          kind: 'mcq',
          bridge: 'Right. A teammate wants to control the tab order.',
          interviewer: 'A teammate adds tabindex="3" and tabindex="1" to fix the tab order on a form. What is the problem?',
          options: [
            {
              text: 'Positive tabindex values create a separate order that precedes all natural-order elements, which is fragile and confusing',
              why: 'Correct. The fix is to reorder the DOM or use CSS carefully so the visual and DOM order match, and use only 0 or -1.',
            },
            {
              text: 'Nothing, positive tabindex is the standard way to order fields',
              why: 'It is widely discouraged. Any new element added without a number lands after all numbered ones, and the order breaks easily.',
            },
            {
              text: 'It only works for links',
              why: 'tabindex applies to any element. The problem is the order it produces, not what it works on.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ws-a11y-focus-4',
          kind: 'open',
          bridge: 'Now the audit. The practical task is to run axe and document before and after.',
          interviewer:
            'You run axe on the app and get 60 findings. How do you triage, fix, prevent regressions, and what does automated testing not catch?',
          modelAnswer:
            "I run axe in the browser extension or on the page via Playwright to get a baseline, and record the counts by rule and severity. Then I triage by impact and by shared cause: a missing label on a shared input component or low-contrast design tokens will clear dozens of findings in one change. I fix at the component or design-system level, not page by page.\n\nTypical fixes are form labels, accessible names for icon buttons, contrast in tokens, heading order, landmarks, and focus styles. For regression prevention I add `jest-axe` or an axe check in Playwright tests for key pages and states such as open modals, and fail CI on new violations. I keep a small, documented allowlist for known issues with owners and dates.\n\nAutomated tools only find a portion of problems, since they cannot judge whether alt text is meaningful, whether focus order makes sense, or whether a custom widget is usable. So I add a manual pass: keyboard-only through the main flows, a screen reader smoke test with VoiceOver or NVDA, zoom to 200 percent, and reduced motion. I write the before and after in the doc: violation counts, what changed, and what remains.",
          keyPoints: [
            'Baseline axe results by rule and severity',
            'Fix shared components and tokens first',
            'axe in CI via jest-axe or Playwright with fail on new violations',
            'Automation catches only part, manual keyboard and screen reader checks needed',
            'Documents before and after',
          ],
          code: {
            lang: 'typescript',
            caption: 'axe check in a Playwright test.',
            source:
              "import { test, expect } from '@playwright/test'\nimport AxeBuilder from '@axe-core/playwright'\n\ntest('orders page has no axe violations', async ({ page }) => {\n  await page.goto('/orders')\n  const results = await new AxeBuilder({ page }).analyze()\n  expect(results.violations).toEqual([])\n})",
          },
        },
      ],
      takeaway:
        'Manage focus on route changes and modals, keep the keyboard path complete, and pair axe in CI with manual keyboard and screen reader checks.',
    },

    // ───────────────────────── N. CloudFront hardening ─────────────────────────
    {
      id: 'ws-cloudfront-hardening',
      title: 'Rolling out headers and cookie auth behind CloudFront',
      level: 'deep',
      setup:
        'Capstone question. The interviewer asks you to harden a SPA served through CloudFront from S3, with the API behind the same distribution.',
      steps: [
        {
          id: 'ws-cloudfront-hardening-1',
          kind: 'open',
          interviewer:
            'You serve a SPA from S3 through CloudFront and want a strict CSP, security headers and HttpOnly cookie auth. Describe your architecture and rollout order.',
          modelAnswer:
            "I put the SPA and the API behind one CloudFront distribution: the default behaviour serves S3, and a `/api/*` behaviour routes to the backend origin. That makes everything same-origin, so cookies are first-party, SameSite works, and I do not need CORS at all.\n\nSecurity headers go in a CloudFront response headers policy attached to the behaviours: HSTS, nosniff, Referrer-Policy, frame-ancestors via CSP, and the CSP itself. It applies to cached and uncached responses, and it is infrastructure as code, so changes are reviewed. For the CSP, since S3 cannot mint nonces and a nonce only works if the HTML body carries the same value, I hash the few inline scripts at build time. Per-request nonces would need an edge function rewriting the HTML, which adds cost and breaks caching, so I only do that if hashes are not workable. I ship `Content-Security-Policy-Report-Only` first, watch reports, then enforce.\n\nFor cookies, the `/api/*` behaviour needs a cache policy that does not cache authenticated responses and forwards the cookie header, while the static behaviour should forward no cookies so it stays cacheable. I roll out CSRF protection, then switch auth, then headers, measuring each step. Rollback is a policy or flag change.",
          keyPoints: [
            'One distribution: S3 default, /api/* to backend, same-origin',
            'Response headers policy managed as IaC',
            'CSP via build-time hashes (nonces need per-request HTML), report-only first',
            'Cache policies: forward cookies only for API, do not cache authenticated responses',
            'Ordered rollout with metrics and rollback',
          ],
        },
        {
          id: 'ws-cloudfront-hardening-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the headers policy in Terraform.',
          interviewer: 'Fill in the security headers blocks.',
          lang: 'hcl',
          template:
            'resource "aws_cloudfront_response_headers_policy" "security" {\n  name = "spa-security"\n\n  security_headers_config {\n    ___ {\n      override = true\n    }\n    frame_options {\n      frame_option = "___"\n      override     = true\n    }\n    strict_transport_security {\n      access_control_max_age_sec = 63072000\n      include_subdomains         = true\n      preload                    = true\n      override                   = true\n    }\n  }\n}',
          blanks: [['content_type_options'], ['DENY']],
          explanation:
            'content_type_options enables X-Content-Type-Options: nosniff, and frame_option accepts DENY or SAMEORIGIN. A CSP with frame-ancestors can be added through a content_security_policy block in the same config.',
        },
        {
          id: 'ws-cloudfront-hardening-3',
          kind: 'mcq',
          bridge: 'Good. Now a trap with caching and cookies.',
          interviewer: 'After switching to cookie auth, some users see another user data in /api responses. What is the most likely CloudFront misconfiguration?',
          options: [
            {
              text: 'HSTS preload is enabled',
              why: 'HSTS affects transport upgrades and cannot cause one user to receive another user data.',
            },
            {
              text: 'The /api behaviour caches responses with a cache key that does not include the session cookie or Authorization, so a cached authenticated response is served to others',
              why: 'Correct. Personalised responses must not be cached on a key that ignores identity. Use a cache policy that disables caching for API paths, and send Cache-Control: private or no-store from the origin as well.',
            },
            {
              text: 'The SPA uses SameSite=Lax',
              why: 'SameSite controls when the browser sends cookies and has no effect on what a CDN stores or serves.',
            },
            {
              text: 'The CSP is in report-only mode',
              why: 'CSP governs what the browser may load, not what the CDN caches. It cannot cause data to cross between users.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ws-cloudfront-hardening-4',
          kind: 'open',
          bridge: 'Last piece: proving it worked. The deliverable is a before and after.',
          interviewer:
            'How do you verify the hardening worked, and what do you put in the before-and-after document?',
          modelAnswer:
            "I capture a baseline before touching anything: response headers on the HTML, an asset and an API route via curl; an external header scan grade; the axe violation count; and where the token lives, for example localStorage. After each change I repeat the same measurements so differences are attributable.\n\nFor verification I do functional tests: a hostile Origin gets no CORS headers, a cross-site POST without the CSRF token gets 403, the session cookie shows `HttpOnly; Secure; SameSite=Lax` and is not visible in `document.cookie`, an injected inline script is blocked and shows up in the CSP report, and the HTML is served with the new headers on both cache hit and miss. I also confirm that cached responses for `/api` are not shared between two test users.\n\nThe document has a table of before and after per control, the policy values, the violation reports observed during report-only and what I fixed, the rollout dates, the rollback steps, and known gaps, such as third-party scripts under review or accessibility issues deferred with owners. A reader should be able to reproduce the checks with the commands I list.",
          keyPoints: [
            'Baseline captured before changes with the same tooling afterwards',
            'Functional tests: hostile origin, missing CSRF token, cookie flags, CSP block',
            'Checks cache hit and miss headers and no cross-user caching',
            'Records CSP report findings and fixes',
            'Documents values, rollback, known gaps, reproducible commands',
          ],
          code: {
            lang: 'bash',
            caption: 'Repeatable before/after probes.',
            source:
              "curl -sI https://app.example.com/ | grep -iE 'strict-transport|content-security|x-content-type|referrer-policy'\ncurl -si -H 'Origin: https://evil.test' https://app.example.com/api/me | grep -i 'access-control'\ncurl -si -X POST https://app.example.com/api/email -H 'Cookie: __Host-sid=TEST' | head -n 1",
          },
        },
      ],
      takeaway:
        'Same-origin through one CDN removes CORS, a response headers policy ships the headers, and a measured before/after proves the hardening.',
    },

    // ───────────────────────── O. postMessage and iframes ─────────────────────────
    {
      id: 'ws-postmessage',
      title: 'postMessage, iframes and sandboxing',
      level: 'core',
      setup:
        'The interviewer owns a dashboard that embeds a partner chart widget in an iframe and talks to it with postMessage.',
      steps: [
        {
          id: 'ws-postmessage-1',
          kind: 'open',
          interviewer:
            'Your page and an embedded widget exchange data with window.postMessage. What can go wrong on each side, and how do you lock it down?',
          modelAnswer:
            "postMessage is a cross-origin channel with no built-in authentication, so both ends have to do the checks. On the receiving side the classic bug is not validating `event.origin`, or validating it loosely, for example with `endsWith('example.com')`, which also accepts `evilexample.com`. I compare against an exact origin string, and I treat `event.data` as untrusted input: validate its shape, and never feed it to `innerHTML`, `eval` or a navigation.\n\nOn the sending side, the second argument `targetOrigin` matters. If I pass `'*'` and the iframe has navigated somewhere else, the message, which might carry a token, goes to whoever is there now. So I always pass the exact origin.\n\nFor the iframe itself I use the `sandbox` attribute with only what the widget needs, and I avoid combining `allow-scripts` with `allow-same-origin` for content I do not control, since that lets it remove its own sandbox if it is same-origin with me. Better still, I serve third-party widgets from a separate registrable domain, add `frame-src` in my CSP, and pass data by message rather than sharing cookies. I would also add a test that posts a message from a wrong origin and asserts nothing happens.",
          keyPoints: [
            'Receiver must check event.origin with an exact match, not endsWith or indexOf',
            'Treat event.data as untrusted: validate shape, no innerHTML or eval',
            'Sender passes an exact targetOrigin, never * for sensitive data',
            'sandbox attribute with minimal tokens, careful with allow-scripts plus allow-same-origin',
            'frame-src in CSP and a separate domain for third-party widgets',
          ],
          code: {
            lang: 'text',
            caption: 'A minimal sandboxed embed.',
            source:
              '<iframe src="https://widgets.partner.example/chart" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe>',
          },
        },
        {
          id: 'ws-postmessage-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the receiver from the dashboard. One line is the real hole.',
          interviewer: 'Click the line that lets an attacker site feed this handler.',
          code: {
            lang: 'typescript',
            source:
              "window.addEventListener('message', (event) => {\n  if (!event.origin.endsWith('partner.example')) return\n  document.getElementById('out')!.textContent = String(event.data.text)\n})",
          },
          bugLines: [2],
          explanation:
            "endsWith matches evilpartner.example and any attacker-registered domain that ends with the same string. Compare against the exact origin, scheme included. The textContent sink on line 3 is fine; the problem is who is allowed to reach it.",
          fixedSource:
            "window.addEventListener('message', (event) => {\n  if (event.origin !== 'https://widgets.partner.example') return\n  document.getElementById('out')!.textContent = String(event.data.text)\n})",
        },
        {
          id: 'ws-postmessage-3',
          kind: 'mcq',
          bridge: 'Good. Now the sending side.',
          interviewer:
            'Your page posts an access token to the iframe with targetOrigin set to "*". What is the actual risk?',
          options: [
            {
              text: 'None, because the iframe src is hard-coded',
              why: 'The frame can navigate itself, or be navigated by a compromised script, to another origin. The message is delivered to whatever origin is in the window at that moment.',
            },
            {
              text: 'The message is delivered to whatever origin currently occupies that window, so a navigated or hijacked frame receives the token',
              why: 'Correct. targetOrigin is the sender-side check that the recipient is who you think it is. Pass the exact origin, and better still do not send long-lived tokens over postMessage at all.',
            },
            {
              text: 'Browsers refuse to deliver messages with a wildcard',
              why: 'The wildcard is accepted and delivers fine. That is why it is dangerous: there is no error to notice.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'postMessage has no auth: check event.origin exactly on receive, set an exact targetOrigin on send, and sandbox what you embed.',
    },

    // ───────────────────────── P. Subdomain takeover ─────────────────────────
    {
      id: 'ws-subdomain-takeover',
      title: 'Dangling DNS and subdomain takeover',
      level: 'deep',
      setup:
        'A bug bounty report says someone served content from promo.example.com, a campaign site your team shut down months ago.',
      steps: [
        {
          id: 'ws-subdomain-takeover-1',
          kind: 'open',
          interviewer:
            'How does that kind of takeover happen, why is it worse than defacing a throwaway site, and what do you do about it at the organisation level?',
          modelAnswer:
            "It is almost always a dangling record. Someone pointed `promo` with a CNAME at a third-party service such as a static host, storage bucket or PaaS app, then deleted the resource but left the DNS record. The provider will often let anyone claim that name again, so an attacker registers it and now serves content under my domain.\n\nIt is worse than a defaced page because of what trusts the parent domain. A cookie set with `Domain=example.com` is readable by that subdomain, and it can set cookies that overwrite or shadow mine. Any CORS allowlist or CSP that trusts `*.example.com` now trusts the attacker. OAuth redirect URIs and email deliverability (SPF, DKIM) can be abused too, and it makes phishing look entirely legitimate.\n\nMy prevention is process: deprovision in the right order, so DNS is deleted before the resource, and make DNS changes go through code review as infrastructure as code. For detection, I run a scheduled job that lists every CNAME in our zones and flags targets that no longer resolve or that return provider-specific unclaimed pages. On the design side I use host-only `__Host-` cookies and exact-origin allowlists, so one stray subdomain cannot reach the session.",
          keyPoints: [
            'Root cause: DNS record outlives the third-party resource it points at',
            'Impact: parent-domain cookies, wildcard CORS and CSP trust, OAuth redirects, email spoofing',
            'Prevention: delete DNS first when deprovisioning, DNS as reviewed code',
            'Detection: scheduled scan of CNAMEs for NXDOMAIN or unclaimed-provider pages',
            'Design: host-only cookies and exact origin allowlists limit blast radius',
          ],
        },
        {
          id: 'ws-subdomain-takeover-2',
          kind: 'code-fill',
          bridge: 'Fine. What do you check first when the report lands at 3am?',
          interviewer: 'Fill in the command that shows where promo.example.com points.',
          lang: 'bash',
          template: 'dig +short ___ promo.example.com',
          blanks: [['CNAME', 'cname']],
          explanation:
            'A CNAME answer pointing at a provider hostname that returns NXDOMAIN or an unclaimed-resource page is the signature of a takeover. Remove the DNS record immediately, then investigate which cookies and trust lists included the subdomain.',
        },
        {
          id: 'ws-subdomain-takeover-3',
          kind: 'mcq',
          bridge: 'Right. Now scope the damage.',
          interviewer:
            'The takeover is confirmed and you deleted the record. Which follow-up is most important to check?',
          options: [
            {
              text: 'Whether any session or auth cookie was set with Domain=example.com, since the attacker page could have read or shadowed it',
              why: 'Correct. Domain-scoped cookies were exposed to that host for as long as it was live, so rotate sessions and review what else trusted the wildcard.',
            },
            {
              text: 'Whether the TLS certificate on the main site was reissued',
              why: 'The main site certificate was not involved. The attacker may have obtained a certificate for the subdomain, which is worth checking in certificate transparency logs, but cookies are the first priority.',
            },
            {
              text: 'Nothing, since the main site was never modified',
              why: 'The main site did not need to change. The danger is that browsers and your own configs treat the subdomain as trusted.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Dangling DNS hands attackers a trusted hostname. Delete DNS before resources, scan CNAMEs, and avoid trusting wildcard subdomains or sharing Domain cookies.',
    },

    // ───────────────────────── Q. Session lifecycle ─────────────────────────
    {
      id: 'ws-session-lifecycle',
      title: 'Session fixation, rotation and logout',
      level: 'core',
      setup:
        'The interviewer is reviewing login and logout code for a server-rendered app that uses cookie sessions.',
      steps: [
        {
          id: 'ws-session-lifecycle-1',
          kind: 'open',
          interviewer:
            'What is session fixation, when must a session ID change, and what does a correct logout actually do?',
          modelAnswer:
            "Session fixation is when the attacker gets the victim to use a session ID the attacker already knows, for example by planting a cookie from a sibling subdomain or via a URL parameter. The victim logs in, the server keeps the same ID and just marks it authenticated, and now the attacker's copy of that ID is logged in as the victim.\n\nThe fix is to issue a brand new session ID on every privilege change: login, step-up authentication, and role change. I keep or migrate only the data I need, and invalidate the old ID server-side. Session IDs come from a cryptographically secure source, and I never accept them from URLs.\n\nLogout has to be real. Clearing the cookie in the browser is not enough, because a stolen copy still works. I delete the session record on the server, and for stateless JWT sessions I accept that I need a denylist or short lifetimes with refresh rotation, since I cannot unsign a token. I also set an idle timeout and an absolute timeout. After a password change I invalidate all of the user's other sessions. I would test it by replaying the pre-login and post-logout cookie and expecting 401.",
          keyPoints: [
            'Fixation: attacker-known session ID becomes authenticated after login',
            'Regenerate the ID on login and any privilege change',
            'Server-side invalidation on logout, not just cookie deletion',
            'Idle and absolute timeouts, revoke all sessions on password change',
            'Test by replaying old cookies',
          ],
        },
        {
          id: 'ws-session-lifecycle-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the login route from the codebase.',
          interviewer: 'Click the line that leaves the app open to session fixation.',
          code: {
            lang: 'typescript',
            source:
              "app.post('/login', async (req, res) => {\n  const user = await verifyPassword(req.body.email, req.body.password)\n  if (!user) return res.sendStatus(401)\n  req.session.userId = user.id\n  res.sendStatus(204)\n})",
          },
          bugLines: [4],
          explanation:
            'The existing session, possibly planted by an attacker, is promoted to authenticated without changing its ID. Call req.session.regenerate before setting userId so the ID changes at the privilege boundary.',
          fixedSource:
            "app.post('/login', async (req, res, next) => {\n  const user = await verifyPassword(req.body.email, req.body.password)\n  if (!user) return res.sendStatus(401)\n  req.session.regenerate((err) => {\n    if (err) return next(err)\n    req.session.userId = user.id\n    res.sendStatus(204)\n  })\n})",
        },
        {
          id: 'ws-session-lifecycle-3',
          kind: 'oneword',
          bridge: 'Good. Name the attack in one phrase.',
          interviewer:
            'An attacker plants a known session ID in the victim browser before login and waits for them to authenticate. What is this attack called? (Two words.)',
          accepted: ['session fixation', 'session-fixation', 'fixation'],
          explanation:
            'Session fixation. It works only when the server keeps the same ID across the authentication boundary, so regenerating the ID at login removes it.',
        },
      ],
      takeaway:
        'Regenerate the session ID at every privilege change, and make logout invalidate the session on the server.',
    },
  ],
}
