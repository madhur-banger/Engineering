import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'astrix-auth-sessions',
  number: 49,
  title: 'AstriX 1: Auth, sessions and Redis',
  tier: 'Projects',
  emoji: '🔐',
  blurb: 'JWT plus rotating refresh tokens, server-side sessions, one-time tokens, OAuth, and Redis-backed rate limiting.',
  chains: [
    {
      id: 'aas-walkthrough',
      title: 'Walk me through authentication end to end',
      level: 'warmup',
      setup: 'AstriX is your own Jira-style project manager. The interviewer opens with the broadest question about the auth layer and then pokes at the design choice that looks odd: JWTs that still hit Redis and Postgres on every request.',
      steps: [
        {
          id: 'aas-walkthrough-1',
          kind: 'open',
          interviewer: 'Walk me through how authentication works in AstriX, from login to the hundredth API call.',
          modelAnswer:
            "It's a hybrid of JWTs and a server-side session. On login I check the email and password against a bcrypt hash in Postgres, then create a session record in Redis: a hash at `session:<uuid>` with the user id, user agent, IP and the SHA-256 of the current refresh token, plus an entry in a per-user set so I can list or revoke sessions.\n\nThen I sign two HS256 JWTs that both carry `userId` and `sessionId`: a 15 minute access token and a 7 day refresh token, with two different secrets. The access token comes back in the JSON body and the SPA keeps it in memory only. The refresh token goes in an HttpOnly cookie.\n\nOn every API call the middleware verifies the access JWT, loads the user from Postgres and the session from Redis. When the access token expires the client calls `/auth/refresh`, and I rotate the refresh token with an atomic Lua script.\n\nIf pushed: the main reason for the Redis check is instant revocation. Deleting the session kills both tokens immediately.",
          keyPoints: [
            'Two JWTs with different secrets, both carrying userId and sessionId',
            'Access token in memory, refresh token in an HttpOnly cookie',
            'Redis session hash is the source of truth for whether a login is alive',
            'Middleware does HMAC verify + Postgres user read + Redis session read per request',
            'Refresh is single use via atomic compare-and-swap; revocation is a delete',
          ],
        },
        {
          id: 'aas-walkthrough-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the storage details you glossed over.',
          interviewer: 'Where does the browser keep each of the two tokens?',
          options: [
            { text: 'Both in localStorage so they survive a reload.', why: 'Any injected script can read localStorage, so XSS would steal long-lived credentials. AstriX avoids it on purpose.' },
            { text: 'Access token in memory (Zustand, no persistence); refresh token in an HttpOnly cookie.', why: 'Correct. The store has no persist middleware, and the refresh cookie cannot be read by page script.' },
            { text: 'Access token in a cookie; refresh token in memory.', why: 'Reversed. The high-exposure token rides in a header from memory; the rarely sent, long-lived one is the cookie.' },
            { text: 'Both in HttpOnly cookies, sent automatically.', why: 'The API uses a bearer header for normal calls, precisely so there is no ambient credential to forge cross-site.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-walkthrough-3',
          kind: 'oneword',
          bridge: 'And the server side of that: what kind of list is your session store?',
          interviewer: 'Because a request is denied unless a live session exists, is the Redis session store an allowlist or a denylist?',
          accepted: ['allowlist', 'allow list', 'whitelist', 'allow-list'],
          explanation: 'It is an allowlist: no session means deny. That fails closed when state is lost. A denylist allows unless the token was explicitly revoked, so a lost entry would bring a revoked token back to life.',
        },
        {
          id: 'aas-walkthrough-4',
          kind: 'open',
          bridge: 'Then here is the skeptical one.',
          interviewer: 'If you hit Redis and Postgres on every request anyway, why use JWTs at all? Why not a plain session cookie?',
          modelAnswer:
            "Honestly, the statelessness benefit is small here, and I'd say so. What the JWT still gives me is a cheap first filter: garbage and expired tokens are rejected by a pure CPU check before I touch any store. It also carries the `sessionId` so I can do a direct lookup, and it's a standard bearer format if I ever add non-browser clients.\n\nIf I only ever supported this SPA on a same-site domain, an opaque session id in a cookie plus a CSRF token would be simpler and I'd delete a lot of code: no rotation, no refresh queue, no same-second token issue.\n\nI kept the token pair because a bearer header means normal API calls have no ambient credential to forge, and because it let me build and test rotation with reuse detection.\n\nIf pushed: I'd move to asymmetric signing the day a second service needed to verify tokens on its own.",
          keyPoints: [
            'Admit most of the stateless benefit is gone: two store reads per request',
            'Remaining benefit: cheap rejection of bad tokens, direct sessionId lookup, bearer format',
            'Concede a plain same-site session cookie would be simpler',
            'Header auth means no ambient credential, so API calls are not CSRF-able',
            '[confirm: the guide says JWTs were inherited from the original Mongo app; say whichever reason is true for you]',
          ],
        },
      ],
      takeaway: 'Name the design as stateful JWTs: signed handles to a Redis session. Admit what that costs, and give the reasons you would still choose it.',
    },
    {
      id: 'aas-bcrypt',
      title: 'Why bcrypt at cost 10, and would you change it',
      level: 'warmup',
      setup: 'The interviewer has read utils/bcrypt.ts: bcryptjs, cost 10, nothing else. They want to see that you understand what the cost means and where the choice is weak.',
      steps: [
        {
          id: 'aas-bcrypt-1',
          kind: 'open',
          interviewer: 'Why bcrypt, why cost 10, and would you change either?',
          modelAnswer:
            "Passwords are hashed with `bcryptjs` at cost 10. bcrypt is a deliberately slow, salted hash. The cost is a power of two, so 10 means 1,024 rounds of the expensive key setup and each +1 doubles the work. The salt is random per password and stored inside the hash string, so identical passwords hash differently and rainbow tables don't work.\n\nI picked it because it's well understood and has no native build step. But cost 10 is exactly the floor OWASP gives for bcrypt, and OWASP prefers Argon2id first, because bcrypt uses very little memory and is cheaper to attack on GPUs.\n\nSo yes, I'd change it: Argon2id with a lazy rehash on login so I can raise cost over time. And I'd at least use the native binding, since pure JS bcrypt is slower and burns event loop time during a login spike.\n\nIf pushed: I measured about 127 ms for one compare of the pure-JS library on my laptop, one run.",
          keyPoints: [
            'Cost is exponential: 2^10 rounds, +1 doubles work; salt embedded in the hash string',
            'OWASP: Argon2id first (19 MiB, 2 iterations, 1 parallelism), bcrypt minimum work factor 10',
            'bcrypt is not memory-hard; pure JS bcryptjs is slower and competes with the event loop',
            'No rehash-on-login path and no pepper today: say so',
            '[confirm: whether you have measured hashing time on your own deploy target]',
          ],
        },
        {
          id: 'aas-bcrypt-2',
          kind: 'mcq',
          bridge: 'Fine. One property people forget about bcrypt.',
          interviewer: 'What does bcrypt do with a 100-byte password?',
          options: [
            { text: 'It hashes all 100 bytes.', why: 'Most implementations only use the first 72 bytes. OWASP states the 72-byte maximum.' },
            { text: 'It uses only the first 72 bytes, so two passwords sharing that prefix verify against the same hash.', why: 'Correct. This is why the schema should cap length or the design should change algorithm.' },
            { text: 'It throws an error at 72 bytes.', why: 'Most implementations truncate silently rather than error, which is what makes it dangerous.' },
            { text: 'It splits the password into two 50-byte blocks.', why: 'There is no such chunking; extra bytes are ignored.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-bcrypt-3',
          kind: 'code-fill',
          bridge: 'Show me the helper.',
          interviewer: 'Fill in the blanks in the password hashing helper.',
          lang: 'typescript',
          template: `import bcrypt from "bcryptjs";

export const hashValue = async (value: string, saltRounds: number = ___) =>
  await bcrypt.___(value, saltRounds);`,
          blanks: [['10'], ['hash']],
          explanation: 'Cost defaults to 10 and bcrypt.hash generates a fresh salt each call and embeds it in the output.',
        },
        {
          id: 'aas-bcrypt-4',
          kind: 'open',
          bridge: 'Say you do move off it.',
          interviewer: 'How would you migrate to Argon2id without forcing a password reset on every user?',
          modelAnswer:
            "Lazy migration on login. I keep verifying old `$2b$` hashes with bcrypt, and on every successful login I hash the plaintext I already have with Argon2id and overwrite the stored value. The prefix of the stored string tells me which algorithm to use, so I don't need a new column, and `compareValue` keeps its signature for callers.\n\nUsers who never log in stay on bcrypt, which is acceptable for a while. After a deadline I could force a reset for the stragglers.\n\nThe alternative is wrapping: store argon2 of the bcrypt hash for everyone in one migration. That upgrades the whole table immediately but permanently couples verification to bcrypt unless you also unwrap on login, so I'd only do it if there were a real breach concern.\n\nIf pushed: I'd write the failing test first, that a bcrypt hash verifies and is replaced by an Argon2id hash after login.",
          keyPoints: [
            'Detect the algorithm from the stored hash prefix',
            'Rehash the plaintext on successful login and overwrite',
            'Wrapping hashes upgrades everyone at once but couples to bcrypt',
            'Keep compareValue signature stable; test the upgrade path first',
          ],
        },
      ],
      takeaway: 'Cost 10 is the floor, not a choice to defend. Know the 72-byte limit, prefer Argon2id, and have a lazy rehash plan.',
    },
    {
      id: 'aas-enumeration',
      title: 'Stopping account enumeration on login, register and reset',
      level: 'core',
      setup: 'The interviewer asks how an attacker could learn which emails have accounts. This is where your dummy bcrypt hash comes in, and where you should volunteer the leaks you did not close.',
      steps: [
        {
          id: 'aas-enumeration-1',
          kind: 'open',
          interviewer: 'How do you stop someone from using your auth endpoints to discover which emails are registered?',
          modelAnswer:
            "I handle each endpoint separately. Login returns the same 401 and the same message for an unknown email and a wrong password. In the unknown-email branch I still run `bcrypt.compare` against a precomputed dummy hash at the same cost, so the response time doesn't reveal which branch ran. Forgot-password always returns the same 200 body. Revoking a session returns 404 whether it doesn't exist or belongs to someone else.\n\nWhere I still leak, and I'd say so first: registration returns a 400 'Email already exists', which is the usual usability trade-off, bounded by the auth rate limiter. And forgot-password latency differs, because the real path writes Redis and awaits an email API call while the unknown path returns immediately.\n\nIf pushed: a user whose password was wiped by the OAuth reclaim has a null hash, and that branch skips bcrypt, so it is faster too.",
          keyPoints: [
            'Identical status and message for unknown email and wrong password',
            'Dummy cost-10 hash equalises the unknown-email branch',
            'Name the leaks: register 400, forgot-password latency, null-hash branch',
            'Rate limiting is the backstop, not the defence',
            'Only the message equality is tested; timing parity is argued, not measured',
          ],
        },
        {
          id: 'aas-enumeration-2',
          kind: 'code-bug',
          bridge: 'Here is a version a teammate wrote. Something undoes your defence.',
          interviewer: 'Find the line that reintroduces the timing leak.',
          code: {
            lang: 'typescript',
            caption: 'A teammate rewrite of the login lookup.',
            source: `export const verifyUserService = async ({ email, password }) => {
  const account = await findAccountByProviderService("EMAIL", email);
  if (!account) throw new UnauthorizedException("Invalid email or password");
  const [user] = await db.select().from(users).where(eq(users.id, account.userId));
  const isMatch = user.passwordHash ? await compareValue(password, user.passwordHash) : false;
  if (!isMatch) throw new UnauthorizedException("Invalid email or password");
  return user;
};`,
          },
          bugLines: [3],
          explanation: 'Throwing immediately for an unknown account skips bcrypt, so the response is about 100 ms faster than the wrong-password path and reveals that the email does not exist. The original runs compareValue against a dummy hash first.',
          fixedSource: `  if (!account) {
    await compareValue(password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedException("Invalid email or password");
  }`,
        },
        {
          id: 'aas-enumeration-3',
          kind: 'mcq',
          bridge: 'Now a precise statement of what you really have.',
          interviewer: 'Which statement about the current defences is accurate?',
          options: [
            { text: 'Login, register and forgot-password are all uniform in message, status and timing.', why: 'Register leaks with a 400 and forgot-password has a latency difference, so this overclaims.' },
            { text: 'Login bodies are identical and the dummy hash equalises most of the timing; forgot-password bodies are identical but its latency can differ because the known-email path awaits an email send.', why: 'Correct, and it names the gap instead of hiding it.' },
            { text: 'Rate limiting alone makes enumeration impossible.', why: 'It only slows it; an attacker with many IPs can still enumerate slowly. Uniform responses and timing are the real defence.' },
            { text: 'Returning 403 for locked accounts is the standard way to avoid leaks.', why: 'Distinct status codes are themselves a leak. OWASP says status codes should not differ across outcomes.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-enumeration-4',
          kind: 'open',
          bridge: 'Take the forgot-password gap.',
          interviewer: 'How would you close the latency difference on forgot-password, and how would you test that it worked?',
          modelAnswer:
            "I'd respond first and do the work after: validate the input, return the same 200, and push the lookup, token write and email send onto a queue or at least a fire-and-forget task with its own error handling. Then both paths do roughly the same work before the response. OWASP's forgot-password guidance says the same: consistent message and consistent time, using asynchronous calls or the same logic path.\n\nFor the test, a single request proves nothing. I'd sample many requests per branch and compare the distributions, for example medians and a high percentile, with a tolerance well below the email API's latency.\n\nThe cost of queueing is a silent failure mode: the user is told a link was sent when it might not have been. So I'd add retries and an alert on failed sends.\n\nIf pushed: today I only have a message-equality test, not a timing test.",
          keyPoints: [
            'Respond first, then do lookup/token/email asynchronously',
            'Statistical test across many samples, not a single timing',
            'Async email trades timing parity for a silent-failure risk: add retries and alerts',
            'OWASP forgot-password sheet: consistent message and consistent time',
          ],
        },
      ],
      takeaway: 'Uniformity has three parts: body, status and time. Say which you tested, which you argued, and which you know leaks.',
    },
    {
      id: 'aas-jwt',
      title: 'Two secrets, pinned algorithm, and signing choices',
      level: 'core',
      setup: 'The interviewer reads utils/jwt.ts and starts on the cryptographic choices: HS256, two secrets, a shared audience, and what is missing from the claims.',
      steps: [
        {
          id: 'aas-jwt-1',
          kind: 'open',
          interviewer: 'Why two JWT secrets, why HS256, and what would you add to the claims?',
          modelAnswer:
            "Access and refresh tokens are HS256 JWTs signed with different secrets from the environment. That gives key separation: an access token can never pass as a refresh token, because verification with the other secret fails, even though both carry the same audience and payload shape. A unit test pins that. It also lets me rotate one independently.\n\nHS256 is a shared-secret HMAC, which is fine because one service both signs and verifies. If a second service needed to verify, I'd move to an asymmetric algorithm with a JWKS endpoint so verifiers can't forge tokens.\n\nI also pin `algorithms: ['HS256']` on verify, so `alg: none` or a different algorithm is rejected whatever the header says.\n\nWhat's missing: `iss`, `sub`, a `jti`, and a `kid` for key rotation. The audience is a fixed `['user']` for both token types, so it doesn't distinguish them; the separate secrets do.\n\nIf pushed: the code doesn't enforce a minimum secret length either.",
          keyPoints: [
            'Different secrets give key separation; audience does not separate the types',
            'HS256 is symmetric: verifiers can forge, so asymmetric for multi-service',
            'Algorithm allow-list on verify closes alg none and confusion (RFC 8725 3.1, 3.2)',
            'Missing: iss, sub, jti, kid, typ; and no secret-length check (OWASP wants at least 256 bits)',
          ],
        },
        {
          id: 'aas-jwt-2',
          kind: 'code-fill',
          bridge: 'Show me the verify call.',
          interviewer: 'Fill in the option that pins the signing algorithm on verify.',
          lang: 'typescript',
          template: `const payload = jwt.verify(token, secret, {
  audience: ["user"],
  ___: ["HS256"],
}) as T;`,
          blanks: [['algorithms']],
          explanation: 'The server states which algorithms it accepts. It never trusts the alg field of the token header, which is how none and RS/HS confusion attacks work.',
        },
        {
          id: 'aas-jwt-3',
          kind: 'mcq',
          bridge: 'What does that option actually close?',
          interviewer: 'Which attack does pinning the algorithm on verify prevent?',
          options: [
            { text: 'Cross-site scripting stealing the token.', why: 'Unrelated. Pinning concerns signature verification, not where the token is stored.' },
            { text: 'A forged token using alg none, or an HS256 token signed with an RSA public key as the secret.', why: 'Correct. RFC 8725 sections 3.1 and 3.2 say verifiers must reject unexpected algorithms.' },
            { text: 'Replay of a stolen but valid token.', why: 'A pinned algorithm does nothing against a genuine token; revocation and short life address that.' },
            { text: 'Brute-forcing the HMAC secret offline.', why: 'That is addressed by secret length and entropy, not by algorithm pinning.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-jwt-4',
          kind: 'open',
          bridge: 'Suppose the secret leaks.',
          interviewer: 'How would you rotate the signing secret without logging everyone out?',
          modelAnswer:
            "Today rotating means every token becomes invalid and everyone logs in again. That's acceptable but blunt, so for zero downtime I'd add a `kid` header and keep an ordered list of keys: sign with the newest, and on verify pick the key by `kid`. I'd keep the old key for one refresh-token lifetime, then drop it. I believe `jsonwebtoken` lets `verify` take a key-lookup function, but I'd check the README before relying on it.\n\nThe session record helps me here. Because refresh is also checked against a stored hash, the blast radius of a leaked secret is bounded: an attacker who can forge a token still needs a session id that exists, and a forged refresh token won't match the stored hash.\n\nBut a leaked access secret lets them forge access tokens for known session ids, so after a leak I'd rotate immediately and accept the forced re-login.\n\nIf pushed: I'd also add the secrets to the production boot guard with a minimum length.",
          keyPoints: [
            'kid header plus an ordered key list; overlap for one refresh lifetime',
            'Check library support for key-lookup in verify before promising it',
            'Stored refresh hash and session existence limit what a forged token can do',
            'After a real leak, rotate at once and accept the logout',
            'Add JWT secrets to the production config guard with a length check',
          ],
        },
      ],
      takeaway: 'Pinning, separate keys and short lives are the strengths. Missing jti, kid, typ and secret-length checks are the honest list.',
    },
    {
      id: 'aas-lifetimes',
      title: '15 minutes, 7 days, and the sliding session',
      level: 'warmup',
      setup: 'A short, fact-check style chain on token and session lifetimes, ending in a design change you would make.',
      steps: [
        {
          id: 'aas-lifetimes-1',
          kind: 'open',
          interviewer: 'Why a 15 minute access token and a 7 day refresh token, and how long does a login really last?',
          modelAnswer:
            "The access token travels on every request, so it has the most exposure and gets a short life: if it leaks, the useful window is at most 15 minutes, and revoking the session cuts it off sooner anyway because I check Redis per request. The refresh token goes to one endpoint inside an HttpOnly cookie, so it can live seven days without making people log in constantly.\n\nBut the nuance is that the lifetime is sliding. Every refresh issues a new seven-day refresh token and re-expires the Redis session for seven more days, so a device that refreshes at least weekly never has to log in again. There is no absolute cap, and I'd call that a gap, because OWASP's session guidance wants an absolute timeout as well as an idle one.\n\nIf pushed: why not 5 minutes? More refresh round trips and more chances of the multi-tab race, for little extra security given the per-request session check.",
          keyPoints: [
            'Short life for the high-exposure token, long life for the rarely sent one',
            'Sliding: each rotation extends Redis TTL by 7 days; no absolute maximum',
            'OWASP session guidance: enforce idle and absolute timeouts server-side',
            'Shorter access tokens add refresh load and race exposure',
          ],
        },
        {
          id: 'aas-lifetimes-2',
          kind: 'oneword',
          bridge: 'Name the thing.',
          interviewer: 'What do you call a lifetime that is extended on each use and has no fixed maximum?',
          accepted: ['sliding', 'sliding window', 'sliding expiration', 'sliding session', 'rolling'],
          explanation: 'A sliding (rolling) expiry. Without an absolute cap, a stolen session that is kept warm can live indefinitely.',
        },
        {
          id: 'aas-lifetimes-3',
          kind: 'mcq',
          bridge: 'A config question that catches people.',
          interviewer: 'An operator sets JWT_REFRESH_TOKEN_EXPIRES_IN=30d. What actually happens?',
          options: [
            { text: 'Sessions last 30 days everywhere.', why: 'Only the JWT exp changes. The Redis TTL constant is hard-coded.' },
            { text: 'The JWT claims 30 days but the Redis session still expires after 7 and the cookie maxAge is still 7 days, so effective life stays 7.', why: 'Correct. Three values must agree and only one is configurable.' },
            { text: 'The app refuses to boot.', why: 'The production guard does not check this value; the app boots happily and silently disagrees with itself.' },
            { text: 'Redis extends the TTL automatically to match the token.', why: 'Redis knows nothing about the JWT; the TTL comes from SESSION_TTL_SECONDS.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-lifetimes-4',
          kind: 'open',
          bridge: 'So fix it properly.',
          interviewer: 'How would you add an absolute session lifetime and stop the three values drifting?',
          modelAnswer:
            "First, one config value that feeds all three: the refresh JWT `expiresIn`, the Redis session TTL argument, and the cookie `maxAge`. A tiny module can derive them so they can't drift.\n\nSecond, the absolute cap. The session hash already stores `createdAt`, so I'd compare the current Redis time with `createdAt` plus the maximum, say 30 days, and return a fourth outcome, `expired`, from the Lua script. Doing it in the script keeps it atomic with the rotation, and `redis.call('TIME')` gives one clock for every app instance. The SPA then shows a clear 'session expired, sign in again' message.\n\nI'd write the failing test first: create a session with an old `createdAt`, refresh, and assert `expired`.\n\nIf pushed: today `createdAt` is only used for the device list.",
          keyPoints: [
            'Derive JWT exp, Redis TTL and cookie maxAge from one config value',
            'Enforce now - createdAt <= MAX inside the Lua script using redis TIME',
            'Return a distinct expired outcome and handle it in the SPA',
            'Failing test first; createdAt is currently display-only',
          ],
        },
      ],
      takeaway: 'Lifetimes are three numbers that must agree. Sliding without a cap is a known gap with a small, atomic fix.',
    },
    {
      id: 'aas-rotation',
      title: 'Refresh rotation and theft detection',
      level: 'core',
      setup: 'This is the centrepiece question of the project. The interviewer wants the mechanism, the reason for atomicity, and the honest edge cases.',
      steps: [
        {
          id: 'aas-rotation-1',
          kind: 'open',
          interviewer: 'Explain your refresh token rotation and how you detect theft.',
          modelAnswer:
            "Refresh tokens are single use. When a session is created I store the SHA-256 of its refresh JWT in the session hash. On `/auth/refresh` I verify the JWT's signature and expiry, check the session exists, sign a new access token and a new refresh token, and then call a Lua script in Redis. The script returns `invalid` if the session is gone, `reused` if the stored hash isn't the hash of the token presented, and otherwise it writes the new hash, resets the seven-day TTL and returns `rotated`.\n\nIf the outcome is `reused`, I delete the whole session. The reasoning is that a validly signed token that isn't the current one means two parties held it, and I can't tell who is honest. That matches RFC 9700: revoke the active token and force re-authentication.\n\nIf pushed: I have an integration test that fires two concurrent calls with the same hash and asserts exactly one `rotated` and one `reused`.",
          keyPoints: [
            'Store only the SHA-256 of the current refresh token in the session hash',
            'Lua script returns rotated, reused or invalid',
            'Reuse kills the whole session: cannot distinguish thief from victim (RFC 9700 4.14.2)',
            'Concurrent-call integration test pins exactly one winner',
          ],
        },
        {
          id: 'aas-rotation-2',
          kind: 'code-fill',
          bridge: 'Write the core of the script.',
          interviewer: 'Fill in the missing pieces of the compare-and-rotate script.',
          lang: 'typescript',
          template: `const COMPARE_AND_ROTATE = \`
if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[___] then return 'reused' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('___', KEYS[1], ARGV[3])
return 'rotated'
\`;`,
          blanks: [['1'], ['EXPIRE', 'expire']],
          explanation: 'ARGV[1] is the hash of the token presented, ARGV[2] the successor hash, ARGV[3] the TTL. HSET does not reset the key TTL, so rotation must re-EXPIRE explicitly.',
        },
        {
          id: 'aas-rotation-3',
          kind: 'mcq',
          bridge: 'Why a script at all.',
          interviewer: 'Why is this a Lua script and not an HGET followed by an HSET from Node?',
          options: [
            { text: 'Lua is faster than two commands.', why: 'Speed is a side benefit. The reason is correctness under concurrency.' },
            { text: 'Two concurrent requests with the same token could both read a matching hash and both write, issuing two valid successors and defeating single use.', why: 'Correct. Redis runs a script without interleaving other work, so check and swap are one step.' },
            { text: 'Redis does not allow HSET from clients.', why: 'It does; the problem is the race between the read and the write.' },
            { text: 'Lua encrypts the token hash.', why: 'Scripts do not encrypt anything.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-rotation-4',
          kind: 'open',
          bridge: 'What are your alternatives.',
          interviewer: 'What other ways could you make that check-and-set atomic, and is your script safe on Redis Cluster?',
          modelAnswer:
            "Three options. WATCH on the key with MULTI/EXEC is optimistic: read, compute, and the transaction aborts if the key changed, then you retry. It costs more round trips. A distributed lock with `SET NX PX` works but is heavier and needs correct release. And newer Redis, from version 8.4 according to the docs I read, has a conditional SET with `IFEQ` for string keys, but my data is a field in a hash, so the script is still the right tool, and on older servers it's the only single-step option.\n\nOn Cluster, the script is safe because it touches exactly one key and declares it in `KEYS`, so it routes to one slot. Scripts that touch several keys on different slots fail. That's also why extending the per-user index TTL in the same script would need a hash tag or a separate command.\n\nIf pushed: I send the script text with `EVAL` every time. A cached `EVALSHA` is a micro-optimisation, and the script cache is volatile anyway.",
          keyPoints: [
            'WATCH/MULTI/EXEC is optimistic with retries; locks are heavier',
            'Redis 8.4 adds conditional SET for strings, not applicable to a hash field',
            'One declared key makes the script Cluster-safe',
            'A two-key script would need hash tags',
            'The script cache is volatile; EVAL sidesteps NOSCRIPT at small cost',
          ],
        },
      ],
      takeaway: 'Rotation without atomicity is theatre. Explain the race, the script, and why one declared key keeps it Cluster-safe.',
    },
    {
      id: 'aas-grace',
      title: 'Two tabs refreshing at once',
      level: 'deep',
      setup: 'The interviewer probes the weak side of strict reuse detection: honest concurrency looks exactly like theft.',
      steps: [
        {
          id: 'aas-grace-1',
          kind: 'open',
          interviewer: 'A legitimate user has two tabs open and both refresh at the same instant. What happens?',
          modelAnswer:
            "That's the weakness of strict reuse detection with no grace period. Both tabs carry the same cookie. One wins the compare-and-swap and rotates. The other presents a token that's now spent, I classify it as reuse and delete the session, so both tabs get logged out.\n\nWithin one tab I mitigate it: the axios interceptor has an `isRefreshing` flag and a queue, so a burst of parallel 401s causes one refresh and the rest replay with the new token. But I can't coordinate across tabs. A refresh whose response was lost on the network and then retried has the same effect.\n\nThe standard fix is a short grace window, around 10 to 30 seconds: remember the previous hash and, if it's presented again inside the window, treat it as an idempotent retry instead of theft.\n\nIf pushed: it is a trade between false logouts and how late I detect real theft.",
          keyPoints: [
            'Honest concurrency is indistinguishable from replay under strict detection',
            'Per-tab serialisation exists (isRefreshing + queue); cross-tab does not',
            'Lost-response retries have the same effect',
            'Grace window of roughly 10-30 s trades detection latency for fewer false logouts',
          ],
        },
        {
          id: 'aas-grace-2',
          kind: 'mcq',
          bridge: 'You said there is a trade-off. State it exactly.',
          interviewer: 'What does adding a 10 second grace window cost you?',
          options: [
            { text: 'Nothing; it is strictly better.', why: "It weakens detection: a thief refreshing inside the victim's grace window goes unnoticed for that window." },
            { text: "Theft that happens inside the window goes undetected for that long; the victim's next refresh after the window still trips detection.", why: 'Correct. You exchange a little detection latency for far fewer false positives.' },
            { text: 'Access tokens must be shortened to 10 seconds.', why: 'The grace window concerns the refresh token and does not change the access token lifetime.' },
            { text: 'It requires a second Redis instance.', why: 'It needs two extra hash fields, not another server.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-grace-3',
          kind: 'oneword',
          bridge: 'One implementation detail.',
          interviewer: 'Which Redis command, called inside the Lua script, gives every app instance the same clock for the grace comparison?',
          accepted: ['time', 'redis.call time', 'redis time'],
          explanation: 'TIME returns the server clock, so the comparison is not affected by skew between app instances. Redis replicates scripts by their effects, so calling TIME before a write is allowed on current versions.',
        },
        {
          id: 'aas-grace-4',
          kind: 'open',
          bridge: 'Sketch it.',
          interviewer: 'Sketch how you would add the grace window to the script.',
          modelAnswer:
            "I'd store two extra fields in the session hash: `prevRefreshTokenHash` and `prevRotatedAt`. In the script: if the presented hash equals the current hash, rotate as today, but first copy the current hash into `prev` with the Redis time. Else if it equals `prev` and now minus `prevRotatedAt` is under the grace period, return a fourth outcome, say `grace`, without rotating again. Anything else is `reused`.\n\nThe app then has a decision for `grace`: the simplest is to answer with a fresh access token but not set a new cookie, because the first tab's response already carries the rotated cookie. I'd emit a counter for `grace` separately from real `reused`, so a spike tells me about a client bug rather than theft.\n\nI'd write the tests first: concurrent same-token calls inside the window both succeed, and a call after the window is reuse.\n\nIf pushed: this adds code to a hot, security-critical script, so I'd get a second review before shipping.",
          keyPoints: [
            'Extra hash fields: prev hash and rotation time; use redis TIME',
            'Fourth outcome for in-window replay; decide what the caller returns',
            'Separate metric for grace versus real reuse',
            'Tests: concurrent replays inside the window succeed, after the window is reuse',
          ],
          code: {
            lang: 'typescript',
            caption: 'A sketch of the extended script. Schematic, not in the repo: it is the design I would build, not something that exists.',
            source: `const COMPARE_AND_ROTATE_WITH_GRACE = \`
local now = redis.call('TIME')[1]
local current = redis.call('HGET', KEYS[1], 'refreshTokenHash')
if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if current == ARGV[1] then
  redis.call('HSET', KEYS[1], 'prevRefreshTokenHash', current, 'prevRotatedAt', now, 'refreshTokenHash', ARGV[2])
  redis.call('EXPIRE', KEYS[1], ARGV[3])
  return 'rotated'
end
local prev = redis.call('HGET', KEYS[1], 'prevRefreshTokenHash')
local prevAt = tonumber(redis.call('HGET', KEYS[1], 'prevRotatedAt') or '0')
if prev == ARGV[1] and (tonumber(now) - prevAt) < tonumber(ARGV[4]) then return 'grace' end
return 'reused'
\`;`,
          },
        },
      ],
      takeaway: 'Strict reuse detection punishes honest races. A grace window is the known fix, and the trade-off is detection latency.',
    },
    {
      id: 'aas-debug-jti',
      title: 'Debug: the test that only passes with a 1.1 second sleep',
      level: 'deep',
      setup: 'In your reuse-detection integration test there is a comment explaining a sleep of 1100 ms. The interviewer found it in the repo and wants the root cause, not the workaround.',
      steps: [
        {
          id: 'aas-debug-jti-1',
          kind: 'open',
          interviewer: 'Your reuse-detection test sleeps 1.1 seconds before refreshing. Why, and what does it say about the production code?',
          modelAnswer:
            "The test sleeps because without it the rotated token can be byte-identical to the original. A JWT's `iat` has one-second resolution, HS256 is deterministic, and my claims are only `userId`, `sessionId`, `aud`, `iat` and `exp`. If I refresh in the same wall-clock second as the token was issued, the new token has the same payload, same `iat`, same `exp`, same secret, so the same bytes. Then the stored hash doesn't change, the rotation is a no-op, and the old token stays valid.\n\nSo the sleep is hiding a real gap in the single-use guarantee. In practice the SPA doesn't refresh within a second of login, so it's low risk, but it's a hole in principle. I reproduced it: two same-payload tokens signed in the same second with the repo's jsonwebtoken came out identical, and adding a `jwtid` made them differ.\n\nIf pushed: the fix is one line, a random `jti` on refresh tokens.",
          keyPoints: [
            'iat has 1 s resolution; HMAC is deterministic; no jti or nonce in the claims',
            'Same-second refresh gives newHash equal to oldHash: a no-op rotation',
            'The sleep masks a real gap in single use',
            'Fix: jwtid: randomUUID() on refresh tokens; test that two quick refreshes differ',
          ],
        },
        {
          id: 'aas-debug-jti-2',
          kind: 'code-bug',
          bridge: 'A teammate tried to fix it.',
          interviewer: 'This patch does not fully fix it. Which line is wrong?',
          code: {
            lang: 'typescript',
            caption: 'A teammate fix: give every refresh token a jti.',
            source: `export const signRefreshToken = (userId: string, sessionId: string) =>
  jwt.sign({ userId, sessionId }, REFRESH_SECRET, {
    algorithm: "HS256",
    expiresIn: "7d",
    jwtid: sessionId,
  });`,
          },
          bugLines: [5],
          explanation: 'The jti is the sessionId, which is identical for every token in the session, so two refreshes in the same second are still byte-identical. It must be unique per token, for example randomUUID().',
          fixedSource: `    jwtid: randomUUID(),`,
        },
        {
          id: 'aas-debug-jti-3',
          kind: 'oneword',
          bridge: 'Name the claim.',
          interviewer: 'Which registered JWT claim is meant to give each token a unique identifier?',
          accepted: ['jti', 'jwt id', 'jwtid', 'jwt id claim'],
          explanation: 'jti (JWT ID) is the unique identifier claim. With jsonwebtoken you set it through the jwtid sign option.',
        },
        {
          id: 'aas-debug-jti-4',
          kind: 'open',
          bridge: 'Prove the fix.',
          interviewer: 'How would you prove the fix works, and what would the test look like before you changed the code?',
          modelAnswer:
            "Failing test first. I create a session, then refresh twice in a row with no sleep and assert that the two rotated tokens differ and that the original token is rejected on its second use. Before the fix, the first refresh returns a byte-identical token inside the same second, the stored hash doesn't change, and the old token still works, so the test fails for the right reason. Then I add the `jti` and watch it go green.\n\nI'd also remove the 1100 ms sleep from the existing reuse test, because that sleep is what hid the problem. If the test passes without it, the fix is real and the suite is faster.\n\nOne note on stored hashes: I hash the whole token string, so single use depends on exact-string equality. OWASP's JWT sheet warns about keying a denylist on the raw token or its hash because of malleability. For my allowlist the failure mode is safe, since a different string is treated as reuse, but it's worth knowing.\n\nIf pushed: I'd run it a few hundred times to check it isn't flaky.",
          keyPoints: [
            'Write the failing test without the sleep: two quick refreshes must differ',
            'Assert the original token is rejected after the first refresh',
            'Remove the 1100 ms sleep once the fix lands',
            'Exact-string hashing: a malleated token is treated as reuse (safe direction)',
          ],
        },
      ],
      takeaway: 'A sleep in a test is a smell. Here it was hiding a deterministic-signature collision with a one-line fix.',
    },
    {
      id: 'aas-debug-index',
      title: 'Debug: password reset did not log the attacker out',
      level: 'deep',
      setup: 'A user resets their password after a suspected compromise. The attacker keeps using the account for days afterwards. You have the code of the session store and no stack trace.',
      steps: [
        {
          id: 'aas-debug-index-1',
          kind: 'open',
          interviewer: "After a password reset, an attacker's session still works. Redis is healthy and the reset code ran. Find it.",
          modelAnswer:
            "Reset calls `invalidateAllSessionsForUser`, which lists the user's sessions from the `user:<id>:sessions` set and deletes each one. So it can only kill what the set knows about. My suspect is the set's TTL: `createSession` sets seven days on both the session hash and the set, but the Lua rotation only re-expires the session hash. If the attacker keeps refreshing, the session lives on, but seven days after the original login the set expires and the index is empty. `SMEMBERS` returns nothing, the revoke-all is a no-op, and the device list shows nothing either.\n\nTo confirm: `TTL` on the set against `TTL` on the session key, and `SMEMBERS` for the user. If the session key outlives a missing set, that's the bug.\n\nIf pushed: it isn't remotely exploitable by itself. It weakens remediation, which is exactly when you need it.",
          keyPoints: [
            'Revoke-all depends on the per-user index being complete',
            'Rotation re-expires the session but not the index',
            'Confirm with TTL on both keys and SMEMBERS',
            'Impact: remediation fails after a compromise',
          ],
        },
        {
          id: 'aas-debug-index-2',
          kind: 'code-bug',
          bridge: 'You patch it. Review my patch.',
          interviewer: 'A teammate adds an index TTL refresh after rotation. There is still a bug. Which line?',
          code: {
            lang: 'typescript',
            caption: 'Teammate patch after rotating the session hash.',
            source: `const extendAfterRotation = async (sessionId: string, userId: string) => {
  await redis.expire("session:" + sessionId, SESSION_TTL_SECONDS);
  // keep the per-user index alive as long as its newest session
  await redis.expire(userSessionsKey(sessionId), SESSION_TTL_SECONDS);
};`,
          },
          bugLines: [4],
          explanation: 'userSessionsKey takes a user id but is passed the session id, so it extends a key that does not exist (EXPIRE on a missing key returns 0, silently) and the real index still expires.',
          fixedSource: `  await redis.expire(userSessionsKey(userId), SESSION_TTL_SECONDS);`,
        },
        {
          id: 'aas-debug-index-3',
          kind: 'mcq',
          bridge: 'Could I do it inside the Lua script instead?',
          interviewer: 'Why is putting both EXPIREs in the one rotation script not a free fix?',
          options: [
            { text: 'Lua cannot call EXPIRE twice.', why: 'It can; the script already calls EXPIRE once.' },
            { text: 'On Redis Cluster, session:<id> and user:<uid>:sessions hash to different slots, so a two-key script fails unless the keys share a hash tag.', why: 'Correct. Either use hash tags or issue a separate EXPIRE and accept the loss of atomicity.' },
            { text: 'Scripts cannot touch sets.', why: 'Scripts can use any command; the limitation is slot routing on Cluster.' },
            { text: 'EXPIRE on a set is not allowed.', why: 'Any key type can have a TTL.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-debug-index-4',
          kind: 'open',
          bridge: 'Beyond the patch.',
          interviewer: 'What would you do so revocation does not depend on a hand-maintained index at all?',
          modelAnswer:
            "I'd make Postgres the second line of revocation. Add a `sessionsValidAfter` timestamp on the user row. Reset-password, OAuth reclaim and logout-all bump it in the same transaction as the credential change. The auth middleware already loads the user on every request, so it compares the session's `createdAt` against that timestamp and rejects older sessions. Then revoke-all is one Postgres update that is atomic with the password change, and it can't miss a session.\n\nThat also fixes the crash-window problem where the password changed but the Redis revoke never ran, because the revocation is committed with the password.\n\nCost: a session created before the bump is rejected even if it should survive, so change-password, which spares the current session, needs a small exception. An absolute session lifetime of at most the index lifetime is the cheaper partial fix.\n\nIf pushed: the other option is an outbox row with a retrying worker.",
          keyPoints: [
            'sessionsValidAfter on users, bumped in the same transaction as the credential change',
            'Middleware compares session createdAt with it; no index needed for revoke-all',
            'Closes the Postgres-then-Redis crash window',
            'Change-password needs an exception for the current session; outbox is an alternative',
          ],
        },
      ],
      takeaway: 'Hand-maintained indexes drift. Test that the index outlives its sessions, or move revocation into the database.',
    },
    {
      id: 'aas-debug-refresh',
      title: 'Debug: a two minute Redis blip logged everyone out',
      level: 'deep',
      setup: 'Redis was unreachable for about two minutes. Afterwards, support says users were sent to the sign-in page, even though their Redis sessions were never deleted. Your health checks show the blip clearly.',
      steps: [
        {
          id: 'aas-debug-refresh-1',
          kind: 'open',
          interviewer: 'Sessions were intact after the outage, yet users got logged out. Where would you look first?',
          modelAnswer:
            "The refresh controller. It wraps the whole refresh call in a try/catch, and the catch clears the refresh cookie and returns 401 with the error message, whatever the error was. During the outage `getSession` or the Lua call rejects with a connection error, not an auth failure, but the controller treats it as one. The browser's cookie is cleared, the SPA's interceptor sees 401 on `/auth/refresh`, clears auth and redirects to sign-in. By the time Redis is back the cookie is gone, so the user has to log in even though their server session is fine.\n\nIt also leaks internal error text, such as a max-retries message, in the 401 body.\n\nThe fix is to translate only `UnauthorizedException` into 401 plus cookie clear, and let anything else propagate as 503 without touching the cookie.\n\nIf pushed: the global limiter is also fail-closed, so everything else returned 500 during the blip.",
          keyPoints: [
            'The catch-all in refreshTokenController clears the cookie on any error',
            'A transient dependency failure was reported as an invalid token',
            'Interceptor then clears auth and redirects; cookie is gone',
            'Raw error messages leak in the 401 body',
            'Fix: only UnauthorizedException clears; infrastructure errors become 503',
          ],
        },
        {
          id: 'aas-debug-refresh-2',
          kind: 'code-bug',
          bridge: 'Here is the handler.',
          interviewer: 'Point at the lines that cause the logout during an outage.',
          code: {
            lang: 'typescript',
            caption: 'The refresh controller catch block.',
            source: `try {
  const tokens = await refreshAccessTokenService(refreshToken);
  setRefreshTokenCookie(res, tokens.refreshToken);
  return res.status(200).json({ access_token: tokens.accessToken });
} catch (error) {
  clearRefreshTokenCookie(res);
  return res.status(401).json({ message: error instanceof Error ? error.message : "Invalid refresh token" });
}`,
          },
          bugLines: [6, 7],
          explanation: 'Line 6 clears the cookie for every error, including infrastructure errors, and line 7 reports them all as 401 with the raw message. Only genuine auth failures should clear the cookie; others should return 503 and leave it.',
          fixedSource: `} catch (error) {
  if (error instanceof UnauthorizedException) {
    clearRefreshTokenCookie(res);
    return res.status(401).json({ message: error.message });
  }
  return res.status(503).json({ message: "Service temporarily unavailable" });
}`,
        },
        {
          id: 'aas-debug-refresh-3',
          kind: 'mcq',
          bridge: 'Pick the response.',
          interviewer: 'What should the refresh endpoint return when Redis cannot be reached?',
          options: [
            { text: '401 and clear the cookie, so the client starts fresh.', why: 'That is the bug: the credentials are fine, the server is not.' },
            { text: '503 with Retry-After and leave the cookie alone.', why: 'Correct. The client can retry later and the login survives the outage.' },
            { text: '200 with an access token issued without checking the session.', why: 'That would fail open on revocation and hand out tokens for possibly revoked sessions.' },
            { text: '404 because the session cannot be found.', why: 'The session was not looked up; the dependency failed. 404 would be misleading.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-debug-refresh-4',
          kind: 'open',
          bridge: 'Beyond the refresh endpoint.',
          interviewer: 'What would you change so Redis being down is not a total outage, and what would you give up?',
          modelAnswer:
            "Three layers. First, fix error mapping so outages return 503 and don't touch cookies. Second, set `passOnStoreError: true` on the global rate limiter, so a limiter outage doesn't take the whole API down, while the login limiter stays fail-closed. Third, for sessions, a small in-process cache of recently validated sessions, say 30 seconds, used only when Redis is unreachable, behind a circuit breaker so we fail fast.\n\nWhat I'd give up is revocation immediacy: during an outage a revoked session might work for up to the cache lifetime. That's the central trade-off of session-backed auth, availability against instant revocation, and I'd accept a short lag only in the degraded mode.\n\nLonger term, Redis with replication and failover, and a separate instance for rate limits so an attack on login doesn't slow session reads. Failover is async, so a just-rotated hash can be lost and look like reuse.\n\nIf pushed: I'd alarm on Redis connection errors and on `/health` failures at the load balancer.",
          keyPoints: [
            '503 not 401 for dependency failures; leave the cookie',
            'passOnStoreError: true for the global limiter only',
            'Short in-process session cache plus circuit breaker, outage-only',
            'Trade availability for a bounded revocation lag',
            'Replication and a separate limiter Redis; async failover can lose a rotation',
          ],
        },
      ],
      takeaway: 'Do not turn infrastructure errors into auth errors. Map them separately and decide deliberately what degrades.',
    },
    {
      id: 'aas-debug-login',
      title: 'Debug: login returns 400 instead of 401',
      level: 'core',
      setup: 'A user signed up years ago when the password rules were looser. After a policy change nobody can reproduce their login problem, but they see a validation error instead of invalid credentials.',
      steps: [
        {
          id: 'aas-debug-login-1',
          kind: 'open',
          interviewer: 'A long-time user gets a 400 validation error when logging in with the right password. What do you suspect?',
          modelAnswer:
            "My login schema reuses the register password schema. That means the complexity rules run on login, before bcrypt, and a password that doesn't satisfy today's rules gets a 400 validation error instead of reaching the comparison. Today it's harmless, because every stored password passed the same schema at registration, but if the policy is ever tightened, old users can never log in, and the 400 versus 401 difference also leaks the policy to an attacker.\n\nThe rule is: validate complexity when a password is set, and only check presence when it's submitted for verification.\n\nSo I'd split the schemas: register, reset and change use the full rules; login uses a non-empty string with a sane upper bound.\n\nIf pushed: OWASP actually discourages composition rules altogether and wants a maximum of at least 64 characters, so I'd revisit the register rules too.",
          keyPoints: [
            'loginSchema reuses passwordSchema, so policy runs before bcrypt',
            'Tightening policy later locks out existing users',
            '400 versus 401 leaks the policy',
            'Complexity on set; presence only on login',
          ],
        },
        {
          id: 'aas-debug-login-2',
          kind: 'code-bug',
          bridge: 'Here are the schemas.',
          interviewer: 'Which line is the defect?',
          code: {
            lang: 'typescript',
            caption: 'backend/src/validation/auth.validation.ts (shortened).',
            source: `const passwordSchema = z.string().min(8).regex(/[A-Z]/).regex(/[0-9]/);
export const registerSchema = z.object({ name: nameSchema, email: emailSchema, password: passwordSchema });
export const loginSchema = z.object({ email: emailSchema, password: passwordSchema });`,
          },
          bugLines: [3],
          explanation: 'The login schema applies the creation policy to a credential check. It should require only a non-empty string (with a length bound), so verification always reaches bcrypt and failures are a uniform 401.',
          fixedSource: `export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });`,
        },
        {
          id: 'aas-debug-login-3',
          kind: 'mcq',
          bridge: 'Current guidance question.',
          interviewer: "What does OWASP's Authentication Cheat Sheet recommend about password rules?",
          options: [
            { text: 'Require upper, lower, digit and symbol, and rotate every 90 days.', why: 'OWASP discourages composition rules and calendar rotation; it rotates only after suspected compromise.' },
            { text: 'Allow long passwords (a maximum of at least 64), avoid composition rules, and screen against breached and common passwords.', why: 'Correct. It also gives a minimum of 15 characters without MFA and 8 with it.' },
            { text: 'Cap passwords at 16 characters to keep hashing fast.', why: 'Short caps hurt passphrases. OWASP wants at least 64.' },
            { text: 'Truncate to 72 bytes silently for bcrypt.', why: 'Silent truncation is called out as something to avoid; reject, or use a design that does not truncate.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-debug-login-4',
          kind: 'open',
          bridge: 'So what is the full list.',
          interviewer: 'Beyond the login schema, what would you change in password handling?',
          modelAnswer:
            "A short list in order of value. Login accepts any non-empty string. Registration, reset and change use length-based rules instead of composition, with a maximum of 72 bytes while I'm on bcrypt, rejected explicitly rather than truncated, and a breached-password check using a k-anonymity range API. Hash before opening the registration transaction, because right now bcrypt runs inside it and holds a pooled database connection for around a hundred milliseconds. Move to Argon2id with lazy rehash. And in the authenticate middleware select only `id` and `isActive`, because `select()` currently pulls the password hash into memory on every request.\n\nI'd do these as separate small changes, each with a failing test, since they touch auth.\n\nIf pushed: the duplicate-email race at registration is separate. I'd catch the unique-violation error and map it to a clean 400.",
          keyPoints: [
            'Length-based policy, 72-byte cap rejected explicitly, breached-password screening',
            'Hash before the transaction to avoid holding a connection',
            'Argon2id with lazy rehash',
            'Select only the columns the middleware needs',
            'Map the unique-violation to a 400 at registration',
          ],
        },
      ],
      takeaway: 'Validate policy where passwords are set, not where they are checked. And know current guidance has moved away from composition rules.',
    },
    {
      id: 'aas-debug-logout',
      title: 'Debug: a user says they were logged out unexpectedly',
      level: 'core',
      setup: 'Support forwards a vague complaint with a request id. You have structured logs and the distinct 401 messages your code returns.',
      steps: [
        {
          id: 'aas-debug-logout-1',
          kind: 'open',
          interviewer: 'A user says they were logged out for no reason. How do you work out why?',
          modelAnswer:
            "I'd start from the evidence: the request id from the response header and the logs, plus the exact 401 message, because my errors are distinct. Reuse detection returns 'Refresh token reuse detected', which points to two tabs or a retried refresh. 'Session expired or invalid' means the session is gone: seven days of inactivity, a logout-all, a password change or reset elsewhere, or a Redis restart without persistence. 'User is not active' means the account was deactivated. 'No refresh token provided' means the browser dropped the cookie, which suggests a domain or SameSite problem. And a plain 401 on refresh with a Redis error text is the outage bug.\n\nI can check the session key in Redis, the Redis restart history, and `/health` history.\n\nIf pushed: I don't have a dedicated security event for revocations, so the first thing I'd add is a structured log with a reason code.",
          keyPoints: [
            'Use the request id and the exact 401 message',
            'Map messages to causes: reuse, expired session, inactive user, missing cookie, Redis error',
            'Check Redis restart history and health history',
            'Gap: no reason-coded security event for revocations',
          ],
        },
        {
          id: 'aas-debug-logout-2',
          kind: 'mcq',
          bridge: 'The message says reuse detected.',
          interviewer: 'The logs show Refresh token reuse detected. What does that most likely mean?',
          options: [
            { text: "The user's password was changed on another device.", why: 'That revokes sessions and yields Session expired or invalid, not the reuse message.' },
            { text: 'A refresh token that was already rotated was presented again: two tabs racing, a retried lost response, or real theft.', why: 'Correct. The script saw a validly signed token that was not the current one.' },
            { text: 'Redis lost the session.', why: 'A missing session returns invalid, not reused.' },
            { text: 'The access token expired.', why: 'Expiry triggers a normal refresh; it does not cause the reuse path.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-debug-logout-3',
          kind: 'code-fill',
          bridge: 'Make it observable.',
          interviewer: 'Fill in the blanks to count reuse events and kill the session.',
          lang: 'typescript',
          template: `if (outcome === "reused") {
  refreshReuseTotal.___();
  await ___(sessionId, userId);
  throw new UnauthorizedException("Refresh token reuse detected. Please log in again.");
}`,
          blanks: [['inc'], ['invalidateSession']],
          explanation: 'A Prometheus counter is incremented with inc(), and invalidateSession deletes the session hash and its index entry. The counter is new; today the code throws without a distinct signal.',
        },
        {
          id: 'aas-debug-logout-4',
          kind: 'open',
          bridge: 'Make it alertable.',
          interviewer: 'What would you build so you hear about possible theft before a user complains?',
          modelAnswer:
            "A structured log event with a stable shape, for example `event: session_revoked`, `reason: reuse_detected | logout_all | password_reset | oauth_reclaim`, the session id and the user id. A Prometheus counter `refresh_reuse_total`, and a `sessions_revoked_total` labelled by reason. A CloudWatch metric filter or alert on a spike in reuse relative to refreshes.\n\nI have to separate signal from noise. Honest multi-tab races also produce reuse, so a base rate exists, and a grace window would shrink it. A spike for a single user across different IPs is much more suspicious than a spread of single events.\n\nI'd also log the IP and user agent from the session record so I can compare them to the presenting request. Those are personal data, so I'd keep retention short.\n\nIf pushed: I wouldn't auto-lock accounts on reuse, because that gives an attacker a denial-of-service lever.",
          keyPoints: [
            'Structured event with reason codes; counters by reason',
            'Alert on rate of reuse versus refresh volume',
            'Base rate from multi-tab races; grace window reduces it',
            'IP and user agent are PII: short retention',
            'Do not auto-lock on reuse',
          ],
        },
      ],
      takeaway: 'Distinct error messages are your debugger. Add reason-coded security events so revocations are visible.',
    },
    {
      id: 'aas-debug-cookie',
      title: 'Debug: login works but refresh always fails on the default hostnames',
      level: 'deep',
      setup: 'A teammate deploys to the default CloudFront and ALB hostnames. Login succeeds, then every page reload bounces to sign-in with No refresh token provided. You have not verified a live environment and you say so.',
      steps: [
        {
          id: 'aas-debug-cookie-1',
          kind: 'open',
          interviewer: 'Login works, but after a reload the refresh call has no cookie. Why would that happen on the default hostnames?',
          modelAnswer:
            "I'd start with how the cookie is configured against the hostnames. The SPA is on a CloudFront domain and the API is on the raw ALB DNS name, and in my Terraform the cookie domain is set to the frontend domain. A browser ignores a `Set-Cookie` whose `Domain` is not the sending host or a parent of it, so the ALB's response can't set a cookie for the CloudFront domain. And even if a cookie were set for the API host, `SameSite=Lax` doesn't attach it to cross-site XHR, and those two hosts are cross-site because they don't share a registrable domain.\n\nSo a working setup needs the SPA and API as sibling subdomains of one registrable domain, like `app.example.com` and `api.example.com`.\n\nI have not verified a live environment, so I'd say cookie correctness depends on the custom domain layout, not claim it works on the defaults.\n\nIf pushed: I'd check the Set-Cookie header and the browser's cookie jar in devtools first.",
          keyPoints: [
            'Domain on Set-Cookie must be the sending host or a parent, otherwise ignored (MDN)',
            'Lax cookies are not sent on cross-site XHR; CloudFront and ALB hostnames are cross-site',
            'Fix is a custom domain with sibling subdomains',
            '[confirm: whether you have ever tested a deployed environment with a custom domain]',
            'Be explicit that this was not verified live',
          ],
        },
        {
          id: 'aas-debug-cookie-2',
          kind: 'mcq',
          bridge: 'Which is the cleanest diagnosis.',
          interviewer: 'Which observation would confirm the diagnosis in the browser?',
          options: [
            { text: 'The login response has a Set-Cookie with a Domain that is not the API host, or devtools shows the cookie rejected or not stored.', why: 'Correct. It shows the browser refusing the cookie, which explains why refresh sends none.' },
            { text: 'The access token is shorter than 15 minutes.', why: 'Token lifetime is unrelated to whether the cookie is attached.' },
            { text: 'Redis reports a missing session.', why: 'The refresh request never reached session lookup; the controller returned early with no cookie.' },
            { text: 'bcrypt compare is slow.', why: 'Hashing speed has nothing to do with cookie attachment.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aas-debug-cookie-3',
          kind: 'code-fill',
          bridge: 'Suppose the layout truly must be cross-site.',
          interviewer: 'Fill in the cookie options for a cross-site SPA and API.',
          lang: 'typescript',
          template: `res.cookie("refresh_token", refreshToken, {
  httpOnly: true,
  sameSite: "___",
  secure: ___,
});`,
          blanks: [['none'], ['true']],
          explanation: 'SameSite=None lets the cookie travel on cross-site requests and browsers require Secure with it. But Lax no longer protects the cookie endpoints, so you need another CSRF defence.',
        },
        {
          id: 'aas-debug-cookie-4',
          kind: 'open',
          bridge: 'And the price of that.',
          interviewer: 'If you did go to SameSite=None, what would you add and why?',
          modelAnswer:
            "With `None`, the browser attaches the refresh cookie on cross-site requests, so a hostile page can make the victim's browser POST to `/auth/refresh` or `/auth/logout`. CORS stops the attacker's page reading the response, but the request still happens and could rotate or kill the victim's session. So I'd add an explicit `Origin` check on the cookie endpoints against my configured allow-list, rejecting a missing or null origin, which is what OWASP's CSRF guidance recommends. A custom header requirement on those requests is a second layer, since it forces a CORS preflight that my allow-list refuses for other origins.\n\nHonestly, I'd rather fix the layout with sibling subdomains and keep Lax. A `__Host-` prefixed cookie needs no Domain attribute, so it only fits a same-origin or host-only layout.\n\nIf pushed: a taken-over sibling subdomain can still send requests with the cookie even under Lax, so the Origin check is useful in both layouts.",
          keyPoints: [
            'None sends the cookie cross-site, so Lax no longer protects',
            'Check Origin against the allow-list on cookie endpoints; reject null or missing',
            'Custom header forces a preflight as a second layer',
            'Prefer fixing the domain layout and keeping Lax',
            'Origin check also helps against sibling-subdomain attacks',
          ],
        },
      ],
      takeaway: 'Cookie behaviour depends on the hostname layout. Say what you verified, and keep the infrastructure gap in your own mouth.',
    },
    {
      id: 'aas-session-store',
      title: 'Why Redis for sessions, and how the keys are modelled',
      level: 'core',
      setup: 'The interviewer asks why sessions live in Redis rather than Postgres or nowhere, then drills into the data model and the atomic primitives.',
      steps: [
        {
          id: 'aas-session-store-1',
          kind: 'open',
          interviewer: 'Why Redis for sessions, instead of Postgres or pure stateless JWTs?',
          modelAnswer:
            "Sessions are small, hot, short-lived and need expiry, which is Redis's profile. Every authenticated request reads one, and a key with a TTL disappears by itself, so there's no cleanup job and no growing table. In Postgres I'd need a sessions table, an index on user id, a delete job, and I'd add load to the primary database on every request.\n\nPure stateless JWTs avoid the lookup but can't be revoked, and I wanted logout-all, reset-password and theft response to work immediately.\n\nRedis also gave me the atomic primitives I rely on: a Lua script for the refresh compare-and-swap, `GETDEL` for single-use tokens, and the rate limiter's counter script.\n\nThe cost is a hard dependency. If Redis is down, auth is down, and without persistence a restart logs everyone out. For a task manager I accept that; for a bank I'd want replication, AOF and a fallback.\n\nIf pushed: the Redis deployment is an infra decision outside the app code, so I'd check it rather than guess.",
          keyPoints: [
            'Small, hot, expiring data; TTL replaces a cleanup job',
            'Stateless JWTs cannot be revoked; sessions can',
            'Atomic primitives: Lua CAS, GETDEL, limiter script',
            'Cost: hard dependency and possible logout-all on restart without persistence',
            '[confirm: how the deployed Redis is configured (persistence, replication) before you claim anything]',
          ],
        },
        {
          id: 'aas-session-store-2',
          kind: 'mcq',
          bridge: 'You use MULTI/EXEC when creating a session.',
          interviewer: 'What does MULTI/EXEC guarantee, and what does it not?',
          options: [
            { text: 'Full ACID: if any command fails, all earlier commands are rolled back.', why: 'Redis does not support rollback. The transactions page is explicit about this.' },
            { text: 'The queued commands run contiguously with no other client interleaved, but a runtime error in one command does not undo the others.', why: 'Correct. It is isolation, not rollback.' },
            { text: 'Commands inside run in parallel for speed.', why: 'They run sequentially; the point is that nothing else runs in between.' },
            { text: 'It makes later commands see earlier results inside the block.', why: 'Commands are only queued until EXEC, so you cannot branch on a result inside the block. Use Lua for that.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-session-store-3',
          kind: 'oneword',
          bridge: 'The single-use token primitive.',
          interviewer: 'Which Redis command atomically returns a string value and deletes the key, and is what makes reset links single use?',
          accepted: ['getdel', 'GETDEL'],
          explanation: 'GETDEL (Redis 6.2 and later) fetches and deletes in one atomic step. With GET then DEL, two concurrent requests could both read the token before either deletes it.',
        },
        {
          id: 'aas-session-store-4',
          kind: 'code-fill',
          bridge: 'Write the creation.',
          interviewer: 'Fill in the missing pieces so the session and its index are created together with TTLs.',
          lang: 'typescript',
          template: `await redis
  .___()
  .hset("session:" + sessionId, { userId, isValid: "1", refreshTokenHash })
  .expire("session:" + sessionId, SESSION_TTL_SECONDS)
  .sadd("user:" + userId + ":sessions", sessionId)
  .expire("user:" + userId + ":sessions", SESSION_TTL_SECONDS)
  .___();`,
          blanks: [['multi'], ['exec']],
          explanation: 'multi() starts the queue and exec() runs it as one isolated unit, so nobody observes a session without its index entry or a hash without a TTL.',
        },
      ],
      takeaway: 'Choose Redis for its expiry and atomic primitives, and be precise that MULTI is isolation, not rollback.',
    },
    {
      id: 'aas-cookies-csrf',
      title: 'Cookie flags, CORS and your CSRF story',
      level: 'core',
      setup: 'The interviewer has seen that there is no CSRF token anywhere and wants to know whether that is a hole or a reasoned choice.',
      steps: [
        {
          id: 'aas-cookies-csrf-1',
          kind: 'open',
          interviewer: 'How is the refresh cookie protected, and what is your CSRF story given that there is no CSRF token?',
          modelAnswer:
            "The refresh cookie is `HttpOnly`, `Secure` everywhere except development, `SameSite=Lax`, with a seven day max-age. The access token isn't a cookie at all: the SPA keeps it in memory and sends it in an `Authorization` header, so normal API calls have no ambient credential and can't be forged from another site.\n\nThe only endpoints that use the cookie are `/auth/refresh` and `/auth/logout`, both POST. Lax means the browser won't attach it to a cross-site POST, and CORS allows only my configured origins, so another site can't read a refresh response. So the defence is layered: header auth, Lax cookie, strict CORS. There's no CSRF token or `Origin` check.\n\nThat's fine when the SPA and API are same-site. If they weren't, Lax cookies wouldn't even be sent, and I'd need `SameSite=None; Secure` plus an Origin check.\n\nIf pushed: OWASP treats SameSite as defence in depth and recommends verifying Origin, so adding that check is cheap.",
          keyPoints: [
            'HttpOnly, Secure (not dev), Lax, Path /, 7 day maxAge',
            'Access token in a header means no ambient credential for normal calls',
            'Only /refresh and /logout use the cookie; Lax blocks cross-site POST',
            'Explicit CORS allow-list with credentials',
            'No CSRF token or Origin check: be honest; OWASP recommends the Origin check',
          ],
        },
        {
          id: 'aas-cookies-csrf-2',
          kind: 'mcq',
          bridge: 'People mix these up.',
          interviewer: 'Which statement about SameSite and CORS is correct?',
          options: [
            { text: 'SameSite replaces CORS, so you do not need CORS configuration.', why: 'They solve different problems. SameSite controls cookie attachment; CORS controls whether a page may read a cross-origin response.' },
            { text: 'CORS stops the cross-site request from being sent at all.', why: 'CORS governs reading the response (and triggers preflights for some requests); simple requests are still sent.' },
            { text: 'SameSite controls whether the cookie is attached to cross-site requests; CORS controls whether a page may read a cross-origin response.', why: 'Correct. A request can be sent and its effects happen even when the response is unreadable.' },
            { text: 'Access-Control-Allow-Origin: * is the right setting for credentialed requests.', why: 'The wildcard is forbidden with credentials; you need an explicit origin and credentials: true.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'aas-cookies-csrf-3',
          kind: 'code-bug',
          bridge: 'A teammate rewrote the cookie helper.',
          interviewer: 'Which line weakens the refresh cookie the most?',
          code: {
            lang: 'typescript',
            caption: 'Teammate rewrite of setRefreshTokenCookie.',
            source: `res.cookie("refresh_token", refreshToken, {
  httpOnly: false,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});`,
          },
          bugLines: [2],
          explanation: 'httpOnly: false lets any injected script read the refresh token from document.cookie and exfiltrate a seven-day credential. The cookie should always be HttpOnly.',
          fixedSource: `  httpOnly: true,`,
        },
        {
          id: 'aas-cookies-csrf-4',
          kind: 'open',
          bridge: 'What about the subdomain problem.',
          interviewer: 'SameSite=Lax needs the SPA and API on the same site. What does same-site actually mean, and what does it not protect you from?',
          modelAnswer:
            "Same-site means the same registrable domain plus scheme. So `app.example.com` and `api.example.com` are same-site, and Lax cookies flow on XHR between them. A CloudFront hostname and an ALB hostname are cross-site, because they don't share a registrable domain, so a Lax cookie would not be attached.\n\nThe flip side is that being same-site is not the same as being safe. A sibling subdomain, say a forgotten staging host that gets taken over, is same-site, so its requests carry my cookie even under Lax. OWASP's CSRF sheet makes this exact point and suggests `__Host-` cookies, which can't be set or overwritten from other subdomains.\n\nSo my layered answer on those two POST endpoints is an Origin check against the allow-list, plus keeping the cookie host-only where I can. I don't set a custom Domain for that reason.\n\nIf pushed: the cookie Domain in my Terraform is currently set to the frontend domain, which I'd revisit.",
          keyPoints: [
            'Same-site is registrable domain plus scheme; sibling subdomains are same-site',
            'A taken-over sibling subdomain can send requests with the cookie even under Lax',
            'Host-only / __Host- cookies and an Origin check close it',
            'Setting Domain widens exposure to all subdomains (MDN, OWASP)',
          ],
        },
      ],
      takeaway: 'Lax plus header auth plus CORS is a reasoned answer, but only for a same-site layout, and an Origin check is the cheap missing layer.',
    },
    {
      id: 'aas-xss',
      title: 'Token storage and what XSS can still do',
      level: 'core',
      setup: 'The interviewer attacks the in-memory access token design from the XSS side.',
      steps: [
        {
          id: 'aas-xss-1',
          kind: 'open',
          interviewer: 'Why is the access token only in memory? If someone gets XSS, are you protected?',
          modelAnswer:
            "I keep it out of localStorage because any injected script can read localStorage, and a long-lived credential could be exfiltrated and used from anywhere. In memory, a script can only use the token while the page is open. The refresh token is HttpOnly, so script can't read it.\n\nBut I'm not claiming XSS is neutralised. HttpOnly protects the cookie's value, not its use. Injected script can call `/auth/refresh`, the browser attaches the cookie, and it gets a fresh access token. Or it just calls the API with the in-memory token. So the realistic description is session riding, not token theft. What I've bought is that the attacker can't take a credential away and use it later from their own machine.\n\nThe real defences against XSS itself are output escaping, which React does by default, a CSP, avoiding `dangerouslySetInnerHTML`, and dependency hygiene.\n\nIf pushed: a reload loses the in-memory token, so the first call gets a 401 and the interceptor refreshes. A boot-time refresh would avoid that extra round trip.",
          keyPoints: [
            'localStorage is readable by injected script and enables offline replay',
            'HttpOnly protects the value, not the use (MDN: still sent with fetch/XHR)',
            'XSS means session riding: call /refresh or use the in-memory token',
            'Real defences: escaping, CSP, no dangerouslySetInnerHTML',
            'Reload costs one 401 and one refresh; boot-time refresh would avoid it',
          ],
        },
        {
          id: 'aas-xss-2',
          kind: 'mcq',
          bridge: 'Check your claim.',
          interviewer: 'Which statement about HttpOnly is correct?',
          options: [
            { text: 'It stops XSS from happening.', why: 'It does not prevent injection; it only stops script reading the cookie value.' },
            { text: 'It prevents script from reading the cookie through document.cookie, but requests made by script still carry the cookie.', why: 'Correct, as MDN documents.' },
            { text: 'It encrypts the cookie value.', why: 'HttpOnly is an access restriction, not encryption.' },
            { text: 'It stops the cookie being sent on cross-site requests.', why: 'That is SameSite, not HttpOnly.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-xss-3',
          kind: 'oneword',
          bridge: 'One more attack name.',
          interviewer: 'When an attacker tricks the victim into completing an OAuth callback for the attacker\'s own account, what is that attack called?',
          accepted: ['login csrf', 'login cross-site request forgery', 'oauth csrf', 'login-csrf'],
          explanation: 'Login CSRF. The OAuth state parameter, bound to the browser by a cookie, defends against it by proving the callback belongs to the flow this browser started.',
        },
        {
          id: 'aas-xss-4',
          kind: 'open',
          bridge: 'Compare to the simpler design.',
          interviewer: 'Would a plain HttpOnly session cookie be safer against XSS than your token pair?',
          modelAnswer:
            "Not meaningfully for XSS. With a session cookie, injected script can still make authenticated requests because the browser attaches the cookie automatically, so the attacker rides the session either way. What changes is the CSRF side: with a cookie as the only credential, every state-changing endpoint becomes cookie-authenticated, so CSRF protection becomes mandatory everywhere. My bearer header makes the API itself immune.\n\nMy pair also costs more: two token types, rotation, a refresh queue in the client, and the multi-tab race. And it has a gain: a non-browser client can use a bearer token, and the access token can be rejected cheaply before any store lookup.\n\nIf the product were only this SPA on a same-site domain, I'd pick a plain session cookie with `SameSite=Lax` plus a CSRF token, and delete a lot of code. The strongest option in this family is the backend-for-frontend pattern, which keeps all tokens server-side.\n\nIf pushed: I chose the pair partly to build and test rotation with reuse detection.",
          keyPoints: [
            'XSS rides the session either way; the difference is in CSRF exposure',
            'Cookie-only means CSRF protection is mandatory for every mutating route',
            'Token pair adds complexity but keeps the API client-agnostic',
            'Name the BFF / token-handler pattern as the stronger variant',
            '[confirm: whether you actually have any non-browser API consumers planned]',
          ],
        },
      ],
      takeaway: 'HttpOnly changes what XSS can steal, not what it can do. Be precise about session riding versus token theft.',
    },
    {
      id: 'aas-oauth',
      title: 'Google sign-in, state and what you skipped',
      level: 'core',
      setup: 'The interviewer asks for the OAuth flow and then for the security decisions inside it, expecting you to volunteer PKCE and the id_token.',
      steps: [
        {
          id: 'aas-oauth-1',
          kind: 'open',
          interviewer: 'Describe your Google sign-in implementation and the security decisions in it.',
          modelAnswer:
            "It's a manual OAuth 2.0 authorization code flow, no Passport. `GET /auth/google` generates 32 random bytes as `state`, stores it in a 10 minute HttpOnly Lax cookie, and redirects to Google with the client id, redirect URI, `response_type=code`, scope `profile email` and the state. Google redirects back with a code and the state. I check the query state equals the cookie, otherwise 401, which stops login CSRF.\n\nThen the backend exchanges the code at Google's token endpoint with the client secret, calls the userinfo endpoint with the returned access token, and gets the subject id, email, name, picture and `email_verified`. A missing `email_verified` counts as false. Then `loginOrCreateAccountService` keys identity on provider plus subject, not email. I create a session, set the refresh cookie and redirect to the SPA, which gets its access token through `/auth/refresh`.\n\nWeaknesses I'd name: no PKCE, no nonce, no timeout on the Google calls, and the redirect breaks if `FRONTEND_ORIGIN` holds several origins.",
          keyPoints: [
            'State: 32 random bytes in a 10-minute HttpOnly Lax cookie, compared on callback',
            'Server-side code exchange with client secret; identity from userinfo',
            'Identity is (provider, sub); missing email_verified is unverified',
            'SPA gets its access token via /auth/refresh after the redirect',
            'Name the gaps: no PKCE, no nonce, no axios timeout, multi-origin redirect bug',
          ],
        },
        {
          id: 'aas-oauth-2',
          kind: 'mcq',
          bridge: 'Why that cookie attribute.',
          interviewer: 'Why is the state cookie SameSite=Lax and not Strict?',
          options: [
            { text: 'Strict is deprecated.', why: 'Strict is a valid, supported value; it just does not fit this flow.' },
            { text: 'The callback is a cross-site top-level GET navigation from accounts.google.com, which Lax allows and Strict would not send the cookie on.', why: 'Correct. With Strict the state check would always fail.' },
            { text: 'Lax encrypts the cookie.', why: 'SameSite has nothing to do with encryption.' },
            { text: 'Lax lets script read the cookie.', why: 'Readability is controlled by HttpOnly, not SameSite.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-oauth-3',
          kind: 'code-fill',
          bridge: 'Write the check.',
          interviewer: 'Fill in the state validation in the callback.',
          lang: 'typescript',
          template: `const storedState = req.cookies.google_oauth_state;
if (!storedState || storedState ___ state) {
  throw new UnauthorizedException("Invalid OAuth state");
}
res.___("google_oauth_state");`,
          blanks: [['!=='], ['clearCookie']],
          explanation: 'The query state must equal the cookie, otherwise reject. The cookie is cleared immediately so the state is single use. The comparison is not constant-time, which is acceptable here because the value is single use and short-lived.',
        },
        {
          id: 'aas-oauth-4',
          kind: 'open',
          bridge: 'You said no PKCE.',
          interviewer: 'Why not verify the id_token, and would you add PKCE?',
          modelAnswer:
            "I take identity from the userinfo endpoint over TLS, using a token I just got from the token endpoint with my own client secret, so the data is authenticated by that channel. Verifying the id_token, its signature, issuer, audience and nonce, is the OIDC-native way and removes a network call, so it's a reasonable improvement, but what I do isn't a vulnerability.\n\nPKCE I would add. RFC 9700 recommends it even for confidential clients because it protects against code injection and also gives CSRF protection. It's cheap: generate a verifier of at least 256 bits of entropy, send the S256 challenge, and send the verifier at the token exchange. I check state today, which RFC 9700 accepts when PKCE or a nonce isn't used, so the residual risk is small, but not zero.\n\nI'd also add a timeout to the axios calls and log the cause when the exchange fails, because the current catch swallows it.\n\nIf pushed: a nonce only matters if I start consuming the id_token.",
          keyPoints: [
            'userinfo over TLS with a token from my own authenticated exchange is acceptable',
            'id_token verification (iss, aud, exp, nonce, signature) is the OIDC-native alternative',
            'RFC 9700: PKCE recommended for confidential clients; state is acceptable without it',
            'PKCE: S256 challenge, verifier with at least 256 bits',
            'Add axios timeout and log the swallowed cause',
          ],
        },
      ],
      takeaway: 'State stops login CSRF and Lax makes it work. Volunteer PKCE and id_token verification as the next hardening step.',
    },
    {
      id: 'aas-linking',
      title: 'Account linking and pre-hijacking',
      level: 'deep',
      setup: 'The interviewer goes straight to the most security-sensitive function in the file: what happens when a Google identity shows up and a local account with that email may already exist.',
      steps: [
        {
          id: 'aas-linking-1',
          kind: 'open',
          interviewer: 'Explain the OAuth account-linking policy as a decision table and why each branch exists.',
          modelAnswer:
            "The service runs in one transaction. First it looks for an account row with the Google provider and the Google subject. If found, that identity is already linked, so I load the user. Identity is the pair provider plus subject, never the email.\n\nIf not found, I look at the email. No user with that email: I create a user, a default workspace, an OWNER membership and the account row. A user exists: I only continue if Google says the email is verified, otherwise 401, so someone with an unverified claim on an IdP can't take over a local account.\n\nIf Google verified it and the local account's email is verified, I just link. If the local email was never verified, I treat it as possible pre-hijacking: I null the password hash, mark the email verified, link the identity and, after the commit, revoke every session of that user.\n\nA unique index on provider plus provider id makes one identity map to one user.\n\nIf pushed: I haven't implemented GitHub or Facebook; the enum has them but only Google and email are wired.",
          keyPoints: [
            'Identity is (provider, sub); email is only a first-link hint',
            'Unverified IdP email: refuse to link (takeover defence)',
            'Unverified local account + verified IdP: reclaim (wipe password, verify, link, revoke sessions)',
            'Unique index on (provider, providerId) is the database guarantee',
            'Only Google and EMAIL are wired',
          ],
        },
        {
          id: 'aas-linking-2',
          kind: 'mcq',
          bridge: 'Walk the attack.',
          interviewer: 'What is pre-hijacking?',
          options: [
            { text: 'An attacker steals the victim\'s OAuth access token from the callback URL.', why: 'That is token interception, which the code flow and server-side exchange avoid.' },
            { text: 'An attacker registers the victim\'s email locally first, hoping to share the account once the victim later signs up another way.', why: 'Correct. Linking naively would leave the attacker\'s password and sessions valid.' },
            { text: 'An attacker brute-forces the OAuth state.', why: 'State is 256 bits and single use, so brute force is infeasible.' },
            { text: 'An attacker replays an old refresh token.', why: 'That is refresh reuse, handled by rotation and detection.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-linking-3',
          kind: 'code-bug',
          bridge: 'Review this change to the linking function.',
          interviewer: 'Which line opens an account takeover?',
          code: {
            lang: 'typescript',
            caption: 'Simplified linking logic after a refactor.',
            source: `let user = email ? (await tx.select().from(users).where(eq(users.email, email)))[0] : undefined;

if (user) {
  await tx.insert(accounts).values({ userId: user.id, provider, providerId });
  return { user };
}`,
          },
          bugLines: [4],
          explanation: 'Linking a new external identity to an existing user by email without checking that the provider verified the email lets anyone with an unverified claim on that address take over the local account. The emailVerified check (and the reclaim branch for unverified local accounts) was removed.',
          fixedSource: `  if (!emailVerified) throw new UnauthorizedException("This email is already registered. Log in with your password, or verify this email with your provider first.");
  await tx.insert(accounts).values({ userId: user.id, provider, providerId });`,
        },
        {
          id: 'aas-linking-4',
          kind: 'open',
          bridge: 'Probe the reclaim.',
          interviewer: 'What are the weak spots of the reclaim branch?',
          modelAnswer:
            "Two I'd call out. First, the session revocation runs after the transaction commits, because the sessions live in Redis, which isn't part of the Postgres transaction. So there's a short window where the squatter's sessions are alive, and if the process dies in between, they stay alive until their TTL. Second, the revoke relies on the per-user session index being complete, and I know that index can expire early for long-lived rotated sessions.\n\nThere's also a policy question: any content the squatter created stays with the user row, which now belongs to the real owner. I accepted it because the squatter could only have made content in their own empty workspace, but a stricter policy would create a fresh account.\n\nThe structural fix is the same one as for reset-password: a `sessionsValidAfter` timestamp on the user, bumped in the same transaction, so revocation commits atomically with the password wipe.\n\nIf pushed: there's also a first-login race. Two simultaneous first Google logins can both miss the lookup and one hits the unique index and gets a 500; I'd retry on a unique violation.",
          keyPoints: [
            'Redis revoke after Postgres commit: brief window and a crash window',
            'Depends on the session index being complete',
            'Squatter content stays with the user: a stated trade-off',
            'Fix: sessionsValidAfter bumped in the same transaction',
            'First-login race surfaces as a 500: retry on unique violation',
          ],
        },
      ],
      takeaway: 'Identity is the subject id, email needs proof of ownership from some verified side, and cross-store revocation is the soft spot.',
    },
    {
      id: 'aas-reset',
      title: 'Password reset tokens: hashing, single use and ordering',
      level: 'core',
      setup: 'The interviewer asks you to prove, not assert, that a reset link cannot be used twice.',
      steps: [
        {
          id: 'aas-reset-1',
          kind: 'open',
          interviewer: 'Prove to me that a reset link cannot be used twice, even under attack.',
          modelAnswer:
            "The guarantee comes from one Redis command. When the user submits the token, I hash it and call `GETDEL` on `pwreset:<hash>`. Redis executes that atomically: it returns the user id to exactly one caller and deletes the key in the same step, so any concurrent or later call gets null and I answer 401. I have an integration test that races two consumers and asserts exactly one winner.\n\nUpstream, requesting a new link deletes the old record, so stale links in the mailbox die too, and the thirty minute TTL bounds the window. The raw token is 32 bytes from `crypto.randomBytes`, so guessing is infeasible, and I store only its SHA-256, so Redis read access doesn't let you forge a request.\n\nWhat it doesn't cover: if the attacker has the mailbox, they can use the link first. The defences there are session revocation on use and notifying the user, and I don't send a 'your password was changed' email today.\n\nIf pushed: the token is burnt before the password update, so a crash wastes the link rather than leaving a reusable one.",
          keyPoints: [
            'GETDEL is atomic fetch-and-delete: one winner under concurrency',
            'Supersede older links, 30 minute TTL, 256-bit CSPRNG token, store only the hash',
            'Mailbox compromise is out of scope; add change notification emails',
            'Burn first then act: a crash fails safe',
          ],
        },
        {
          id: 'aas-reset-2',
          kind: 'code-bug',
          bridge: 'A teammate rewrote consumeToken.',
          interviewer: 'What is wrong here?',
          code: {
            lang: 'typescript',
            caption: 'Teammate version of consumeToken.',
            source: `export const consumeToken = async (namespace: TokenNamespace, tokenHash: string): Promise<string | null> => {
  const key = namespace + ":" + tokenHash;
  const userId = await redis.get(key);
  if (userId) await redis.del(key);
  return userId;
};`,
          },
          bugLines: [3],
          explanation: 'GET followed by DEL is two commands with a gap between them. Two concurrent requests can both read the user id before either deletes the key, so both succeed and the token is used twice. GETDEL does both in one atomic step.',
          fixedSource: `  const userId = await redis.getdel(key);`,
        },
        {
          id: 'aas-reset-3',
          kind: 'mcq',
          bridge: 'Order of operations.',
          interviewer: 'Why burn the token before updating the password and not after?',
          options: [
            { text: 'It is faster.', why: 'The reason is failure direction, not speed.' },
            { text: 'A crash between the two steps wastes the link and the user requests another, which is safe; the reverse order could leave a valid token after the password changed.', why: 'Correct. Burn-then-act fails safe.' },
            { text: 'Redis requires deletion before any Postgres write.', why: 'There is no such rule; they are independent stores.' },
            { text: 'It makes the operation atomic across both stores.', why: 'It does not; Redis and Postgres cannot share a transaction here.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-reset-4',
          kind: 'open',
          bridge: 'Now the web side.',
          interviewer: 'What are the leaks around a reset link that your Redis logic does not cover?',
          modelAnswer:
            "Four things. The token travels in the URL query string, which can leak through the `Referer` header, browser history and proxy logs. The mitigation is a `Referrer-Policy`, and having the page exchange the token on load and strip it with `history.replaceState`. Helmet sets no-referrer on API responses, but the page that receives the link is served by CloudFront, not Express.\n\nSecond, response timing: the known-email path does a Redis write and an email API call, the unknown path returns at once, which can leak existence even though the body is identical. OWASP says to keep responses consistent in time too.\n\nThird, email delivery failures are swallowed, so the endpoint can say a link was sent when it wasn't.\n\nFourth, Google-only users: reset succeeds but sets a password that can't log in, because login looks up the EMAIL account row. I should refuse or create the row.\n\nIf pushed: all four are in my improvements list, with the timing and delivery ones fixed by queueing the send.",
          keyPoints: [
            'Query-string token leaks via Referer, history and logs; replaceState and Referrer-Policy',
            'Timing difference between known and unknown email',
            'Swallowed email failures',
            'OAuth-only users get a useless password',
          ],
        },
      ],
      takeaway: 'Single use is one atomic command and a safe order of operations. The rest of the risk is around the link, not in Redis.',
    },
    {
      id: 'aas-ratelimit',
      title: 'How the rate limiter works across tasks',
      level: 'core',
      setup: 'The interviewer asks whether your rate limiting is actually correct when several ECS tasks run behind a load balancer.',
      steps: [
        {
          id: 'aas-ratelimit-1',
          kind: 'open',
          interviewer: 'How does your rate limiter work, and is it correct across multiple ECS tasks?',
          modelAnswer:
            "I use `express-rate-limit` with the `rate-limit-redis` store, so counters live in Redis, not in each task's memory. That's what makes the limit correct across tasks and restarts. The algorithm is a fixed window counter keyed by IP: the library's Lua script checks the key's TTL; if it's expired it sets the counter to 1 with the window as expiry, otherwise it increments. Check and increment are one script, so there's no read-modify-write race between instances and no key without a TTL.\n\nThe window is 15 minutes. Login and register share a limiter of 5 per IP counting only failed requests; refresh is 30; forgot and reset share 5; OAuth 20; email verification 5; change password 10; and a global 300 in front of everything.\n\nTrade-offs: fixed windows allow nearly double the limit across a boundary, and per-IP is blunt: five failures from an office NAT block everybody there.\n\nIf pushed: the Lua script is the library's, in node_modules. My code only supplies the Redis adapter and the key prefix.",
          keyPoints: [
            'Counters in Redis, shared by all tasks',
            'Fixed window; one Lua script does check and increment atomically',
            'Per-limiter prefixes; login and register share one counter',
            'Boundary burst and per-IP bluntness are the trade-offs',
            'The script belongs to the library, not to AstriX',
          ],
        },
        {
          id: 'aas-ratelimit-2',
          kind: 'mcq',
          bridge: 'Do the arithmetic.',
          interviewer: 'A fixed window allows 5 attempts per 15 minutes. Roughly how many can an attacker make in the couple of seconds around a window boundary?',
          options: [
            { text: 'Still 5.', why: 'That is the sliding-window property. A fixed window resets, so the boundary lets a second batch through.' },
            { text: 'Up to nearly 10: a batch just before the window expires, then a fresh counter right after.', why: 'Correct. In general a fixed window allows close to twice the limit across a boundary.' },
            { text: 'Unlimited, because the counter resets to zero every request.', why: 'The counter resets only when the window key expires.' },
            { text: 'Exactly 15.', why: 'There is no such arithmetic; the limit is per window, not per minute.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-ratelimit-3',
          kind: 'code-fill',
          bridge: 'Show me the config.',
          interviewer: 'Fill in the options for a login limiter that only counts failures.',
          lang: 'typescript',
          template: `const authLimiter = createRateLimiter("auth", {
  max: config.AUTH_RATE_LIMIT_MAX,
  ___: true,
});`,
          blanks: [['skipSuccessfulRequests']],
          explanation: 'skipSuccessfulRequests refunds the counter after a successful response (status below 400 by default), so only failed attempts accumulate. Internally the request is counted first and decremented afterwards.',
        },
        {
          id: 'aas-ratelimit-4',
          kind: 'open',
          bridge: 'What if Redis breaks.',
          interviewer: 'What does the limiter do when Redis is down, and is that the right policy?',
          modelAnswer:
            "`passOnStoreError` defaults to false, so a store error goes to `next(err)` and the request returns 500. That's fail closed. And because the global limiter is mounted before every route except `/health`, a Redis outage makes the whole API return 500.\n\nI'd argue that's the wrong policy for the global limiter. Its job is abuse prevention, and losing it for a few minutes is a smaller harm than a total outage, so I'd set `passOnStoreError: true` there. I'd keep the login limiter fail-closed, because failing open on login removes the brute-force protection exactly when it might be attacked.\n\nSessions need Redis anyway, so authenticated routes are down regardless, but separating failure domains is good hygiene. At scale I'd put rate limits on their own Redis instance so a flood on login doesn't slow session reads.\n\nIf pushed: I'd alert on limiter store errors so a silent fail-open doesn't hide an outage.",
          keyPoints: [
            'passOnStoreError defaults to false: errors become 500, fail closed',
            'Global limiter outage takes down the whole API except /health',
            'Fail open for global, fail closed for login',
            'Separate Redis for limiter traffic; alert on store errors',
          ],
        },
      ],
      takeaway: 'Redis-backed counters make limits correct across tasks, and the failure policy deserves a deliberate per-limiter choice.',
    },
    {
      id: 'aas-ratelimit-bypass',
      title: 'Bypassing an IP-keyed limiter, and trust proxy',
      level: 'deep',
      setup: 'A curveball: assume you are the attacker. The interviewer wants the bypasses, the collateral damage and what you would layer on top.',
      steps: [
        {
          id: 'aas-ratelimit-bypass-1',
          kind: 'open',
          interviewer: 'Your limiter keys on IP. How would an attacker get around it, and how would you hold the line?',
          modelAnswer:
            "Two bypasses. Distribution: credential stuffing across thousands of IPs, each staying under five failures per fifteen minutes, which per-IP limiting can't see. And IPv6: one attacker owns a huge address space, so keying on the full address would be trivial to evade. The library's default key generator collapses IPv6 addresses to a /56 subnet, which helps. There's also collateral damage: five failed logins behind a shared NAT block everyone there.\n\nTo hold the line I'd layer. Key login on IP plus email, and add a per-account counter with growing delays, since OWASP says the failed-login counter should be tied to the account so rotating IPs doesn't help. Screen new passwords against breached lists. Consider a CAPTCHA after a few failures. Put WAF rate rules in front of the load balancer for volumetric traffic, and alert on a 401 spike.\n\nHard per-account lockout is a denial-of-service lever against a victim, so I'd use delay and extra friction, not a permanent lock.\n\nIf pushed: OWASP says throttling alone is only partial protection against credential stuffing; MFA is the strong defence, and I don't have it.",
          keyPoints: [
            'Distributed stuffing and IPv6 are the bypasses; NAT is the collateral damage',
            'Library collapses IPv6 to /56 by default',
            'Per-account counter with growing delay; avoid hard lockout (DoS lever)',
            'Breached-password screening, CAPTCHA, WAF rules, alerts',
            'MFA is the strong defence and is not implemented',
          ],
        },
        {
          id: 'aas-ratelimit-bypass-2',
          kind: 'mcq',
          bridge: 'What if the client spoofs the header.',
          interviewer: 'A client sends its own X-Forwarded-For header. With trust proxy set to 1 behind one ALB, what does Express use as req.ip?',
          options: [
            { text: 'The first value the client wrote.', why: 'That would let any client choose its IP and evade limits. Trusting exactly one hop prevents it.' },
            { text: 'The entry the ALB itself appended, the address the ALB saw connecting.', why: 'Correct. Anything the client prepended is ignored because only one hop is trusted.' },
            { text: 'The ALB\'s own address.', why: 'That is what you would get with trust proxy off, and everyone would share one limiter bucket.' },
            { text: 'A random value.', why: 'req.ip is deterministic from the header chain and the trust setting.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-ratelimit-bypass-3',
          kind: 'code-fill',
          bridge: 'Show me the setting.',
          interviewer: 'Fill in the Express setting for exactly one trusted proxy hop.',
          lang: 'typescript',
          template: `app.___("trust proxy", ___);`,
          blanks: [['set'], ['1']],
          explanation: 'trust proxy = 1 trusts the nearest hop (the ALB). Trusting more hops than exist lets clients spoof their IP; trusting fewer makes every user share the proxy address. Re-count whenever CloudFront or a WAF is added.',
        },
        {
          id: 'aas-ratelimit-bypass-4',
          kind: 'open',
          bridge: 'Topology changes.',
          interviewer: 'Someone puts CloudFront in front of the API next quarter. What breaks in auth?',
          modelAnswer:
            "First, `req.ip` becomes the CloudFront edge address unless I raise the trust level to two hops or read a CloudFront-provided viewer address header after verifying the request really came from CloudFront. Until then every user behind one edge shares a rate-limit bucket, and the session list's stored IPs are wrong.\n\nSecond, caching: a cookie-authenticated, per-user API must not be cached at the edge, or one user's response could be served to another, so I'd disable caching for `/api/*`. Third, the cookie story improves, because the SPA and API become same-origin, which removes CORS and the cross-site cookie problem I have today.\n\nAlso, a stale comment in `app.ts` already claims CloudFront fronts the API. Infra shows the API is reached through the ALB directly, so one hop is correct today and only the comment is wrong.\n\nIf pushed: I'd add a test that sends a forged forwarded-for chain and asserts which address Express reports.",
          keyPoints: [
            'req.ip becomes the edge IP: shared buckets and wrong session IPs',
            'Raise trust hops or use a verified viewer-IP header',
            'Disable edge caching for the authenticated API',
            'Same-origin layout would simplify cookies and CORS',
            'Existing comment in app.ts is stale: one hop is correct today',
          ],
        },
      ],
      takeaway: 'Per-IP limiting is a floor. Name the bypasses, the NAT damage and the topology dependency of req.ip.',
    },
    {
      id: 'aas-cross-store',
      title: 'What if the process dies between two writes',
      level: 'deep',
      setup: 'The interviewer picks apart the sequences that touch both Postgres and Redis and asks what state a crash leaves behind.',
      steps: [
        {
          id: 'aas-cross-store-1',
          kind: 'open',
          interviewer: 'Take password reset. The process crashes at three different points. What state do you end up in each time?',
          modelAnswer:
            "The steps are: consume the token with `GETDEL`, update the password hash in Postgres, then invalidate every session in Redis.\n\nCrash after the consume, before the update: the token is burnt and the password is unchanged. The user requests a new link. That's the safe direction, and it's why I burn first.\n\nCrash after the update, before the revoke: the new password is set but the old sessions are alive, and there's no retry. That's the bad one: an attacker's session survives a reset, until it expires or hits reuse detection.\n\nCrash in the middle of the revoke fan-out: some sessions deleted, some alive, again no retry.\n\nThe pattern is a cross-store sequence with no transaction. The fix is to make Postgres the source of truth for revocation, with a `sessionsValidAfter` timestamp bumped in the same transaction as the password update and checked by the middleware, or to use an outbox row that a worker retries.\n\nIf pushed: the same shape exists for change-password and the OAuth reclaim.",
          keyPoints: [
            'Burn then act: crash before update is safe',
            'Crash after update before revoke leaves old sessions alive with no retry',
            'Partial fan-out revoke is possible',
            'Fix: revocation committed in Postgres with the credential change, or an outbox',
            'Same pattern in change-password and OAuth reclaim',
          ],
        },
        {
          id: 'aas-cross-store-2',
          kind: 'mcq',
          bridge: 'One more crash point.',
          interviewer: 'A refresh succeeds in Redis (the hash was rotated) but the response never reaches the browser. What happens on the next refresh?',
          options: [
            { text: 'Nothing; the old token still works.', why: 'The stored hash is now the successor, so the old token no longer matches.' },
            { text: 'The browser presents the old token, the script returns reused and the session is deleted, so the user is logged out.', why: 'Correct. Without a grace window a lost response is indistinguishable from theft.' },
            { text: 'Redis automatically re-issues the cookie.', why: 'Redis has no knowledge of cookies.' },
            { text: 'The access token silently refreshes.', why: 'The access token is derived from the same refresh call that failed.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-cross-store-3',
          kind: 'oneword',
          bridge: 'Name the pattern.',
          interviewer: 'What is the pattern called where you write the intent to a database row in the same transaction and a worker retries the side effect until it succeeds?',
          accepted: ['outbox', 'transactional outbox', 'outbox pattern'],
          explanation: 'The transactional outbox. The side effect (revoking Redis sessions) is recorded in the same Postgres transaction as the credential change and retried by a worker, so a crash cannot lose it.',
        },
        {
          id: 'aas-cross-store-4',
          kind: 'open',
          bridge: 'Design the epoch.',
          interviewer: 'Sketch the sessionsValidAfter design and say what it costs per request.',
          modelAnswer:
            "Add a `sessionsValidAfter` timestamp column on `users`, default to the epoch. Reset-password, OAuth reclaim, logout-all and compromise response set it to now inside the same transaction as the credential change. The authenticate middleware already loads the user row on each request, so it adds one comparison: reject if the session's `createdAt` is earlier than `sessionsValidAfter`. Revoke-all becomes a single atomic update.\n\nIt costs nothing extra per request, since I already read the user. The catches: change-password spares the current session, so it needs to re-stamp that session's `createdAt` or I use a separate counter. Timestamp precision matters, so I'd use a database-generated value and compare carefully, or a monotonically increasing integer epoch per user instead.\n\nIt also fixes the early-expiring index, because revoke-all no longer depends on the set. I'd still keep Redis deletion for tidiness.\n\nIf pushed: this is a change to the auth model, so I'd write the failing tests first and run a security review.",
          keyPoints: [
            'Column on users, bumped in the same transaction as the credential change',
            'Middleware already reads the user: one extra comparison',
            'Handle change-password sparing the current session',
            'Prefer a monotonic epoch integer over clock timestamps',
            'Failing tests first plus security review',
          ],
        },
      ],
      takeaway: 'Cross-store sequences are not transactional. Burn-then-act is the safe order, and committing revocation with the credential change closes the rest.',
    },
    {
      id: 'aas-leak',
      title: 'A token leaks: maximum damage and the weakest part',
      level: 'core',
      setup: 'Two curveballs back to back: what an attacker gets from a leaked access token or refresh cookie, and which part of your own design you trust least.',
      steps: [
        {
          id: 'aas-leak-1',
          kind: 'open',
          interviewer: "A user's access token leaks. What is the maximum damage, and what do you do?",
          modelAnswer:
            "The token is valid for at most 15 minutes and only while its Redis session lives. In that window the attacker can call anything the victim could, because the token carries no scope and permissions are evaluated per request from the user's workspace role. They can't refresh, because that needs the HttpOnly refresh cookie, and they can't change the password, because that endpoint requires the current password.\n\nResponse: the victim or an admin calls logout-all or revokes that session, and because I check Redis per request, the token dies immediately, not in 15 minutes.\n\nThe missing part is knowing it happened. I have no anomaly detection or new-device email, so the damage is bounded by lifetime and detection, and the fast mitigation is built but detection isn't.\n\nIf pushed: a leaked refresh cookie is worse, because the attacker can mint access tokens, but rotation makes it a race. Whoever refreshes second trips reuse detection and the session dies.",
          keyPoints: [
            'Bounded by 15 minutes and by the session existing',
            'No scope in the token; per-request authorisation',
            'Cannot refresh or change password without other secrets',
            'Revocation via session delete is immediate; detection is missing',
            'Refresh cookie leak: rotation turns it into a race; sliding window helps a quiet attacker',
          ],
        },
        {
          id: 'aas-leak-2',
          kind: 'mcq',
          bridge: 'Now the refresh cookie.',
          interviewer: 'An attacker steals the refresh cookie and refreshes first. What exposes them?',
          options: [
            { text: 'Nothing ever exposes them.', why: 'Rotation means the victim\'s next refresh with the old token is a replay and kills the session.' },
            { text: "The victim's next refresh presents a spent token, which triggers reuse detection and deletes the session.", why: 'Correct, as long as the victim comes back. If the victim never refreshes, the attacker can keep rotating because there is no absolute lifetime.' },
            { text: 'The access token\'s 15 minute expiry.', why: 'The attacker simply refreshes again, so expiry alone does not expose them.' },
            { text: 'The IP address check.', why: 'No IP binding is enforced; IP and user agent are stored for display only.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-leak-3',
          kind: 'oneword',
          bridge: 'Name the missing control.',
          interviewer: 'Which session-lifetime control is missing that lets a quietly rotating attacker stay logged in forever?',
          accepted: ['absolute timeout', 'absolute lifetime', 'absolute session lifetime', 'absolute expiry', 'absolute'],
          explanation: 'An absolute timeout caps the total session life regardless of activity. OWASP wants it enforced server-side alongside an idle timeout. AstriX only has the sliding half.',
        },
        {
          id: 'aas-leak-4',
          kind: 'open',
          bridge: 'Be candid.',
          interviewer: 'What is the weakest part of this auth design, and what would you fix first?',
          modelAnswer:
            "Ranked honestly. First, Redis is a single point of failure on every request, and a blip turns into forced logouts because the refresh controller maps every error to a 401 and clears the cookie. Second, the per-user session index can expire before the sessions it indexes, so revoke-all can miss a long-lived session, which matters most after a compromise. Third, there's no absolute session lifetime and no `jti`, so sessions can slide forever and, in a sub-second window, a refresh isn't truly single use. Fourth, the limiter is per-IP only and fails closed.\n\nI'd fix the first two first, because they undermine things I advertise: an outage shouldn't log users out, and reset should log you out everywhere. Each is a few lines with a failing test.\n\nNone is remotely exploitable by an unauthenticated attacker. They weaken remediation or availability. And I'd leave the overall design alone: session-backed tokens, rotation with reuse detection and the linking policy are tested and sound.\n\nIf pushed: I'd say what I have not built: MFA, PKCE, a grace window, breached-password checks and an audit log.",
          keyPoints: [
            'Rank: Redis SPOF with misreported 401, early-expiring index, no absolute lifetime or jti, IP-only fail-closed limiter',
            'Fix the first two: they break advertised properties',
            'None is remotely exploitable by an unauthenticated attacker',
            'Leave the core design; list what is not built',
          ],
        },
      ],
      takeaway: 'Bound the damage by lifetime and revocation, then rank your own weaknesses before the interviewer does.',
    },
    {
      id: 'aas-buildvsbuy',
      title: 'Why build this yourself instead of Cognito or Auth0',
      level: 'core',
      setup: 'A deliberately blunt question that tests judgement more than code.',
      steps: [
        {
          id: 'aas-buildvsbuy-1',
          kind: 'open',
          interviewer: 'Why not just use Auth0, Cognito or Passport? Why build this yourself?',
          modelAnswer:
            "It was a trade of control, cost and learning against operational risk. A hosted identity provider gives you MFA, breached-password detection, social logins and a security team behind it, and for a real product with a small team that's often the right call.\n\nI built it in-house for three reasons. It's a portfolio and learning project, and understanding session, token and revocation design is the point. The data model needs identity tied tightly to workspaces and roles in Postgres. And the feature set is small: email and password plus Google. I used libraries for the hard crypto, `bcryptjs` and `jsonwebtoken`, and I didn't write my own limiter store.\n\nThe cost is that I own the risks: no MFA, no breached-password check, no account recovery beyond email, and the weak spots I listed. If it had paying customers I'd move to Cognito, since the stack is on AWS, and keep my users table keyed by the provider's `sub`. Passport wouldn't have helped much, because the interesting decisions are in sessions and linking.\n\nIf pushed: migration would mean losing instant revocation unless I kept a session check.",
          keyPoints: [
            'Hosted IdPs give MFA, breach checks, social logins and a security team',
            'In-house for learning, tight Postgres integration, small feature set',
            'Libraries for crypto; own the sessions and policy risk',
            'Would migrate to Cognito for paying customers; key users on sub',
            'Be honest that the project is a portfolio project, not a product with customers',
          ],
        },
        {
          id: 'aas-buildvsbuy-2',
          kind: 'mcq',
          bridge: 'What would production need.',
          interviewer: 'Which set best describes what you would add before charging customers?',
          options: [
            { text: 'A bigger bcrypt cost and nothing else.', why: 'Cost alone is not the gap; MFA, notifications and throttling matter more.' },
            { text: 'MFA (TOTP and WebAuthn), breached-password checks, per-account throttling, an audit log, absolute session lifetimes, and password-changed and new-device emails.', why: 'Correct. That is the list the project itself names as not implemented.' },
            { text: 'Switch from HS256 to a longer secret only.', why: 'A longer secret is good hygiene, but it is not a feature set.' },
            { text: 'Remove Redis.', why: 'Removing Redis would remove revocation, which is a core property.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-buildvsbuy-3',
          kind: 'open',
          bridge: 'Pick one and design it.',
          interviewer: 'How would you add TOTP-based MFA to this design?',
          modelAnswer:
            "I'd store an encrypted per-user TOTP secret and hashed recovery codes. Enrolment shows a QR, and the user confirms with a code before it's enabled. At login, after the password check passes, I wouldn't issue a normal session. I'd issue a short-lived pending-MFA state in Redis, and only after a valid six-digit code, accepting a window of one step either side, create the real session with an `mfa: true` field in the session hash.\n\nSensitive actions such as changing the password or email would require a recent authentication: store `authenticatedAt` in the session and require re-verification if it's older than, say, 15 minutes. The code attempts need their own rate limit keyed on the account, because a six-digit code is guessable without throttling.\n\nBecause the session record is the single source of truth, I wouldn't need to change the token format, which is the payoff of server-side state. For passkeys I'd use a WebAuthn library and keep the challenge in Redis with a short TTL.\n\nIf pushed: this is a security-critical change, so it gets failing tests first and a security review.",
          keyPoints: [
            'Encrypted TOTP secret, hashed recovery codes, confirmed enrolment',
            'Pending-MFA state before the real session exists',
            'mfa flag and authenticatedAt in the session hash for step-up',
            'Per-account rate limit on code attempts',
            'Passkeys via a WebAuthn library, challenge in Redis',
          ],
        },
      ],
      takeaway: 'Give an honest build-versus-buy reason, own the risks out loud, and know the migration path.',
    },
    {
      id: 'aas-testing',
      title: 'Testing auth against real Redis and Postgres',
      level: 'core',
      setup: 'The interviewer wants to know why you believe the concurrency claims, and how strong the tests really are.',
      steps: [
        {
          id: 'aas-testing-1',
          kind: 'open',
          interviewer: 'How do you test the auth system, and what gives you confidence about the concurrency guarantees?',
          modelAnswer:
            "The auth tests run against real infrastructure, not mocks. Vitest's global setup starts Postgres 16 and Redis 7 containers with testcontainers, runs the real Drizzle migrations and exports the connection URLs. The integration tests exercise the services directly: session creation, TTL expiry by shortening the TTL and waiting, the stale set member case, bulk invalidation scoping, compare-and-rotate with its three outcomes, and two concurrency tests. Two concurrent rotations with the same hash give exactly `rotated` and `reused`, and two concurrent `GETDEL` consumers give exactly one winner.\n\nService-level tests cover reuse detection end to end, the pre-hijacking reclaim, reset round trips by spying on the email provider to capture the raw token, and cross-user revoke returning 404.\n\nGaps: no timing test for enumeration, no test that the index TTL tracks rotation, no Redis-down test, and the e2e reset test doesn't complete a reset over HTTP.\n\nIf pushed: I haven't re-run the suite as part of writing this answer, and I'd say so if asked about current status.",
          keyPoints: [
            'testcontainers with real Postgres and Redis, real migrations',
            'Two Promise.all concurrency tests pin the atomic primitives',
            'Service-level reuse, reclaim, reset and 404 tests',
            'Name the gaps: timing, index TTL, Redis-down, full reset over HTTP',
            '[confirm: current CI status of the suite before quoting it]',
          ],
        },
        {
          id: 'aas-testing-2',
          kind: 'mcq',
          bridge: 'Why not a mock.',
          interviewer: 'Why use a real Redis rather than an in-memory fake?',
          options: [
            { text: 'Fakes are never available.', why: 'Fakes exist; the issue is fidelity.' },
            { text: 'The guarantees under test, Lua atomicity, GETDEL, SET with GET and TTL expiry, are server behaviour that a fake reimplements and can get wrong or not support at all.', why: 'Correct. The tests would prove the fake, not Redis.' },
            { text: 'Real Redis is faster to start.', why: 'It is slower (containers); the benefit is fidelity.' },
            { text: 'Mocks cannot return strings.', why: 'They can; that is not the reason.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-testing-3',
          kind: 'code-fill',
          bridge: 'Show me the race test.',
          interviewer: 'Fill in the assertion for two concurrent rotations with the same expected hash.',
          lang: 'typescript',
          template: `const outcomes = await Promise.all([
  compareAndRotateSessionToken(sessionId, "current", "next-a"),
  compareAndRotateSessionToken(sessionId, "current", "next-b"),
]);
expect(outcomes.___()).toEqual(["reused", "rotated"]);`,
          blanks: [['sort']],
          explanation: 'sort() makes the assertion independent of which call won. Exactly one is rotated and the other reused. This proves the script logic but both commands share one connection, so a multi-client load test would be stronger.',
        },
        {
          id: 'aas-testing-4',
          kind: 'open',
          bridge: 'Challenge the test.',
          interviewer: 'Is a two-call Promise.all really a concurrency test?',
          modelAnswer:
            "Not a strong one, and I'd say so. Both calls go over the same ioredis connection, and Redis serialises commands anyway, so it proves the script's logic is a correct compare-and-swap more than it stress-tests concurrency. It would still catch a regression where someone replaces the script with a read followed by a write, because that version would let both through only if the two reads interleave, which a single connection can actually produce when the commands are pipelined.\n\nA stronger test uses many parallel clients on separate connections, hammering the same session with hundreds of refreshes of one token and asserting that exactly one succeeds and the rest return `reused`. I'd also add a property-style test that after any interleaving there is at most one valid successor.\n\nThe limits are time and flakiness: those tests need real containers and sometimes sleeps, and sleeps like my 1.1 second one hide bugs, which is what happened with the same-second token issue.\n\nIf pushed: I wouldn't claim more confidence than the tests give. They pin the logic, not production load behaviour.",
          keyPoints: [
            'Same connection and serial Redis: proves logic more than concurrency',
            'It would still catch a regression to read-then-write if commands pipeline',
            'Stronger: many connections and hundreds of parallel refreshes of one token',
            'Sleeps hide bugs (the 1.1 s same-second issue)',
            'Do not overclaim: tests pin logic, not production load',
          ],
        },
      ],
      takeaway: 'Real infrastructure tests pin the atomic primitives, but name their limits and the gaps you know about.',
    },
    {
      id: 'aas-authenticate',
      title: 'What the authenticate middleware does and does not guarantee',
      level: 'core',
      setup: 'The final chain returns to the per-request path, and asks how a developer could silently leave a route open.',
      steps: [
        {
          id: 'aas-authenticate-1',
          kind: 'open',
          interviewer: 'What does the authenticate middleware guarantee about req.user, and what does it not?',
          modelAnswer:
            "It guarantees that the bearer token is a well-formed HS256 JWT signed with the access secret, with the expected audience and not expired. Then it loads the user and checks they exist and are active, and loads the Redis session and checks it exists, is marked valid and belongs to the same user id. Only then is `req.user` set to `{ id, sessionId }`.\n\nIt does not guarantee anything about authorisation: whether the user belongs to the workspace in the URL, or their role, is checked afterwards by the role guards. It doesn't check email verification. It doesn't extend the session TTL, so an access-token-only client isn't kept alive. And it can't protect against a stolen token whose session is still live.\n\nA request costs one HMAC verify, one Postgres primary key read and one Redis `HGETALL`. The user read uses `select()` with no columns, so it also loads the password hash every time; I'd select only `id` and `isActive`.\n\nIf pushed: the failure paths are all 401, with distinct messages, and there's no `WWW-Authenticate` header, which strict RFC 6750 clients would expect.",
          keyPoints: [
            'Verified signature, audience, expiry; user exists and active; session exists, valid, same user',
            'Does not decide authorisation, email verification or extend TTL',
            'Cost: HMAC + Postgres PK read + Redis HGETALL',
            'select() loads the password hash needlessly',
            'All failures 401; no WWW-Authenticate header',
          ],
        },
        {
          id: 'aas-authenticate-2',
          kind: 'code-bug',
          bridge: 'Review this new router.',
          interviewer: 'A new router was added. What is the problem?',
          code: {
            lang: 'typescript',
            caption: 'app.ts after a teammate adds a reports router.',
            source: `app.use(apiLimiter);
app.use(\`\${BASE_PATH}/auth\`, authRoutes);
app.use(\`\${BASE_PATH}/workspace\`, authenticate, workspaceRoutes);
app.use(\`\${BASE_PATH}/project\`, authenticate, projectRoutes);
app.use(\`\${BASE_PATH}/reports\`, reportRoutes);`,
          },
          bugLines: [5],
          explanation: 'The reports router is mounted without authenticate, so every endpoint under it is public. Because protection is added per prefix, forgetting it is a silent hole. Deny-by-default (global authenticate with an explicit public allow-list) or a route-table test would catch it.',
          fixedSource: `app.use(\`\${BASE_PATH}/reports\`, authenticate, reportRoutes);`,
        },
        {
          id: 'aas-authenticate-3',
          kind: 'mcq',
          bridge: 'Choose the safer pattern.',
          interviewer: 'Which approach best protects against someone forgetting authenticate on a new route?',
          options: [
            { text: 'Code review will catch it.', why: 'Review helps but is exactly what fails silently; you want a mechanical guard.' },
            { text: 'Mount authenticate globally and explicitly allow-list the public paths, plus a route-table test asserting 401 without a header.', why: 'Correct. Deny-by-default makes the safe path the default.' },
            { text: 'Rely on the rate limiter.', why: 'A limiter throttles requests; it does not authenticate them.' },
            { text: 'Rename routes to look internal.', why: 'Obscurity is not access control.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aas-authenticate-4',
          kind: 'open',
          bridge: 'Last one: how do you choose status codes.',
          interviewer: 'How do you decide between 401, 404 and 400 inside auth, and why no 403?',
          modelAnswer:
            "I use status codes to express what the caller is allowed to learn. Anything about who you are is a 401 with a generic message: bad credentials, bad or expired tokens, a revoked session, a failed OAuth state, an invalid reset token. A lookup where existence mustn't leak is a 404: revoking a session that isn't yours looks identical to revoking one that doesn't exist. Problems with the caller's own input, a missing field, a weak password or a malformed UUID, are a 400 with field-level messages, which is fine because it describes their own input. Rate limiting is a 429.\n\nI don't use 403 inside auth because forbidden means I know who you are and you may not, which is the RBAC layer's job.\n\nThere's one inconsistency: if an account row had no user, login would return a 404 from `verifyUserService`, but the cascading foreign key makes that practically unreachable.\n\nIf pushed: the several distinct 401 messages in the middleware, like session not found or user not active, only show up to someone who already holds a validly signed token.",
          keyPoints: [
            '401 for identity problems; 404 where existence must not leak; 400 for the caller\'s own input; 429 for limits',
            'No 403 in auth: that belongs to RBAC',
            'Distinct 401 messages need a validly signed token to see',
            'Name the unreachable 404 inconsistency',
          ],
        },
      ],
      takeaway: 'Authentication guarantees identity and a live session, not permission. Make protection the default, not a per-route habit.',
    },
  ],
}
