import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'appsec',
  number: 17,
  title: 'Application security',
  tier: 'Tier 3 · Security',
  emoji: '🛡️',
  blurb: 'OWASP, authz bugs, SSRF, threat modeling.',
  chains: [
    // ───────────────────────── 1. IDOR / object-level authz ─────────────────────────
    {
      id: 'app-idor',
      title: 'IDOR and object-level authorization',
      level: 'warmup',
      setup:
        "You're interviewing for a backend role at a multi-tenant SaaS company. The interviewer opens with the bug class that shows up most often in their bug bounty reports.",
      steps: [
        {
          id: 'app-idor-1',
          kind: 'open',
          interviewer:
            "A customer reports they changed the number in /api/invoices/1042 to 1043 and saw another company's invoice. What happened, why is this so common, and how do you fix it properly rather than for this one endpoint?",
          modelAnswer:
            "That's an insecure direct object reference, also called broken object level authorization. The endpoint authenticated the caller, so it knew who they were, but it never checked that this caller is allowed to touch invoice 1043. Authentication passed, authorization was skipped. It's the most common real-world bug because every new endpoint needs the check, and sequential IDs make guessing trivial.\n\nPatching one endpoint doesn't fix the class. I would make the check structural. Every data access goes through a function that takes the caller's tenant or user from the verified session, never from the request, and puts it in the query: `WHERE id = $1 AND tenant_id = $2`. Row-level security in Postgres is a good second layer, because a forgotten WHERE clause then returns nothing instead of everything. The catch I've seen bite: the table owner and superusers bypass RLS unless you `FORCE ROW LEVEL SECURITY`, so the app must connect as a separate non-owner role, and a policy that reads a session setting must fail closed when it is unset.\n\nI'd also return 404 rather than 403 for objects outside the caller's scope, so IDs can't be enumerated. Opaque IDs like UUIDs are defence in depth, not a fix. And I'd add a test per endpoint that logs in as tenant B and requests tenant A's objects.",
          keyPoints: [
            'Authentication is not authorization: the object-level check was missing',
            'Scope every query by the tenant or user from the session',
            'Enforce centrally, with a repository layer or row-level security, not per handler',
            'Return 404 for out-of-scope objects',
            'UUIDs are defence in depth only; add cross-tenant tests',
          ],
          code: {
            lang: 'sql',
            caption: 'Postgres row-level security as a backstop for forgotten WHERE clauses.',
            source:
              "ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;\n\nCREATE POLICY tenant_isolation ON invoices\n  USING (tenant_id = current_setting('app.tenant_id')::uuid);\n\n-- per request, inside the transaction:\nSELECT set_config('app.tenant_id', 'a3b1c2d4-0000-4000-8000-000000000001', true);",
          },
        },
        {
          id: 'app-idor-2',
          kind: 'code-bug',
          bridge: 'Good, scoping by the session is the key idea. Let me see if you can spot a version that looks like it does that.',
          interviewer: 'This handler has an ownership check, but it is still exploitable. Click the line with the bug.',
          code: {
            lang: 'typescript',
            source:
              "router.get('/invoices/:id', requireAuth, async (req, res) => {\n  const invoice = await db.invoices.findById(req.params.id)\n  if (!invoice) return res.status(404).end()\n  if (invoice.tenantId !== req.body.tenantId) return res.status(403).end()\n  res.json(invoice)\n})",
          },
          bugLines: [4],
          explanation:
            "The comparison uses a tenantId supplied by the client, so an attacker simply sends the victim tenant's ID alongside the victim's invoice ID. The tenant must come from the authenticated session (req.user.tenantId). Returning 404 instead of 403 also avoids confirming that the invoice exists.",
          fixedSource:
            "router.get('/invoices/:id', requireAuth, async (req, res) => {\n  const invoice = await db.invoices.findById(req.params.id)\n  if (!invoice) return res.status(404).end()\n  if (invoice.tenantId !== req.user.tenantId) return res.status(404).end()\n  res.json(invoice)\n})",
        },
        {
          id: 'app-idor-3',
          kind: 'mcq',
          bridge: 'Exactly, never trust a client-supplied identity. Now a related case: not just reading, but changing roles.',
          interviewer:
            'A user-update endpoint accepts a JSON body that includes a role field. A teammate says the UI never shows that field, so it is safe. What is the right response?',
          options: [
            {
              text: 'Agreed, the UI does not expose it, so users cannot change it',
              why: 'Attackers do not use your UI. They send raw HTTP requests, so anything the server accepts is part of the attack surface.',
            },
            {
              text: 'Enforce on the server who may set role, and ignore or reject the field for everyone else',
              why: 'Correct. Authorization decisions live on the server, per field and per caller. A role change should require an admin check, not rely on UI hiding.',
            },
            {
              text: 'Base64-encode the body so the field name is harder to guess',
              why: 'Encoding is not access control. Anyone who can read your JS bundle or intercept their own traffic sees the format.',
            },
            {
              text: 'Rate-limit the endpoint so mass abuse is slowed down',
              why: 'Rate limiting reduces brute force but does nothing against a single request that sets role to admin.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-idor-4',
          kind: 'open',
          bridge: 'Right. Last piece: you have 200 endpoints and nobody remembers which ones check ownership.',
          interviewer: 'How would you prove that every endpoint enforces tenant isolation, and keep it that way as the team ships?',
          modelAnswer:
            "I'd attack it the same way a researcher would, and automate it. First, a test harness that creates two tenants with their own data, logs in as tenant B, and replays every route against tenant A's object IDs. Anything that returns 200 with A's data fails the build. Generating the route list from the OpenAPI spec or the router means new endpoints are covered by default, with an explicit allowlist for intentionally public ones.\n\nSecond, remove the need for discipline. Put tenant scoping in one data-access layer, and add row-level security so the database enforces it even when someone writes raw SQL. Then the test suite doubles as a check that the layer is used.\n\nThird, review. Authorization changes get a checklist in the PR template: who is the caller, what object, where is the check. I'd track a metric of how many endpoints bypass the shared layer, aiming for zero, and I'd run the cross-tenant suite against staging in CI on every merge, not just before releases.",
          keyPoints: [
            'Automated two-tenant tests replayed across every route',
            'Route list generated from spec or router so new endpoints are covered',
            'Central data-access layer plus database row-level security',
            'Explicit allowlist for public endpoints',
            'Runs in CI on every merge as a regression suite',
          ],
          code: {
            lang: 'python',
            caption: 'pytest sketch of a cross-tenant access test.',
            source:
              "import pytest\n\nOBJECT_ROUTES = ['/invoices/{id}', '/tasks/{id}', '/projects/{id}']\n\n@pytest.mark.parametrize('route', OBJECT_ROUTES)\ndef test_tenant_b_cannot_read_tenant_a(client, tenant_a_ids, tenant_b_token, route):\n    obj_id = tenant_a_ids[route]\n    resp = client.get(route.format(id=obj_id), headers={'Authorization': 'Bearer ' + tenant_b_token})\n    assert resp.status_code == 404",
          },
        },
      ],
      takeaway:
        'Authentication says who you are; authorization says what you can touch. Derive identity from the session, scope every query by it, enforce centrally, and test cross-tenant access automatically.',
    },

    // ───────────────────────── 2. Injection ─────────────────────────
    {
      id: 'app-sqli',
      title: 'SQL injection and parameterization',
      level: 'warmup',
      setup:
        'The interviewer is reviewing the search feature of your task API and wants to see how you reason about injection beyond the textbook example.',
      steps: [
        {
          id: 'app-sqli-1',
          kind: 'open',
          interviewer:
            'Explain how SQL injection works, what the actual fix is, and why escaping quotes yourself is not the fix. Also name two other injection flavours you would look for in the same codebase.',
          modelAnswer:
            "Injection happens when untrusted input is concatenated into a string that an interpreter then parses as code. The attacker's quote or semicolon changes the structure of the query, not just a value in it.\n\nThe fix is parameterized queries, where the SQL text and the values travel separately. The database parses the statement first, then binds values as pure data, so no input can ever become syntax. Hand-written escaping fails because it depends on knowing the exact parser, encoding and context, and one missed case, like a numeric column or a different charset, is enough. An ORM helps as long as I don't drop into raw string building.\n\nOther flavours I'd hunt for: OS command injection, where input reaches a shell through something like `subprocess` with `shell=True` or `child_process.exec`, and server-side template injection, where user input is compiled as a template. NoSQL operator injection and LDAP injection are the same idea. For commands I'd pass an argument array with no shell. I'd find them with SAST rules and fix by banning the unsafe API pattern, not by patching call sites one at a time.",
          keyPoints: [
            'Untrusted input changes the structure of the interpreted string',
            'Parameterized queries separate code from data',
            'Escaping by hand is brittle and context dependent',
            'Names command injection and template injection',
            'Avoid shells; ban the unsafe API pattern with lint or SAST rules',
          ],
        },
        {
          id: 'app-sqli-2',
          kind: 'code-bug',
          bridge: 'Good. Let me show you something that looks parameterized at a glance.',
          interviewer: 'This search endpoint is injectable. Which line is the problem?',
          code: {
            lang: 'python',
            source:
              '@app.get("/tasks/search")\ndef search(q: str, user: User = Depends(current_user)):\n    sql = f"SELECT id, title FROM tasks WHERE tenant_id = %s AND title ILIKE \'%%{q}%%\'"\n    rows = db.execute(sql, (user.tenant_id,)).fetchall()\n    return rows',
          },
          bugLines: [3],
          explanation:
            'The user-controlled q is interpolated into the SQL text with an f-string, even though tenant_id is bound correctly. A value containing a single quote changes the query structure. Build the pattern in Python and bind it as a parameter: ILIKE %s with "%" + q + "%". Note that LIKE wildcards in q still act as wildcards, which is a data issue rather than injection.',
          fixedSource:
            '@app.get("/tasks/search")\ndef search(q: str, user: User = Depends(current_user)):\n    sql = "SELECT id, title FROM tasks WHERE tenant_id = %s AND title ILIKE %s"\n    rows = db.execute(sql, (user.tenant_id, "%" + q + "%")).fetchall()\n    return rows',
        },
        {
          id: 'app-sqli-3',
          kind: 'mcq',
          bridge: 'Right. Now the case where parameters genuinely cannot help.',
          interviewer: 'The API lets clients choose the sort column with ?sort=due_at. Placeholders cannot bind identifiers. What is the safest approach?',
          options: [
            {
              text: 'Strip quotes and semicolons from the sort value, then interpolate it',
              why: 'A denylist of characters is the same fragile escaping approach. Identifiers can be abused in ways you did not list.',
            },
            {
              text: 'Wrap the value in a bound parameter anyway; the driver will handle it',
              why: 'A bound parameter in ORDER BY is treated as a constant value, so it does not sort by a column at all. It does not choose an identifier.',
            },
            {
              text: 'Map the requested name through a fixed allowlist of column names and reject anything else',
              why: 'Correct. The SQL text only ever contains identifiers you wrote, so the user selects among safe options instead of supplying syntax.',
            },
            {
              text: 'Run the query as a read-only database user so injection cannot do damage',
              why: 'Least privilege limits blast radius and is worth doing, but a read-only injection can still exfiltrate every row the account can see.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'app-sqli-4',
          kind: 'code-fill',
          bridge: 'That is the pattern. Quick one in Node to finish.',
          interviewer: 'Fill in the placeholders so this node-postgres query is parameterized and scoped to the tenant.',
          lang: 'typescript',
          template:
            "const { rows } = await pool.query(\n  'SELECT id, title FROM tasks WHERE tenant_id = ___ AND id = ___',\n  [req.user.tenantId, req.params.id],\n)",
          blanks: [['$1'], ['$2']],
          explanation:
            'node-postgres uses numbered placeholders, and the values array is sent separately from the SQL text. The tenant comes from the session, and the object ID from the URL is only ever bound as data.',
        },
      ],
      takeaway:
        'Keep code and data separate: parameterize values, allowlist identifiers, avoid shells, and treat any string built from input as a defect to find with SAST.',
    },

    // ───────────────────────── 3. SSRF ─────────────────────────
    {
      id: 'app-ssrf',
      title: 'SSRF, metadata services and IMDSv2',
      level: 'deep',
      setup:
        'Your task API has a feature where users paste a URL and the server fetches a preview. The interviewer is a cloud security lead who has seen this feature end in an incident.',
      steps: [
        {
          id: 'app-ssrf-1',
          kind: 'open',
          interviewer:
            'Someone submits http://169.254.169.254/latest/meta-data/ to your URL preview feature. What is going on, what can they get, and why is this worse in the cloud than on a laptop?',
          modelAnswer:
            "That's server-side request forgery. The server makes a request on the attacker's behalf, from inside my network, so it can reach things the attacker can't: internal services, admin panels, and on a cloud VM the instance metadata service at 169.254.169.254. That endpoint hands out the instance's temporary IAM credentials, so one fetched URL can turn into AWS access with the role's permissions. That is how several large breaches happened.\n\nIt's worse in the cloud because the metadata service is reachable by design from any process on the host, and the role is often over-permissioned.\n\nMitigations are layered. Enforce IMDSv2, which needs a session token obtained with a PUT request, so a simple GET-style SSRF can't get credentials. Give the role least privilege. Validate the outbound URL with an allowlist of schemes and destinations, resolve DNS myself and block private, loopback and link-local ranges. Run the fetcher in an isolated network segment with an egress proxy that denies internal ranges. I'd also verify by testing the feature with metadata and internal URLs.",
          keyPoints: [
            'Server makes requests from inside the trust boundary',
            'Metadata endpoint exposes temporary IAM credentials',
            'IMDSv2 requires a PUT-obtained token and blocks simple GET SSRF',
            'Least-privilege instance role limits blast radius',
            'Destination validation after DNS resolution plus network egress controls',
          ],
          code: {
            lang: 'hcl',
            caption: 'Require IMDSv2 in Terraform; hop limit 1 keeps the token response on the host.',
            source: `resource "aws_instance" "api" {
  ami           = var.ami_id
  instance_type = "t3.medium"

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
}`,
          },
        },
        {
          id: 'app-ssrf-2',
          kind: 'mcq',
          bridge: 'Good. Let me probe the IMDSv2 claim specifically, because people often oversell it.',
          interviewer: 'Which statement about IMDSv2 is accurate?',
          options: [
            {
              text: 'It makes SSRF impossible because the metadata service authenticates the caller',
              why: 'It does not authenticate the caller. Any code on the instance that can send a PUT and then a GET can still get credentials, so code execution or a flexible SSRF is still dangerous.',
            },
            {
              text: 'It requires a session token fetched by a PUT request, which defeats many basic SSRF bugs that can only issue GETs',
              why: 'Correct. Most URL-fetching bugs cannot set a PUT method or custom headers, so they cannot complete the handshake. It raises the bar but is not a full fix.',
            },
            {
              text: 'It encrypts the credentials so a leaked response is useless',
              why: 'The credentials are still returned in plain JSON to a valid caller. IMDSv2 changes how you ask, not the format of the answer.',
            },
            {
              text: 'It only applies to containers, not to EC2 instances',
              why: 'IMDSv2 is an EC2 instance metadata feature. Containers on an instance share the host endpoint, which is why hop limits matter.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-ssrf-3',
          kind: 'code-bug',
          bridge: 'So IMDSv2 is a safety net, not the control. Show me where a typical in-app defence still leaks.',
          interviewer: 'This fetcher validates the address, but is still bypassable. Which line is the weak point?',
          code: {
            lang: 'typescript',
            source:
              "export async function fetchPreview(rawUrl: string): Promise<string> {\n  const url = new URL(rawUrl)\n  if (url.protocol !== 'https:') throw new Error('https only')\n  const { address } = await lookup(url.hostname)\n  if (isPrivate(address)) throw new Error('blocked address')\n  const res = await fetch(url, { redirect: 'follow' })\n  return res.text()\n}",
          },
          bugLines: [6],
          explanation:
            'Following redirects lets an attacker host a public URL that answers 302 to an internal address, and the redirect target is never validated. Even without redirects, fetch resolves the hostname again, so DNS rebinding can return a private IP the second time. Fix by handling redirects manually and revalidating each hop, and by connecting to the address you already validated.',
          fixedSource:
            "export async function fetchPreview(rawUrl: string): Promise<string> {\n  const url = new URL(rawUrl)\n  if (url.protocol !== 'https:') throw new Error('https only')\n  const { address } = await lookup(url.hostname)\n  if (isPrivate(address)) throw new Error('blocked address')\n  const res = await fetch(url, { redirect: 'manual' })\n  return res.text()\n}",
        },
        {
          id: 'app-ssrf-4',
          kind: 'open',
          bridge: 'Exactly, check-then-use is racy. Product still wants the feature, so design it.',
          interviewer: 'Design the URL preview service so that an SSRF bug in it would not be a company-ending event.',
          modelAnswer:
            "I'd assume the validation will eventually have a bug and design for containment. The fetcher becomes its own small service, with no access to the main database or any application secrets, running with an IAM role that has no permissions at all, and IMDSv2 enforced with hop limit 1.\n\nNetwork-wise, its only egress path is through a forward proxy that resolves DNS itself and denies private, loopback, link-local and cloud metadata ranges. Because the proxy makes the connection to the IP it checked, rebinding and redirect tricks are covered in one place. Security groups or network policy block everything else, including direct egress to the VPC.\n\nIn the code I allow only http and https on standard ports, cap redirects and revalidate each hop, set short timeouts, a maximum response size and a content-type check, and never return raw upstream bodies or error details to the user, to avoid blind and error-based probing. I'd log destination hosts and alert on attempts to reach blocked ranges. And the regression tests include metadata IPs, decimal and IPv6 forms, redirects to internal hosts and a rebinding DNS name.",
          keyPoints: [
            'Isolate the fetcher: no secrets, no permissions, separate network segment',
            'Egress proxy that resolves DNS and denies internal and metadata ranges',
            'Scheme and port allowlist, redirect revalidation, timeouts, size caps',
            'Do not echo upstream responses or errors',
            'Tests cover IP encodings, redirects and DNS rebinding',
          ],
        },
      ],
      takeaway:
        'Assume URL validation will fail. Contain the fetcher with no credentials, enforce IMDSv2, and force egress through a proxy that blocks internal ranges.',
    },

    // ───────────────────────── 4. XSS and CSRF ─────────────────────────
    {
      id: 'app-xss-csrf',
      title: 'XSS and CSRF',
      level: 'core',
      setup: 'The interviewer wants to check you can tell apart two attacks that people routinely confuse, and defend against both.',
      steps: [
        {
          id: 'app-xss-csrf-1',
          kind: 'open',
          interviewer:
            'Explain stored XSS and CSRF in your own words. What does the attacker control in each, and which defence addresses which?',
          modelAnswer:
            "In XSS the attacker gets their script to run in my page's origin, for example through a comment that I render unescaped. Once it runs, it has the user's full session in that origin: it can read the DOM, call my API with their cookies, and exfiltrate data. Stored means the payload is persisted and hits every viewer.\n\nIn CSRF the attacker can't run code on my site. They get the victim's browser to send a state-changing request to me from another site, and the browser attaches the victim's cookies automatically. The attacker can cause an action but cannot read the response.\n\nDefences differ. For XSS, context-aware output encoding by default, which frameworks like React do, avoiding raw HTML sinks, sanitizing when rich HTML is required, and a CSP as a second layer. For CSRF, SameSite cookies, which is Lax by default in modern browsers, plus anti-CSRF tokens or checking the Origin header on state-changing requests, and never changing state on GET. Note that XSS defeats CSRF tokens, because injected script can read the token, so fixing XSS comes first.",
          keyPoints: [
            'XSS: attacker script runs in your origin; CSRF: attacker triggers requests but cannot read responses',
            'Output encoding and avoiding raw HTML sinks for XSS; CSP as defence in depth',
            'SameSite cookies, tokens or Origin checks for CSRF; no state change on GET',
            'XSS can bypass CSRF protections',
          ],
        },
        {
          id: 'app-xss-csrf-2',
          kind: 'oneword',
          bridge: 'Clear. A quick terminology check.',
          interviewer:
            "Name the attack where a logged-in victim's browser is tricked into sending a state-changing request to your site from a page the attacker controls. Use the four-letter abbreviation.",
          accepted: ['CSRF', 'XSRF', 'cross site request forgery', 'cross-site request forgery'],
          explanation:
            'CSRF, sometimes written XSRF. It works because browsers attach cookies automatically to requests to your domain regardless of which site initiated them. SameSite cookies and CSRF tokens break that ambient authority.',
        },
        {
          id: 'app-xss-csrf-3',
          kind: 'mcq',
          bridge: 'Yes. Now a design call about where the token lives.',
          interviewer: 'Your SPA calls the API with a bearer token that the JavaScript attaches to each request in the Authorization header. Is it vulnerable to CSRF?',
          options: [
            {
              text: 'Yes, any cross-site form post can trigger it',
              why: 'A cross-site form cannot set an Authorization header, and the browser does not attach the token on its own. The request would be unauthenticated.',
            },
            {
              text: 'No, but only because the token is not an ambient credential; it is still exposed to XSS',
              why: 'Correct. CSRF relies on automatic credential attachment, which headers set by script do not have. The trade-off is that script-readable storage means an XSS bug can steal the token.',
            },
            {
              text: 'No, and it is also immune to XSS because it is not a cookie',
              why: 'The opposite is closer to true. A token in localStorage or memory is readable by any script running in the page.',
            },
            {
              text: 'Yes, unless the token is a JWT',
              why: 'The token format is irrelevant. What matters is whether the browser sends it automatically.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-xss-csrf-4',
          kind: 'code-fill',
          bridge: 'Right. Finish with the XSS fix at the DOM level.',
          interviewer: 'Complete the code so that comment text from the server is inserted as plain text, not parsed as HTML.',
          lang: 'typescript',
          template: "const el = document.createElement('p')\nel.___ = comment.body\nlist.appendChild(el)",
          blanks: [['textContent', 'innerText']],
          explanation:
            'textContent treats the string as text, so angle brackets are shown rather than parsed. innerHTML would parse markup and run event-handler payloads like an img onerror. If rich text is required, run it through a maintained sanitizer first.',
        },
      ],
      takeaway:
        'XSS runs attacker code in your origin; CSRF abuses ambient cookies. Encode output, use SameSite plus tokens or Origin checks, and fix XSS first because it defeats the rest.',
    },

    // ───────────────────────── 5. Passwords and credential stuffing ─────────────────────────
    {
      id: 'app-passwords',
      title: 'Password storage and credential stuffing',
      level: 'core',
      setup: 'The interviewer is auditing your login service after a news story about a breach at a different company with a similar user base.',
      steps: [
        {
          id: 'app-passwords-1',
          kind: 'open',
          interviewer:
            'How should passwords be stored, and why is SHA-256 with a salt not good enough? What parameters would you tune?',
          modelAnswer:
            "I'd store a hash from a purpose-built password hashing function: Argon2id first, with bcrypt or scrypt as acceptable alternatives. Each has a unique random salt built into the stored string.\n\nSHA-256 with a salt is wrong because it's designed to be fast. After a database leak an attacker computes enormous numbers of guesses per second on GPUs, so anything but strong passwords falls quickly. Salting only prevents precomputed rainbow tables and shared work across users. Password hashes are deliberately slow and, for Argon2 and scrypt, memory-hard, which makes parallel hardware cracking expensive.\n\nI'd tune the cost so a single verification takes tens to a few hundred milliseconds on production hardware, balancing user latency and login-endpoint CPU load. For Argon2id that's memory, iterations and parallelism, starting from the library's recommended defaults and the OWASP guidance. I'd store the parameters inside the hash so I can raise them later and rehash transparently when a user logs in. A pepper held in a secret store is optional defence in depth. I would also cap password length (a few hundred characters, to avoid hashing DoS) and check new passwords against breached lists. If I'm on bcrypt, I remember it only uses the first 72 bytes, so I don't naively pre-hash or concatenate a pepper without understanding that.",
          keyPoints: [
            'Argon2id, bcrypt or scrypt, never a fast general-purpose hash',
            'Unique salt per password; salt stops rainbow tables, not brute force',
            'Cost tuned to hardware, parameters stored with the hash',
            'Rehash on login when parameters are raised',
            'Length cap and breached-password checks',
          ],
        },
        {
          id: 'app-passwords-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the verify path, including upgrading old hashes.',
          interviewer: 'Fill in the argon2-cffi calls to verify a password and detect when the stored hash uses outdated parameters.',
          lang: 'python',
          template:
            'from argon2 import PasswordHasher\nfrom argon2.exceptions import VerifyMismatchError\n\nph = PasswordHasher()\n\ndef login(user, password):\n    try:\n        ph.___(user.password_hash, password)\n    except VerifyMismatchError:\n        return False\n    if ph.___(user.password_hash):\n        user.password_hash = ph.hash(password)\n    return True',
          blanks: [['verify'], ['check_needs_rehash']],
          explanation:
            'verify raises VerifyMismatchError on a wrong password. check_needs_rehash returns True when the stored hash was created with weaker parameters than the current hasher, so you transparently upgrade it while you briefly hold the plaintext at login.',
        },
        {
          id: 'app-passwords-3',
          kind: 'mcq',
          bridge: 'Fine. Now suppose the hashing is perfect but you see thousands of failed logins per minute.',
          interviewer:
            'Logs show a flood of login attempts, each using a different email and a password, spread across tens of thousands of IPs. Most fail, a few succeed. What is this and which control helps most?',
          options: [
            {
              text: 'A brute-force attack on one account; lock that account after five failures',
              why: 'The attempts are spread across many accounts, one or two tries each. Per-account lockout barely triggers and could be abused to lock out real users.',
            },
            {
              text: 'Credential stuffing with passwords leaked elsewhere; MFA, breached-password checks and bot and rate controls help most',
              why: 'Correct. Attackers replay known email and password pairs. MFA makes a reused password insufficient, and rejecting known-breached passwords plus per-IP, per-device and global anomaly limits cut the success rate.',
            },
            {
              text: 'A SQL injection probe; add a web application firewall rule',
              why: 'The pattern of many valid-looking logins with real-looking credentials is not payload probing. A WAF would not stop well-formed requests.',
            },
            {
              text: 'A password-hash cracking attempt; increase the Argon2 memory cost',
              why: 'Cracking happens offline after a database leak. This traffic is online and goes through your login endpoint.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-passwords-4',
          kind: 'open',
          bridge: 'Agreed. Build the defence for me, and watch for the side effects.',
          interviewer: 'Design rate limiting and lockout for the login endpoint. What would you key limits on, and what could go wrong?',
          modelAnswer:
            "I'd use several layers keyed on different things, because any single key is defeated. Per account with a slow backoff, say increasing delays rather than hard lockout. Per IP and per subnet. Per device or session fingerprint. And a global rate of failures, which catches distributed attacks that stay under every per-key limit.\n\nHard lockout has a real downside: an attacker can lock out any victim by typing wrong passwords, which turns my defence into a denial of service. So I prefer progressive delays, step-up challenges like a CAPTCHA or email verification after failures, and notifying the user. Successful logins from a new device with MFA are fine.\n\nOther details: return the same message and similar timing for unknown users and wrong passwords to avoid account enumeration, limit the password-reset and signup endpoints in the same way, and keep counters in Redis with expiry. I'd measure failed-to-successful login ratio, login attempts per IP and per account, and the rate of lockouts, and alert on spikes. MFA, especially passkeys or app-based codes, is the strongest single control against stuffing.",
          keyPoints: [
            'Multiple keys: account, IP or subnet, device, and a global failure rate',
            'Progressive delay rather than hard lockout to avoid lockout DoS',
            'Same response and timing for unknown users and wrong passwords',
            'Apply to reset and signup flows too',
            'MFA as the strongest control; monitor failure ratios',
          ],
          code: {
            lang: 'typescript',
            caption: 'Fixed-window counter in Redis, one key per account. Sketch only: incr then expire is not atomic (a crash between them leaves a key that never expires), so use a Lua script or SET NX EX in production, and use the count to add delay or a challenge rather than to hard-lock.',
            source:
              "async function tooManyAttempts(redis: Redis, email: string): Promise<boolean> {\n  const key = 'login:fail:' + email.toLowerCase()\n  const count = await redis.incr(key)\n  if (count === 1) await redis.expire(key, 900)\n  return count > 10\n}",
          },
        },
      ],
      takeaway:
        'Use a slow, salted, memory-hard hash with parameters you can upgrade, then defend the live endpoint with layered limits and MFA rather than lockout alone.',
    },

    // ───────────────────────── 6. Sessions, cookies and token storage ─────────────────────────
    {
      id: 'app-sessions',
      title: 'Cookie flags, sessions and token storage',
      level: 'core',
      setup: 'You are choosing how the new web app keeps users logged in, and the interviewer wants the reasoning behind each flag.',
      steps: [
        {
          id: 'app-sessions-1',
          kind: 'open',
          interviewer:
            'A session cookie has HttpOnly, Secure and SameSite attributes. What does each one protect against, and what does it not protect against?',
          modelAnswer:
            "HttpOnly stops JavaScript from reading the cookie through document.cookie. That limits what an XSS bug can steal, because the attacker can't exfiltrate the session ID. It doesn't stop XSS from making authenticated requests as the user from inside the page, so it reduces impact, it doesn't remove the problem.\n\nSecure means the browser only sends the cookie over HTTPS, so it doesn't leak on a plain HTTP request. It pairs with HSTS so users can't be downgraded in the first place.\n\nSameSite controls whether the cookie is sent on cross-site requests. Lax sends it on top-level navigations but not on cross-site subrequests or form posts, which blocks most CSRF; Strict withholds it from cross-site navigations too, which can break links from email; None sends it always and requires Secure. It doesn't help against attacks from a sibling subdomain, since the same site includes subdomains.\n\nI'd also scope the cookie: no Domain attribute unless needed, a narrow Path, a sensible lifetime, and the `__Host-` prefix to enforce Secure, Path=/ and no Domain. Server-side, rotate the session ID on login and invalidate on logout.",
          keyPoints: [
            'HttpOnly blocks script reads but not in-page requests',
            'Secure keeps the cookie off plaintext HTTP; pair with HSTS',
            'SameSite Lax or Strict limits cross-site sending; same-site subdomains still count',
            'Narrow scope and the __Host- prefix',
            'Rotate session ID on login, invalidate on logout',
          ],
        },
        {
          id: 'app-sessions-2',
          kind: 'oneword',
          bridge: 'Good. One-word check on the token storage discussion that usually follows.',
          interviewer:
            'Many SPAs keep the access token in this browser storage API because it is easy. Any script on the page, including injected XSS, can read it. Name it.',
          accepted: ['localStorage', 'local storage', 'window.localStorage'],
          explanation:
            'localStorage is readable by every script in the origin, so an XSS bug exposes the token for exfiltration and use elsewhere. An HttpOnly cookie, or a short-lived token kept in memory plus a refresh cookie, narrows that.',
        },
        {
          id: 'app-sessions-3',
          kind: 'code-fill',
          bridge: 'Yes. Make me a hardened header.',
          interviewer: 'Fill in the two attributes that stop script access and prevent the cookie being sent over plain HTTP.',
          lang: 'text',
          template: 'Set-Cookie: __Host-sid=9f3c1e7a; Path=/; ___; ___; SameSite=Lax; Max-Age=3600',
          blanks: [['HttpOnly', 'Secure'], ['Secure', 'HttpOnly']],
          explanation:
            'HttpOnly hides the cookie from document.cookie and Secure restricts it to HTTPS. The __Host- prefix actually requires Secure, Path=/ and no Domain attribute, otherwise the browser rejects the cookie.',
        },
        {
          id: 'app-sessions-4',
          kind: 'open',
          bridge: 'Now the decision. Your frontend team wants JWTs in the browser and a separate mobile client uses the same API.',
          interviewer: 'Server-side sessions or JWTs for the web app? Make a recommendation and cover revocation.',
          modelAnswer:
            "For a first-party web app I'd recommend server-side sessions in an HttpOnly, Secure, SameSite cookie, with the session record in Redis or the database. It's the simplest model to reason about: logout, password change and an admin disabling an account all take effect immediately because I delete the record. There's no token format to get wrong.\n\nJWTs are self-contained, so verification needs no lookup, which is useful across services or for third-party APIs. The cost is revocation. A signed token stays valid until it expires, so I'd keep access tokens short, around minutes, and pair them with a refresh token that is stored server-side, rotated on use, and revocable. Reuse of a rotated refresh token should kill the whole family.\n\nFor the mobile client, bearer tokens in the OS secure storage are normal. So I might support both: cookies for the browser, short-lived tokens for mobile, behind one authorization layer. If I do use JWTs, I pin the algorithm, validate issuer, audience and expiry, and never accept alg none. I'd measure the session store latency before deciding the lookup is a real cost, because usually it isn't.",
          keyPoints: [
            'Server-side sessions give immediate revocation and a simple model',
            'JWTs trade revocation for stateless verification',
            'Short-lived access token with rotating, revocable refresh token',
            'Validate algorithm, issuer, audience and expiry',
            'Different clients may justify different mechanisms',
          ],
        },
      ],
      takeaway:
        'Use HttpOnly, Secure and SameSite cookies with server-side state by default; choose JWTs only when you can accept the revocation story and keep them short-lived.',
    },

    // ───────────────────────── 7. CORS, CSP, HSTS ─────────────────────────
    {
      id: 'app-cors-headers',
      title: 'CORS, CSP and HSTS',
      level: 'core',
      setup: 'The interviewer has seen teams "fix" a failing frontend call by loosening CORS, and wants to see how you think about it.',
      steps: [
        {
          id: 'app-cors-headers-1',
          kind: 'open',
          interviewer:
            'What does CORS actually protect, and what does it not protect? A colleague says that setting CORS properly means our API cannot be called by attackers. Respond.',
          modelAnswer:
            "CORS is a browser mechanism that relaxes the same-origin policy. By default a page on one origin can't read responses from another. CORS headers let my server say which other origins may read them. It protects users' browsers, by stopping a malicious site from reading data off my API using the visitor's credentials.\n\nIt doesn't protect my server. curl, scripts and other servers ignore CORS entirely, so any endpoint still needs authentication and authorization. Also, CORS governs reading responses, not sending: simple requests like a form POST or GET are still sent, and the server still processes them, which is why CSRF defences are separate. Preflight OPTIONS requests are only for non-simple requests.\n\nThe dangerous misconfigurations are reflecting the request's Origin header back with Access-Control-Allow-Credentials true, or allowing null, which lets any site read authenticated responses. Wildcard with credentials is rejected by browsers. I'd use an explicit allowlist of exact origins, set Vary: Origin, and only allow credentials where needed. And I'd treat a CORS error in development as a prompt to fix the origin list, not to open it up.",
          keyPoints: [
            'CORS relaxes same-origin policy for reading responses in browsers',
            'Does not stop non-browser clients; server-side auth is still required',
            'Simple requests are still sent, so CSRF needs its own defence',
            'Reflected Origin plus credentials is the classic misconfiguration',
            'Explicit allowlist and Vary: Origin',
          ],
        },
        {
          id: 'app-cors-headers-2',
          kind: 'code-bug',
          bridge: 'That matches what I see in reviews. Find the dangerous line in this one.',
          interviewer: 'Which line makes this CORS middleware exploitable?',
          code: {
            lang: 'typescript',
            source:
              "app.use((req, res, next) => {\n  const origin = req.headers.origin\n  if (origin) res.setHeader('Access-Control-Allow-Origin', origin)\n  res.setHeader('Access-Control-Allow-Credentials', 'true')\n  res.setHeader('Vary', 'Origin')\n  next()\n})",
          },
          bugLines: [3],
          explanation:
            "Reflecting whatever Origin the request sent, combined with Allow-Credentials true, lets any website read authenticated responses with the visitor's cookies. The origin should be checked against an explicit allowlist and the header only set on a match.",
          fixedSource:
            "const ALLOWED = new Set(['https://app.example.com'])\n\napp.use((req, res, next) => {\n  const origin = req.headers.origin\n  if (origin && ALLOWED.has(origin)) res.setHeader('Access-Control-Allow-Origin', origin)\n  res.setHeader('Access-Control-Allow-Credentials', 'true')\n  res.setHeader('Vary', 'Origin')\n  next()\n})",
        },
        {
          id: 'app-cors-headers-3',
          kind: 'mcq',
          bridge: 'Good. Now the headers that harden the page itself. Start with CSP.',
          interviewer: 'You want a Content-Security-Policy that meaningfully reduces XSS impact on an app with some inline scripts. Which approach is strongest?',
          options: [
            {
              text: "script-src 'self' 'unsafe-inline'",
              why: "'unsafe-inline' permits injected inline scripts, which is exactly what XSS payloads use, so it removes most of the benefit.",
            },
            {
              text: 'script-src * so third-party widgets keep working',
              why: 'A wildcard allows scripts from anywhere, so an attacker can load code from their own host. It is nearly the same as no policy.',
            },
            {
              text: "A per-response random nonce on allowed script tags, with 'strict-dynamic' and a report-only rollout first",
              why: 'Correct. Only scripts carrying the unguessable nonce execute, so injected markup is inert. Report-only mode lets you find breakage before enforcing.',
            },
            {
              text: 'default-src https: because HTTPS is secure',
              why: 'HTTPS protects transport, not the origin of scripts. Any HTTPS host, including an attacker-controlled one, would be allowed.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'app-cors-headers-4',
          kind: 'oneword',
          bridge: 'Yes. Last one, on transport.',
          interviewer:
            'Which response header, usually written as a four-letter acronym, tells browsers to only use HTTPS for your domain for a set period, defeating SSL stripping on later visits?',
          accepted: ['HSTS', 'Strict-Transport-Security', 'strict transport security', 'HTTP Strict Transport Security'],
          explanation:
            'Strict-Transport-Security (HSTS) with a max-age makes the browser upgrade future requests to HTTPS. Add includeSubDomains once every subdomain is ready, and consider preload only after that, because it is hard to undo. It does not protect the very first visit unless the domain is preloaded.',
        },
      ],
      takeaway:
        'CORS controls which origins can read responses in a browser, nothing more. Use exact origin allowlists, nonce-based CSP rolled out in report-only mode, and HSTS for transport.',
    },

    // ───────────────────────── 8. Validation, encoding, uploads, deserialization ─────────────────────────
    {
      id: 'app-validation',
      title: 'Input validation, output encoding, uploads and deserialization',
      level: 'core',
      setup: 'The interviewer moves to the data-handling layer of the task API: attachments, imports and rendering.',
      steps: [
        {
          id: 'app-validation-1',
          kind: 'open',
          interviewer:
            'People say validate input and escape output. Are those the same thing? When would you use each, and where does each fail?',
          modelAnswer:
            "They solve different problems, and I need both. Input validation checks that data matches what the application expects: type, length, range, format. I do it at the boundary with a schema, such as Pydantic or Zod, using allowlists and rejecting rather than repairing. It shrinks the attack surface and catches bugs early, but it can't be the main injection defence, because a legitimate name like O'Brien or a comment containing angle brackets must be accepted, and what's dangerous depends on where the data is going.\n\nOutput encoding handles that context. When I put data into HTML, an attribute, JavaScript, a URL or SQL, I encode for that specific sink: HTML escaping for text nodes, parameter binding for SQL. The same string needs different treatment in each place, which is why encoding belongs at the output, not at storage.\n\nValidation fails when people rely on blacklists or treat it as sanitization. Encoding fails when applied in the wrong context, or double-applied. My rule: validate for correctness and size at the edge, encode or parameterize at every sink, and use framework defaults that do it automatically so a developer has to opt out explicitly.",
          keyPoints: [
            'Validation: allowlist schema at the boundary, reject bad input',
            'Encoding: context-specific at the output sink',
            'Validation alone cannot stop injection because legitimate input can look dangerous',
            'Encode at output, not at storage',
            'Prefer framework defaults and explicit opt-outs',
          ],
        },
        {
          id: 'app-validation-2',
          kind: 'oneword',
          bridge: 'Good. One word to lock in the vocabulary.',
          interviewer: 'The defence for XSS is to apply what operation, specific to the HTML, attribute or JS context, to data when it is written into the page? One word.',
          accepted: ['encoding', 'encode', 'escaping', 'escape', 'output encoding', 'output escaping'],
          explanation:
            'Context-aware output encoding (also called escaping) turns characters that have meaning in the target context into inert representations, so data cannot become markup or code.',
        },
        {
          id: 'app-validation-3',
          kind: 'code-bug',
          bridge: 'Now imports. The product team wants users to upload a YAML project template.',
          interviewer: 'Which line is the vulnerability in this importer?',
          code: {
            lang: 'python',
            source:
              'import yaml\n\ndef load_template(raw: bytes) -> dict:\n    return yaml.load(raw, Loader=yaml.Loader)',
          },
          bugLines: [4],
          explanation:
            'yaml.Loader can construct arbitrary Python objects from tags, so a crafted file can execute code on the server. This is insecure deserialization. Use yaml.safe_load (or SafeLoader), validate the resulting structure against a schema, and cap the input size.',
          fixedSource:
            'import yaml\n\ndef load_template(raw: bytes) -> dict:\n    return yaml.safe_load(raw)',
        },
        {
          id: 'app-validation-4',
          kind: 'open',
          bridge: 'Right, never deserialize into arbitrary objects. Last item from the use case: file uploads.',
          interviewer: 'Users can attach files to tasks. How do you handle uploads safely, including oversized files?',
          modelAnswer:
            "I start from the assumption that every uploaded file is hostile. Limits first: a maximum size enforced at the proxy and the application, ideally streamed so the whole body is never buffered in memory, plus a cap on request count per user. Oversized uploads get a 413 early. Without that, one client can exhaust memory or disk.\n\nThen identity of the file. I don't trust the filename or the declared Content-Type. I check the real type by inspecting the leading bytes against an allowlist of types, and I generate my own storage key, never using the user's path, which prevents path traversal and overwrites.\n\nStorage and serving matter most. Files go to object storage, not the app's filesystem, in a bucket that is not executable and not served from my main origin. I serve them from a separate domain with Content-Disposition attachment and X-Content-Type-Options nosniff, so an uploaded HTML or SVG file can't run script against my app. Where risk justifies it, I scan with antivirus and process images in a sandbox, since parsers like image libraries have a history of bugs. And the regression suite includes an oversized file, a file with a mismatched extension and a path traversal filename.",
          keyPoints: [
            'Enforce size limits early and stream, reject with 413',
            'Do not trust filename or Content-Type; check content against an allowlist',
            'Generate your own storage key to avoid traversal',
            'Serve from a separate origin with attachment and nosniff',
            'Scan or sandbox processing where risk warrants',
          ],
          code: {
            lang: 'yaml',
            caption: 'Illustrative upload policy; the exact keys depend on your gateway.',
            source:
              'uploads:\n  max_body_size: 10m\n  allowed_types: [image/png, image/jpeg, application/pdf]\n  storage: s3://task-attachments-prod\n  serve_from: https://files.example-usercontent.com\n  response_headers:\n    Content-Disposition: attachment\n    X-Content-Type-Options: nosniff',
          },
        },
      ],
      takeaway:
        'Validate at the edge for shape and size, encode at every sink for context, never deserialize into arbitrary objects, and treat uploads as hostile files served from a separate origin.',
    },

    // ───────────────────────── 9. Threat modeling ─────────────────────────
    {
      id: 'app-threat-model',
      title: 'Threat modeling with STRIDE',
      level: 'deep',
      setup: 'The interviewer asks you to run a short threat-modeling session for a new feature: webhook delivery to customer-provided URLs.',
      steps: [
        {
          id: 'app-threat-model-1',
          kind: 'open',
          interviewer:
            'Walk me through how you would threat-model this webhook feature in an hour with the team. What do you draw, and what questions do you ask?',
          modelAnswer:
            "I'd start with a simple data-flow diagram on a whiteboard: the customer's browser, the API, the database, the queue, the webhook worker, and the customer's endpoint as an external entity. Then I'd draw the trust boundaries, the lines where data crosses from one level of trust to another: internet to API, my network to the customer's server, worker to the cloud metadata service.\n\nAt each boundary and each component, I walk STRIDE: spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege. For webhooks that gives concrete items: can a receiver verify that a call really came from us, so I'd sign payloads with an HMAC and a timestamp to stop spoofing and replay; can a user point the worker at an internal address, which is SSRF and elevation; can a slow endpoint stall the queue; do logs keep a record of what we sent.\n\nI also ask the question that shortcuts a lot of analysis: what is the worst thing an authenticated user could do with this? Then I rank by likelihood and impact, assign owners, and turn the top items into tickets and tests. The model is short and gets updated when the design changes.",
          keyPoints: [
            'Data-flow diagram with external entities and trust boundaries',
            'STRIDE applied per component and boundary',
            'Concrete threats: spoofing, replay, SSRF, DoS from slow receivers',
            'Asks what the worst authenticated-user action is',
            'Outputs ranked mitigations with owners and tests',
          ],
        },
        {
          id: 'app-threat-model-2',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary.',
          interviewer:
            'In STRIDE, which category covers a user claiming they never performed an action, and you having no trustworthy log to prove otherwise?',
          accepted: ['repudiation', 'non-repudiation', 'nonrepudiation'],
          explanation:
            'Repudiation is the R in STRIDE. The mitigation is tamper-resistant audit logging that records who did what and when, tied to authenticated identities.',
        },
        {
          id: 'app-threat-model-3',
          kind: 'mcq',
          bridge: 'Now apply it. Here is one specific finding from the session.',
          interviewer:
            'A teammate points out that the worker will follow any customer-supplied URL, including internal addresses and cloud metadata. Which STRIDE category fits best, and what is the primary mitigation?',
          options: [
            {
              text: 'Repudiation; add more audit logging of delivery attempts',
              why: 'Logging helps investigation but does not stop the worker from reaching internal systems.',
            },
            {
              text: 'Spoofing; sign every webhook with an HMAC',
              why: 'Signing helps the receiver trust our calls. It does nothing about where our worker is allowed to connect.',
            },
            {
              text: 'Elevation of privilege and information disclosure; restrict destinations and isolate the worker network',
              why: 'Correct. A user is making a privileged component act with its own network position and role. Destination validation, an egress proxy and a no-permission worker identity address it.',
            },
            {
              text: 'Denial of service; add a request timeout',
              why: 'Timeouts are a good control for slow receivers but they are unrelated to unauthorized internal access.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'app-threat-model-4',
          kind: 'open',
          bridge: 'Exactly. Last question: prioritizing and making it stick.',
          interviewer: 'The session produced thirty threats. How do you prioritize, and how do you stop the model from becoming a stale document?',
          modelAnswer:
            "I'd score each threat on likelihood and impact with a simple scale, not a heavy framework, and weigh in how exposed it is: an unauthenticated internet-facing path outranks something needing a privileged insider. Anything giving cross-tenant data access, credential theft or remote code execution goes to the top, whatever the effort. For the rest, I look at cheap mitigations that remove a whole class, like a shared egress proxy, before one-off fixes.\n\nTo keep it alive, I keep the model in the repo next to the code, as a short markdown file plus the diagram, so changes to it go through code review. Each accepted risk is written down with an owner and a review date, so it is a decision rather than an oversight. Mitigations become tickets with tests, and ideally security regression tests in CI, so the threat model is backed by checks.\n\nI'd trigger a revisit on design changes: new trust boundary, new data type, new third party. I'd keep the lightweight version for small changes, ten minutes with the question about the worst thing an authenticated user can do. I'd measure it by how many findings from pen tests or incidents were already in the model.",
          keyPoints: [
            'Simple likelihood and impact scoring, weighted by exposure',
            'Cross-tenant access, credential theft and RCE rank highest',
            'Prefer mitigations that remove a class of bugs',
            'Model lives in the repo and changes via code review',
            'Accepted risks recorded with owner and date; revisit on new boundaries',
          ],
        },
      ],
      takeaway:
        'Draw the data flow and trust boundaries, walk STRIDE at each, rank by exposure and impact, and keep the model in the repo with tests behind the mitigations.',
    },

    // ───────────────────────── 10. Tooling ─────────────────────────
    {
      id: 'app-tooling',
      title: 'SAST, DAST and dependency scanning',
      level: 'core',
      setup: 'Your task API is getting a security pipeline. The interviewer wants to know what each tool really finds, not what the vendor slide claims.',
      steps: [
        {
          id: 'app-tooling-1',
          kind: 'open',
          interviewer:
            'Compare SAST, DAST and software composition analysis. What does each realistically catch and miss, and what would you put in CI?',
          modelAnswer:
            "SAST analyses source code without running it, with tools like Semgrep or CodeQL. It's good at pattern-level bugs: string-built SQL, dangerous deserialization, hardcoded secrets, missing output encoding. It misses logic and authorization flaws, because it doesn't know that invoice 1043 belongs to another tenant. And it produces false positives, so it needs tuning.\n\nDAST, like OWASP ZAP, tests the running application from outside by sending requests. It finds real, reproducible problems such as missing headers, reflected XSS, verbose errors and misconfigured cookies. It only sees what it can crawl and authenticate to, so coverage of deep, authenticated workflows is limited, and it too misses most business-logic bugs.\n\nSCA, or dependency scanning, matches your lockfile against known vulnerability databases. It catches vulnerable components cheaply, but only known CVEs, and reachability is often unclear, so a finding may not be exploitable in my code.\n\nIn CI I'd run SCA and fast SAST on every pull request, failing on high-severity new findings only, and a DAST baseline against staging nightly. None of them replace my own authorization tests and threat modeling.",
          keyPoints: [
            'SAST: source patterns, fast, false positives, blind to authorization logic',
            'DAST: running app from outside, real findings, limited by crawl and auth coverage',
            'SCA: known CVEs in dependencies, reachability uncertain',
            'Fail PRs on new high severity only; DAST against staging on a schedule',
            'Tools complement, not replace, custom authz tests and threat models',
          ],
        },
        {
          id: 'app-tooling-2',
          kind: 'mcq',
          bridge: 'Fair. A scenario to test the limits.',
          interviewer: "A pen tester finds that any logged-in user can read other tenants' tasks by changing an ID. Your pipeline ran SAST, SCA and a ZAP baseline scan, all green. Why?",
          options: [
            {
              text: 'The scanners were misconfigured; a properly tuned scanner would have caught it',
              why: 'Generic scanners do not know which user owns which object, so even tuned they rarely detect broken object-level authorization.',
            },
            {
              text: 'These tools lack knowledge of your authorization model, so cross-tenant access needs purpose-written tests',
              why: 'Correct. Detecting it needs two identities, ownership data and the expectation that tenant B must be denied, which is application-specific.',
            },
            {
              text: 'ZAP baseline only checks HTTPS, so it ignores request parameters',
              why: 'ZAP baseline does passive checks of headers and responses, but the real reason is the missing authorization context, not a limit to HTTPS.',
            },
            {
              text: 'SCA should have flagged it because every library has this flaw',
              why: 'SCA only matches known vulnerable package versions. An authorization bug in your own code has no CVE.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-tooling-3',
          kind: 'code-fill',
          bridge: 'Good. Wire the cheap part into CI.',
          interviewer: 'Fill in the command so the build fails when the lockfile has dependencies with high-severity or worse known vulnerabilities.',
          lang: 'bash',
          template: 'npm ___ --audit-level=___',
          blanks: [['audit'], ['high']],
          explanation:
            'npm audit exits non-zero when it finds vulnerabilities at or above the given level. Setting the threshold to high keeps the signal useful. Pair it with automated dependency update PRs so the fixes arrive without manual work.',
        },
        {
          id: 'app-tooling-4',
          kind: 'open',
          bridge: 'Right. Now run ZAP against staging, as in the exercise. The report has 80 alerts.',
          interviewer: 'How do you triage a noisy DAST report and make the useful results permanent?',
          modelAnswer:
            "I'd triage by exploitability and exposure rather than by the tool's severity labels. First I group duplicates, since one missing header on every page is one finding. Then I classify each alert as confirmed, false positive or informational, and I try to reproduce the confirmed ones by hand with curl or the browser. Anything that shows data from another account, reflected script execution, or a path to internal resources goes first.\n\nI make sure the scan is authenticated, with a test user for each role, otherwise most of the app is never exercised. I point it at staging with seeded data, never production, because active scans send attack payloads and can create or modify data.\n\nFor each real finding, I fix the cause and add a regression test in the normal test suite, not just a scan rule, so the failure is caught in seconds. False positives get an explicit entry in the scan's ignore config with a reason and an owner, so the next report is cleaner. Then I run the baseline scan nightly and fail only on new alerts versus the accepted baseline. I'd track time to fix and recurring classes of findings, which tells me where to invest in a shared fix.",
          keyPoints: [
            'Group duplicates, classify, reproduce manually',
            'Prioritize by exploitability and exposure, not tool severity',
            'Authenticated scans per role against staging with seeded data',
            'Convert findings into regression tests and fix root causes',
            'Documented suppressions; CI fails only on new alerts',
          ],
          code: {
            lang: 'bash',
            caption: 'ZAP baseline run in a container; the config file holds documented rule overrides.',
            source:
              'docker run --rm -v "$(pwd)":/zap/wrk:rw -t ghcr.io/zaproxy/zaproxy:stable \\\n  zap-baseline.py -t https://staging.example.com -c zap-rules.conf -r zap-report.html',
          },
        },
      ],
      takeaway:
        'Run SAST and SCA on every PR and DAST on staging, but know that none of them understand your authorization model, so write those tests yourself.',
    },

    // ───────────────────────── 11. Mass assignment, components, misconfiguration ─────────────────────────
    {
      id: 'app-misconfig',
      title: 'Mass assignment, vulnerable components and misconfiguration',
      level: 'deep',
      setup: 'Final round with the security engineer. They want breadth across the rest of the OWASP Top 10 and your judgment on what to fix first.',
      steps: [
        {
          id: 'app-misconfig-1',
          kind: 'open',
          interviewer:
            'Pick three OWASP Top 10 categories other than injection and access control that you have seen cause real incidents, and explain how you would prevent each.',
          modelAnswer:
            "First, vulnerable and outdated components (the 2025 OWASP list folds this into a broader software-supply-chain-failures category, which also covers build and registry compromise). A single known library flaw can give remote code execution across many services, as with Log4Shell and Equifax. Prevention is knowing what I run: an up-to-date lockfile and SBOM, automated dependency PRs, an SCA gate in CI, and a defined time to patch for critical issues. I'd also remove unused dependencies, since each one is attack surface.\n\nSecond, security misconfiguration: debug mode in production, default credentials, public cloud storage buckets, verbose stack traces, permissive CORS, admin interfaces on the internet. Prevention is repeatable infrastructure as code with secure defaults, policy checks in CI, hardened baselines, and a scan that compares what's deployed to what's declared.\n\nThird, insecure deserialization and integrity failures: untrusted data turned into objects, or code and updates pulled without verification. Prevention is never deserializing untrusted native formats, using data-only formats such as JSON with schema validation, and verifying signatures or checksums on artifacts.\n\nWhat ties these together is that they are systemic, so I'd fix them with guardrails and automation rather than one-off reviews, and measure patch latency and drift.",
          keyPoints: [
            'Vulnerable components: SBOM, automated updates, SCA gate, patch SLAs',
            'Misconfiguration: IaC with secure defaults, policy checks, drift detection',
            'Deserialization and integrity: data-only formats, schema validation, signature verification',
            'Systemic guardrails over one-off review',
          ],
        },
        {
          id: 'app-misconfig-2',
          kind: 'code-bug',
          bridge: 'Good. Back to code: this one is a classic that survives code review because it looks tidy.',
          interviewer: 'Which line lets a normal user become an admin?',
          code: {
            lang: 'typescript',
            source:
              "app.patch('/users/me', requireAuth, async (req, res) => {\n  const user = await db.users.update(req.user.id, req.body)\n  res.json(user)\n})",
          },
          bugLines: [2],
          explanation:
            'This is mass assignment. The whole request body is written to the user record, so a client can include fields like role, tenantId or isAdmin. Pick an explicit allowlist of editable fields, or validate with a schema that strips unknown keys.',
          fixedSource:
            "app.patch('/users/me', requireAuth, async (req, res) => {\n  const { displayName, avatarUrl } = req.body\n  const user = await db.users.update(req.user.id, { displayName, avatarUrl })\n  res.json(user)\n})",
        },
        {
          id: 'app-misconfig-3',
          kind: 'mcq',
          bridge: 'Yes. Now a triage call.',
          interviewer:
            'Your SCA tool reports a critical CVE in a transitive dependency, but your code never calls the vulnerable function. The fix needs a major upgrade of a parent package. What is the best next step?',
          options: [
            {
              text: 'Ignore it permanently because it is not reachable',
              why: 'Reachability can change with a refactor, and analysis can be wrong. An unrecorded ignore becomes a hidden risk.',
            },
            {
              text: 'Block all releases until the major upgrade is finished',
              why: 'That treats every alert as equal. If the code path is not reachable and exposure is limited, an immediate release freeze is disproportionate.',
            },
            {
              text: 'Verify reachability and exposure, record a time-boxed exception with an owner and review date, and schedule the upgrade',
              why: 'Correct. It makes the risk decision explicit, keeps pressure on fixing it, and revisits if exploitability changes. A mitigation such as a version override or WAF rule can bridge the gap.',
            },
            {
              text: 'Delete the vulnerability entry from the scanner database',
              why: 'Hiding the finding does not change the risk and removes visibility for everyone else.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'app-misconfig-4',
          kind: 'open',
          bridge: 'That is the judgment I wanted. Last question: you inherit the codebase and have one quarter.',
          interviewer: 'The task API has had no security work so far. What do you do in the first quarter, in order, and how do you show it worked?',
          modelAnswer:
            "I'd start with measurement and the highest-impact classes. Week one: inventory the attack surface, which endpoints, which are public, what data they hold, and draw a quick data-flow diagram. Turn on the cheap automated gates in CI: SCA, secret scanning and fast SAST rules, set to block only new high-severity issues so the team isn't buried.\n\nNext, authorization, because broken access control is the most likely severe bug. I'd write the cross-tenant test suite across every route, fix failures, and centralize scoping with row-level security as a backstop. In parallel, fix authentication basics: Argon2id or bcrypt, cookie flags, login rate limiting and MFA for admins.\n\nThen the features that reach outward: SSRF-safe URL fetching, upload limits, and security headers including CSP in report-only. After that, a DAST baseline against staging and a threat model for the highest-risk feature.\n\nTo show it worked, I'd track the count of endpoints covered by authorization tests, mean time to patch critical dependencies, the number of findings from the external pen test before and after, and incidents. The tests stay in CI as regression guards, so the improvement doesn't decay.",
          keyPoints: [
            'Inventory first, then cheap CI gates that fail only on new high-severity issues',
            'Authorization tests and central scoping before everything else',
            'Authentication basics: hashing, cookies, rate limits, MFA',
            'Harden outbound fetching, uploads and headers',
            'Measure with coverage, patch latency, pen-test findings and keep regression tests',
          ],
          code: {
            lang: 'yaml',
            caption: 'Minimal CI security job; each step fails the build on its own.',
            source:
              'security:\n  runs-on: ubuntu-latest\n  steps:\n    - uses: actions/checkout@v4\n    - run: npm ci\n    - run: npm audit --audit-level=high\n    - run: npm test -- --testPathPattern=security',
          },
        },
      ],
      takeaway:
        'Allowlist writable fields, keep a patch and exception process for components, make secure configuration the default, and sequence security work by impact with tests that stay in CI.',
    },

    // ───────────────────────── 12. JWT validation ─────────────────────────
    {
      id: 'app-jwt',
      title: 'JWT validation pitfalls',
      level: 'core',
      setup: 'The API accepts bearer JWTs minted by your identity provider. The interviewer has reviewed enough of these verifiers to have a short list of things they check first.',
      steps: [
        {
          id: 'app-jwt-1',
          kind: 'open',
          interviewer:
            'You are reviewing a service that verifies JWTs from the identity provider. What exactly must the verifier check before it trusts any claim in the token?',
          modelAnswer:
            "Signature first, but with the algorithm and key chosen by me, never by the token. The header is attacker-controlled, so I pin the allowed algorithms, say RS256 or ES256, and I look up the key from my own JWKS by `kid`. I ignore `jku`, `jwk` and `x5u` headers entirely, since they let the token point at a key the attacker hosts. The historic failures are `alg: none` and key confusion, where an RSA public key gets used as an HMAC secret. Modern libraries mostly block both, but only if I don't hand them a permissive algorithm list.\n\nThen the claims, which the signature does not validate for me: `iss` must be my IdP, `aud` must be this service, otherwise a token minted for another app of the same IdP works here, and `exp` and `nbf` with a small clock skew. If the service makes decisions on roles or scopes, I read them from the verified claims, never from a decoded-but-unverified payload.\n\nThe other classic is verifying `aud` in one service and forgetting it in the next one. I'd put verification in one shared middleware and test it with a token signed by the wrong key, an expired one, one with the wrong audience, and an unsigned one. Each must return 401.",
          keyPoints: [
            'Pin algorithms and select the key from your own JWKS by kid; ignore jku/jwk/x5u',
            'Reject alg none and RSA-as-HMAC key confusion',
            'Validate iss, aud, exp and nbf, because the signature alone does not',
            'Authorize from verified claims only',
            'One shared verifier with negative tests: wrong key, expired, wrong aud, unsigned',
          ],
        },
        {
          id: 'app-jwt-2',
          kind: 'code-bug',
          bridge: 'That is the list. Here is a verifier that looks like it follows it, including the expiry check.',
          interviewer: 'Which line makes this authentication bypassable?',
          code: {
            lang: 'typescript',
            source:
              "import jwt from 'jsonwebtoken'\n\nexport function authenticate(token: string): Claims {\n  const claims = jwt.decode(token) as Claims\n  if (claims.exp * 1000 < Date.now()) throw new Error('expired')\n  return claims\n}",
          },
          bugLines: [4],
          explanation:
            "jwt.decode only base64-decodes the payload; it never checks the signature. Anyone can forge a token with any role and a far-future exp and this passes. The expiry check makes it look careful, which is why it survives review. Use jwt.verify with a pinned algorithms list, the issuer and the audience.",
          fixedSource:
            "import jwt from 'jsonwebtoken'\n\nexport function authenticate(token: string): Claims {\n  return jwt.verify(token, PUBLIC_KEY, { algorithms: ['RS256'], issuer: ISSUER, audience: 'task-api' }) as Claims\n}",
        },
        {
          id: 'app-jwt-3',
          kind: 'mcq',
          bridge: 'Right, decode is not verify. Now a token with a hostile header.',
          interviewer:
            "A token arrives whose header contains a jku URL pointing at attacker.example, with a valid signature under the key found there. What should your verifier do?",
          options: [
            {
              text: 'Fetch the JWKS from the jku URL and verify against it, since the signature is valid',
              why: 'The attacker signed it with their own key. A valid signature from a key you did not already trust proves nothing.',
            },
            {
              text: 'Ignore the jku header, resolve the key by kid from the issuer JWKS you configured, and reject the token when the signature fails',
              why: 'Correct. Key sources come from your configuration, never from the token being verified.',
            },
            {
              text: 'Accept it if the URL is HTTPS',
              why: 'TLS authenticates the attacker host, not the key. It does nothing to establish trust.',
            },
            {
              text: 'Accept it but log a warning for the security team',
              why: 'Logging does not stop the forged identity from being used. It must fail closed.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-jwt-4',
          kind: 'code-fill',
          bridge: 'Good. Complete the correct verification call.',
          interviewer: 'Fill in the two jsonwebtoken options that pin the signing algorithm and ensure the token was issued for this service.',
          lang: 'typescript',
          template:
            "const claims = jwt.verify(token, PUBLIC_KEY, {\n  ___: ['RS256'],\n  issuer: ISSUER,\n  ___: 'task-api',\n})",
          blanks: [['algorithms'], ['audience']],
          explanation:
            'algorithms restricts which signing algorithms are accepted so the token header cannot choose, and audience rejects tokens minted for a different service by the same issuer.',
        },
      ],
      takeaway:
        'The token is attacker input until verified. Pin the algorithm, take keys only from your own configuration, check iss and aud as well as exp, and never read claims from a decode.',
    },

    // ───────────────────────── 13. Race conditions ─────────────────────────
    {
      id: 'app-race',
      title: 'Race conditions and check-then-act bugs',
      level: 'deep',
      setup: 'A finance engineer tells you a promo code marked single-use was redeemed 40 times in one second. The interviewer wants your take as the security reviewer.',
      steps: [
        {
          id: 'app-race-1',
          kind: 'open',
          interviewer:
            'The single-use coupon was redeemed many times by firing parallel requests. Why did the code allow it, and how do you fix it properly rather than adding a lock in the app?',
          modelAnswer:
            "It's a time-of-check to time-of-use race. The handler reads the coupon, sees it is unused, applies the discount, then marks it used. With 40 concurrent requests all 40 read 'unused' before any of them writes. Same shape as double-spend on balances, duplicate refunds, and exceeding rate or quota limits. Unit tests never find it because they run requests one at a time.\n\nThe fix is to make the check and the claim one atomic operation in the database, which is the only place that actually serializes the writers. A conditional `UPDATE ... WHERE redeemed_at IS NULL RETURNING id`, then I only proceed if a row came back. Alternatives are `SELECT ... FOR UPDATE` inside a transaction, a unique constraint such as one redemption per coupon and order, or serializable isolation with retries. I avoid an in-process mutex because it breaks the moment there are two instances.\n\nFor anything that moves money I also require an idempotency key so client retries don't double-apply. To test it I fire a burst of concurrent requests in CI, with something like `asyncio.gather` or a tool such as Turbo Intruder in a manual review, and assert that exactly one succeeds.",
          keyPoints: [
            'Identifies check-then-act (TOCTOU) across concurrent requests',
            'Fix is atomic in the database: conditional update, row lock, unique constraint or serializable',
            'In-process locks fail with multiple instances',
            'Idempotency keys for money-moving operations',
            'Test with a concurrent burst and assert exactly one success',
          ],
          code: {
            lang: 'python',
            caption: 'Concurrency test: exactly one of twenty parallel redemptions may succeed.',
            source:
              "import asyncio\n\nasync def test_coupon_single_use(client):\n    results = await asyncio.gather(*[client.post('/coupons/SAVE10/redeem') for _ in range(20)])\n    assert sum(r.status_code == 200 for r in results) == 1",
          },
        },
        {
          id: 'app-race-2',
          kind: 'code-bug',
          bridge: 'Yes. Here is the same class on account balances. Find the line that loses money.',
          interviewer: 'Which line makes concurrent withdrawals overdraw the account?',
          code: {
            lang: 'typescript',
            source:
              "async function withdraw(id: string, amount: number): Promise<void> {\n  const { rows } = await pool.query('SELECT balance FROM accounts WHERE id = $1', [id])\n  if (rows[0].balance < amount) throw new Error('insufficient funds')\n  await pool.query('UPDATE accounts SET balance = $1 WHERE id = $2', [rows[0].balance - amount, id])\n}",
          },
          bugLines: [4],
          explanation:
            'The new balance is computed in the application from a stale read and written back as an absolute value, so two concurrent withdrawals both read 100, both pass the check, and both write 100 - amount. Do the arithmetic and the guard in one statement: UPDATE accounts SET balance = balance - $1 WHERE id = $2 AND balance >= $1, and treat rowCount 0 as insufficient funds.',
          fixedSource:
            "async function withdraw(id: string, amount: number): Promise<void> {\n  const res = await pool.query('UPDATE accounts SET balance = balance - $1 WHERE id = $2 AND balance >= $1', [amount, id])\n  if (res.rowCount === 0) throw new Error('insufficient funds')\n}",
        },
        {
          id: 'app-race-3',
          kind: 'code-fill',
          bridge: 'Good. Now the atomic claim for the coupon itself.',
          interviewer: 'Fill in the condition so only one concurrent request can claim the coupon.',
          lang: 'sql',
          template:
            'UPDATE coupons\nSET redeemed_at = now()\nWHERE code = $1 AND redeemed_at ___\nRETURNING id;',
          blanks: [['IS NULL']],
          explanation:
            'The WHERE clause is evaluated against the latest committed row under the row lock, so exactly one concurrent UPDATE matches and returns a row. The others return zero rows and must be rejected.',
        },
        {
          id: 'app-race-4',
          kind: 'mcq',
          bridge: 'Fine. Last, a design choice for payment webhooks and client retries.',
          interviewer:
            'A payment provider can deliver the same webhook two or three times, and your handler credits an account. What is the most robust way to make it safe?',
          options: [
            {
              text: 'Check in the handler whether the event id was already processed, then process it',
              why: 'That is the same check-then-act race when two deliveries arrive together.',
            },
            {
              text: 'Insert the event id into a table with a unique constraint in the same transaction as the credit, and treat a conflict as already handled',
              why: 'Correct. The database arbitrates the race, and the credit and the dedupe record commit or roll back together.',
            },
            {
              text: 'Delay processing by a random few seconds so duplicates are spread out',
              why: 'Jitter only shifts the race window, it does not remove it.',
            },
            {
              text: 'Rate-limit the webhook endpoint per source IP',
              why: 'Duplicates come from the same legitimate sender, and limiting does not make processing idempotent.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Concurrency bugs are security bugs when they break a limit. Make the check and the state change one atomic database operation, add idempotency keys, and test with a parallel burst.',
    },

    // ───────────────────────── 14. OAuth / OIDC login and open redirects ─────────────────────────
    {
      id: 'app-oauth',
      title: 'OAuth login flows and open redirects',
      level: 'core',
      setup: 'You are adding "Sign in with Google" to the web app, and the interviewer wants to see what you worry about beyond getting the happy path working.',
      steps: [
        {
          id: 'app-oauth-1',
          kind: 'open',
          interviewer:
            'You are implementing OpenID Connect login with the authorization code flow. What are the ways this goes wrong, and what do you put in place?',
          modelAnswer:
            "Four places I check. First, the `state` parameter: I generate a random value, bind it to the user's session cookie before redirecting, and reject the callback if it doesn't match. Without it, an attacker can feed a victim a callback URL carrying the attacker's code and log them into the attacker's account, which is login CSRF.\n\nSecond, PKCE. Even for a confidential web client it's cheap, and for SPAs and mobile it is required, because it binds the code to the client that started the flow so an intercepted code is useless.\n\nThird, the redirect URI. The IdP must do an exact string match against registered URIs, no wildcards and no pattern matching, since a loose match turns an open redirect on my domain into token theft. I register only what I use.\n\nFourth, validating the ID token like any JWT: issuer, audience equal to my client id, expiry, and the `nonce` I sent. And for account linking, I match on the stable `sub` plus issuer, and only trust an email if it is marked verified. Linking by email alone is how people get account takeover when one provider doesn't verify addresses. I avoid the implicit flow, which is deprecated in current OAuth security guidance.",
          keyPoints: [
            'state bound to the session defends against login CSRF',
            'PKCE binds the authorization code to the initiating client',
            'Exact-match registered redirect URIs, no wildcards',
            'Validate ID token iss, aud, exp and nonce',
            'Link accounts on issuer plus sub; trust email only if verified; avoid implicit flow',
          ],
        },
        {
          id: 'app-oauth-2',
          kind: 'oneword',
          bridge: 'Good. Terminology check on the code-interception defence.',
          interviewer:
            'Which four-letter acronym names the extension where the client sends a hashed secret with the authorization request and the plain secret when redeeming the code?',
          accepted: ['PKCE', 'proof key for code exchange'],
          explanation:
            'PKCE (Proof Key for Code Exchange, pronounced pixie) ties the code to the client that requested it, so a stolen code cannot be redeemed without the original verifier.',
        },
        {
          id: 'app-oauth-3',
          kind: 'mcq',
          bridge: 'Now the redirect that happens after login, which is where open redirects creep in.',
          interviewer:
            'After login the app redirects to a next query parameter. A pen tester reports an open redirect even though you only allow values starting with a slash. What is the likely hole?',
          options: [
            {
              text: 'Browsers refuse relative redirects, so the check cannot work at all',
              why: 'Relative redirects work fine. That is why the check was written.',
            },
            {
              text: 'A value like //evil.com starts with a slash but is a protocol-relative URL that the browser sends to another host',
              why: 'Correct. Also watch for /\\evil.com, since many browsers normalise the backslash. Parse against your own origin and compare, rather than testing prefixes.',
            },
            {
              text: 'Slashes are URL-encoded automatically, so the attacker bypasses the check',
              why: 'Encoding is not the issue. The raw string //evil.com passes a startsWith check and is interpreted as a host.',
            },
            {
              text: 'Open redirects only matter on HTTP, not HTTPS',
              why: 'Open redirects are exploited over HTTPS and are especially useful for phishing and for stealing OAuth codes.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-oauth-4',
          kind: 'code-bug',
          bridge: 'Show me you can spot it in code.',
          interviewer: 'Which line allows a redirect to an attacker-controlled site?',
          code: {
            lang: 'typescript',
            source:
              "app.get('/login/done', (req, res) => {\n  const next = String(req.query.next ?? '/')\n  res.redirect(next.startsWith('/') ? next : '/')\n})",
          },
          bugLines: [3],
          explanation:
            "A value of //evil.com or /\\evil.com satisfies startsWith('/') and is treated by the browser as another host. Resolve the value with new URL(next, APP_ORIGIN) and require the resulting origin to equal your own, or only accept a fixed allowlist of paths.",
          fixedSource:
            "app.get('/login/done', (req, res) => {\n  const target = new URL(String(req.query.next ?? '/'), APP_ORIGIN)\n  res.redirect(target.origin === APP_ORIGIN ? target.pathname + target.search : '/')\n})",
        },
      ],
      takeaway:
        'OAuth login needs state, PKCE, exact redirect URIs and full ID token validation. Parse redirect targets against your own origin instead of checking string prefixes.',
    },

    // ───────────────────────── 15. Incident response for an app vuln ─────────────────────────
    {
      id: 'app-incident',
      title: 'Responding to an exploited vulnerability',
      level: 'deep',
      setup: 'It is 3am. A bug bounty researcher emails that they can read other customers\' exports through an endpoint, and the logs suggest someone else found it first.',
      steps: [
        {
          id: 'app-incident-1',
          kind: 'open',
          interviewer:
            'You are on call and the report looks real. What do you do in the first hour, in order, and what decisions need other people?',
          modelAnswer:
            "First I confirm it myself in staging, or in production with my own two test accounts, so I know the exact endpoint and parameter. I don't start by fixing. I open an incident channel, name an incident lead, and start a timeline, because decisions made at 3am are the ones people question later.\n\nThen contain. The fastest low-risk move is usually to disable the endpoint or put a WAF or gateway rule in front of it, not to ship a hurried code change. I preserve evidence before anything rotates: snapshot the relevant access logs, and make sure retention doesn't delete them.\n\nThen scope. From the access logs I look for requests to that route where the authenticated tenant differs from the object's tenant, or where one account walks sequential IDs. That tells me who was affected and whether anyone besides the reporter used it. If personal data left, legal and the privacy lead get pulled in now, since notification clocks such as GDPR's 72 hours run from awareness, not from a root cause.\n\nOnly then the real fix, with a regression test, a second reviewer, and a search for the same pattern in sibling endpoints. Afterwards a blameless review, asking why no test caught it.",
          keyPoints: [
            'Confirm, then name an incident lead and keep a timeline',
            'Contain by disabling the route or gateway rule before shipping a rushed fix',
            'Preserve logs and evidence before rotating or changing things',
            'Scope from logs: cross-tenant access, ID walking; involve legal early for notification clocks',
            'Fix with a regression test, hunt sibling bugs, run a blameless review',
          ],
          code: {
            lang: 'bash',
            caption: 'Sketch: find accounts hitting many distinct export IDs, assuming JSON access logs with these field names.',
            source:
              "jq -r 'select(.path | startswith(\"/exports/\")) | [.user_id, .path] | @tsv' access.log \\\n  | sort -u | cut -f1 | sort | uniq -c | sort -rn | head -20",
          },
        },
        {
          id: 'app-incident-2',
          kind: 'mcq',
          bridge: 'Reasonable ordering. Now a judgment call under pressure.',
          interviewer:
            'Your teammate wants to restart all servers and rotate every secret immediately "to be safe" before anyone has looked at the logs. Your response?',
          options: [
            {
              text: 'Agree, speed matters more than anything else in an incident',
              why: 'Restarts can wipe in-memory state and rotated keys can break evidence trails and production. Speed on containment is good, destroying evidence is not.',
            },
            {
              text: 'Contain the exposed route first, preserve logs and snapshots, then rotate only the credentials the evidence suggests are at risk',
              why: 'Correct. For an authorization bug no secret was necessarily exposed, so blanket rotation adds risk and noise without reducing exposure.',
            },
            {
              text: 'Wait for the full root cause before doing anything',
              why: 'Data may be leaking now. Containment should not wait for a complete analysis.',
            },
            {
              text: 'Tell customers immediately before verifying the scope',
              why: 'Notification matters, but it should be coordinated with legal and based on a verified scope, otherwise you may send inaccurate statements.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'app-incident-3',
          kind: 'oneword',
          bridge: 'Good. Finally, the follow-up that stops it recurring.',
          interviewer:
            'After the fix, what kind of automated test do you add that fails if the exact exploit ever works again? Two words are fine, but name the kind.',
          accepted: ['regression test', 'regression', 'regression tests', 'security regression test'],
          explanation:
            'A regression test that replays the exploit, here a cross-tenant export request expecting 404, lives in CI so the bug cannot quietly return. Pair it with a search for the same pattern in similar endpoints.',
        },
      ],
      takeaway:
        'Confirm, contain, preserve evidence, scope from logs, involve legal early, then fix with a regression test and look for the same bug elsewhere.',
    },
  ],
}
