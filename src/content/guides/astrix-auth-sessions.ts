import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: 'astrix-auth-sessions',
  intro:
    "This chapter explains how AstriX, a Jira-style project manager built as an Express + TypeScript API with Postgres, Redis and a React SPA, decides on every request who is calling and whether their login is still alive. It starts from zero (what a password hash, a JWT, a cookie and a session are), then walks the real code: bcrypt passwords, a 15 minute access JWT kept in browser memory, a 7 day single-use refresh JWT in an HttpOnly cookie, a Redis session record that makes logout and theft response instant, Google OAuth with an account-linking policy, one-time reset links, and Redis-backed rate limiting. Every pattern is explained by its mechanism and by the attack it exists to stop, then checked against OWASP cheat sheets, RFC 9700, RFC 8725, the Redis documentation and MDN. The code is the author's own, so the chapter keeps its honest gaps (a session index that can expire early, no absolute session lifetime, a refresh endpoint that turns a Redis outage into a logout) because knowing your own weak spots is the strongest thing you can bring to an interview. Nothing here claims production traffic; AstriX is a portfolio project and the numbers are arithmetic, not measurements of real users.",
  readingMinutes: 50,
  sections: [
    {
      id: 'orientation',
      title: '1. What problem authentication solves, and the shape of the AstriX answer',
      blocks: [
        {
          type: 'p',
          text: "HTTP is stateless: the server sees a request, answers it, and forgets. Yet a project manager has to know that this request is from Priya, that Priya may enter this workspace, and that she logged in on her laptop an hour ago and has not clicked log out. Authentication (who are you) is the first half; authorisation (what may you do) is the second and lives in the RBAC layer covered in the next chapter. Everything here is the first half.",
        },
        {
          type: 'p',
          text: "There are two classic ways to remember a login. In a **server-side session**, the server stores a record and hands the browser an opaque random id; each request carries the id and the server looks it up. Revoking a login is deleting the record. In a **stateless token** design, the server signs a small document (a JWT) saying who you are and when it expires, and later trusts any request carrying a valid signature without looking anything up. That scales without a shared store, but you cannot take a token back before it expires.",
        },
        {
          type: 'p',
          text: "AstriX sits deliberately in the middle. The browser holds signed JWTs, but each JWT carries a `sessionId`, and a Redis record under that id decides whether the login is still alive. The signature is a cheap first filter; the Redis record gives instant revocation. The honest cost is that every authenticated request does a Redis read and a Postgres read, so most of the stateless benefit is gone. The author says so out loud, and so should you.",
        },
        {
          type: 'code',
          lang: 'text',
          caption:
            'The whole system on one page. Notice that Redis holds three unrelated kinds of state (sessions, one-time tokens, rate-limit counters) and sits on the path of every request.',
          source: `                       +-------------------------------+
 Browser (React SPA)   |  Express app                  |
 - access JWT: memory  |  helmet -> pino -> metrics    |
 - refresh JWT: cookie |  -> json -> cookieParser      |
   (HttpOnly, Lax)     |  -> cors(credentials)         |
        |  HTTPS       |  -> apiLimiter (Redis)        |
        +------------->|  -> /api/auth/* (own limiters)|
                       |  -> authenticate -> routers   |
                       +---------+----------+----------+
                                 |          |
                  +--------------+          +-----------------+
                  v                                           v
        +-------------------+                +------------------------+
        | Postgres (Drizzle)|                | Redis (ioredis)        |
        | users, accounts,  |                | session:<uuid>   HASH  |
        | workspaces, ...   |                | user:<id>:sessions SET |
        +-------------------+                | pwreset:* emailverify:*|
                                             | ratelimit:<name>:<ip>  |
                                             +------------------------+`,
        },
        {
          type: 'terms',
          items: [
            { term: 'Authentication / authorisation', meaning: 'Authentication proves who a caller is. Authorisation decides what that caller may do. Mixing them up is the most common beginner mistake in security reviews.' },
            { term: 'Hash vs encryption', meaning: 'A hash is one-way: you cannot recover the input. Encryption is reversible with a key. Passwords and stored tokens are hashed, never encrypted, so a database leak does not hand over the originals.' },
            { term: 'Salt', meaning: 'A random value mixed into each password hash so two users with the same password get different hashes and precomputed tables are useless. It is not secret; bcrypt stores it inside the hash string.' },
            { term: 'JWT (JSON Web Token)', meaning: 'Three base64url parts joined by dots: header, payload, signature. It is signed, not encrypted: anyone can read the payload, only the key holder can create or change it (RFC 7519).' },
            { term: 'HS256', meaning: 'HMAC with SHA-256 using one shared secret. Whoever can verify a token can also forge one, which is fine when one service both issues and checks tokens.' },
            { term: 'Access token / refresh token', meaning: 'The access token travels on every request and is short-lived. The refresh token is long-lived, sent to one endpoint only, and is used to get a new access token.' },
            { term: 'Rotation / reuse detection', meaning: 'Rotation: every refresh issues a new refresh token and kills the old one. Reuse detection: if an already-spent token shows up again, assume it was stolen and revoke the login (RFC 9700 section 4.14.2).' },
            { term: 'Session', meaning: 'A server-side record of one login on one device. In AstriX it is a Redis hash keyed by a random UUID, and both JWTs carry that UUID.' },
            { term: 'Allowlist vs denylist', meaning: 'Allowlist: deny unless a live session exists (AstriX). Denylist: allow unless the token was explicitly revoked. An allowlist fails closed when state is lost.' },
            { term: 'Atomic', meaning: 'Happens as one indivisible step that no other client can interleave with. Redis commands, Lua scripts and GETDEL are atomic; two separate commands from Node are not.' },
            { term: 'TOCTOU', meaning: 'Time-of-check to time-of-use race: you check a condition, then act, and the world changes in between. Compare-and-swap scripts exist to close it.' },
            { term: 'Fail closed / fail open', meaning: 'What a control does when its dependency breaks. Fail closed denies; fail open allows. Auth should fail closed, but a rate limiter arguably should not take the whole API down with it.' },
          ],
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Where the code lives',
          text: "Everything is under backend/src: services/auth.service.ts, services/redis/session.service.ts, services/redis/token.service.ts, utils/jwt.ts, utils/rate-limiter.ts, controllers/auth.controller.ts, routes/auth.route.ts, middlewares/auth.middleware.ts and providers/google.provider.ts. Line numbers in the interview guide this chapter is based on had drifted by a few lines in places, so this chapter names functions instead of line numbers. Every snippet was re-read against the repository (section 11 lists what was checked).",
        },
      ],
    },
    {
      id: 'passwords',
      title: '2. Passwords: bcrypt, the dummy hash, and what the validation rules get wrong',
      blocks: [
        {
          type: 'p',
          text: "The attacker that matters for password storage is the one who steals the users table: a SQL injection, a leaked backup, a careless insider. They now guess offline at whatever speed their hardware allows. An ordinary hash such as SHA-256 is built to be fast, so a GPU tries billions of guesses per second. A password hash is built to be slow and tunable, so each guess costs real work.",
        },
        {
          type: 'p',
          text: "bcrypt is such a function. Its cost parameter is a power of two: cost 10 means 2^10 = 1,024 rounds of its expensive key setup, and every +1 doubles the work. The salt is generated per hash and the output string `$2b$10$<22 chars salt><31 chars hash>` carries version, cost and salt, so `compare(plain, stored)` needs no separate salt column. AstriX uses `bcryptjs` (pure JavaScript, not the native addon) at cost 10 through two tiny helpers.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/bcrypt.ts. Two functions are the whole password layer: no pepper, no rehash-on-login path, and the cost is a default argument.',
          source: `import bcrypt from "bcryptjs";

export const hashValue = async (value: string, saltRounds: number = 10) =>
  await bcrypt.hash(value, saltRounds);

export const compareValue = async (value: string, hashedValue: string) =>
  await bcrypt.compare(value, hashedValue);`,
        },
        {
          type: 'p',
          text: "On cost 10, the references are clear. OWASP's Password Storage Cheat Sheet says to prefer Argon2id (minimum 19 MiB of memory, 2 iterations, 1 degree of parallelism), then scrypt, and for bcrypt a work factor 'as large as verification server performance will allow, with a minimum of 10'. It also notes bcrypt's 72-byte input limit and warns that pre-hashing to dodge it is risky because of null bytes and password shucking. So cost 10 sits exactly at the floor, and the honest answer to would-you-change-it is yes: Argon2id with a lazy rehash on login, and at least the native bcrypt binding in the meantime.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what cost 10 costs in the pure-JS library',
          text: "I ran bcryptjs 3.0.3 from the repository's node_modules against the code's own dummy hash with a synchronous compare: it reported 10 rounds and took 127 ms on one run on a laptop (one measurement, not a benchmark). At about 127 ms of CPU per compare, one Node process could verify roughly 1000 / 127 = 7.9 logins per second if it did nothing else. A burst of 100 simultaneous logins is 100 x 127 ms = 12.7 s of main-thread CPU. The async API slices that work so the loop is not frozen, but it is not free: every other request on that task slows down. Raising the cost to 12 would be 4x the work, about half a second per login. Native bcrypt runs in the libuv thread pool and keeps the event loop free, which is the cheap first fix.",
        },
        {
          type: 'p',
          text: "Login has a second, subtler problem than speed: **which code path ran**. If an unknown email returns immediately and a known email runs bcrypt, response time reveals whether an account exists. OWASP's Authentication Cheat Sheet calls this out: return the same message and status for every failure, and do not skip password hashing for unknown users. AstriX runs a compare against a precomputed cost-10 dummy hash in the unknown-email branch.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/auth.service.ts, verifyUserService (trimmed). The unknown-email branch burns the same bcrypt time, then throws the identical 401. Notice the third branch: a null passwordHash skips bcrypt, so it is fast.',
          source: `const DUMMY_PASSWORD_HASH =
  "$2b$10$uoY4NVy6Uns2Luc7jnt9P.hOJUVlz40gP0G0Aunbvk.3vZ3w642ei";

export const verifyUserService = async ({ email, password }) => {
  const account = await findAccountByProviderService("EMAIL", email);

  if (!account) {
    await compareValue(password, DUMMY_PASSWORD_HASH);
    throw new UnauthorizedException("Invalid email or password");
  }

  const [user] = await db.select().from(users).where(eq(users.id, account.userId));
  if (!user) throw new NotFoundException("User not found for the given account");

  const isMatch = user.passwordHash ? await compareValue(password, user.passwordHash) : false;
  if (!isMatch) throw new UnauthorizedException("Invalid email or password");

  await db.update(users).set({ lastLogin: new Date() }).where(eq(users.id, user.id));
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
};`,
        },
        {
          type: 'list',
          items: [
            "Lookup goes through the accounts table (provider EMAIL, providerId = email), not users.email. That is how the system tells an identity that can use a password from one that exists only through Google.",
            "The dummy hash is a valid bcrypt string at cost 10 (the library reports 10 rounds for it), so the work really is equal. The remaining timing gaps are the extra user SELECT in the real branch (sub-millisecond next to ~100 ms of bcrypt) and the null-passwordHash branch, which skips bcrypt entirely. The e2e test pins that the two 401 messages are identical; no test measures time.",
            "The message equality is the part that is tested. The timing parity is the part that is argued. Say which is which.",
          ],
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Where the validation rules disagree with current guidance',
          text: "The zod password schema requires 8+ characters with an upper-case letter, lower-case letter, digit and special character, has no maximum length, and the login schema reuses it. OWASP's Authentication Cheat Sheet discourages composition rules, wants a maximum of at least 64 characters, and prefers screening against breached-password lists and a minimum length (15 without MFA, 8 with). Separately, bcrypt silently truncates at 72 bytes, so an unbounded schema means two long passphrases sharing their first 72 bytes verify against the same hash. The coupling in loginSchema is a real defect: login should only demand a non-empty string, otherwise tightening the policy later locks out old users and the 400-versus-401 difference leaks the policy. Fix list: login = presence only, cap at 72 bytes (or switch algorithms), drop the composition regexes in favour of length plus a breached-password check.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: why refresh and reset tokens use SHA-256 and not bcrypt',
          text: "A slow hash exists to protect low-entropy secrets (human passwords) from brute force. A reset token is 32 bytes from crypto.randomBytes, 256 bits, so there is nothing to brute-force; a fast hash is enough to make a leaked Redis dump useless for replay, and it keeps the refresh hot path cheap. OWASP's Forgot Password Cheat Sheet says tokens must be CSPRNG-generated, single use and stored securely (it defers to the Password Storage sheet and gives no length), which is what AstriX does. The rule to remember: slow hash for guessable secrets, fast hash for random ones.",
        },
      ],
    },
    {
      id: 'tokens',
      title: '3. JWTs: anatomy, signing, and the access/refresh split',
      blocks: [
        {
          type: 'p',
          text: "A JWT is `base64url(header).base64url(payload).base64url(signature)`. For HS256 the signature is HMAC-SHA256 over the first two parts with a secret. Because it is deterministic, the same header, payload and secret always produce the same bytes. Hold that thought; it matters in section 5.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/jwt.ts (trimmed). Note algorithms: ["HS256"] on verify: the allow-list is pinned by the server, not read from the token header.',
          source: `const defaults: SignOptions = {
  audience: ["user"],
  algorithm: "HS256",
};

export const accessTokenSignOptions = {
  expiresIn: config.JWT.ACCESS_TOKEN_EXPIRES_IN || "15m",
  secret: config.JWT.ACCESS_TOKEN_SECRET,
};
export const refreshTokenSignOptions = {
  expiresIn: config.JWT.REFRESH_TOKEN_EXPIRES_IN || "7d",
  secret: config.JWT.REFRESH_TOKEN_SECRET,
};

export const verifyJwtToken = <T extends object>(token, secret, options?) => {
  try {
    const payload = jwt.verify(token, secret, {
      audience: ["user"],
      algorithms: ["HS256"],
      ...options,
    }) as T;
    return { valid: true, payload };
  } catch (error) {
    const name = (error as { name?: string } | undefined)?.name;
    return { valid: false, error: name === "TokenExpiredError" ? "Token expired" : "Invalid token" };
  }
};`,
        },
        {
          type: 'list',
          items: [
            "**Two secrets, one audience.** Access and refresh tokens are signed with different secrets from the environment. An access token fails verification under the refresh secret and the reverse (a unit test pins it). The audience is the same fixed array for both, so it does not distinguish them; the separate secrets do the work. RFC 8725 (JWT best current practice) section 3.12 asks that different kinds of JWT have mutually exclusive validation rules, using distinct typ, aud, keys or issuers. Separate keys satisfy that; a typ or use claim would be a second line of defence.",
            "**Algorithm pinning.** RFC 8725 section 3.1 says libraries must let callers specify allowed algorithms and reject the rest, and section 3.2 says the none algorithm must not be consumed unless explicitly requested. OWASP's JWT cheat sheet says to make sure alg none is not accepted. AstriX pins HS256 on verify, which closes none and HS/RS confusion.",
            "**Secret strength.** OWASP's JWT cheat sheet wants an HMAC secret from a secure generator, at least as long as the hash output (256 bits for HS256) and with at least 160 bits of entropy; RFC 8725 section 3.5 says not to use human-memorable passwords as HMAC keys. The code enforces nothing about secret length (getEnv only checks presence), and the production boot guard does not list the JWT secrets. That is a one-line improvement.",
            "**Claims.** The payload is userId, sessionId, aud, iat, exp. No iss, sub, jti or nbf. The client decodes the payload without verifying to highlight this device in the session list; that is a UI hint only, because a JWT is readable by anyone.",
          ],
        },
        {
          type: 'p',
          text: "Two tokens exist because two wants conflict. A token that travels on every request has the most exposure, so it should live minutes. But making a user log in every 15 minutes is unacceptable, so something long-lived must exist; that something should travel rarely and to exactly one endpoint. So the access token (15 minutes) rides in an Authorization header and lives in browser memory only, and the refresh token (7 days) rides in an HttpOnly cookie that the browser attaches only to the API origin. The refresh token is the crown jewel, which is why it gets rotation, reuse detection and a server-side record.",
        },
        {
          type: 'table',
          caption: 'Where each credential lives and how it travels. Compare the exposure columns, not just the lifetimes.',
          head: ['Credential', 'Lifetime', 'Client storage', 'Sent how', 'Readable by page JS'],
          rows: [
            ['Access JWT', '15 min (JWT_ACCESS_TOKEN_EXPIRES_IN)', 'Zustand memory, no persist middleware', 'Authorization: Bearer on every API call', 'Yes, while the page is open'],
            ['Refresh JWT', '7 days (JWT_REFRESH_TOKEN_EXPIRES_IN)', 'HttpOnly cookie refresh_token', 'Cookie, automatically, to the API host', 'No'],
            ['Session record', '7 days sliding in Redis (hard-coded)', 'Server only', 'Looked up by sessionId in either JWT', 'No'],
            ['OAuth state', '10 min', 'HttpOnly cookie google_oauth_state', 'Cookie on the Google callback', 'No'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: statelessness, denylists and why AstriX checks Redis every time',
          text: "OWASP's JWT cheat sheet says a consumer who needs revocation may keep a denylist keyed on jti and iss, and warns against keying it on the raw token or its SHA-256 because of JWT malleability; it also notes a denylist makes sessions less stateless. AstriX picks the opposite polarity: an allowlist, where the session must exist. That fails closed (lose the state and everyone is logged out rather than revoked tokens coming back to life), at the price of a Redis read per request. One consequence of hashing the whole token for the stored refresh hash: an exactly-equal-string rule is what makes single use work, so any string that differs from the current token, even one that still verifies, is classed as reuse and kills the session.",
        },
      ],
    },
    {
      id: 'sessions',
      title: '4. The Redis session store: data modelling, TTLs and atomic writes',
      blocks: [
        {
          type: 'p',
          text: "A session is one login on one device. Redis suits it: small, hot, short-lived, needs expiry. There is no cleanup cron, because a key with a TTL disappears on its own. Each session is a **hash** at `session:<uuid>`, and a **set** at `user:<userId>:sessions` lists a user's session ids, because Redis has no secondary indexes and you cannot answer all sessions of user U without scanning the keyspace.",
        },
        {
          type: 'table',
          caption: 'Redis keys written by the auth layer, as the code actually writes them.',
          head: ['Key', 'Type', 'TTL', 'Purpose'],
          rows: [
            ['session:<uuid>', 'HASH: userId, userAgent, ipAddress, isValid="1", refreshTokenHash, createdAt', '7 days, reset on each rotation', 'One login on one device'],
            ['user:<userId>:sessions', 'SET of session ids', '7 days, reset ONLY when a session is created', 'Index for list and revoke-all'],
            ['pwreset:<sha256(token)>', 'STRING -> userId', '30 min default', 'Reset link, hash only'],
            ['pwreset:user:<userId>', 'STRING -> current hash', 'same', 'Pointer so a newer link kills the older'],
            ['emailverify:<sha256(token)> and emailverify:user:<userId>', 'STRING', '24 h default', 'Same machinery for verification'],
            ['ratelimit:<name>:<ip>', 'STRING counter', '15 min window', 'Fixed-window counters, one prefix per limiter'],
          ],
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/redis/session.service.ts, createSession. MULTI/EXEC makes the four commands one isolated unit, so nobody sees a session without its index entry or a hash without a TTL.',
          source: `const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // matches JWT_REFRESH_TOKEN_EXPIRES_IN default

export const createSession = async (params) => {
  const sessionId = randomUUID();
  const key = "session:" + sessionId;

  await redis
    .multi()
    .hset(key, {
      userId: params.userId,
      userAgent: params.userAgent ?? "",
      ipAddress: params.ipAddress ?? "",
      isValid: "1",
      refreshTokenHash: params.refreshTokenHash,
      createdAt: new Date().toISOString(),
    })
    .expire(key, SESSION_TTL_SECONDS)
    .sadd(userSessionsKey(params.userId), sessionId)
    .expire(userSessionsKey(params.userId), SESSION_TTL_SECONDS)
    .exec();

  return sessionId;
};`,
        },
        {
          type: 'list',
          items: [
            "**Why a hash and not JSON.** Fields update individually and the Lua script in section 5 reads two fields and writes one without parsing anything.",
            "**randomUUID() is 122 random bits.** OWASP's Session Management Cheat Sheet asks for at least 64 bits of entropy from a CSPRNG for session ids, and prefers 128 or more for custom ones. A v4 UUID is just above 120 bits, so unguessable for this purpose.",
            "**MULTI/EXEC is isolation, not rollback.** The Redis transactions page is explicit: commands run contiguously and no other client is served in the middle, but if a command fails after EXEC the others still run, and Redis does not support rollback. For these commands on correct types that is fine. When you need conditional logic you need Lua (section 5) or WATCH.",
            "**A SET has no per-member TTL.** The code expires the whole set with the newest session so the index cannot outlive every session it points at. That comment is correct and also the seed of the bug in section 5.",
            "**Three numbers must agree and only one is configurable.** The JWT lifetime comes from env, but SESSION_TTL_SECONDS and the cookie maxAge are hard-coded to 7 days. Set JWT_REFRESH_TOKEN_EXPIRES_IN=30d and the session still dies at 7.",
          ],
        },
        {
          type: 'p',
          text: "Creating a session has a chicken-and-egg step. The JWT must contain the sessionId, but the session record must contain the hash of the refresh JWT. The code writes the session with an empty hash, signs both tokens with the new id, then writes the real hash with a second command. In that window no token can hash to the empty string, so a refresh would be classed as reuse, but nobody holds a token yet. If the process dies between the writes, an orphan session sits in the device list until its TTL and cannot be used. The cleaner shape is to generate the UUID in the service first, sign, then create the record in one MULTI with the final hash.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: idle and absolute timeouts',
          text: "OWASP's Session Management Cheat Sheet separates an idle timeout (closes after inactivity) from an absolute timeout (closes after a fixed maximum regardless of activity), says both must be enforced server-side, and notes an attacker who hijacks a session can keep it alive with periodic activity if only an idle timeout exists. It cites NIST AAL2 bounds of 24 hours overall and 1 hour inactivity as an example. AstriX has only the sliding half: every refresh adds 7 days, so a device used at least weekly never expires. Adding an absolute cap means comparing now with the createdAt field the hash already stores, ideally inside the Lua script so it stays atomic with rotation.",
        },
      ],
    },
    {
      id: 'rotation',
      title: '5. Refresh rotation and reuse detection: the heart of the design',
      blocks: [
        {
          type: 'p',
          text: "Suppose an attacker steals your refresh token. With a plain long-lived refresh token they can mint access tokens until it expires and you would never know. **Rotation** changes that: each refresh returns a new refresh token and invalidates the old one. Now a stolen token T1 can be spent only once. Whoever spends it second presents a spent token. The server cannot tell the thief from you, so RFC 9700 section 4.14.2 says it revokes the active refresh token and forces re-authentication. AstriX's version: delete the whole session.",
        },
        {
          type: 'p',
          text: "The check must be **atomic**. As two commands (read the stored hash, then write the new one) two requests carrying T1 can both read a matching hash, both pass, and both write, which issues two valid successors and defeats single use. The Redis scripting docs state the guarantee that makes a Lua script a fix: Redis guarantees atomic execution and blocks all other server activity for the script's whole runtime. The script below is a compare-and-swap.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/redis/session.service.ts. One key in KEYS, three arguments in ARGV. HGET on a missing key is false in Lua, never equal to the string 1, so a deleted session returns invalid.',
          source: `const COMPARE_AND_ROTATE = \`
if redis.call('HGET', KEYS[1], 'isValid') ~= '1' then return 'invalid' end
if redis.call('HGET', KEYS[1], 'refreshTokenHash') ~= ARGV[1] then return 'reused' end
redis.call('HSET', KEYS[1], 'refreshTokenHash', ARGV[2])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'rotated'
\`;

export type RotationOutcome = "rotated" | "reused" | "invalid";

export const compareAndRotateSessionToken = async (sessionId, expectedRefreshTokenHash, newRefreshTokenHash) =>
  (await redis.eval(
    COMPARE_AND_ROTATE,
    1,
    "session:" + sessionId,
    expectedRefreshTokenHash,
    newRefreshTokenHash,
    SESSION_TTL_SECONDS
  )) as RotationOutcome;`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/auth.service.ts, refreshAccessTokenService. Both new tokens are signed before the script runs because the script needs the successor hash as ARGV[2]; a rejected request wastes two HMACs.',
          source: `export const refreshAccessTokenService = async (refreshToken: string) => {
  const result = verifyJwtToken<TokenPayload>(refreshToken, refreshTokenSignOptions.secret);
  if (!result.valid) throw new UnauthorizedException(result.error);

  const { userId, sessionId } = result.payload;

  const session = await getSession(sessionId);
  if (!session || session.isValid !== "1") {
    throw new UnauthorizedException("Session expired or invalid");
  }

  const accessToken = signJwtToken<TokenPayload>({ userId, sessionId }, accessTokenSignOptions);
  const rotatedRefreshToken = signJwtToken<TokenPayload>({ userId, sessionId }, refreshTokenSignOptions);

  const outcome = await compareAndRotateSessionToken(
    sessionId,
    hashToken(refreshToken),
    hashToken(rotatedRefreshToken)
  );
  if (outcome === "reused") {
    await invalidateSession(sessionId, userId);
    throw new UnauthorizedException("Refresh token reuse detected. Please log in again.");
  }
  if (outcome === "invalid") throw new UnauthorizedException("Session expired or invalid");

  return { accessToken, refreshToken: rotatedRefreshToken };
};`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: a theft, traced step by step',
          text: "Priya logs in at 09:00. The session s1 stores H0 = sha256(T0). A thief copies T0 from a compromised device. At 09:10 the SPA refreshes with T0: the script sees stored H0 equal to sha256(T0), swaps in H1 = sha256(T1), returns rotated, and Priya's browser now holds T1. At 09:12 the thief presents T0. The signature and expiry are fine, the session exists, but the script compares stored H1 with sha256(T0) = H0, returns reused, and the service deletes the session hash and its index entry. The thief gets a 401. At 09:25 Priya's access token expires and she presents T1: the session is gone, so she also gets 401 and must log in again. Theft was detected at the second use by either party, and the cost to Priya is one forced login. Had the thief refreshed first at 09:05, Priya's 09:10 refresh with T0 would be the spent one and the outcome is the same: both are cut off. What the design cannot do is tell you which one was the thief.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the same-second hole, reproduced',
          text: "The integration test sleeps 1100 ms before refreshing, and the reason is real. I signed two refresh-shaped tokens (same payload, same secret, audience, HS256, 7d) back to back with the repository's jsonwebtoken 9.0.3 and compared them: the two strings were byte-identical, because iat has one-second resolution (NumericDate is seconds) and HMAC is deterministic. Adding a jwtid option made them differ. So a refresh within the same wall-clock second as issuance produces newHash equal to oldHash: the rotation is a no-op and the old token stays valid, breaking single use. Real SPAs rarely refresh within a second of login, but the guarantee is not unconditional. The fix is one line: sign refresh tokens with a random jti (jwtid: randomUUID()), plus a test that two consecutive refreshes yield different tokens.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what RFC 9700 and the Redis docs say about this pattern',
          text: "RFC 9700 section 4.14.2 describes exactly this: the authorization server issues a new refresh token with every refresh, the previous one is invalidated while the relationship is retained, and on reuse it revokes the active token because it cannot tell which party sent the stale one. The same section offers sender-constrained tokens (mutual TLS, DPoP) as the alternative for public clients. The Redis transactions page notes that from Redis 8.4 a single SET with IFEQ can do an atomic compare-and-set on a string key, and a DELEX command can do compare-and-delete; AstriX stores a hash field, so the Lua script remains the right tool, and on older servers it is the only single-step option. Scripts must declare every key they touch in KEYS for Cluster to route them; this one declares exactly one.",
        },
        {
          type: 'p',
          text: "**The honest weakness: no grace window.** Two browser tabs that refresh at the same instant with the same cookie are indistinguishable from a replay. One wins, the other presents a spent token, and the session is killed for both. A response lost on the network and retried has the same effect. The SPA serialises refreshes inside one tab with an isRefreshing flag and a queue of waiting requests, which covers the common burst of parallel 401s, but it cannot coordinate across tabs. Production systems often keep the previous hash for 10 to 30 seconds and treat a replay inside that window as an idempotent retry. The trade is slightly later detection for far fewer false logouts; implementing it means storing prevHash and prevRotatedAt in the hash and reading redis.call('TIME') inside the script so every app instance shares one clock.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the session index that expires early',
          text: "Day 0, 09:00: login creates session s1 and sets both session:s1 and user:u:sessions to expire at day 7. Day 6: the SPA refreshes; the Lua script re-expires session:s1 to day 13 but does not touch the index, which still expires at day 7. Day 7: the index key is gone while the session is alive. Day 8: Priya suspects compromise and resets her password. invalidateAllSessionsForUser calls SMEMBERS on the missing set, gets nothing, and deletes nothing; the attacker's continuously rotating session survives, and the device list shows nothing either. The user-visible promise reset logs you out everywhere is false in exactly the scenario it matters. The fix is a separate EXPIRE on the index after rotation (accepting non-atomicity, since the two keys hash to different Cluster slots unless you add a hash tag), or an absolute session lifetime of at most the index lifetime, or a sessionsValidAfter timestamp on the user row checked by the middleware.",
        },
      ],
    },
    {
      id: 'middleware',
      title: '6. Every request, logout and revocation',
      blocks: [
        {
          type: 'p',
          text: "The authenticate middleware is where the stateful half pays off. After the signature and expiry check it loads the user from Postgres and the session from Redis, and rejects unless the user exists and is active, the session exists, its isValid is the string 1 and its userId matches the token.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/auth.service.ts, authenticateAccessTokenService. One HMAC verify, one Postgres primary-key read, one Redis HGETALL per request. select() with no columns also pulls passwordHash into memory each time.',
          source: `export const authenticateAccessTokenService = async (accessToken: string) => {
  const result = verifyJwtToken<TokenPayload>(accessToken, accessTokenSignOptions.secret);
  if (!result.valid) throw new UnauthorizedException(result.error);

  const { userId, sessionId } = result.payload;

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new UnauthorizedException("User not found");
  if (!user.isActive) throw new UnauthorizedException("User is not active");

  const session = await getSession(sessionId);
  if (!session) throw new UnauthorizedException("Session not found");
  if (session.isValid !== "1") throw new UnauthorizedException("Session has been revoked");
  if (session.userId !== userId) throw new UnauthorizedException("Invalid Session");

  return { userId, sessionId };
};`,
        },
        {
          type: 'p',
          text: "Revocation falls out of this. Deleting the session hash kills the access token on its next use and the refresh token at its next refresh, not 15 minutes later. Invalidation deletes the hash rather than flipping isValid, so the isValid checks are defensive remnants of the earlier Mongo model; revoked, expired and never-existed look the same to the caller.",
        },
        {
          type: 'table',
          caption: 'Which events kill which sessions. Notice how many are two-store sequences (Postgres write, then Redis revoke).',
          head: ['Event', 'Sessions killed', 'Function'],
          rows: [
            ['Logout', 'The one in the refresh cookie (idempotent; works without a valid access token)', 'logoutByRefreshTokenService'],
            ['Logout all', 'All of the user\'s, from the index set', 'invalidateAllSessionsService'],
            ['Revoke one device', 'That session; 404 for both missing and someone else\'s', 'revokeSessionService'],
            ['Change password', 'All except the current one', 'changePasswordService'],
            ['Reset password', 'All', 'resetPasswordService'],
            ['OAuth reclaim of an unverified account', 'All (after the DB transaction commits)', 'loginOrCreateAccountService'],
            ['Refresh token reuse', 'That session', 'refreshAccessTokenService'],
            ['User deactivated', 'None deleted; every access token 401s, but refresh does not check isActive', 'authenticateAccessTokenService'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: revoke the whole logical session, and renew after privilege change',
          text: "OWASP's Session Management Cheat Sheet says all session ids belonging to the same logical authenticated session must be revoked together, and that the session id should be regenerated after a privilege change such as login or password change. AstriX satisfies the first by keying everything to one sessionId across rotated refresh tokens. It keeps the same session across a password change for the calling device (revoking the others), which is a deliberate UX choice rather than a fresh id. OWASP's Forgot Password sheet adds that after recovering a suspected compromised account you should invalidate existing sessions and outstanding reset links, which is what reset-password does.",
        },
        {
          type: 'p',
          text: "Because Redis and Postgres are separate stores, any operation that writes one and then revokes in the other is not transactional. Reset password does GETDEL the token, UPDATE the user, then invalidate all sessions; a crash after the UPDATE leaves the new password but live old sessions, with no retry. The token is burnt first on purpose: a crash then wastes the link rather than allowing reuse, which is the safe direction. The durable fix is to make Postgres the revocation source of truth (a sessionsValidAfter column bumped in the same transaction as the password change and compared against the session's createdAt), or an outbox with retry.",
        },
      ],
    },
    {
      id: 'cookies',
      title: '7. Cookies, CORS, CSRF and XSS: what each defence actually covers',
      blocks: [
        {
          type: 'p',
          text: "Browsers attach cookies automatically, which is both the point (a refresh cookie the page cannot read) and the danger (a hostile site can cause your browser to send it). Each attribute narrows a specific risk. The MDN Set-Cookie reference is the authority on semantics.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/controllers/auth.controller.ts, setRefreshTokenCookie. Values come from config: Secure is true unless NODE_ENV is development, SameSite is lax, Path is /, Domain comes from COOKIE_DOMAIN or is host-only, maxAge is hard-coded to 7 days.',
          source: `const setRefreshTokenCookie = (res: Response, refreshToken: string): void => {
  res.cookie(config.COOKIE.REFRESH_TOKEN_NAME, refreshToken, {
    httpOnly: config.COOKIE.HTTP_ONLY,
    secure: config.COOKIE.SECURE,
    sameSite: config.COOKIE.SAME_SITE,
    path: config.COOKIE.PATH,
    domain: config.COOKIE.DOMAIN,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};`,
        },
        {
          type: 'table',
          caption: 'Each attribute, what it stops, and what it does not. Semantics checked against MDN; the Path and Domain advice against OWASP Session Management.',
          head: ['Attribute', 'Stops', 'Does not stop'],
          rows: [
            ['HttpOnly', 'Script reading the cookie value via document.cookie', 'Script causing requests that carry it (MDN: still sent with fetch and XHR)'],
            ['Secure', 'Sending over plain HTTP', 'Anything on the client; it is transport only'],
            ['SameSite=Lax', 'Cookie on cross-site POST, fetch, subresource and iframe requests; allowed on top-level GET navigations', 'Attacks from sibling subdomains (same site); GET-reachable state changes'],
            ['Path=/', 'Nothing extra', 'OWASP says scope Path as narrowly as possible; /api/auth would stop the cookie riding every API call'],
            ['Domain', 'Unset means host-only; set means that domain and all subdomains', 'A Domain that is not the sending host or a parent of it is rejected by the browser (MDN)'],
          ],
        },
        {
          type: 'p',
          text: "**CORS is not CSRF defence.** CORS decides whether a page may read a cross-origin response; it does not stop the request being sent. AstriX configures an explicit origin allow-list with credentials: true, because the wildcard is forbidden with credentials. **SameSite is not CORS either:** it governs whether the cookie is attached. And a site is the registrable domain plus scheme, so app.example.com and api.example.com are same-site, while a CloudFront hostname and an ALB hostname are cross-site.",
        },
        {
          type: 'p',
          text: "AstriX's CSRF reasoning is layered. Business routes authenticate with the Authorization header, which a cross-site form or image tag cannot set, so they have no ambient credential. The only ambient credential is the refresh cookie, used by POST /auth/refresh and POST /auth/logout; Lax keeps it off cross-site POSTs, and CORS stops an attacker page reading the reply. There is no CSRF token and no Origin check. OWASP's CSRF Prevention Cheat Sheet treats SameSite as defence in depth rather than a replacement for tokens, notes Lax still sends cookies on top-level GETs, recommends verifying the Origin header, and warns that sibling subdomains are same-site so a taken-over subdomain can send requests that carry your cookie. An Origin check on the two cookie endpoints is cheap and closes that.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Gap: the cookie domain in the Terraform bootstrap does not match the API host',
          text: "infra/environments/dev/bootstrap.tf computes the cookie domain from the CloudFront frontend domain while the API URL is the raw ALB DNS name, deliberately not behind CloudFront. By MDN's rule a Domain that is not the sending host or a parent of it is ignored by the browser, and a Lax cookie is not attached to cross-site XHR anyway. A working deployment needs the SPA and API as sibling subdomains of one registrable domain (for example app.example.com and api.example.com). The author has not verified a live environment, so the correct interview answer is that cookie correctness depends on the custom-domain layout, not that it works on the default hostnames. A related stale comment in app.ts claims CloudFront fronts the API; trust proxy = 1 is still right for one hop (the ALB), but if CloudFront were added every user behind an edge would share a rate-limit bucket.",
        },
        {
          type: 'p',
          text: "**XSS** is the threat HttpOnly only half answers. Injected script cannot read the refresh cookie, but it can call /auth/refresh (the browser attaches the cookie) and receive a fresh access token, or just use the in-memory token while the page is open. What the design buys is that the attacker cannot exfiltrate a long-lived credential and replay it later from their own machine. That is session riding, not token theft. The defences that remain are output escaping (React does this by default), CSP and avoiding dangerouslySetInnerHTML. The access token is kept in a Zustand store with no persistence, so a reload loses it and the first call returns 401; the axios interceptor then calls /auth/refresh, retries the request and releases any requests queued behind it. A boot-time refresh would avoid that first 401.",
        },
      ],
    },
    {
      id: 'oauth',
      title: '8. Google OAuth and the account-linking policy',
      blocks: [
        {
          type: 'p',
          text: "Sign in with Google is OAuth 2.0 authorization code flow, written by hand with no Passport. The browser is sent to Google carrying a random state; Google sends it back with a one-time code; the server (a confidential client holding a client secret) exchanges the code at Google's token endpoint, calls the userinfo endpoint with the returned access token, and gets the stable subject id, email, name, picture and email_verified.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/routes/auth.route.ts and providers/google.provider.ts (trimmed). The state is 32 random bytes (256 bits) in a 10 minute HttpOnly Lax cookie. There is no PKCE and no nonce.',
          source: `authRoutes.get("/google", oauthLimiter, (req, res) => {
  const state = generateGoogleOAuthState(); // crypto.randomBytes(32).toString("hex")

  res.cookie("google_oauth_state", state, {
    httpOnly: true,
    secure: config.NODE_ENV !== "development",
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
  });

  res.redirect(getGoogleAuthorizationUrl(state));
});

// getGoogleAuthorizationUrl sets: client_id, redirect_uri, response_type=code,
// scope="profile email", state`,
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/controllers/auth.controller.ts, googleCallbackController (trimmed). The query state must equal the cookie state; the token is not returned in the URL, the SPA gets its access token by calling /auth/refresh afterwards.',
          source: `const { code, state } = req.query;
if (!code || !state) throw new BadRequestException("Missing code or state from request");

const storedState = req.cookies.google_oauth_state;
if (!storedState || storedState !== state) {
  throw new UnauthorizedException("Invalid OAuth state");
}
res.clearCookie("google_oauth_state");

const profile = await exchangeGoogleCodeForProfile(code as string);
const { user } = await loginOrCreateAccountService({ /* provider, providerId, email, ... emailVerified */ });
const { refreshToken } = await createSessionService({ userId: user.id, userAgent: req.headers["user-agent"], ipAddress: req.ip });

setRefreshTokenCookie(res, refreshToken);
res.redirect(config.FRONTEND_ORIGIN + "/workspace/" + user.currentWorkspaceId);`,
        },
        {
          type: 'list',
          items: [
            "**Why state is a cookie and Lax.** State binds the callback to the browser that started the flow, which stops **login CSRF** (an attacker feeds you a callback for their account and you end up logged in as them). Strict would break it: the callback is a cross-site top-level GET navigation from accounts.google.com, and Lax allows exactly that while Strict does not send the cookie. OWASP's CSRF sheet lists login CSRF explicitly as a real attack.",
            "**What RFC 9700 expects.** Section 2.1: clients must prevent CSRF; if PKCE or an OIDC nonce is not used, one-time CSRF tokens in state bound to the user agent must be used. AstriX does the latter. Section 2.1.1: for confidential clients PKCE is RECOMMENDED because it protects against misuse and injection of authorization codes. AstriX sends no PKCE, so adding a code_challenge with S256 (RFC 7636: challenge is the base64url SHA-256 of a verifier of at least 256 bits of entropy) is free hardening. The honest framing: the client is confidential and state is checked, so the residual risk is small, but not zero.",
            "**Identity from userinfo, not the id_token.** The code takes identity from the userinfo response obtained over TLS with a token it just got from the token endpoint using its own secret. It never verifies or reads the id_token Google also returns. That is defensible and not a vulnerability, but the OIDC-native way is to verify iss, aud, exp, nonce and signature, which saves a network call.",
            "**Smaller defects the author lists:** no timeout on the two axios calls, the catch discards the cause so nothing is logged, FRONTEND_ORIGIN can be a comma-separated list for CORS but the redirect uses the raw string, and the required FRONTEND_GOOGLE_CALLBACK_URL setting is never read yet still crashes boot if absent.",
          ],
        },
        {
          type: 'p',
          text: "The most security-sensitive function is the linking policy in loginOrCreateAccountService, which decides what happens when a Google identity arrives and an account with that email may already exist. Identity is the pair (provider, sub), never the email, because emails change and get recycled; email is used only as a hint for the first link. The unique index on (provider, providerId) makes one external identity map to one user as a database guarantee.",
        },
        {
          type: 'table',
          caption: 'The decision table for a Google sign-in, and the attack each branch exists for.',
          head: ['Situation', 'Result', 'Attack addressed'],
          rows: [
            ['(GOOGLE, sub) already linked', 'Log into that user; no email check', 'None: stable identity'],
            ['New identity, email matches a user, Google says email NOT verified', '401, refuse to link', 'Account takeover via an IdP that lets someone claim an unverified email'],
            ['New identity, email matches, Google verified, local account verified', 'Link a GOOGLE account row to the existing user', 'Normal case'],
            ['New identity, email matches, Google verified, local account UNVERIFIED', 'Reclaim: null the passwordHash, mark verified, link, then revoke all sessions', 'Pre-hijacking: attacker registers the victim\'s email first'],
            ['New identity, no matching email', 'Create user, workspace, OWNER membership; isEmailVerified from Google', 'None'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: pre-hijacking and why reclaim wipes the password',
          text: "Mallory registers victim@x.com with her own password before Alice ever joins. Email verification is advisory, so the account works and Mallory logs in, creating session sA. Later Alice clicks Sign in with Google. If the code simply linked her Google identity to the existing row, Mallory's password and session sA would still work inside Alice's account. Instead the code sees the local isEmailVerified is false while Google vouches for the address, so it sets passwordHash to null, marks verified, links the identity, commits, and then calls invalidateAllSessionsForUser, deleting sA. Mallory's credentials are now useless. Two caveats the author names: the revoke runs after the commit so there is a brief window, and it depends on the session index being complete (the section 5 bug). Data Mallory created stays with the row; the author's reasoning is that she could only have made content in her own empty workspace.",
        },
      ],
    },
    {
      id: 'one-time-tokens',
      title: '9. One-time tokens: password reset and email verification',
      blocks: [
        {
          type: 'p',
          text: "A reset link is a bearer credential with the power to take over an account, so it gets the strictest rules in the system. High entropy from a CSPRNG (32 random bytes). Store only a hash. Short life (30 minutes for reset, 24 hours for the advisory verification). Single use enforced atomically. A newer link supersedes the older. Reset revokes every session. Uniform responses so the endpoint does not reveal which emails exist.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/services/redis/token.service.ts. SET ... EX ... GET atomically sets the per-user pointer and returns the previous value (Redis 6.2+); GETDEL fetches and deletes in one atomic command.',
          source: `export const storeToken = async (namespace, tokenHash, userId, ttlSeconds): Promise<void> => {
  const previousHash = await redis.set(
    namespace + ":user:" + userId,
    tokenHash,
    "EX",
    ttlSeconds,
    "GET"
  );
  const pipeline = redis.multi();
  if (previousHash && previousHash !== tokenHash) {
    pipeline.del(namespace + ":" + previousHash);
  }
  await pipeline.set(namespace + ":" + tokenHash, userId, "EX", ttlSeconds).exec();
};

export const consumeToken = async (namespace, tokenHash): Promise<string | null> => {
  return redis.getdel(namespace + ":" + tokenHash);
};`,
        },
        {
          type: 'p',
          text: "Why GETDEL matters: with GET then DEL, a user double-clicking the link, or an attacker racing, could get both requests past the GET before either DEL runs. The Redis command reference lists GETDEL as available since 6.2.0, O(1), returning the value and deleting the key, and returning nil if the key does not exist or is not a string. The integration test races two consumers and asserts exactly one winner. Order also matters: the token is burnt before the password UPDATE, so a crash between them wastes the link instead of leaving a spent-looking token usable. The storeToken pair (SET GET, then MULTI) is two round trips, so concurrent forgot-password calls could leave an orphan older record; it still expires at its TTL and is still single use.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what OWASP says about forgot-password flows',
          text: "OWASP's Forgot Password Cheat Sheet says to return a consistent message for existing and non-existing accounts, and a consistent response time (do the same work or use asynchronous calls rather than exiting early). It says tokens should be single use, expire, and be invalidated after use, that you should not log the user in automatically after a reset, and that after a suspected compromise you should invalidate existing sessions and outstanding reset links. AstriX meets all but one: the response body is identical, but the unknown-email path returns immediately while the known path awaits a Redis write and a Resend HTTP call, so latency can leak existence. Respond first and send the mail through a queue.",
        },
        {
          type: 'list',
          items: [
            "**Email provider swallows failures.** With no RESEND_API_KEY it logs and returns; if Resend errors it logs and returns. So the endpoint can say link sent when nothing left the building. The production boot guard requires the key, which catches never-configured but not a runtime outage. The log line includes the recipient address (PII).",
            "**Token in the query string.** The link is FRONTEND_PASSWORD_RESET_URL plus a token query parameter, and query strings leak into history, proxy logs and Referer. Mitigate with Referrer-Policy and by exchanging the token on page load then removing it with history.replaceState.",
            "**OAuth-only users.** Forgot-password does not check how an account authenticates. For a Google-only user (no EMAIL account row) a reset succeeds and writes a hash, but verifyUserService finds users through the EMAIL account row, so that password can never log in. Harmless and pointless; either refuse, or create the EMAIL account row.",
            "**Registration enumeration.** POST /register returns a 400 Email already exists. That is the usual usability trade-off; the auth limiter bounds it. The stricter alternative always returns 201 and emails the existing owner.",
          ],
        },
      ],
    },
    {
      id: 'rate-limiting',
      title: '10. Rate limiting with Redis',
      blocks: [
        {
          type: 'p',
          text: "A rate limiter answers: has this caller made too many requests lately. Keeping the counter in each server's memory is wrong once you run several ECS tasks (each would allow the full quota) and across restarts. So counters live in Redis through express-rate-limit with the rate-limit-redis store, one key prefix per limiter.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/utils/rate-limiter.ts. The window is 15 minutes for every limiter; the Lua script that does the counting is owned by the library, not by AstriX.',
          source: `export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export const createRateLimiter = (name: string, options: Partial<Options>): RateLimitRequestHandler =>
  rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    ...options,
    store: new RedisStore({
      sendCommand: (...args: string[]) => redis.call(...(args as [string, ...string[]])),
      prefix: "ratelimit:" + name + ":",
    }),
  });`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The rate-limit-redis 6.0.2 increment script as found in node_modules. If there is no TTL, set the counter to 1 with the window as TTL; otherwise INCR. One script means one atomic step.',
          source: `local windowMs = tonumber(ARGV[1])
local timeToExpire = redis.call("PTTL", KEYS[1])

if timeToExpire <= 0 then
  redis.call("SET", KEYS[1], 1, "PX", windowMs)
  return { 1, windowMs }
end

local totalHits = redis.call("INCR", KEYS[1])
return { totalHits, timeToExpire }`,
        },
        {
          type: 'p',
          text: "Why not just INCR then EXPIRE from Node. INCR is atomic, but INCR and EXPIRE as two commands can leave a counter with no TTL if the process dies between them, a permanent lockout. Doing the check and the set in one script closes that, and a naive GET-compare-SET lets two instances both read 4 and both allow a fifth. The window starts at the first hit and the key deletes itself when it expires, so there is no cleanup job.",
        },
        {
          type: 'table',
          caption: 'The limiters as configured (per IP, per 15 minutes). Login and register share one counter; forgot and reset password share another.',
          head: ['Redis prefix', 'Limit', 'Applied to', 'Notes'],
          rows: [
            ['ratelimit:auth:', '5 (AUTH_RATE_LIMIT_MAX)', 'POST /register and /login', 'skipSuccessfulRequests: true'],
            ['ratelimit:refresh:', '30', 'POST /refresh', 'Own counter'],
            ['ratelimit:password-reset:', '5', 'POST /forgot-password and /reset-password', 'One shared instance, one shared counter'],
            ['ratelimit:oauth:', '20', 'GET /google and /google/callback', 'Own counter'],
            ['ratelimit:email-verification:', '5', '/verify-email, /resend-verification', 'Resend runs after authenticate'],
            ['ratelimit:change-password:', '10', 'POST /change-password', 'After authenticate'],
            ['ratelimit:api:', '300 (API_RATE_LIMIT_MAX)', 'Everything, skips /health', 'Mounted before the routers'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the fixed-window boundary burst',
          text: "Take the login limiter: 5 failed attempts per 15-minute window per IP. An attacker's first guess at t = 0 starts the window, which ends at t = 900 s. They wait, then fire 4 more guesses at t = 899 s (5 hits, the limit). At t = 900 s the key expires; at t = 900.1 s the next hit sets a new counter to 1, and 4 more fit before the limit. That is 9 guesses inside about a second and a half, against a nominal 5 per 15 minutes; in general a fixed window allows nearly 2N across a boundary. A sliding-window counter or token bucket smooths this at the cost of more state or an atomic read-modify-write script. Separately, the global limiter's 300 per 15 minutes is 300 / 900 = 0.33 requests per second per IP on average, and a page that fires 10 API calls per navigation would exhaust it in 30 navigations, which is worth sanity-checking against the SPA's real call pattern before trusting the default.",
        },
        {
          type: 'p',
          text: "skipSuccessfulRequests works by counting every request and removing the count afterwards if the response was successful (status under 400 by default). The library docs say this explicitly, and note that many slow requests at once can still trigger the limit. In the store it is a DECR after the fact, not atomic with the increment, and it is moot if the window already reset. The default key is the client IP through ipKeyGenerator, which applies an IPv6 subnet mask (default 56), so one user cannot dodge limits by rotating addresses inside their own /56.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: fail closed on store errors, and what OWASP says about per-account counters',
          text: "The express-rate-limit configuration docs say passOnStoreError defaults to false: if the store fails, the error is passed to Express's handler and requests are blocked (fail closed); true lets requests through unlimited and logs the error. AstriX uses the default on the global limiter, and since that limiter is mounted before every route except /health, a Redis outage returns 500 for the entire API. A reasonable policy is fail open for the global limiter and fail closed for the login limiter. On what to key on: OWASP's Authentication Cheat Sheet says the failed-login counter should be tied to the account rather than the source IP so attackers cannot evade it by rotating addresses, names exponential delays as an option, warns that lockout can be abused to deny service to a victim, and says throttling alone is only partial protection against credential stuffing (MFA and breached-password screening are the strong defences). AstriX keys on IP only, which causes collateral lockouts behind shared NAT and does nothing against distributed stuffing.",
        },
        {
          type: 'p',
          text: "One more dependency of correctness: req.ip. With trust proxy = 1, Express uses the one hop the ALB added, so a client cannot forge its own address by prepending X-Forwarded-For. Trusting more hops than exist lets clients choose their IP and escape limits; trusting fewer makes every user share the proxy's address and exhaust one bucket. The hop count must be re-counted whenever CloudFront or a WAF is added.",
        },
      ],
    },
    {
      id: 'failure',
      title: '11. When things break: Redis down, crash points, gaps, and what was checked',
      blocks: [
        {
          type: 'p',
          text: "Redis is on the critical path of every request, so Redis down means API down, not degraded. The process survives (an error listener prevents an unhandled error event crashing Node, and maxRetriesPerRequest: 3 makes commands fail after a few reconnects instead of hanging; the ioredis default is 20). Requests do not.",
        },
        {
          type: 'table',
          caption: 'Behaviour when Redis is unreachable, read from the code. The /refresh row is the one to be able to explain.',
          head: ['Path', 'What happens'],
          rows: [
            ['Global apiLimiter', 'Store throws, next(err), 500 for every route except /health'],
            ['authenticate', 'HGETALL rejects, not an AppError, 500'],
            ['Login', '500, nobody can log in'],
            ['POST /refresh', 'The controller catches EVERYTHING, clears the cookie and returns 401 with the raw error message, so an outage looks like an invalid token and logs the browser out though server sessions are intact'],
            ['POST /logout', 'Error logged, cookie cleared, 200 returned; the server session lingers until its TTL (fail-open logout)'],
            ['Forgot and reset password', '500'],
            ['/health', 'PING fails, 503 degraded; the ALB would eventually drain every task at once'],
            ['Boot', 'Redis is not a startup gate; only Postgres is'],
          ],
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'backend/src/controllers/auth.controller.ts, refreshTokenController catch block, with the fix sketched in a comment. The defect is that infrastructure errors and genuine auth failures take the same path.',
          source: `try {
  const { accessToken, refreshToken: rotated } = await refreshAccessTokenService(refreshToken);
  setRefreshTokenCookie(res, rotated);
  return res.status(HTTPSTATUS.OK).json({ access_token: accessToken });
} catch (error) {
  // Today: every error clears the cookie and returns 401.
  // Fix: only UnauthorizedException should clear the cookie and 401;
  // anything else (Redis down, timeout) should propagate as 503 and keep the cookie.
  clearRefreshTokenCookie(res);
  return res.status(HTTPSTATUS.UNAUTHORIZED).json({
    message: error instanceof Error ? error.message : "Invalid refresh token",
  });
}`,
        },
        {
          type: 'table',
          caption: 'Crash-point analysis: what state is left if the process dies between two steps. The repeated pattern is a cross-store sequence with no retry.',
          head: ['Operation', 'Crash between', 'Resulting state', 'Harm'],
          rows: [
            ['Login', 'createSession MULTI and the real-hash write', 'Session with empty hash, no tokens delivered', 'Orphan in device list until TTL, unusable'],
            ['Refresh', 'Lua rotation done, response lost', 'Server holds hash(T1), client holds T0', 'Next refresh with T0 is reuse; session killed, user logged out'],
            ['Reset password', 'GETDEL done, before UPDATE', 'Token burnt, password unchanged', 'User requests a new link (safe direction)'],
            ['Reset password', 'UPDATE done, before revoke', 'New password, old sessions alive', 'Sessions survive the reset; no retry exists'],
            ['OAuth reclaim', 'Commit done, before revoke', 'Squatter password wiped, sessions alive', 'Squatter keeps sessions until TTL'],
            ['Revoke all', 'Mid fan-out', 'Some sessions deleted, others alive', 'Partial revoke, no retry'],
          ],
        },
        {
          type: 'p',
          text: "Two further Redis facts matter for high availability. Replication is asynchronous, so a failover can lose the most recent write, a just-rotated hash, and the next refresh then looks like reuse and kills the session. And the EVAL script is sent as text on each call, while the library's scripts use SCRIPT LOAD and EVALSHA. The Redis scripting docs say the script cache is volatile and can be cleared on restart or failover, so clients should be ready to reload on NOSCRIPT; plain EVAL sidesteps that at the cost of about 300 bytes per call.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            "Refresh controller: only auth failures clear the cookie and return 401; infrastructure errors become 503. Set passOnStoreError: true on the global limiter. Add a test with a failing Redis client.",
            "Index TTL: extend user:<id>:sessions on rotation, with a failing test first (create, force the set TTL low, rotate, assert it was extended).",
            "Add a random jti to refresh tokens, and an absolute session lifetime enforced inside the Lua script; derive SESSION_TTL_SECONDS and cookie maxAge from one config value.",
            "Passwords: login schema means presence only; cap at 72 bytes; hash before opening the registration transaction; move toward Argon2id with lazy rehash; select only id and isActive in the middleware.",
            "Rate limits: key login on (IP, email) plus a per-account delay; separate buckets per endpoint; breached-password screening; add a grace window to rotation; log a distinct security event and count reuse in a metric.",
          ],
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'What was re-checked against the repository, and what was not',
          text: "Re-read against backend/src and client/src: bcrypt.ts, jwt.ts, the COMPARE_AND_ROTATE script, createSession, refreshAccessTokenService, token.service.ts, rate-limiter.ts, the limiter table in auth.route.ts, the global limiter and trust proxy in app.ts, the Google start route and callback, the refresh controller catch block, production-config.ts, the axios interceptor, and bootstrap.tf. All matched the source guide's snippets apart from small line-number drift. Run live: bcryptjs reported 10 rounds for the dummy hash, and two same-payload tokens signed in the same second were byte-identical with jsonwebtoken 9.0.3. Not run: the repository's own tests, any live Redis, and any deployed environment. OWASP's own JWT cheat sheet page redirects to a differently named page, which is the one cited below.",
        },
        {
          type: 'list',
          items: [
            "**If you only remember five things, one:** the JWT is a handle to a Redis session, so revocation is a delete and every request pays a Redis and a Postgres read.",
            "**Two:** refresh tokens are single use and checked by one atomic Lua compare-and-swap; a spent token means kill the session (RFC 9700 4.14.2).",
            "**Three:** store only hashes: bcrypt for guessable passwords, SHA-256 for random tokens, GETDEL for single use.",
            "**Four:** HttpOnly stops reading the cookie, not using it; SameSite is not CORS; Lax only helps when the SPA and API are same-site.",
            "**Five:** name your gaps first. Redis is a hard single point of failure that /refresh misreports as a logout, the session index can expire early, there is no absolute lifetime or jti, and the limiter is IP-only and fails closed.",
          ],
        },
        {
          type: 'p',
          text: "Common mistakes to avoid repeating. Calling this stateless when it checks two stores per request. Describing a token blacklist when it is an allowlist. Saying HttpOnly stops XSS. Claiming MFA, PKCE, a grace window or an absolute lifetime exists; none of them do. Claiming rate limiting is atomic because it uses Redis without saying it is the library's Lua script. And claiming the cookie works on the default CloudFront and ALB hostnames when it was never verified live.",
        },
      ],
    },
  ],
  sources: [
    {
      title: 'OWASP Password Storage Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html',
      note: 'Argon2id minimum (19 MiB, 2 iterations, 1 parallelism), bcrypt minimum work factor 10, the 72-byte limit and pre-hashing warnings.',
    },
    {
      title: 'OWASP Authentication Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html',
      note: 'Generic failure messages and timing, composition rules discouraged, maximum length at least 64, per-account throttling and lockout abuse.',
    },
    {
      title: 'OWASP Session Management Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html',
      note: 'Cookie attributes, session id entropy, idle versus absolute timeout, renewal and revoking all ids of a logical session.',
    },
    {
      title: 'OWASP Forgot Password Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html',
      note: 'Uniform responses and timing, single-use expiring tokens, session invalidation after recovery.',
    },
    {
      title: 'OWASP JSON Web Token Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html',
      note: 'alg none, HMAC secret strength, denylist keyed on jti and the malleability warning, sender-constrained tokens.',
    },
    {
      title: 'OWASP Cross-Site Request Forgery Prevention Cheat Sheet',
      url: 'https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html',
      note: 'SameSite as defence in depth, login CSRF, custom headers, Origin verification, same-site subdomain caveats.',
    },
    {
      title: 'RFC 9700: Best Current Practice for OAuth 2.0 Security',
      url: 'https://www.rfc-editor.org/rfc/rfc9700',
      note: 'Section 4.14.2 refresh token rotation and revocation on reuse; section 2.1 state and CSRF; section 2.1.1 PKCE recommended for confidential clients.',
    },
    {
      title: 'RFC 8725: JSON Web Token Best Current Practices',
      url: 'https://www.rfc-editor.org/rfc/rfc8725',
      note: 'Algorithm verification (3.1), none (3.2), HMAC key entropy (3.5), audience validation (3.9), mutually exclusive validation of JWT kinds (3.12).',
    },
    {
      title: 'RFC 7636: Proof Key for Code Exchange',
      url: 'https://www.rfc-editor.org/rfc/rfc7636',
      note: 'What PKCE protects against, the S256 challenge and the 256-bit verifier entropy recommendation.',
    },
    {
      title: 'Redis: Scripting with Lua',
      url: 'https://redis.io/docs/latest/develop/programmability/eval-intro/',
      note: 'Atomic script execution, KEYS versus ARGV and Cluster key declaration, volatile script cache and NOSCRIPT handling.',
    },
    {
      title: 'Redis: Transactions',
      url: 'https://redis.io/docs/latest/develop/using-commands/transactions/',
      note: 'MULTI/EXEC isolation without rollback, WATCH optimistic locking, and the Redis 8.4 compare-and-set SET options.',
    },
    {
      title: 'Redis: GETDEL command reference',
      url: 'https://redis.io/docs/latest/commands/getdel/',
      note: 'Since 6.2.0, O(1), returns the value and deletes the key, nil for missing or non-string keys.',
    },
    {
      title: 'MDN: Set-Cookie header',
      url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie',
      note: 'SameSite values, Domain rules (host or parent only), Secure, HttpOnly and the __Host- prefix requirements.',
    },
    {
      title: 'express-rate-limit configuration reference',
      url: 'https://express-rate-limit.mintlify.app/reference/configuration',
      note: 'passOnStoreError default false, skipSuccessfulRequests behaviour, default key generator and ipv6Subnet 56, standardHeaders.',
    },
    {
      title: 'node-jsonwebtoken README',
      url: 'https://github.com/auth0/node-jsonwebtoken',
      note: 'verify options (algorithms, audience), jwtid on sign, expiresIn parsing through ms, iat in seconds, default HS256.',
    },
  ],
}
