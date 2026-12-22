import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "web-security",
  "intro": "This guide explains how the browser decides what one website may do to another, and shows each rule being enforced on your own laptop. You will learn origins and the same-origin policy, how CORS and preflight work and how credentialed CORS goes wrong, what every cookie attribute and SameSite mode really does, how CSRF works and the layers that stop it, which security headers to ship, how to design and roll out a strict Content Security Policy, where XSS still gets through in React, why tokens do not belong in script-readable storage, how HTTP caching and service workers can leave users stuck on a broken release, how accessibility basics and focus management work, and how a dangling DNS record becomes a takeover. Four labs run small local servers and a headless browser so you can watch a blocked read, a forged transfer, a stopped script and a hijacked message happen, then fix each one. Everything is defensive: attacks appear only as the minimum needed to see the defence work, against servers on localhost.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "mental-model",
      "title": "The mental model: origins, sites and what the browser trusts",
      "blocks": [
        {
          "type": "p",
          "text": "A browser runs code written by strangers, on behalf of one person, next to that person's logged-in sessions. Almost every web security feature answers one question: when code from site A asks for something that belongs to site B, does the browser go along. This guide teaches the mechanisms (same-origin policy, CORS, cookies and SameSite, CSRF defences, security headers, CSP, XSS defences, framing and postMessage) and the platform topics beside them in a frontend job: storage, HTTP caching, service workers and accessibility. Each idea is shown running on your laptop, because most of these rules only make sense once you have watched the browser enforce them."
        },
        {
          "type": "p",
          "text": "Start with the unit of trust. An **origin** is the triple scheme, host and port. `https://app.example.com` and `https://app.example.com:8443` are different origins. A **site** is looser: the scheme plus the registrable domain (the part you can buy, such as `example.com`, also called eTLD+1). So `app.example.com` and `api.example.com` are cross-origin but same-site. The two words are used for different features. The same-origin policy and CORS work on origins. SameSite cookies, and the Sec-Fetch-Site header, work on sites. Mixing them up is the most common source of wrong answers about cookies."
        },
        {
          "type": "p",
          "text": "The second idea is that the browser enforces and the server only declares. A server cannot stop a hostile page from sending it a request; it can only tell the browser what a page may read, which cookies may travel and which scripts may run. curl, a backend job or an attacker script ignores all of that. So these headers protect the user's browser from other websites. They are not access control for your API."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Origin",
              "meaning": "Scheme, host and port of a URL. Two URLs are same-origin only if all three match. The unit of the same-origin policy and CORS."
            },
            {
              "term": "Site",
              "meaning": "Scheme plus registrable domain (eTLD+1, found with the Public Suffix List). The unit of SameSite cookies and Sec-Fetch-Site."
            },
            {
              "term": "Same-origin policy (SOP)",
              "meaning": "The browser rule that a page may freely read data from its own origin, but may only send, not read, most cross-origin requests."
            },
            {
              "term": "CORS",
              "meaning": "Cross-Origin Resource Sharing. Response headers by which a server opts in to letting a named origin read its responses."
            },
            {
              "term": "Ambient authority",
              "meaning": "Credentials the browser attaches on its own, such as cookies and HTTP auth. The root of CSRF."
            },
            {
              "term": "XSS",
              "meaning": "Cross-site scripting: attacker-controlled script runs inside your origin, with all of its authority."
            },
            {
              "term": "CSRF",
              "meaning": "Cross-site request forgery: a hostile site makes the victim's browser send a state-changing request that carries the victim's cookies."
            },
            {
              "term": "CSP",
              "meaning": "Content Security Policy. A response header telling the browser which scripts, frames and connections the page may use. Limits the damage of XSS."
            }
          ]
        },
        {
          "type": "p",
          "text": "Here is the origin and site comparison as running code. The site function below keeps the last two host labels as a stand-in for the Public Suffix List, which is what real browsers consult (so `example.co.uk` is handled correctly by them and wrongly by this toy). Save the file anywhere in a throwaway directory; every lab in this guide lives in one directory, and each file is introduced where it is first used."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the working directory once. Node 20 or newer is enough for everything except the browser probes, which use Playwright (installed in the first lab).",
          "source": "mkdir -p ~/ws-lab && cd ~/ws-lab"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "origins.mjs. Notice that a different port changes the origin but not the site, and a different scheme changes both. Schemeful same-site is why http and https versions of one host are separate sites.",
          "source": "const origin = (u) => new URL(u).origin\n\n// Last two labels stands in for the Public Suffix List, which real browsers use.\nfunction site(u) {\n  const { protocol, hostname } = new URL(u)\n  return protocol + '//' + hostname.split('.').slice(-2).join('.')\n}\n\nconst pairs = [\n  ['https://app.example.com', 'https://api.example.com'],\n  ['https://app.example.com', 'http://app.example.com'],\n  ['https://app.example.com', 'https://app.example.com:8443'],\n  ['https://example.com', 'https://evil.test'],\n]\nfor (const [a, b] of pairs) {\n  console.log(a, '|', b, '| same-origin:', origin(a) === origin(b), '| same-site:', site(a) === site(b))\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it.",
          "source": "node origins.mjs"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Row 1 is the classic app and api pair: cross-origin (so CORS applies) but same-site (so SameSite cookies still flow).",
          "source": "https://app.example.com | https://api.example.com | same-origin: false | same-site: true\nhttps://app.example.com | http://app.example.com | same-origin: false | same-site: false\nhttps://app.example.com | https://app.example.com:8443 | same-origin: false | same-site: true\nhttps://example.com | https://evil.test | same-origin: false | same-site: false"
        }
      ]
    },
    {
      "id": "cors",
      "title": "The same-origin policy, CORS and preflight",
      "blocks": [
        {
          "type": "p",
          "text": "By default a page can send a request to another origin but cannot read the response. A fetch from `http://localhost:3000` to `http://localhost:4000/me` leaves the browser, reaches the server, runs the handler, and comes back; the browser then refuses to give the bytes to your script unless the response carries permission. That permission is CORS. The server adds `Access-Control-Allow-Origin` naming your origin, and the browser lets the script read the body. Everything else about CORS follows from keeping that sentence in mind: the request already happened, and the header only controls reading."
        },
        {
          "type": "p",
          "text": "Two kinds of cross-origin request exist, and the browser decides which one by looking at the method and headers. A **simple request** is a GET, HEAD or POST with only safelisted headers and a content type of `application/x-www-form-urlencoded`, `multipart/form-data` or `text/plain`. These are the requests a plain HTML form could always send, so the browser sends them directly and checks the response. Anything else (a JSON content type, an Authorization header, a PUT or DELETE) is non-simple, and the browser first sends an **OPTIONS preflight** asking whether the real request is allowed. Only if the preflight answers with matching `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers` does the real request go out."
        },
        {
          "type": "p",
          "text": "The consequence people miss: a simple cross-origin POST reaches your server and changes state even when CORS blocks the page from reading the answer. CORS therefore does not stop CSRF. And because the preflight is just a request that the browser makes, you can reproduce it by hand with curl, which is how I debug it: look at the status and at the allow headers, before touching any code."
        },
        {
          "type": "table",
          "caption": "What triggers a preflight",
          "head": [
            "Request",
            "Preflight",
            "Why"
          ],
          "rows": [
            [
              "GET with no custom headers",
              "No",
              "Safelisted method and headers"
            ],
            [
              "POST with a form-encoded body",
              "No",
              "One of the three safelisted content types"
            ],
            [
              "POST with content-type application/json",
              "Yes",
              "application/json is not safelisted"
            ],
            [
              "Any request with an Authorization header",
              "Yes",
              "Custom header"
            ],
            [
              "PUT or DELETE",
              "Yes",
              "Not a safelisted method"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Credentials add one more rule. When the page uses `credentials: 'include'`, the browser attaches cookies, and then it demands that the response name one specific origin and send `Access-Control-Allow-Credentials: true`. A wildcard `*` is rejected: MDN states that the browser will block access to the response and report a CORS error. The tempting workaround is to read the request's Origin header and echo it back. That is a wildcard with cookies, and it hands every website on the internet read access to your logged-in users' data. The safe pattern is an exact-match allowlist, plus `Vary: Origin` so a shared cache does not hand one origin's headers to another."
        },
        {
          "type": "p",
          "text": "Preflight results can be cached with `Access-Control-Max-Age`, but browsers cap it. As of the MDN reference, Firefox caps at 86400 seconds, Chromium from version 76 at 7200 seconds, and the default when absent is 5 seconds. So a value of 600, as below, is honoured everywhere and saves one OPTIONS round trip per ten minutes per URL."
        },
        {
          "type": "p",
          "text": "The lab server below is used by the next three sections. It is one small Node file that plays three parts on three ports: the API on 4000 (the thing being protected), the legitimate app on 3000, and an attacker page on 5050 that you will open through `127.0.0.1` so it counts as a different site from `localhost`. Two environment variables switch behaviour: `CORS_MODE` (allowlist or reflect) and `PROTECT` (CSRF check on or off). Read it once now; the comments are in the section text, not the code."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lab.mjs, the whole lab server. Find the two CORS branches near the top, the login route that sets a cookie with a chosen SameSite attribute, and the transfer route that is the CSRF target.",
          "source": "import http from 'node:http'\n\nconst CORS_MODE = process.env.CORS_MODE || 'allowlist'\nconst PROTECT = process.env.PROTECT === '1'\nconst ALLOWED = new Set(['http://localhost:3000'])\nconst sessions = new Map()\nconst balance = { alice: 1000 }\n\nfunction parseCookies(header = '') {\n  const jar = {}\n  for (const part of header.split('; ')) {\n    const i = part.indexOf('=')\n    if (i > 0) jar[part.slice(0, i)] = part.slice(i + 1)\n  }\n  return jar\n}\n\nconst api = http.createServer((req, res) => {\n  const url = new URL(req.url, 'http://localhost:4000')\n  const origin = req.headers.origin\n  if (CORS_MODE === 'reflect' && origin) {\n    res.setHeader('Access-Control-Allow-Origin', origin)\n    res.setHeader('Access-Control-Allow-Credentials', 'true')\n  }\n  if (CORS_MODE === 'allowlist') {\n    res.setHeader('Vary', 'Origin')\n    if (origin && ALLOWED.has(origin)) {\n      res.setHeader('Access-Control-Allow-Origin', origin)\n      res.setHeader('Access-Control-Allow-Credentials', 'true')\n    }\n  }\n  if (req.method === 'OPTIONS') {\n    if (origin && ALLOWED.has(origin)) {\n      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT')\n      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-csrf-token')\n      res.setHeader('Access-Control-Max-Age', '600')\n    }\n    res.statusCode = 204\n    return res.end()\n  }\n  if (url.pathname === '/public') {\n    res.removeHeader('Access-Control-Allow-Credentials')\n    res.setHeader('Access-Control-Allow-Origin', '*')\n    return res.end(JSON.stringify({ hello: 'anyone' }))\n  }\n  if (url.pathname.startsWith('/login/')) {\n    const mode = url.pathname.slice('/login/'.length)\n    const attrs = { lax: 'SameSite=Lax', none: 'SameSite=None; Secure', strict: 'SameSite=Strict' }[mode]\n    const sid = 'sid-' + Math.random().toString(36).slice(2, 10)\n    sessions.set(sid, 'alice')\n    res.setHeader('Set-Cookie', 'sid=' + sid + '; Path=/; HttpOnly; ' + attrs)\n    return res.end('logged in as alice with ' + attrs + '\\n')\n  }\n  const user = sessions.get(parseCookies(req.headers.cookie).sid)\n  if (url.pathname === '/me') {\n    if (!user) {\n      res.statusCode = 401\n      return res.end('{\"error\":\"no session\"}')\n    }\n    return res.end(JSON.stringify({ user, balance: balance[user] }))\n  }\n  if (url.pathname === '/transfer' && req.method === 'POST') {\n    if (!user) {\n      res.statusCode = 401\n      return res.end('no session\\n')\n    }\n    const site = req.headers['sec-fetch-site']\n    if (PROTECT && site && site !== 'same-origin' && site !== 'same-site') {\n      console.log('CSRF blocked, sec-fetch-site=' + site)\n      res.statusCode = 403\n      return res.end('blocked\\n')\n    }\n    balance[user] -= 100\n    console.log('TRANSFER executed origin=' + origin + ' sec-fetch-site=' + site + ' balance=' + balance[user])\n    return res.end('ok\\n')\n  }\n  res.statusCode = 404\n  res.end('not found\\n')\n})\n\nconst page = (who, extra) =>\n  '<!doctype html><title>' + who + '</title><pre id=out>starting</pre>' +\n  '<form id=f method=POST action=\"http://localhost:4000/transfer\"></form><script>' +\n  \"const out = document.getElementById('out')\\n\" +\n  \"const log = (m) => { out.textContent += '\\\\n' + m }\\n\" +\n  \"fetch('http://localhost:4000/me', { credentials: 'include' })\\n\" +\n  \"  .then((r) => r.json()).then((j) => log('\" + who + \" read: ' + JSON.stringify(j)))\\n\" +\n  \"  .catch((e) => log('\" + who + \" blocked: ' + e.message))\\n\" + extra + '</script>'\n\nconst serve = (who, extra) => http.createServer((req, res) => {\n  res.setHeader('Content-Type', 'text/html')\n  res.end(page(who, extra))\n})\n\nserve('app', '').listen(3000)\nserve('evil', \"if (location.hash === '#csrf') document.getElementById('f').submit()\").listen(5050)\napi.listen(4000)\nconsole.log('api :4000 CORS_MODE=' + CORS_MODE + ' PROTECT=' + PROTECT)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Start it in allowlist mode in one terminal, then probe it with curl from another. The preflight is simulated exactly as the browser would send it.",
          "source": "CORS_MODE=allowlist node lab.mjs\n\n# in another terminal\ncurl -si localhost:4000/public -H 'Origin: http://localhost:3000' | sed -n 1,4p\ncurl -si -X OPTIONS localhost:4000/me \\\n  -H 'Origin: http://localhost:3000' \\\n  -H 'Access-Control-Request-Method: PUT' \\\n  -H 'Access-Control-Request-Headers: content-type' | sed -n 1,8p\ncurl -si -X OPTIONS localhost:4000/me \\\n  -H 'Origin: http://evil.test' \\\n  -H 'Access-Control-Request-Method: PUT' \\\n  -H 'Access-Control-Request-Headers: content-type' | sed -n 1,3p\ncurl -si localhost:4000/login/lax | sed -n 1,3p"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Date lines removed). The app origin gets its own name echoed back from the allowlist, with Vary. The hostile origin gets a 204 with no allow headers at all, which the browser treats as denial. /public is deliberately a wildcard: it has no cookies to steal.",
          "source": "$ curl -si localhost:4000/public -H \"Origin: http://localhost:3000\"\nHTTP/1.1 200 OK\nVary: Origin\nAccess-Control-Allow-Origin: *\nDate: Sun, 20 Dec 2026 09:54:08 GMT\n\n$ preflight from the app origin\nHTTP/1.1 204 No Content\nVary: Origin\nAccess-Control-Allow-Origin: http://localhost:3000\nAccess-Control-Allow-Credentials: true\nAccess-Control-Allow-Methods: GET, POST, PUT\nAccess-Control-Allow-Headers: content-type, x-csrf-token\nAccess-Control-Max-Age: 600\nDate: Sun, 20 Dec 2026 09:54:08 GMT\n\n$ preflight from a hostile origin\nHTTP/1.1 204 No Content\nVary: Origin\nDate: Sun, 20 Dec 2026 09:54:08 GMT\n\n$ login\nHTTP/1.1 200 OK\nVary: Origin\nSet-Cookie: sid=sid-2b6nu9w6; Path=/; HttpOnly; SameSite=Lax"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the preflight cache arithmetic",
          "text": "A dashboard issues a JSON PUT to the same endpoint every 30 seconds. With no Access-Control-Max-Age the default of 5 seconds applies, so every request preflights: 2 requests per call, 2 x 120 = 240 requests per hour. With Max-Age 600 the preflight repeats once per 10 minutes: 6 OPTIONS plus 120 PUTs = 126 requests per hour, about 47 percent fewer. Raising it to 7200 saves little more, 1 plus 120 = 121, and is capped by Chromium there anyway. The bigger win is usually not needing CORS: serve the API under the same origin."
        }
      ]
    },
    {
      "id": "lab-1-cors",
      "title": "Lab 1: Watch CORS block, then leak, in a real browser",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 25 minutes. Needs Node 20, curl, and either any Chromium-based browser (to do it by hand) or Playwright (to script it). Labs run only against servers on your own laptop. Real output below was captured with Playwright 1.49.1 and its bundled Chromium 131 on macOS."
        },
        {
          "type": "p",
          "text": "Goal: see the same-origin policy block an attacker page, see an allowlist let the legitimate app through, then reproduce the classic 'reflect the Origin' vulnerability and watch the attacker page read a logged-in user's data."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Make a Playwright project next to lab.mjs: run `npm init -y`, `npm i playwright@1.49.1` and `npx playwright install chromium` inside a subfolder called pw. This is a throwaway dependency, used only by the probe scripts.",
            "Save the probe script below as pw/probe.mjs. It logs in at the API (a top-level visit, so the cookie is set), opens a target page, and prints what the page managed to read.",
            "Start the lab server in allowlist mode: `CORS_MODE=allowlist node lab.mjs`.",
            "Run the probe three times: the legitimate app with a Lax cookie, the attacker page with a Lax cookie, the attacker page with a None cookie.",
            "Stop the server, restart it with `CORS_MODE=reflect`, and run the same three probes again.",
            "Compare the two output files side by side, then do the break-it step."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "pw/probe.mjs. The page being loaded prints into a pre element; the script copies it out. Console messages are echoed so the browser CORS error is visible.",
          "source": "import { chromium } from 'playwright'\n\nconst [mode, target] = process.argv.slice(2)\nconst browser = await chromium.launch()\nconst page = await browser.newPage()\npage.on('console', (m) => console.log('console.' + m.type() + ': ' + m.text().slice(0, 150)))\nawait page.goto('http://localhost:4000/login/' + mode)\nawait page.goto(target)\nawait page.waitForTimeout(800)\nconsole.log(await page.locator('#out').innerText())\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The probes. 127.0.0.1 and localhost are different sites and different origins, which makes 127.0.0.1:5050 a convincing stand-in for an attacker domain.",
          "source": "cd pw\nnode probe.mjs lax http://localhost:3000/       # legitimate app\nnode probe.mjs lax http://127.0.0.1:5050/      # attacker, Lax cookie\nnode probe.mjs none http://127.0.0.1:5050/     # attacker, SameSite=None cookie"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with CORS_MODE=allowlist (console lines trimmed). The app reads its data. The attacker page is blocked by the browser: there is no Access-Control-Allow-Origin for its origin.",
          "source": "=== CORS_MODE=allowlist\n-- app, cookie Lax\nstarting\napp read: {\"user\":\"alice\",\"balance\":1000}\n-- evil, cookie Lax\nconsole.error: Access to fetch at 'http://localhost:4000/me' from origin 'http://127.0.0.1:5050' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' he\nconsole.error: Failed to load resource: net::ERR_FAILED\nstarting\nevil blocked: Failed to fetch\n-- evil, cookie None\nconsole.error: Access to fetch at 'http://localhost:4000/me' from origin 'http://127.0.0.1:5050' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' he\nconsole.error: Failed to load resource: net::ERR_FAILED\nstarting\nevil blocked: Failed to fetch"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: reflect the Origin",
          "text": "Restart the server with CORS_MODE=reflect and rerun the three probes. This is the middleware that a hurried developer writes to make the CORS error disappear. With a Lax cookie the attacker still reads nothing useful, but only because SameSite=Lax kept the cookie off a cross-site fetch: the response was 401. With a SameSite=None cookie, which is what people set when they also need the cookie in an iframe, the attacker page reads the victim's profile. Two independent defences, and each one failing alone is survivable; both failing is a breach."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output with CORS_MODE=reflect. The last block is the vulnerability: the attacker page, on another site, read {\"user\":\"alice\",\"balance\":1000}.",
          "source": "=== CORS_MODE=reflect\n-- app, cookie Lax\nstarting\napp read: {\"user\":\"alice\",\"balance\":1000}\n-- evil, cookie Lax\nconsole.error: Failed to load resource: the server responded with a status of 401 (Unauthorized)\nstarting\nevil read: {\"error\":\"no session\"}\n-- evil, cookie None\nstarting\nevil read: {\"user\":\"alice\",\"balance\":1000}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "cors-test.mjs, a regression test that keeps the fix fixed. Node 20 lets a script set the Origin header, which browsers do not, so it can impersonate the hostile origins directly. The look-alike hostnames are the ones a sloppy regex or endsWith lets through.",
          "source": "// Run with the lab server in allowlist mode. Node 20's fetch lets a script set Origin; browsers do not.\nconst API = 'http://localhost:4000/me'\nconst origins = [\n  'http://localhost:3000',\n  'http://localhost:3000.evil.test',\n  'http://evil-localhost:3000',\n  'http://localhost:3001',\n  'null',\n]\nlet failures = 0\nfor (const origin of origins) {\n  const res = await fetch(API, { headers: { Origin: origin } })\n  const granted = res.headers.get('access-control-allow-origin')\n  const expected = origin === 'http://localhost:3000'\n  let verdict = 'PASS'\n  if (Boolean(granted) !== expected) {\n    verdict = 'FAIL'\n    failures += 1\n  }\n  console.log(verdict, origin.padEnd(34), 'allow-origin=' + (granted || 'none'))\n}\nprocess.exit(failures)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run the test against each server mode. Exit code is the number of failures, so it drops straight into CI.",
          "source": "CORS_MODE=allowlist node lab.mjs &   # then: node cors-test.mjs\n# restart with CORS_MODE=reflect and run it again"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Allowlist: all five pass. Reflect: the look-alike hosts, a neighbouring port and the literal null origin are all granted, which is the vulnerability expressed as four failing lines.",
          "source": "PASS http://localhost:3000              allow-origin=http://localhost:3000\nPASS http://localhost:3000.evil.test    allow-origin=none\nPASS http://evil-localhost:3000         allow-origin=none\nPASS http://localhost:3001              allow-origin=none\nPASS null                               allow-origin=none\n\nPASS http://localhost:3000              allow-origin=http://localhost:3000\nFAIL http://localhost:3000.evil.test    allow-origin=http://localhost:3000.evil.test\nFAIL http://evil-localhost:3000         allow-origin=http://evil-localhost:3000\nFAIL http://localhost:3001              allow-origin=http://localhost:3001\nFAIL null                               allow-origin=null"
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix. The symptom in the allowlist run was 'blocked by CORS policy' on the attacker page. The cause is the missing allow header, which is correct behaviour. The symptom in the reflect run was a successful read. The cause is the first CORS branch in lab.mjs, which copies req.headers.origin into the response with credentials enabled. The fix is the allowlist branch: look the origin up in a Set of exact strings, and answer nothing if it is absent. A regex or an endsWith check on the origin repeats the problem with a different spelling, as Lab 4 shows for postMessage."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Stop the server with Ctrl-C. The pw folder can stay for the later labs.",
          "source": "pkill -f lab.mjs"
        }
      ]
    },
    {
      "id": "cookies",
      "title": "Cookies: attributes, prefixes and SameSite",
      "blocks": [
        {
          "type": "p",
          "text": "A cookie is a small name and value the server asks the browser to store and then to send back on later requests to the same host. Because the browser attaches it automatically, a cookie is ambient authority: the request carries your identity whether the page that triggered it was yours or a stranger's. All the cookie attributes exist to narrow when that happens, and to limit what script can see."
        },
        {
          "type": "list",
          "items": [
            "**HttpOnly** hides the cookie from `document.cookie`. It limits token theft by XSS. It does not stop XSS: injected script can still call your API, and the browser attaches the cookie for it.",
            "**Secure** sends the cookie only over HTTPS. Browsers treat localhost as a special case, which is why the labs can use Secure cookies over plain http.",
            "**SameSite** controls whether the cookie travels on cross-site requests. Strict: never. Lax: only on top-level navigations that use a safe method such as GET. None: always, and it requires Secure.",
            "**Domain** left out gives a host-only cookie, sent to exactly the host that set it. Setting `Domain=example.com` shares it with every subdomain, which widens the blast radius to whatever any subdomain runs.",
            "**Path, Max-Age and Expires** scope and expire it. For a login session I prefer a short idle timeout with a server-side revocable session over a long Max-Age."
          ]
        },
        {
          "type": "p",
          "text": "The prefixes are enforced by the browser at the moment it stores the cookie. A name starting `__Secure-` must be set with Secure from a secure page. A name starting `__Host-` must additionally have `Path=/` and no Domain attribute (MDN gives the rejected examples), which pins the cookie to the exact host and stops a sibling subdomain from overwriting it. For a session I name the cookie `__Host-sid`. Browsers that do not know prefixes accept the cookie anyway, so treat them as a hardening layer, not the only line."
        },
        {
          "type": "p",
          "text": "SameSite deserves precision because it is a site, not an origin, check. With the cookie `SameSite=Lax`, a request from `evil.test` to `bank.example` carries the cookie only if it is a top-level navigation with a safe method (a link click). A cross-site form POST, fetch, image or iframe does not carry it. A cookie with no SameSite attribute is treated as Lax by current browsers, and Chromium adds a more permissive variant that also sends such a cookie on a POST within two minutes of being set, as MDN notes. Set the attribute explicitly and do not rely on the default. Because Lax still sends on GET navigations, any endpoint that changes state on GET is attackable by a link."
        },
        {
          "type": "table",
          "caption": "SameSite behaviour by request type",
          "head": [
            "Request from another site",
            "Strict",
            "Lax",
            "None; Secure"
          ],
          "rows": [
            [
              "User clicks a link (top-level GET)",
              "No cookie",
              "Cookie sent",
              "Cookie sent"
            ],
            [
              "Auto-submitted form POST",
              "No cookie",
              "No cookie",
              "Cookie sent"
            ],
            [
              "fetch or XHR with credentials",
              "No cookie",
              "No cookie",
              "Cookie sent"
            ],
            [
              "img, script or iframe subrequest",
              "No cookie",
              "No cookie",
              "Cookie sent"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Third-party contexts, such as a checkout widget embedded in another site, need `SameSite=None; Secure`. Safari and Firefox restrict such cookies by default and Chrome's plans have changed more than once, so design as if they will be unavailable. The platform answers are the `Partitioned` attribute (CHIPS), which keys the cookie by the top-level site so the widget gets separate state per embedding site, the Storage Access API when a user gesture is possible, and token-passing flows that do not depend on ambient cookies. MDN requires Secure with Partitioned and recommends the `__Host-` prefix alongside it."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Three Set-Cookie headers side by side. The first is what I ship for a first-party session. The second is the third-party widget case. The third is wrong in two ways: it shares with every subdomain and has no SameSite.",
          "source": "Set-Cookie: __Host-sid=9f2c4e; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=28800\nSet-Cookie: __Host-widget=abc123; Path=/; Secure; SameSite=None; Partitioned\nSet-Cookie: sid=9f2c4e; Domain=example.com"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The same hardened cookie from an Express handler (illustrative, not run). The options map one to one onto the header attributes.",
          "source": "res.cookie('__Host-sid', sessionId, {\n  httpOnly: true,\n  secure: true,\n  sameSite: 'lax',\n  path: '/',\n  maxAge: 1000 * 60 * 60 * 8,\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Observe the cookie that the lab server hands out, and what a hostile origin sees. The lab server from the previous section must still be running in allowlist mode. The cookie jar file is what curl would have sent back.",
          "source": "curl -si localhost:4000/login/lax -c jar.txt | sed -n 1,3p\ncurl -si localhost:4000/me -b jar.txt\ncat jar.txt | tail -1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "You should see something like this (values of sid differ). The HttpOnly marker shows in the jar as a #HttpOnly_ prefix on the line, which is how curl records the flag.",
          "source": "HTTP/1.1 200 OK\nVary: Origin\nSet-Cookie: sid=sid-2b6nu9w6; Path=/; HttpOnly; SameSite=Lax\n\nHTTP/1.1 200 OK\n...\n{\"user\":\"alice\",\"balance\":1000}\n#HttpOnly_localhost\tFALSE\t/\tFALSE\t0\tsid\tsid-2b6nu9w6"
        }
      ]
    },
    {
      "id": "csrf-sessions",
      "title": "CSRF and the session lifecycle",
      "blocks": [
        {
          "type": "p",
          "text": "CSRF works because of the cookie property from the last section: the browser attaches cookies without being asked. You are logged in to a bank in one tab. In another tab you open a hostile page, and it makes your browser POST to the bank. The cookie goes along, the bank sees an authenticated request, and the transfer happens. The attacker never reads the response and does not need to. Authentication sent by JavaScript in an Authorization header is not attached automatically, so it is not exposed to CSRF, but it is exposed to XSS theft instead. That trade is the heart of the storage section later."
        },
        {
          "type": "p",
          "text": "I defend in layers, and OWASP's cheat sheet says the same: use the framework's built-in protection first, add tokens to state-changing requests, and add at least one defence-in-depth control such as SameSite or Origin checking. The layers, in the order I would add them:"
        },
        {
          "type": "list",
          "items": [
            "**SameSite=Lax or Strict on the session cookie.** Removes most cross-site sending in one line. Not enough alone: it is site-scoped, so a compromised sibling subdomain is same-site, and a state-changing GET still travels on a link click.",
            "**No side effects on GET, HEAD or OPTIONS.** Safe methods must be safe, or Lax becomes a hole.",
            "**A session-bound token in a custom header.** The server derives it from the session, the SPA keeps it in memory and echoes it as X-CSRF-Token on unsafe methods. A custom header also forces a preflight, which a cross-site page cannot pass. OWASP discourages the naive double-submit cookie; sign or bind the token to the session.",
            "**Fetch Metadata or Origin checks.** Reject non-safe methods when Sec-Fetch-Site is cross-site, and fall back to comparing Origin for browsers that do not send it. Roll it out in log-only mode first, as OWASP advises."
          ]
        },
        {
          "type": "p",
          "text": "A caution that belongs here because it changes priorities: OWASP states plainly that XSS can defeat every CSRF mitigation, since injected script runs same-origin and can read tokens and send valid requests. CSRF defences make the application safe from other sites, and only XSS defences make it safe from itself."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "csrf-token.mjs. The token is an HMAC of the session id with a server secret, so it cannot be forged without the secret and cannot be reused across sessions. timingSafeEqual avoids leaking a prefix match through timing.",
          "source": "import { createHmac, timingSafeEqual } from 'node:crypto'\n\nconst csrfToken = (sessionId, secret) => createHmac('sha256', secret).update(sessionId).digest('base64url')\nconst verifyCsrf = (sessionId, secret, supplied = '') => {\n  const a = Buffer.from(csrfToken(sessionId, secret))\n  const b = Buffer.from(supplied)\n  return a.length === b.length && timingSafeEqual(a, b)\n}\nconst secret = 'server-only-secret'\nconst token = csrfToken('sid-123', secret)\nconsole.log('token for sid-123:', token)\nconsole.log('same session  :', verifyCsrf('sid-123', secret, token))\nconsole.log('other session :', verifyCsrf('sid-999', secret, token))\nconsole.log('missing token :', verifyCsrf('sid-123', secret))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node csrf-token.mjs. The token is deterministic for a session, and a token from one session fails for another.",
          "source": "token for sid-123: 8CypmLFynAm6ZNaZoklCc3IP8_SAY2gG8SvJjpepbLc\nsame session  : true\nother session : false\nmissing token : false"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The Fetch Metadata layer as Express-style middleware (illustrative, not run; the lab server has the same check inline). Browsers that do not send the header fall through to an Origin comparison.",
          "source": "const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])\nconst TRUSTED = new Set(['https://app.example.com'])\n\nexport function rejectCrossSite(req, res, next) {\n  if (SAFE.has(req.method)) return next()\n  const site = req.headers['sec-fetch-site']\n  if (site === 'same-origin') return next()\n  if (!site && TRUSTED.has(req.headers.origin)) return next()\n  console.warn('csrf rejected', req.method, req.url, site)\n  res.sendStatus(403)\n}"
        },
        {
          "type": "p",
          "text": "Sessions have a lifecycle, and its edges are where bugs live. **Session fixation** is when an attacker gets the victim to use a session id the attacker already knows (planted by a sibling subdomain, or from a URL parameter), then waits for the victim to log in. If the server keeps the same id and merely marks it authenticated, the attacker's copy is now logged in. The fix is to issue a brand new id at every privilege change: login, step-up authentication, role change. Logout must also be real. Deleting the cookie in the browser does nothing to a copy that was already stolen; the server has to delete the session record. For stateless JWT sessions you cannot unsign a token, so you need a denylist or a short lifetime with refresh rotation. Add an idle timeout and an absolute timeout, and revoke a user's other sessions when the password changes."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "sessions.mjs, a deliberately tiny session store. With REGENERATE=1 the login route discards the old id and issues a new one. Without it, the id survives the login.",
          "source": "import http from 'node:http'\nimport { randomBytes } from 'node:crypto'\n\nconst REGENERATE = process.env.REGENERATE === '1'\nconst store = new Map()\nconst newId = () => randomBytes(8).toString('hex')\n\nhttp.createServer((req, res) => {\n  const match = /sid=([^;]+)/.exec(req.headers.cookie || '')\n  let sid = match && match[1]\n  if (!sid || !store.has(sid)) {\n    sid = newId()\n    store.set(sid, {})\n    res.setHeader('Set-Cookie', 'sid=' + sid + '; Path=/; HttpOnly')\n  }\n  if (req.url === '/login') {\n    if (REGENERATE) {\n      store.delete(sid)\n      sid = newId()\n      res.setHeader('Set-Cookie', 'sid=' + sid + '; Path=/; HttpOnly')\n    }\n    store.set(sid, { user: 'alice' })\n  }\n  if (req.url === '/logout') store.delete(sid)\n  const session = store.get(sid)\n  const user = session && session.user\n  if (req.url === '/me' && !user) res.statusCode = 401\n  res.end(JSON.stringify({ sid, user: user || null }) + '\\n')\n}).listen(3500)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The fixation scenario as curl commands: the attacker obtains an id, the victim logs in carrying it, the attacker replays it. Run once with REGENERATE=0 and once with REGENERATE=1, then test logout.",
          "source": "REGENERATE=0 node sessions.mjs &\nPL=$(curl -s localhost:3500/ | sed 's/.*\"sid\":\"\\([a-f0-9]*\\)\".*/\\1/')\ncurl -si localhost:3500/login -H \"Cookie: sid=$PL\" | grep -iE '^set-cookie|^\\{'\ncurl -s -o /dev/null -w '%{http_code}\\n' localhost:3500/me -H \"Cookie: sid=$PL\"\n# repeat after pkill -f sessions.mjs with REGENERATE=1"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Without regeneration the planted id is promoted and the replay returns 200: the attacker is the victim. With regeneration, login sets a new cookie and the planted id returns 401. The last two lines are logout: the old cookie works before it and returns 401 after.",
          "source": "=== REGENERATE=0\nattacker plants sid=615bcf0cf59fdfda\nvictim logs in carrying that cookie:\n{\"sid\":\"615bcf0cf59fdfda\",\"user\":\"alice\"}\nattacker replays planted sid on /me: 200\n=== REGENERATE=1\nattacker plants sid=cb34e916b4b214d5\nvictim logs in carrying that cookie:\nSet-Cookie: sid=630a08ee86df0cdd; Path=/; HttpOnly\n{\"sid\":\"630a08ee86df0cdd\",\"user\":\"alice\"}\nattacker replays planted sid on /me: 401\n=== logout\n/me before logout: 200\n/me replaying the old cookie after logout: 401"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What OWASP recommends for sensitive actions",
          "text": "Beyond tokens, OWASP's CSRF cheat sheet recommends re-authentication or a one-time token for highly sensitive operations such as changing an email or a payee, and says CAPTCHA is not a suitable CSRF defence. I follow that: a password change should demand the current password, which a forged request cannot supply."
        }
      ]
    },
    {
      "id": "lab-2-csrf",
      "title": "Lab 2: Forge a transfer, then close the hole in layers",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 20 minutes. Uses lab.mjs and the Playwright folder from Lab 1. The attacker page lives on 127.0.0.1:5050 and the bank API on localhost:4000, so they are cross-site. Output below is real, from Playwright 1.49.1 and Chromium 131."
        },
        {
          "type": "p",
          "text": "Goal: drive a hostile page that auto-submits a form to the bank, and observe which combination of cookie attribute and server check lets the transfer happen."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save pw/csrf.mjs below. It logs in at the bank with the chosen cookie mode, then visits the attacker page with the fragment #csrf, which makes the page submit a form POST to localhost:4000/transfer.",
            "Start the server with the check off: `CORS_MODE=allowlist PROTECT=0 node lab.mjs`. Run `node csrf.mjs none` and `node csrf.mjs lax`. Read the server log line that says TRANSFER executed.",
            "Restart with PROTECT=1 and run both modes again. The server now refuses unsafe requests whose Sec-Fetch-Site is cross-site.",
            "Write down the four outcomes in a two by two table before reading the expected output."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "pw/csrf.mjs. The attacker page itself is inside lab.mjs: it builds a form that posts to the bank and submits it when the URL fragment is #csrf.",
          "source": "import { chromium } from 'playwright'\n\nconst mode = process.argv[2]\nconst browser = await chromium.launch()\nconst page = await browser.newPage()\nawait page.goto('http://localhost:4000/login/' + mode)\nawait page.goto('http://127.0.0.1:5050/#csrf')\nawait page.waitForTimeout(800)\nconst body = (await page.locator('body').innerText()).trim()\nconsole.log('landed on ' + page.url() + ' body=' + JSON.stringify(body))\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The four runs. Each restart gets a fresh server and balance of 1000.",
          "source": "for p in 0 1; do for m in none lax; do\n  pkill -f lab.mjs; (cd .. && CORS_MODE=allowlist PROTECT=$p node lab.mjs > server.log 2>&1 &); sleep 1\n  echo \"=== PROTECT=$p cookie=$m\"; node csrf.mjs $m; grep -E 'TRANSFER|CSRF' ../server.log\ndone; done"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Only the first run moves money: a SameSite=None cookie and no server check. Lax alone is enough here, shown by the no session body, because the browser withheld the cookie on the cross-site POST. With PROTECT=1 the same None cookie is refused by the server, and the log shows Sec-Fetch-Site cross-site, which is the header the browser, not the attacker, fills in.",
          "source": "=== PROTECT=0 cookie=none\nlanded on http://localhost:4000/transfer body=\"ok\"\nTRANSFER executed origin=http://127.0.0.1:5050 sec-fetch-site=cross-site balance=900\n=== PROTECT=0 cookie=lax\nlanded on http://localhost:4000/transfer body=\"no session\"\n=== PROTECT=1 cookie=none\nlanded on http://localhost:4000/transfer body=\"blocked\"\nCSRF blocked, sec-fetch-site=cross-site\n=== PROTECT=1 cookie=lax\nlanded on http://localhost:4000/transfer body=\"no session\""
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: turn the transfer into a GET",
          "text": "Add a route to lab.mjs that changes the balance on GET, for example `/transfer-get`, visit it from the attacker page with `window.location = 'http://localhost:4000/transfer-get'`, and rerun with a Lax cookie. The top-level navigation carries the Lax cookie, so the transfer happens even though POST was safe. That is the reason the second layer, no side effects on GET, is on the list. Fix: make it POST-only and apply the Sec-Fetch-Site check to every non-safe method."
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix. Symptom: money moved after a visit to an unrelated page. Cause: a cookie sent on a cross-site request (SameSite=None) and a server that did not look at where the request came from. Fix, in the order a team can ship: set SameSite=Lax explicitly, add the Sec-Fetch-Site and Origin check as a middleware (reject unsafe methods when the value is cross-site), then add the session-bound token for browsers and clients that do not send Fetch Metadata. In production, log the rejections: a spike means either a client bug or an attack."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f lab.mjs"
        }
      ]
    },
    {
      "id": "headers",
      "title": "Security headers: HSTS, nosniff, Referrer-Policy and framing",
      "blocks": [
        {
          "type": "p",
          "text": "A security header is a one-line instruction from your server to the browser. They are cheap, they need no application changes, and a scanner will list their absence in your first penetration test report. Know what each one does so you can say what you shipped and why."
        },
        {
          "type": "list",
          "items": [
            "**Strict-Transport-Security** tells the browser to use HTTPS only for this host for max-age seconds. It defeats SSL-stripping downgrade attacks, after the first visit. Browsers ignore it when it arrives over plain HTTP. `includeSubDomains` and `preload` are hard to undo, so confirm every subdomain really speaks HTTPS first.",
            "**X-Content-Type-Options: nosniff** stops the browser guessing a MIME type, so an uploaded text file cannot be run as a script. No downside when your Content-Type headers are right.",
            "**Referrer-Policy: strict-origin-when-cross-origin** sends the full URL to your own pages, only the origin to other sites, and nothing on a downgrade to HTTP. It keeps tokens and ids in URLs from leaking to third parties.",
            "**CSP frame-ancestors** says which sites may embed your page. It replaces X-Frame-Options, which I still send for old browsers. It is ignored in a meta tag and must come as a header."
          ]
        },
        {
          "type": "p",
          "text": "Clickjacking is the attack the framing header prevents. The attacker page embeds your real page in a transparent iframe, positions your Delete account button under something the victim wants to click, and the victim clicks your page without knowing. Nothing in your code is wrong; the page was simply allowed to be framed. Lab 4 shows the browser refusing the frame. A related distinction, because the names are close: `frame-ancestors` controls who may embed you, and `frame-src` controls what you may embed."
        },
        {
          "type": "p",
          "text": "On the preload list: hstspreload.org requires a max-age of at least 31536000 (one year), includeSubDomains and preload, a valid certificate, an HTTP to HTTPS redirect, and HTTPS on every subdomain including www if it exists. Its own warning is that inclusion cannot easily be undone and removal can take months to reach users. My rule: ship plain max-age first, then add includeSubDomains once an inventory of subdomains says it is safe, and only preload when the organisation will keep HTTPS everywhere for years."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "static.mjs, which is also the HTTP caching demo in a later section. Notice the four security headers set on every response, and that hashed assets and the HTML shell get different Cache-Control values.",
          "source": "import http from 'node:http'\nimport { createHash } from 'node:crypto'\n\nconst html = '<!doctype html><title>shell</title><script src=\"/app.3f9a1c.js\"></script>'\nconst js = 'console.log(\"bundle\")'\nconst etagOf = (body) => '\"' + createHash('sha1').update(body).digest('hex').slice(0, 12) + '\"'\n\nhttp.createServer((req, res) => {\n  res.setHeader('X-Content-Type-Options', 'nosniff')\n  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')\n  res.setHeader('Content-Security-Policy', \"frame-ancestors 'none'\")\n  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')\n  let body = html\n  res.setHeader('Content-Type', 'text/html')\n  res.setHeader('Cache-Control', 'no-cache')\n  if (req.url === '/app.3f9a1c.js') {\n    body = js\n    res.setHeader('Content-Type', 'text/javascript')\n    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')\n  }\n  res.setHeader('ETag', etagOf(body))\n  if (req.headers['if-none-match'] === etagOf(body)) {\n    res.statusCode = 304\n    return res.end()\n  }\n  res.end(body)\n}).listen(3400)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it and inspect the response headers.",
          "source": "node static.mjs &\ncurl -si localhost:3400/ | sed -n 1,8p"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Date and other lines removed). Four security headers, then the cache headers that belong to the caching section.",
          "source": "$ curl -si localhost:3400/\nHTTP/1.1 200 OK\nX-Content-Type-Options: nosniff\nReferrer-Policy: strict-origin-when-cross-origin\nContent-Security-Policy: frame-ancestors 'none'\nStrict-Transport-Security: max-age=63072000; includeSubDomains; preload\nContent-Type: text/html\nCache-Control: no-cache\nETag: \"ad411499d988\""
        }
      ]
    },
    {
      "id": "csp",
      "title": "Content Security Policy: design, nonces and rollout",
      "blocks": [
        {
          "type": "p",
          "text": "CSP is a response header that lists where the page may load code from. It is defence in depth: if an attacker manages to inject markup, the policy stops the browser executing the injected script. It reduces the impact of XSS. It does not fix the injection, so you still escape output. Think of CSP as the seat belt and escaping as the brakes."
        },
        {
          "type": "p",
          "text": "Allowlists of hostnames fail in practice. If the policy trusts a big CDN, an attacker can usually find a library or a JSONP endpoint hosted there that evaluates attacker-controlled input. And `'unsafe-inline'` for scripts removes most of the value, because an injected inline script is exactly the attack. Google's web.dev guide recommends a **strict** policy instead: a per-response random nonce, or a hash of each inline script, plus `'strict-dynamic'`, `object-src 'none'` and `base-uri 'none'`."
        },
        {
          "type": "table",
          "caption": "Directives in the strict policy",
          "head": [
            "Piece",
            "What it does"
          ],
          "rows": [
            [
              "script-src 'nonce-R4nd0m'",
              "Only script elements carrying the same nonce attribute run. The nonce is new, unguessable and Base64 on every response."
            ],
            [
              "'strict-dynamic'",
              "Scripts that a trusted script loads are trusted too, so you do not maintain host lists for bundles and tag loaders."
            ],
            [
              "object-src 'none'",
              "Disables legacy plugin content, a classic bypass."
            ],
            [
              "base-uri 'none'",
              "Blocks an injected base element from redirecting relative script URLs."
            ],
            [
              "report-uri or report-to",
              "Where the browser posts violation reports. report-uri is the older, widely supported form; the lab uses it."
            ]
          ]
        },
        {
          "type": "p",
          "text": "Nonces need the HTML to be generated per response. A static single-page app served from object storage cannot do that, so use hashes: compute the SHA-256 of each inline script at build time and list them, with the same strict-dynamic rule. web.dev notes that hashes suit static and cached pages, and that whitespace inside the tag changes the hash. If hashes do not fit, rewrite the HTML at the edge to inject a nonce, accepting the cost in complexity and cache behaviour."
        },
        {
          "type": "p",
          "text": "Rollout is where CSP projects die. A broken policy takes the site down for users. The sequence that works: ship the strict policy as `Content-Security-Policy-Report-Only` with a reporting endpoint, so violations are logged but nothing is blocked. Let it run through a full business cycle, group reports by directive and blocked URI, and ignore browser-extension noise. Fix real findings by removing inline handlers, nonce-ing legitimate inline scripts and bringing third-party tags under a loader you control. Then enforce for a slice of traffic or one route, keep the report-only header running for the next stricter step, and make rollback a header toggle, not a deploy. Keep reporting on permanently, since new third-party scripts are the regression."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The policy in each state of the rollout. The report-only header is identical except for its name. Compare with what a site starts from.",
          "source": "# before: allows everything inline\nContent-Security-Policy: script-src 'self' 'unsafe-inline'\n\n# step 1: observe, block nothing\nContent-Security-Policy-Report-Only: script-src 'nonce-R4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'; report-uri /csp-report\n\n# step 2: enforce\nContent-Security-Policy: script-src 'nonce-R4nd0m' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; report-uri /csp-report"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Hash-based variant for a static page: compute the hash of the exact inline script text and put it in the policy. The same openssl command produces a Subresource Integrity value for a pinned third-party file, shown here on a one-line lib.js.",
          "source": "echo 'console.log(\"hello\")' > lib.js\necho \"sha384-$(openssl dgst -sha384 -binary lib.js | openssl base64 -A)\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Put this value in the integrity attribute of a script tag together with crossorigin=anonymous; the browser refuses the file if its bytes ever differ. SRI only works for versioned, immutable files, not for scripts a vendor edits in place.",
          "source": "sha384-3VTzb8WlgEmVEI58DWS7DNZBRjYzmLqcBZypc2MaAce3ge/E2kAfQ1m9W20wwdtp"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What Google documents as the recommended shape",
          "text": "web.dev's strict CSP article recommends exactly the nonce or hash policy above, advises starting in report-only mode and switching to the enforcing header once you are confident, and recommends checking the policy with the CSP Evaluator or Lighthouse because small edits can weaken it. For older browsers it suggests adding https: and 'unsafe-inline' as fallbacks, which browsers that understand strict-dynamic ignore."
        }
      ]
    },
    {
      "id": "xss",
      "title": "XSS: where escaping stops, in React and out of it",
      "blocks": [
        {
          "type": "p",
          "text": "Cross-site scripting is attacker-controlled script running inside your origin. It runs with the user's cookies, can call your API as the user, can read anything in the DOM and in localStorage, and defeats every CSRF token. There are three flavours that differ only in where the payload lives: reflected (in the request), stored (in your database) and DOM-based (the page's own script writes it into a dangerous sink). The cause is always the same, data being treated as code at a boundary."
        },
        {
          "type": "p",
          "text": "React helps a lot by default. Values in JSX text and attribute values are escaped, so `{user.name}` produces a text node and not markup. That removes the textbook case. The places where an injection still gets through are the places where you opt out or where escaping does not apply:"
        },
        {
          "type": "list",
          "items": [
            "**dangerouslySetInnerHTML** parses its string as HTML. If the string comes from a user or a CMS, sanitize it first with a maintained, parser-based, allowlist sanitizer such as DOMPurify. A regex that strips script tags is bypassed by event handlers, SVG and encoding tricks.",
            "**URL attributes.** `href={user.website}` with a `javascript:` value runs on click, because escaping text says nothing about a URL scheme. Validate the scheme against http and https.",
            "**Server-rendered JSON.** Embedding state into a script tag with plain JSON.stringify lets a value containing a closing script tag break out. Escape the less-than character.",
            "**Direct DOM writes** such as innerHTML, document.write, eval and libraries that use them.",
            "**Third-party scripts.** Anything a vendor's tag does is your XSS. The compromised-vendor case is the most realistic one for most teams."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "sinks.mjs. safeHref returns a URL only for http and https, and jsonForScript escapes the one character that can end a script element. Both are small enough to unit test, which is how I would keep them.",
          "source": "export function safeHref(url) {\n  try {\n    const u = new URL(url)\n    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href\n  } catch {\n    return undefined\n  }\n  return undefined\n}\n\n// Embedding JSON in a script tag: a literal < could start a closing script tag.\nexport function jsonForScript(value) {\n  return JSON.stringify(value).replace(/</g, '\\\\u003c')\n}\n\nfor (const url of ['https://example.com/me', 'javascript:alert(document.cookie)', 'data:text/html,hi', '/relative/path']) {\n  console.log(String(safeHref(url)).padEnd(28), '<-', url)\n}\nconst hostile = { bio: '</script><script>alert(1)</script>' }\nconsole.log('naive  :', JSON.stringify(hostile))\nconsole.log('escaped:', jsonForScript(hostile))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node sinks.mjs. javascript:, data: and relative inputs are all rejected by safeHref (a relative path needs a base, so decide separately how you want to treat it). The escaped JSON is still valid JSON for the parser but no longer contains a literal closing tag.",
          "source": "https://example.com/me       <- https://example.com/me\nundefined                    <- javascript:alert(document.cookie)\nundefined                    <- data:text/html,hi\nundefined                    <- /relative/path\nnaive  : {\"bio\":\"</script><script>alert(1)</script>\"}\nescaped: {\"bio\":\"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>\"}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "sinks.test.mjs, the unit tests I would keep next to the two helpers. Run with node --test, which needs no dependency.",
          "source": "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { safeHref, jsonForScript } from './sinks.mjs'\n\ntest('safeHref allows only http and https', () => {\n  assert.equal(safeHref('https://example.com/a'), 'https://example.com/a')\n  assert.equal(safeHref('javascript:alert(1)'), undefined)\n  assert.equal(safeHref('JaVaScRiPt:alert(1)'), undefined)\n  assert.equal(safeHref(' javascript:alert(1)'), undefined)\n})\n\ntest('jsonForScript never emits a literal less-than', () => {\n  const out = jsonForScript({ bio: '</script><img src=x>' })\n  assert.ok(!out.includes('<'))\n  assert.deepEqual(JSON.parse(out), { bio: '</script><img src=x>' })\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node --test sinks.test.mjs (summary lines only).",
          "source": "ok 1 - safeHref allows only http and https\nok 2 - jsonForScript never emits a literal less-than\n# tests 2\n# pass 2\n# fail 0"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "A profile link that uses the validator: fall back to plain text instead of a link. Illustrative, not run.",
          "source": "function Profile({ user }: { user: { name: string; website: string } }) {\n  const href = safeHref(user.website)\n  if (!href) return <div>{user.name}</div>\n  return <div><a href={href}>{user.name}</a></div>\n}"
        },
        {
          "type": "p",
          "text": "For CMS-authored HTML the standard answer is: sanitize with an allowlist library at a consistent point (when stored, or immediately before render), render, and keep a strict CSP behind it. Trusting editors is not a control, because accounts get phished and content gets pasted from elsewhere. Where the browser supports it, Trusted Types go one step further: they make the dangerous sinks refuse plain strings, so every innerHTML assignment has to pass through a policy function you wrote. Check current browser support before relying on it."
        },
        {
          "type": "p",
          "text": "Third-party scripts deserve a standing process: an owner and a reason per vendor, nonces under a strict CSP, Subresource Integrity for pinned files, and connect-src and form-action limits so a compromised tag has nowhere to send what it steals. Keep checkout and login free of marketing tags where the business allows, and restrict who can edit the tag manager."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the escaping line matters",
          "text": "The reflected page in the next lab prints the path segment straight into an h1. A search for the text `<img src=x onerror=...>` therefore becomes a real image element whose error handler runs. The same input through the escapeHtml function in xss.mjs becomes `&lt;img src=x onerror=...&gt;` and is displayed as text. Five replacements (ampersand, less-than, greater-than, double quote, single quote) are all the function does, and the order does not matter because it substitutes in one pass. Contexts differ though: this escaping is right for element text and quoted attributes, and wrong inside a script block or a URL, which is why the sinks list above exists."
        }
      ]
    },
    {
      "id": "lab-3-xss",
      "title": "Lab 3: Inject a script, then stop it with escaping and a strict CSP",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 25 minutes. Uses the Playwright folder from Lab 1. The vulnerable page is on localhost:3100. Output is real, from Playwright 1.49.1 and Chromium 131. The injected script only sets a harmless window variable; nothing leaves your machine."
        },
        {
          "type": "p",
          "text": "Goal: see the same injection payload succeed with no policy, succeed with an allowlist policy that includes unsafe-inline, be reported but not blocked in report-only mode, be blocked under the strict policy, and not even be parsed as markup once output is escaped."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save xss.mjs below. It is a one-route server that prints the path after /search/ into the page unescaped, and picks its CSP from the MODE environment variable.",
            "Save pw/xss-probe.mjs. It loads the page with two payloads, an inline script element and an image with an onerror handler, then reads window.pwned and counts CSP console messages.",
            "For each mode (none, allowlist, report-only, strict, fixed) start the server with `MODE=<mode> node xss.mjs` and run `node xss-probe.mjs`. Collect the REPORT lines from the server log.",
            "Read the results as a table: mode against payload against whether pwned was set."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "xss.mjs. Find the unescaped insertion into the h1, the one legitimate inline script carrying the nonce, and the report endpoint that prints what the browser sends.",
          "source": "import http from 'node:http'\nimport { randomBytes } from 'node:crypto'\n\nconst MODE = process.env.MODE || 'none'\nconst SPECIAL = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }\nconst escapeHtml = (s) => s.replace(/[&<>\"']/g, (c) => SPECIAL[c])\n\nhttp.createServer((req, res) => {\n  const url = new URL(req.url, 'http://localhost:3100')\n  if (url.pathname === '/csp-report') {\n    let body = ''\n    req.on('data', (c) => (body += c))\n    req.on('end', () => {\n      const r = JSON.parse(body)['csp-report']\n      console.log('REPORT blocked=' + r['blocked-uri'] + ' directive=' + r['violated-directive'] + ' disposition=' + r.disposition)\n      res.statusCode = 204\n      res.end()\n    })\n    return\n  }\n  const nonce = randomBytes(16).toString('base64')\n  const strict = \"script-src 'nonce-\" + nonce + \"' 'strict-dynamic'; object-src 'none'; base-uri 'none'; report-uri /csp-report\"\n  if (MODE === 'strict') res.setHeader('Content-Security-Policy', strict)\n  if (MODE === 'report-only') res.setHeader('Content-Security-Policy-Report-Only', strict)\n  if (MODE === 'allowlist') res.setHeader('Content-Security-Policy', \"script-src 'self' 'unsafe-inline'\")\n  let q = decodeURIComponent(url.pathname.slice('/search/'.length))\n  if (MODE === 'fixed') q = escapeHtml(q)\n  res.setHeader('Content-Type', 'text/html')\n  res.end('<!doctype html><title>search</title><h1>Results for ' + q + '</h1>' +\n    '<script nonce=\"' + nonce + '\">window.appLoaded = true</script>')\n}).listen(3100, () => console.log('xss server MODE=' + MODE))"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "pw/xss-probe.mjs.",
          "source": "import { chromium } from 'playwright'\n\nconst payloads = {\n  'inline script': '<script>window.pwned = \"script\"</script>',\n  'img onerror': '<img src=x onerror=\"window.pwned = \\'onerror\\'\">',\n}\nconst browser = await chromium.launch()\nfor (const [name, payload] of Object.entries(payloads)) {\n  const page = await browser.newPage()\n  const violations = []\n  page.on('console', (m) => {\n    if (/Content Security Policy/.test(m.text())) violations.push(m.text().slice(0, 110))\n  })\n  await page.goto('http://localhost:3100/search/' + encodeURIComponent(payload))\n  await page.waitForTimeout(300)\n  const r = await page.evaluate(() => ({ pwned: window.pwned || null, appLoaded: window.appLoaded || false }))\n  console.log(name.padEnd(14), JSON.stringify(r), 'violations=' + violations.length)\n  await page.close()\n}\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run all five modes.",
          "source": "for m in none allowlist report-only strict fixed; do\n  pkill -f xss.mjs; (cd .. && MODE=$m node xss.mjs > server.log 2>&1 &); sleep 1\n  echo \"=== MODE=$m\"; node xss-probe.mjs; grep REPORT ../server.log\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. none and allowlist: both payloads run (the allowlist policy has unsafe-inline). report-only: both still run, but the browser reports each one, with disposition=report. strict: both are blocked and reported with disposition=enforce, while the legitimate nonced script still ran (appLoaded true). fixed: the payload is plain text and nothing is even reported.",
          "source": "=== MODE=none\ninline script  {\"pwned\":\"script\",\"appLoaded\":true} violations=0\nimg onerror    {\"pwned\":\"onerror\",\"appLoaded\":true} violations=0\n=== MODE=allowlist\ninline script  {\"pwned\":\"script\",\"appLoaded\":true} violations=0\nimg onerror    {\"pwned\":\"onerror\",\"appLoaded\":true} violations=0\n=== MODE=report-only\ninline script  {\"pwned\":\"script\",\"appLoaded\":true} violations=1\nimg onerror    {\"pwned\":\"onerror\",\"appLoaded\":true} violations=1\nREPORT blocked=inline directive=script-src-elem disposition=report\nREPORT blocked=inline directive=script-src-attr disposition=report\n=== MODE=strict\ninline script  {\"pwned\":null,\"appLoaded\":true} violations=1\nimg onerror    {\"pwned\":null,\"appLoaded\":true} violations=1\nREPORT blocked=inline directive=script-src-elem disposition=enforce\nREPORT blocked=inline directive=script-src-attr disposition=enforce\n=== MODE=fixed\ninline script  {\"pwned\":null,\"appLoaded\":true} violations=0\nimg onerror    {\"pwned\":null,\"appLoaded\":true} violations=0"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: weaken the strict policy",
          "text": "In xss.mjs add 'unsafe-inline' to the strict policy string and run MODE=strict again. Because a nonce is present, current browsers ignore unsafe-inline and the payloads stay blocked, which is why the keyword is harmless next to a nonce but harmful alone, as the allowlist mode shows. Now do the opposite harm: reuse one fixed nonce string for every response instead of calling randomBytes. Nothing breaks on the page, and every test still passes, yet an attacker who has seen the nonce once can put it on an injected script. A nonce is only a nonce if it is new each time."
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix. Symptom: window.pwned was set. Cause: user input reached the HTML parser unescaped. Fix: escape on output (the fixed mode), which removes the bug, and add the strict CSP, which removes the class of bug if another sink appears later. In production you would also read the report stream: in report-only mode the two REPORT lines are exactly the entries you triage."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f xss.mjs"
        }
      ]
    },
    {
      "id": "storage-cache",
      "title": "Browser storage, tokens and HTTP caching",
      "blocks": [
        {
          "type": "p",
          "text": "Where you keep a credential decides what an XSS bug can steal. The browser offers four places, and they differ in who can read them."
        },
        {
          "type": "table",
          "caption": "Browser storage compared",
          "head": [
            "Store",
            "Size and API",
            "Sent to server",
            "Readable by script",
            "Use for"
          ],
          "rows": [
            [
              "Cookie",
              "About 4 KB each, header",
              "Automatically",
              "No if HttpOnly",
              "Session credentials"
            ],
            [
              "localStorage",
              "About 5 MB per origin, synchronous, strings",
              "Never",
              "Yes",
              "Preferences, not secrets"
            ],
            [
              "sessionStorage",
              "Same API, one tab, cleared on close",
              "Never",
              "Yes",
              "Wizard or per-tab state"
            ],
            [
              "IndexedDB",
              "Large quotas, asynchronous, structured",
              "Never",
              "Yes",
              "Offline data, caches, drafts"
            ]
          ]
        },
        {
          "type": "p",
          "text": "My rule: credentials in HttpOnly cookies, preferences in localStorage, large or offline data in IndexedDB, per-tab state in sessionStorage, and nothing in web storage that I would mind losing, because the user or the browser can wipe it. The strongest argument against a long-lived bearer token in localStorage is not disk encryption or speed. It is that any XSS, including one in a third-party script, can read it and exfiltrate it, and the stolen token works from the attacker's machine until it expires. An HttpOnly cookie cannot be read that way. It can still be used in-page by injected script, which is why XSS defence stays on the list, but the long-lived secret does not leave the browser."
        },
        {
          "type": "p",
          "text": "The architecture that takes this furthest is a **backend for frontend (BFF)**. A server-side component terminates the OAuth flow, keeps the access and refresh tokens, and gives the browser only a same-origin session cookie. The tokens never reach JavaScript. You pay for it in a server component and in CSRF protection, which the earlier sections covered."
        },
        {
          "type": "p",
          "text": "Migrating an app that keeps tokens in localStorage, without logging anyone out, takes four steps: accept both the Authorization header and the new cookie for a window; ship an SPA change that exchanges the legacy token once for an HttpOnly cookie plus a CSRF token and deletes the stored token; enable CSRF protection before cookie auth goes live; then measure legacy-header traffic, switch it off, and shorten token lifetimes with server-side revocation. Roll out behind a flag."
        },
        {
          "type": "p",
          "text": "HTTP caching is the other platform topic that bites after a deploy. The browser stores a response and, while it is fresh according to `Cache-Control: max-age`, reuses it without contacting the server. When stale, it revalidates: it sends `If-None-Match` with the ETag it holds, and a server whose copy is unchanged answers `304 Not Modified` with no body. A 304 saves bandwidth, not the round trip. Users stuck on an old UI after a deploy almost always have a long-cached HTML shell that still points at old bundle names."
        },
        {
          "type": "table",
          "caption": "Cache-Control values worth knowing",
          "head": [
            "Value",
            "Meaning",
            "Use on"
          ],
          "rows": [
            [
              "public, max-age=31536000, immutable",
              "Fresh for a year, do not revalidate during that time",
              "Fingerprinted assets such as app.3f9a1c.js"
            ],
            [
              "no-cache",
              "May be stored, but must be revalidated before every reuse",
              "The HTML shell"
            ],
            [
              "no-store",
              "Must not be stored at all",
              "Sensitive responses"
            ],
            [
              "private",
              "Browser may store, shared caches must not",
              "Personalised responses"
            ]
          ]
        },
        {
          "type": "p",
          "text": "no-cache and no-store are constantly confused: the names suggest the reverse. no-cache means store and revalidate, so deploys appear immediately at the cost of a cheap 304. no-store means do not write it down. A CDN adds one more trap, the cache key. If an API path is cached on a key that ignores the session cookie, one user's personalised response is served to another. For an authenticated API path, disable caching in the CDN cache policy and send `Cache-Control: private` or `no-store` from the origin as well. For the static path forward no cookies, so it stays cacheable."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Revalidation by hand against static.mjs from the headers section (still on port 3400): fetch the HTML and note its ETag, then send it back in If-None-Match, then look at the hashed bundle.",
          "source": "ETAG=$(curl -sI localhost:3400/ | grep -i '^etag' | cut -d' ' -f2 | tr -d '\\r')\ncurl -si localhost:3400/ -H \"If-None-Match: $ETAG\" | sed -n 1,2p\ncurl -sI localhost:3400/app.3f9a1c.js | grep -iE 'cache-control|etag'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (the ETag value is a hash of the file and will match yours if the files are identical). The second request is a 304 with no body. The bundle gets a year-long immutable lifetime because its name changes whenever its content does.",
          "source": "$ curl -si localhost:3400/ -H 'If-None-Match: \"ad411499d988\"'\nHTTP/1.1 304 Not Modified\nX-Content-Type-Options: nosniff\n\n$ curl -sI localhost:3400/app.3f9a1c.js\nCache-Control: public, max-age=31536000, immutable\nETag: \"131c7b16dfb2\""
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what a deploy costs with each policy",
          "text": "A page has an HTML shell of 3 KB and a 300 KB bundle, and 100 000 returning visitors a day. With HTML no-cache and the bundle immutable, each visit costs one conditional request for the shell: 100 000 revalidations a day, mostly 304s with headers only (about 0.3 KB each), roughly 30 MB. The 300 KB bundle is downloaded again only by users who see a new filename, so a deploy costs at most 100 000 x 300 KB = 30 GB once, and zero on the days without deploys. If the HTML were instead max-age=86400, users would keep the old shell for up to a day after each deploy, still requesting bundle names that may now be gone. The 30 MB of revalidation traffic is the price of that never happening."
        }
      ]
    },
    {
      "id": "service-workers",
      "title": "Service workers: lifecycle and the stuck-version failure",
      "blocks": [
        {
          "type": "p",
          "text": "A service worker is a script the browser registers for a scope and runs between your pages and the network. It must be served over HTTPS (localhost is allowed for development). It can answer requests from a cache, which is what makes offline apps possible, and that is also what makes a bad one dangerous: it sits in front of every request, including the page load itself. A page bug is fixed by deploying. A worker bug needs the worker to update first, and a faulty worker can sit in the path of that update."
        },
        {
          "type": "p",
          "text": "The lifecycle has three states. **Install** runs once per worker version; you usually precache inside `event.waitUntil()`, and if that promise rejects the worker is discarded. **Waiting**: a new version that installed successfully waits until the current worker controls no clients, so only one version runs at a time. A page refresh does not free it, because the old worker still controls the page during navigation. **Activate** fires once the old worker is gone, and is the place to delete outdated caches. `skipWaiting()` lets a new worker activate immediately, with the risk that pages loaded under the old one have some fetches handled by the new one. `clients.claim()` takes control of pages that loaded without a worker."
        },
        {
          "type": "p",
          "text": "Updates are detected when a navigation to an in-scope page triggers a check, and a script that is byte-different from the current one counts as an update. web.dev notes that current Chrome ignores HTTP caching headers when checking the registered worker script, but I still serve sw.js with `Cache-Control: no-cache`, because a CDN or proxy in front of it is not the browser and can hold an old copy for hours."
        },
        {
          "type": "table",
          "caption": "Caching strategy by content",
          "head": [
            "Content",
            "Strategy",
            "Why"
          ],
          "rows": [
            [
              "Fingerprinted JS, CSS, fonts",
              "Cache first",
              "The URL changes when content changes"
            ],
            [
              "HTML navigations",
              "Network first, offline page as fallback",
              "Always learn about the new bundle names"
            ],
            [
              "Authenticated JSON",
              "Network first, short per-user fallback, cleared on logout",
              "Fresh online, usable offline, nothing lingers on shared devices"
            ],
            [
              "Anything user-specific at install time",
              "Do not precache",
              "It does not exist yet"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Below is the failure I have seen most. The worker precaches the HTML and answers every request cache first. The cache name never changes and there is no activate cleanup, so the precached HTML is served forever, long after the server has moved on. The lab script reproduces the whole story in a real browser: install, deploy a new version, observe the user stuck on the old one, deploy a kill-switch worker, and watch the browser recover. The kill switch installs, activates at once, deletes every cache, unregisters itself and navigates open pages, which returns users to plain network behaviour."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "sw.mjs. A server whose /admin/ route changes the served version, and whose /sw.js serves either the buggy cache-first worker or the kill switch. Look at the single fetch handler in buggy: respondWith a cache hit or the network.",
          "source": "import http from 'node:http'\n\nlet version = 'v1'\nlet kill = false\n\nconst buggy = `const CACHE = 'app-v1'\nself.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/']))))\nself.addEventListener('fetch', (e) => { e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request))) })`\n\nconst killSwitch = `self.addEventListener('install', () => self.skipWaiting())\nself.addEventListener('activate', (event) => {\n  event.waitUntil((async () => {\n    for (const key of await caches.keys()) await caches.delete(key)\n    await self.registration.unregister()\n    const clients = await self.clients.matchAll({ type: 'window' })\n    clients.forEach((c) => c.navigate(c.url))\n  })())\n})`\n\nhttp.createServer((req, res) => {\n  if (req.url.startsWith('/admin/')) {\n    const [, , v, flag] = req.url.split('/')\n    version = v\n    kill = flag === 'kill'\n    return res.end('version=' + version + ' kill=' + kill + '\\n')\n  }\n  if (req.url === '/sw.js') {\n    res.setHeader('Content-Type', 'text/javascript')\n    res.setHeader('Cache-Control', 'no-cache')\n    if (kill) return res.end(killSwitch)\n    return res.end(buggy)\n  }\n  res.setHeader('Content-Type', 'text/html')\n  res.end('<!doctype html><title>pwa</title><h1 id=v>UI ' + version + '</h1>' +\n    '<script>navigator.serviceWorker.register(\"/sw.js\")</script>')\n}).listen(3600)"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "pw/sw-probe.mjs. It visits the page repeatedly, deploys a new version, then deploys the kill switch. A controlled=true line means the service worker is serving the page.",
          "source": "import { chromium } from 'playwright'\n\nconst admin = (path) => fetch('http://localhost:3600/admin/' + path).then((r) => r.text())\nconst browser = await chromium.launch()\nconst page = await browser.newPage()\nasync function visit(label) {\n  await page.goto('http://localhost:3600/')\n  await page.waitForTimeout(600)\n  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller))\n  console.log(label.padEnd(34), (await page.locator('#v').innerText()).padEnd(8), 'controlled=' + controlled)\n}\nawait admin('v1')\nawait visit('first visit, worker installing')\nawait visit('second visit, worker controls')\nconsole.log((await admin('v2')).trim(), '(server now serves v2)')\nawait visit('after deploy of v2')\nconsole.log((await admin('v2/kill')).trim(), '(kill-switch worker deployed)')\nawait visit('visit, update check starts')\nawait page.waitForTimeout(3000)\nawait visit('visit after kill switch ran')\nconst left = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)\nconsole.log('registrations left:', left)\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run from the pw folder.",
          "source": "cd .. && node sw.mjs &\ncd pw && node sw-probe.mjs"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. After the deploy the page still says UI v1 even though the server now serves v2. The kill-switch visit starts the update; one visit after the worker has had a few seconds, the page shows UI v2, no worker controls it and no registration is left. The 3 second wait in the script is a machine-dependent allowance for install and activate.",
          "source": "first visit, worker installing     UI v1    controlled=false\nsecond visit, worker controls      UI v1    controlled=true\nversion=v2 kill=false (server now serves v2)\nafter deploy of v2                 UI v1    controlled=true\nversion=v2 kill=true (kill-switch worker deployed)\nvisit, update check starts         UI v1    controlled=true\nvisit after kill switch ran        UI v2    controlled=false\nregistrations left: 0"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the lifecycle documentation tells you to plan for",
          "text": "web.dev's service worker lifecycle article spells out that a waiting worker blocks until old clients go away and that skipWaiting trades that safety for speed. Two release checks follow: test an upgrade from the previous worker to the new one, not only a clean install, since the update path is where this fails, and record the active worker version in telemetry so you can see what share of sessions still run the old one."
        }
      ]
    },
    {
      "id": "accessibility",
      "title": "Accessibility: semantics, ARIA, focus and audits",
      "blocks": [
        {
          "type": "p",
          "text": "Accessibility sits in this topic for a practical reason: the same frontend code that is hard to secure is usually hard to use with a keyboard or a screen reader, and for many customers it is a legal and procurement requirement. The principle is the same as in security: prefer what the platform gives you."
        },
        {
          "type": "p",
          "text": "Native elements come with behaviour built in. A `button` is focusable, activates on Enter and Space, exposes the right role and state to assistive technology, and works with voice control. A `div` with a click handler has none of that, and rebuilding it usually goes wrong. So the first rule of ARIA is: if a native element does the job, use it. Real headings in order, landmarks (`nav`, `main`, `header`), lists for lists, labels tied to inputs, `a` for navigation, `button` for actions. ARIA fills gaps HTML cannot: `aria-expanded` on a disclosure button, `aria-live` for status messages, `aria-label` for an icon-only control, and for a custom widget such as a combobox you must then implement its whole keyboard pattern. Wrong ARIA is worse than none because it makes false promises."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "The same control, wrong and right. The first is invisible to keyboards and screen readers. The second is a real button, and the icon button gets a name while its decorative SVG is hidden from the accessibility tree. Illustrative, not run.",
          "source": "// wrong: no focus, no role, no Enter or Space\n<div className=\"btn\" onClick={onSave}>Save</div>\n\n// right\n<button type=\"button\" className=\"btn\" onClick={onSave}>Save</button>\n\n// icon-only control: name on the button, icon hidden\n<button type=\"button\" aria-label=\"Delete item\" onClick={onDelete}>\n  <svg aria-hidden=\"true\" focusable=\"false\">...</svg>\n</button>"
        },
        {
          "type": "p",
          "text": "Colour contrast is the one accessibility rule that is pure arithmetic. WCAG 2 level AA requires a contrast ratio of at least 4.5 to 1 for normal text and 3 to 1 for large text (18 point, or 14 point bold). W3C's understanding document adds that the computed ratio is not rounded, so 4.499 fails. The ratio compares the relative luminance of the two colours: (lighter + 0.05) divided by (darker + 0.05). Never rely on colour alone to carry meaning either; add an icon, text or pattern."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "contrast.mjs. The luminance formula from WCAG, then four checks.",
          "source": "function linear(channel) {\n  const s = channel / 255\n  if (s <= 0.03928) return s / 12.92\n  return ((s + 0.055) / 1.055) ** 2.4\n}\nfunction luminance(hex) {\n  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16)))\n  return 0.2126 * r + 0.7152 * g + 0.0722 * b\n}\nfunction ratio(fg, bg) {\n  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x)\n  return (hi + 0.05) / (lo + 0.05)\n}\nfor (const [fg, bg] of [['#777777', '#ffffff'], ['#767676', '#ffffff'], ['#595959', '#ffffff'], ['#ffffff', '#0b5fff']]) {\n  const r = ratio(fg, bg)\n  let verdict = 'AA fail'\n  if (r >= 4.5) verdict = 'AA pass'\n  console.log(fg, 'on', bg, r.toFixed(2) + ':1', verdict)\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. A grey of #777777 on white looks fine and fails by 0.02. One step darker, #767676, is the lightest grey that passes on white. White on that blue passes comfortably.",
          "source": "#777777 on #ffffff 4.48:1 AA fail\n#767676 on #ffffff 4.54:1 AA pass\n#595959 on #ffffff 7.00:1 AA pass\n#ffffff on #0b5fff 5.13:1 AA pass"
        },
        {
          "type": "p",
          "text": "The second half of keyboard accessibility is focus. In a normal page load the browser resets focus to the top and a screen reader announces the new page. A client-side route change does neither, so a keyboard user stays focused on a link that no longer exists. After navigation, move focus to the page heading (give the h1 `tabIndex={-1}` so script can focus it without adding it to the tab order) and update `document.title`. For modals, three rules: on open move focus inside, trap Tab within the dialog and make the background inert, and on close return focus to the opener. Escape must close it. I prefer the native `dialog` element with `showModal()`, which handles much of this, over a hand-built trap. Avoid positive tabindex values: they create a separate order that precedes everything else and breaks as soon as someone adds a field. Never remove the focus outline without a visible replacement."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "Route-change focus and a native modal. Illustrative, not run.",
          "source": "const headingRef = useRef<HTMLHeadingElement>(null)\nuseEffect(() => {\n  document.title = 'Orders'\n  headingRef.current.focus()\n}, [pathname])\nreturn <h1 ref={headingRef} tabIndex={-1}>Orders</h1>\n\n// modal: showModal() makes the rest of the page inert and returns focus on close()\nconst dialog = document.querySelector('dialog')\nopener.addEventListener('click', () => dialog.showModal())"
        },
        {
          "type": "p",
          "text": "For audits, run axe for a baseline, fix at the component or design-token level (one label fix on a shared input clears dozens of findings), and fail CI on new violations for key pages and states such as an open modal. Automation finds only part of the problems, so add a manual pass: keyboard only through the main flows, a screen reader smoke test, zoom to 200 percent, reduced motion."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "An axe check as a Playwright test (needs @playwright/test and @axe-core/playwright; not run here).",
          "source": "import { test, expect } from '@playwright/test'\nimport AxeBuilder from '@axe-core/playwright'\n\ntest('orders page has no axe violations', async ({ page }) => {\n  await page.goto('/orders')\n  const results = await new AxeBuilder({ page }).analyze()\n  expect(results.violations).toEqual([])\n})"
        }
      ]
    },
    {
      "id": "lab-4-frames",
      "title": "Lab 4: Clickjacking, framing headers and a postMessage origin check",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 25 minutes. Uses the Playwright folder from Lab 1. Chromium resolves any name ending in .localhost to your own machine, so partner.localhost and evilpartner.localhost stand in for two real domains. Output is real, from Playwright 1.49.1 and Chromium 131."
        },
        {
          "type": "p",
          "text": "Goal: embed a victim page in a hostile page and watch X-Frame-Options and frame-ancestors stop it; then send messages to a receiver whose origin check uses endsWith, watch the look-alike origin get through, and fix it with an exact comparison."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save frames.mjs. Port 3200 is the victim: its /account page is the clickjacking target and its / page is a message receiver that runs a check on event.origin. Port 3300 is the sender; the hostname decides who it is.",
            "Save pw/frames-probe.mjs. For each of two hostnames it loads the sender, which frames both victim pages and posts a message to the receiver, then reports what the receiver accepted and whether the account page was framed.",
            "Run with FRAMING=none ORIGIN_CHECK=buggy, then FRAMING=none ORIGIN_CHECK=exact, then FRAMING=xfo, then FRAMING=csp (both with the buggy check, to see framing in isolation).",
            "Read each result: who got through, and whether the account frame loaded."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "frames.mjs. The receiver check is built from the ORIGIN_CHECK variable so you can see the exact line that is buggy. The legitimate partner and the attacker use the same sender code; only the hostname differs.",
          "source": "import http from 'node:http'\n\nconst FRAMING = process.env.FRAMING || 'none'\nconst ORIGIN_CHECK = process.env.ORIGIN_CHECK || 'buggy'\n\nhttp.createServer((req, res) => {\n  res.setHeader('Content-Type', 'text/html')\n  if (req.url === '/account') {\n    if (FRAMING === 'xfo') res.setHeader('X-Frame-Options', 'DENY')\n    if (FRAMING === 'csp') res.setHeader('Content-Security-Policy', \"frame-ancestors 'self'\")\n    return res.end('<!doctype html><title>account</title><button id=delete>Delete my account</button>')\n  }\n  let check = \"event.origin === 'http://partner.localhost:3300'\"\n  if (ORIGIN_CHECK === 'buggy') check = \"event.origin.endsWith('partner.localhost:3300')\"\n  res.end('<!doctype html><title>dashboard</title><script>' +\n    'window.accepted = null\\n' +\n    \"window.addEventListener('message', (event) => {\\n\" +\n    '  if (!(' + check + ')) return\\n' +\n    \"  window.accepted = event.origin + ' -> ' + String(event.data.text)\\n\" +\n    '})</script>')\n}).listen(3200, () => console.log('victim :3200 FRAMING=' + FRAMING + ' ORIGIN_CHECK=' + ORIGIN_CHECK))\n\nhttp.createServer((req, res) => {\n  res.setHeader('Content-Type', 'text/html')\n  res.end('<!doctype html><title>sender</title>' +\n    '<iframe id=d src=\"http://localhost:3200/\"></iframe>' +\n    '<iframe id=a src=\"http://localhost:3200/account\"></iframe>' +\n    '<script>const d = document.getElementById(\"d\")\\n' +\n    'd.onload = () => d.contentWindow.postMessage({ text: \"from \" + location.host }, \"http://localhost:3200\")</script>')\n}).listen(3300)"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "pw/frames-probe.mjs.",
          "source": "import { chromium } from 'playwright'\n\nconst browser = await chromium.launch()\nfor (const host of ['partner.localhost', 'evilpartner.localhost']) {\n  const page = await browser.newPage()\n  await page.goto('http://' + host + ':3300/')\n  await page.waitForTimeout(500)\n  const dash = page.frames().find((f) => f.url() === 'http://localhost:3200/')\n  const account = page.frames().find((f) => f.url().endsWith('/account'))\n  const accepted = await dash.evaluate(() => window.accepted)\n  console.log(host.padEnd(22), 'accepted=' + JSON.stringify(accepted), ' account framed=' + Boolean(account))\n  await page.close()\n}\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The four configurations.",
          "source": "for cfg in 'none buggy' 'none exact' 'xfo buggy' 'csp buggy'; do\n  set -- $cfg\n  pkill -f frames.mjs; (cd .. && FRAMING=$1 ORIGIN_CHECK=$2 node frames.mjs > server.log 2>&1 &); sleep 1\n  echo \"=== FRAMING=$1 ORIGIN_CHECK=$2\"; node frames-probe.mjs\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. With the buggy endsWith check the look-alike evilpartner.localhost origin is accepted: the string partner.localhost:3300 is a suffix of it. The exact comparison rejects it. With X-Frame-Options: DENY or CSP frame-ancestors self the account page cannot be framed by either sender, so account framed=false. The receiver result is unaffected by the framing header, because that was a different page.",
          "source": "=== FRAMING=none ORIGIN_CHECK=buggy\npartner.localhost      accepted=\"http://partner.localhost:3300 -> from partner.localhost:3300\"  account framed=true\nevilpartner.localhost  accepted=\"http://evilpartner.localhost:3300 -> from evilpartner.localhost:3300\"  account framed=true\n=== FRAMING=none ORIGIN_CHECK=exact\npartner.localhost      accepted=\"http://partner.localhost:3300 -> from partner.localhost:3300\"  account framed=true\nevilpartner.localhost  accepted=null  account framed=true\n=== FRAMING=xfo ORIGIN_CHECK=buggy\npartner.localhost      accepted=\"http://partner.localhost:3300 -> from partner.localhost:3300\"  account framed=false\nevilpartner.localhost  accepted=\"http://evilpartner.localhost:3300 -> from evilpartner.localhost:3300\"  account framed=false\n=== FRAMING=csp ORIGIN_CHECK=buggy\npartner.localhost      accepted=\"http://partner.localhost:3300 -> from partner.localhost:3300\"  account framed=false\nevilpartner.localhost  accepted=\"http://evilpartner.localhost:3300 -> from evilpartner.localhost:3300\"  account framed=false"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: wildcard the target origin",
          "text": "In the sender script inside frames.mjs, change the second argument of postMessage from the exact origin to a star. Nothing visibly changes. Now imagine the receiver frame navigating to another origin before the message is sent: the message would be delivered to whoever is there. MDN's guidance is to always give an exact targetOrigin, and to never send a long-lived token over postMessage at all. Debug this: with the star in place, list who could receive the message at the moment of sending, and compare with the exact form."
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix. Symptom: the receiver accepted data from a domain you do not control. Cause: endsWith (or indexOf, or a loose regex) matches look-alike hostnames that an attacker can register. Fix: compare event.origin to the full origin string, scheme and port included, validate the shape of event.data, and never feed it to innerHTML, eval or a navigation. For embeds you do not control, add the iframe sandbox attribute with only the tokens needed, avoid combining allow-scripts and allow-same-origin on content you do not control, set frame-src in your CSP, and host third-party widgets on a different registrable domain."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "pkill -f frames.mjs"
        }
      ]
    },
    {
      "id": "dns-rollout",
      "title": "Subdomain takeover and rolling out hardening behind a CDN",
      "blocks": [
        {
          "type": "p",
          "text": "A subdomain takeover almost always starts with a dangling record. Someone pointed `promo.example.com` with a CNAME at a third-party service (a static host, a storage bucket, a PaaS app), then deleted the resource and left the DNS record. If the provider lets anyone claim that name again, an attacker registers it and serves content under your domain. It is worse than defacing a throwaway site because of what trusts the parent domain. A cookie set with `Domain=example.com` is readable by that host, and it can set cookies that shadow yours. A CORS allowlist or CSP that trusts `*.example.com` now trusts the attacker. OAuth redirect URIs and email authentication can be abused too."
        },
        {
          "type": "p",
          "text": "Prevention is process: deprovision in the right order, deleting DNS before the resource, and make DNS changes reviewed code. Detection is a scheduled job that lists every CNAME in your zones and flags targets that no longer resolve or that return a provider's unclaimed-resource page. Blast radius is design: host-only `__Host-` cookies and exact-origin allowlists mean one stray subdomain cannot reach the session. When a takeover is confirmed, delete the record first, then ask which cookies were set with Domain=example.com (rotate those sessions), what trusted the wildcard, and whether the attacker obtained a certificate, which certificate transparency logs will show."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A starting point for the scheduled scan: read names from a file, and report any CNAME whose target does not resolve. It uses only dig. Not run here, because it needs a real zone; the names in zone.txt are placeholders.",
          "source": "while read -r name; do\n  target=$(dig +short CNAME \"$name\" | head -1)\n  [ -z \"$target\" ] && continue\n  if [ -z \"$(dig +short \"$target\")\" ]; then\n    echo \"DANGLING $name -> $target\"\n  fi\ndone < zone.txt"
        },
        {
          "type": "p",
          "text": "The capstone design for a single-page app behind CloudFront ties the whole guide together. Put the SPA and the API behind one distribution: the default behaviour serves the bucket, and `/api/*` routes to the backend. Everything is then same-origin, so cookies are first-party, SameSite does its job and CORS is not needed. Security headers go in a response headers policy attached to the behaviours, defined as infrastructure as code so changes are reviewed. A policy applies to cached and uncached responses. The CSP uses build-time hashes, since a bucket cannot mint nonces, and starts in report-only mode. The `/api/*` behaviour gets a cache policy that does not cache authenticated responses and forwards the session cookie; the static behaviour forwards no cookies. Roll out in order, measuring each step: CSRF protection, then cookie auth, then headers, with rollback as a policy or flag change."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A response headers policy for the headers covered in this guide. Argument names match the AWS provider documentation fetched for this guide (security_headers_config with content_security_policy, content_type_options, frame_options, referrer_policy and strict_transport_security blocks). Not applied or validated here.",
          "source": "resource \"aws_cloudfront_response_headers_policy\" \"security\" {\n  name = \"spa-security\"\n\n  security_headers_config {\n    content_type_options {\n      override = true\n    }\n    frame_options {\n      frame_option = \"DENY\"\n      override     = true\n    }\n    referrer_policy {\n      referrer_policy = \"strict-origin-when-cross-origin\"\n      override        = true\n    }\n    strict_transport_security {\n      access_control_max_age_sec = 63072000\n      include_subdomains         = true\n      preload                    = false\n      override                   = true\n    }\n    content_security_policy {\n      content_security_policy = \"frame-ancestors 'none'; object-src 'none'; base-uri 'none'\"\n      override                = true\n    }\n  }\n}"
        },
        {
          "type": "p",
          "text": "Prove it worked with the same probes before and after, so differences are attributable: response headers on the HTML, an asset and an API route; the axe count; where the token lives. Then test behaviour: a hostile Origin gets no CORS headers, a cross-site POST without the token gets 403, an injected inline script is blocked and reported, headers appear on cache hits and misses, and two test users never see each other's cached API responses."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Repeatable probes for a before and after table. Replace the host with your own staging site; the output depends on your configuration, so none is shown.",
          "source": "curl -sI https://app.example.com/ | grep -iE 'strict-transport|content-security|x-content-type|referrer-policy'\ncurl -si -H 'Origin: https://evil.test' https://app.example.com/api/me | grep -i 'access-control'\ncurl -si -X POST https://app.example.com/api/email -H 'Cookie: __Host-sid=TEST' | head -n 1"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What this guide does not cover",
          "text": "OAuth and OpenID flows, WebAuthn and passkeys, the CSP report-to reporting API, Trusted Types policies in depth, mobile webview security, and server-side request forgery are all outside this guide. For the first two, the vendor and standards documentation is the right next stop; for server-side topics, the OWASP cheat sheet series is where I would go next."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "These are failures that arrive as a Slack message, not a lab. Each scenario lists the symptom, the first three commands, what each tells you, the root cause, the fix and the prevention. The commands are real; the outputs are described as you should see something like them, because they depend on your environment."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: the SPA works in staging and fails in production with a CORS error",
          "text": "Symptom: the browser console says blocked by CORS policy on calls to the API. Commands: (1) in dev tools, open the failing request and note whether it is the OPTIONS preflight or the real call. (2) Reproduce the preflight with curl -si -X OPTIONS against the API with the production Origin, Access-Control-Request-Method and Access-Control-Request-Headers. (3) Repeat with the real request and look for Access-Control-Allow-Origin. What you should see: a 4xx or a 204 with no allow headers on the preflight means the origin is not in the allowlist, or an Authorization header was sent that Allow-Headers does not name. Root cause I see most: the production origin was never added to the per-environment allowlist, or a proxy strips the OPTIONS request. Fix: add the exact origin to configuration. Prevention: an integration test that sends a hostile Origin and a real one on every deploy, and where possible serve the API from the same origin so there is nothing to configure."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: users logged out after a deploy, only in some browsers",
          "text": "Symptom: sessions drop on the next page load after login, mostly in embedded contexts or Safari. Commands: (1) in dev tools, Application then Cookies, check whether the cookie was stored and its attributes, or run curl -si on the login endpoint and read Set-Cookie. (2) Look at the console for a warning that a cookie was rejected or blocked. (3) Compare the request's Cookie header with the stored cookie. What you should see: a Set-Cookie with SameSite=None but no Secure is rejected by the browser; a __Host- cookie with a Domain attribute is rejected; a third-party iframe cookie is blocked outright. Root cause: attributes that violate prefix or SameSite rules, or a third-party context. Fix: correct the attributes, and for embeds use Partitioned or a token flow. Prevention: a test that logs in with a real browser and asserts the session survives a reload."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: a strict CSP shipped and the checkout page is blank",
          "text": "Symptom: the page renders without scripts after a CSP rollout. Commands: (1) open the console and read the Refused to execute messages; each names the directive and the blocked source. (2) curl -sI the page and compare the Content-Security-Policy header with what you intended; CDNs and frameworks sometimes add a second header, and the browser applies both. (3) Look at the report endpoint logs grouped by blocked-uri. What you should see: a flood of one inline blocker (a tag manager snippet) or a script loaded without a nonce. Root cause: a third-party or inline script that was never nonced, or a cached HTML with a stale nonce. Fix: roll back by switching the header to report-only, nonce the legitimate script, and ensure HTML with nonces is not cached. Prevention: a mandatory report-only phase and a rollback that is a config toggle."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: users still see the old UI days after a deploy",
          "text": "Symptom: a fix is deployed and some users never get it. Commands: (1) curl -sI the HTML and sw.js and read Cache-Control and ETag; the shell should be no-cache and the worker must not be cached by the CDN. (2) In dev tools, Application then Service Workers, check which version is active and whether one is waiting. (3) In Network, filter by service worker to see if responses come from it. What you should see: HTML with a long max-age, or an active worker answering cache first. Root cause: a long-cached shell or a cache-first worker that never invalidates, as in the service worker section. Fix: purge the CDN path, serve a kill-switch worker at the same URL, then reintroduce a worker with network-first navigations and versioned caches. Prevention: test the upgrade from the previous worker and log the worker version."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The first commands from the scenarios gathered in one place, for a runbook.",
          "source": "# CORS: reproduce the preflight\ncurl -si -X OPTIONS https://api.example.com/orders/1 \\\n  -H 'Origin: https://app.example.com' \\\n  -H 'Access-Control-Request-Method: PUT' \\\n  -H 'Access-Control-Request-Headers: content-type'\n\n# Cookies: what exactly is being set\ncurl -si https://app.example.com/login -d 'user=test' | grep -i '^set-cookie'\n\n# CSP: which header or headers are really served\ncurl -sI https://app.example.com/ | grep -i 'content-security-policy'\n\n# Staleness: the shell and the worker\ncurl -sI https://app.example.com/ | grep -iE 'cache-control|etag'\ncurl -sI https://app.example.com/sw.js | grep -iE 'cache-control|etag'"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "MDN: Cross-Origin Resource Sharing (CORS)",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS",
      "note": "Opened for the safelisted content types, the rule against wildcard Allow-Origin with credentials, and the preflight model."
    },
    {
      "title": "MDN: Access-Control-Max-Age",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Max-Age",
      "note": "Opened for the per-browser caps on cached preflight results (Firefox 86400 s, Chromium from v76 7200 s, default 5 s)."
    },
    {
      "title": "MDN: Set-Cookie",
      "url": "https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie",
      "note": "Opened for the __Secure- and __Host- prefix rules, Partitioned requirements, the Lax default and its two-minute POST variant, and the localhost Secure exemption."
    },
    {
      "title": "OWASP Cross-Site Request Forgery Prevention Cheat Sheet",
      "url": "https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html",
      "note": "Opened for the layered defence guidance, Sec-Fetch-Site policy, the limits of SameSite and the warning that XSS defeats CSRF tokens."
    },
    {
      "title": "web.dev: Mitigate cross-site scripting (XSS) with a strict Content Security Policy",
      "url": "https://web.dev/articles/strict-csp",
      "note": "Opened for the nonce-based and hash-based strict policies, strict-dynamic, base-uri, object-src and the report-only rollout."
    },
    {
      "title": "HSTS Preload List submission requirements",
      "url": "https://hstspreload.org/",
      "note": "Opened for the preload requirements (max-age at least 31536000, includeSubDomains, preload) and the warning that removal is slow."
    },
    {
      "title": "web.dev: The service worker lifecycle",
      "url": "https://web.dev/articles/service-worker-lifecycle",
      "note": "Opened for install, waiting and activate, skipWaiting, clients.claim and how update checks are triggered."
    },
    {
      "title": "MDN: Window.postMessage()",
      "url": "https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage",
      "note": "Opened for the guidance to pass an exact targetOrigin and to check event.origin and message syntax on receipt."
    },
    {
      "title": "W3C: Understanding SC 1.4.3 Contrast (Minimum)",
      "url": "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html",
      "note": "Opened for the 4.5:1 and 3:1 AA thresholds used in the contrast script."
    },
    {
      "title": "Terraform AWS provider: aws_cloudfront_response_headers_policy",
      "url": "https://github.com/hashicorp/terraform-provider-aws/blob/main/website/docs/r/cloudfront_response_headers_policy.html.markdown",
      "note": "Opened for the security_headers_config block and argument names. The HCL in this guide was not applied or validated."
    }
  ]
}
