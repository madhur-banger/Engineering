import type { Guide } from '../guide-schema'

type Block = Guide['sections'][number]['blocks'][number]
type Lang = Extract<Block, { type: 'code' }>['lang']
type Tone = Extract<Block, { type: 'callout' }>['tone']

const r = String.raw
const p = (text: string): Block => ({ type: 'p', text })
const code = (lang: Lang, caption: string, source: string): Block => ({ type: 'code', lang, caption, source })
const list = (items: string[], ordered = false): Block => ({ type: 'list', ordered, items })
const callout = (tone: Tone, title: string, text: string): Block => ({ type: 'callout', tone, title, text })

export const guide: Guide = {
  slug: 'secrets-identity',
  intro:
    "This guide teaches secrets and identity from first principles and has you build each mechanism on your laptop. You start with what a credential is and how a JWT is signed and verified, then OAuth 2.0 and OIDC with PKCE, then the move that removes most static secrets: federating a CI job or pod to cloud credentials with a signed claim and a tight trust policy. After that come the cases where a secret must exist: stores, caching and rotation, Vault with dynamic database credentials, secrets in Git, Kubernetes and GitOps, environment variables and logs, and KMS envelope encryption. It closes with least privilege, confused deputy and privilege escalation, a stolen-credential response, and field troubleshooting. Four labs run locally: a mini OIDC issuer and token exchange, an authorization-code server that enforces PKCE, a Vault dev container issuing Postgres users, and secret scanning on a throwaway repo. Everything is defensive and runs against your own containers and 127.0.0.1.",
  readingMinutes: 90,
  sections: [
  {
    id: 'identity-and-secrets',
    title: 'Identity first, secrets second: the mental model',
    blocks: [
      p("Almost every security incident in this area is the same story: something that proves who you are got copied. An access key in a repository, a database password in a crash dump, a token pasted into a ticket. The fix is rarely a better hiding place. It is to need fewer secrets, make the remaining ones short-lived, and make each one prove a specific identity rather than 'someone with the string'."),
      p("Keep four ideas apart. **Identity** is who or what is calling: a person, a CI job, a pod. **Authentication** is proving it, usually by presenting a credential. **Authorisation** is what that identity may do. A **secret** is any value whose possession grants access. A signed token is a secret while it is valid, so treat it that way, but it differs from a password in the way that matters: it expires, it names its audience, and it can be checked without calling the issuer."),
      p("Think in a ladder. At the bottom is a long-lived static secret shared by many consumers (an IAM user key). Above it is a static secret that is rotated. Above that is a short-lived credential minted per workload from a store (Vault dynamic credentials). At the top is no stored secret at all: the workload proves its identity with a platform-signed token and trades it for temporary credentials (OIDC federation, IRSA, instance roles). Each rung up shrinks the blast radius of a leak and the amount of operational work. This guide climbs the ladder in that order, with code at every step."),
      {
        type: 'terms',
        items: [
          { term: 'Principal', meaning: 'Anything that can make an authenticated request: a user, a service account, a role session, a workload.' },
          { term: 'Bearer credential', meaning: 'A value that grants access to whoever presents it, with no further proof. Passwords, API keys and JWT access tokens are bearer credentials.' },
          { term: 'Claim', meaning: 'A statement inside a token, such as who issued it (iss), who it is about (sub), who may accept it (aud) and when it expires (exp).' },
          { term: 'Issuer and relying party', meaning: 'The issuer signs tokens. The relying party (an API, STS, a cluster) trusts the issuer, checks the signature and decides what to allow.' },
          { term: 'Federation', meaning: 'Trusting another system to vouch for identities, so you do not hold a separate credential for each caller.' },
          { term: 'Lease', meaning: 'A credential with a time limit that its issuer can revoke early, as Vault hands out.' },
          { term: 'Blast radius', meaning: 'What an attacker can reach with one stolen credential. Least privilege and short lifetimes shrink it.' },
        ],
      },
      p("The first practical skill is looking inside a token. A JWT is three base64url segments joined by dots. The first two are plain JSON that anyone can read, which is why you never put a secret in a token body. The script below decodes without verifying anything, the way you would while debugging."),
      code('python', 'peek.py: decode header and payload without verifying. Readable by anyone who holds the token; only the signature segment is protected.', r`import base64
import json
import sys


def b64url_decode(segment: str) -> bytes:
    return base64.urlsafe_b64decode(segment + "=" * (-len(segment) % 4))


def peek(token: str) -> None:
    header, payload, signature = token.split(".")
    print("header :", json.loads(b64url_decode(header)))
    print("payload:", json.loads(b64url_decode(payload)))
    print("sig    :", len(b64url_decode(signature)), "bytes, not checked here")


peek(sys.argv[1])`),
      code('bash', 'Mint a throwaway HS256 token with PyJWT and look inside it. Output from this run; iat and exp are the clock at run time.', r`$ python peek.py "$(python -c "import jwt,time; print(jwt.encode({'iss':'https://issuer.lab','sub':'alice','aud':'api','iat':int(time.time()),'exp':int(time.time())+300}, 'lab-hmac-key-not-a-real-secret-0123456789', algorithm='HS256'))")"
header : {'alg': 'HS256', 'typ': 'JWT'}
payload: {'iss': 'https://issuer.lab', 'sub': 'alice', 'aud': 'api', 'iat': 1797760314, 'exp': 1797760614}
sig    : 32 bytes, not checked here`),
      callout('note', 'What the guide skips', "Passwords, MFA, browser sessions, SAML and hardware keys are out of scope, as are Azure and GCP equivalents. The AWS examples map across: GitHub OIDC works against any cloud that accepts web identity, and the Vault and PKCE labs have no cloud dependency. Labs here are defensive and run only against containers and servers on 127.0.0.1."),
    ],
  },
  {
    id: 'jwt-anatomy',
    title: 'JWTs: what a token is and how to verify one',
    blocks: [
      p("A JWT is a signed JSON document. The header says how it was signed (`alg`) and with which key (`kid`). The payload holds claims. The signature covers the first two segments. Verification means recomputing or checking that signature with a key you already trust, then checking the claims. Skipping either half is the classic bug."),
      p("Two signing families matter. **HS256** uses one shared secret for signing and verifying, so every verifier can also forge tokens. It suits a single service that talks to itself. **RS256 and ES256** use a private key to sign and a public key to verify, so a verifier cannot mint tokens. Anything crossing a trust boundary should be asymmetric, and the public keys are published as a **JWKS** document so issuers can rotate keys without telling every consumer."),
      p("The checks a verifier must make are short and non-negotiable. RFC 8725, the JWT best-practices document, says to pin the accepted algorithms instead of trusting the token's own `alg`, to refuse `none` unless you explicitly asked for it, to validate `iss`, and to require and validate `aud` when one issuer serves several relying parties. It also names the key-confusion attack: an attacker changes an RS256 token to HS256 and signs it with the public key, which a naive library will happily use as an HMAC secret. Pinning the algorithm list closes it."),
      p("The script below signs an HS256 token by hand with only `hmac` and `hashlib`, proves the bytes equal what PyJWT produces, and then tries two attacks. Editing the payload while keeping the old signature breaks the HMAC. Switching the header to `none` is refused because the verifier pinned `HS256`."),
      code('python', 'hs256.py: a JWT is just base64url(header).base64url(payload).base64url(hmac). The attacks fail for two different reasons: signature mismatch, and a pinned algorithm list.', r`import base64
import hashlib
import hmac
import json

import jwt


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def sign_hs256(claims: dict, key: bytes) -> str:
    header = b64(json.dumps({"typ": "JWT", "alg": "HS256"}, separators=(",", ":"), sort_keys=True).encode())
    body = b64(json.dumps(claims, separators=(",", ":")).encode())
    mac = hmac.new(key, f"{header}.{body}".encode(), hashlib.sha256).digest()
    return f"{header}.{body}.{b64(mac)}"


key = b"lab-hmac-key-not-a-real-secret-0123456789"
claims = {"iss": "https://issuer.lab", "sub": "alice", "aud": "api", "exp": 4102444800}

mine = sign_hs256(claims, key)
print("same bytes as PyJWT:", mine == jwt.encode(claims, key, algorithm="HS256"))
print("verified claims    :", jwt.decode(mine, key, algorithms=["HS256"], audience="api"))

header, body, sig = mine.split(".")
forged_body = b64(json.dumps({**claims, "sub": "admin"}, separators=(",", ":"), sort_keys=True).encode())
none_header = b64(json.dumps({"typ": "JWT", "alg": "none"}, separators=(",", ":"), sort_keys=True).encode())
attacks = {
    "payload edited, old signature": f"{header}.{forged_body}.{sig}",
    "alg none, no signature": f"{none_header}.{forged_body}.",
}
for name, token in attacks.items():
    try:
        jwt.decode(token, key, algorithms=["HS256"], audience="api")
        print(f"{name:32} ACCEPTED")
    except jwt.PyJWTError as exc:
        print(f"{name:32} rejected: {type(exc).__name__}: {exc}")`),
      code('text', 'Output. Run it with the venv from Lab 1; PyJWT 2.15.1 and Python 3.12.', r`same bytes as PyJWT: True
verified claims    : {'iss': 'https://issuer.lab', 'sub': 'alice', 'aud': 'api', 'exp': 4102444800}
payload edited, old signature    rejected: InvalidSignatureError: Signature verification failed
alg none, no signature           rejected: InvalidAlgorithmError: The specified alg value is not allowed`),
      callout('practice', 'Practice: validation order', "The OpenID Connect Core spec requires an ID token consumer to check that `iss` exactly matches the issuer from discovery, that the client is listed in `aud`, that the current time is before `exp`, and that `nonce` matches if one was sent. RFC 8725 section 3.1 adds that the library must be told which algorithms to accept. Use a maintained library, give it the issuer, audience and algorithm list explicitly, and treat any default as a bug to override. Short lifetimes are the compensating control for the fact that a JWT cannot be recalled: five minutes for an access token is common, and revoking one means waiting or keeping a deny list."),
    ],
  },
  {
    id: 'oauth2-oidc',
    title: 'OAuth 2.0 and OIDC: who asks whom for what',
    blocks: [
      p("OAuth 2.0 is a delegation protocol: a client gets a token that lets it call an API on behalf of someone, or on its own behalf, without ever seeing that someone's password. **OpenID Connect** sits on top and adds the missing piece, an **ID token** that tells the client who logged in, plus a discovery document and a JWKS endpoint so clients find the keys themselves. OAuth answers 'may this client call that API'. OIDC answers 'who is this user'. Mixing the two up is the origin of many login bugs."),
      p("There are only a few grants worth knowing. **Authorization code with PKCE** is for anything with a user: web, mobile, single-page apps. **Client credentials** is for a service calling an API as itself. **Device code** is for TVs and CLIs. The **implicit** and **password** grants are legacy: RFC 9700, the current OAuth security best-practice document, says clients should not use implicit and that the resource owner password grant must not be used. It also says public clients must use PKCE, redirect URIs must be compared as exact strings, and refresh tokens for public clients must be sender-constrained or rotated."),
      code('text', 'Authorization code flow with PKCE. The code travels through the browser, the verifier never does.', r`  Browser/app                 Authorization server              API
      |  1. verifier = random; challenge = SHA256(verifier)     |
      |--- GET /authorize?client_id&redirect_uri&state ------->|
      |        &code_challenge=...&code_challenge_method=S256  |
      |<-- user logs in, consents; 302 redirect_uri?code&state |
      |--- POST /token: code + code_verifier ----------------->|
      |        server: SHA256(verifier) == stored challenge?   |
      |<-- access_token (+ id_token, refresh_token) -----------|
      |--- GET /orders  Authorization: Bearer access_token ---------------->|`),
      p("PKCE exists because the authorization code crosses a hostile place: a redirect URL that other apps on a phone, a browser extension or a log line might see. If the code is all an attacker needs, stealing it is enough. With PKCE the client commits to a secret verifier at the start by sending only its SHA-256 hash, the challenge, and proves knowledge of the verifier at the token step. A stolen code without the verifier is useless. RFC 7636 defines a verifier of 43 to 128 unreserved characters, `S256` as BASE64URL(SHA256(verifier)), and says a client able to use S256 must use it."),
      code('python', 'pkce.py: the S256 transform with the stdlib, checked against the worked example in RFC 7636 appendix B.', r`import base64
import hashlib
import secrets


def challenge_for(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


rfc_verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
print("RFC 7636 example :", challenge_for(rfc_verifier))

verifier = secrets.token_urlsafe(48)
print("fresh verifier   :", len(verifier), "chars")
print("fresh challenge  :", len(challenge_for(verifier)), "chars, sent in the browser URL")
print("verifier is never in the URL; the challenge cannot be reversed to it")`),
      code('text', 'Output. The first line equals the RFC value; the rest vary per run.', r`RFC 7636 example : E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM
fresh verifier   : 64 chars
fresh challenge  : 43 chars, sent in the browser URL
verifier is never in the URL; the challenge cannot be reversed to it`),
      p("From the receiving side, OIDC adds three artefacts you can fetch. The **discovery document** at `/.well-known/openid-configuration` names the issuer and the `jwks_uri`. The **JWKS** lists public keys by `kid`. The **ID token** is a JWT with `iss`, `sub`, `aud`, `exp` and `iat`. Lab 1 builds all three. Lab 2 builds the authorization-code exchange so you can watch PKCE reject a stolen code."),
      callout('example', 'Worked example: why audience matters', "An API accepts any validly signed token from the corporate issuer and never checks `aud`. The issuer also signs tokens for the HR app. A user's HR token, issued with `aud: hr-portal`, is a valid bearer token for the payments API. Nothing was forged and no signature failed; the API simply did not ask who the token was meant for. Fix: the API requires `aud` to equal its own identifier and rejects everything else. The same shape of mistake is the AWS trust policy that checks only `aud`, which the next section shows."),
    ],
  },
  {
    id: 'workload-federation',
    title: 'Workload federation: trading a signed claim for cloud credentials',
    blocks: [
      p("Federation is OIDC for machines. A CI job cannot type a password, and storing an IAM access key in the CI system recreates the problem we started with. Instead the platform (GitHub Actions, a Kubernetes API server, a cloud) acts as the OIDC issuer. The job asks it for a short-lived JWT describing itself, sends that to the cloud's token service, and receives temporary credentials. Nothing long-lived exists to leak, rotate or forget."),
      p("For GitHub Actions to AWS the pieces are: an IAM OIDC identity provider for `token.actions.githubusercontent.com`, a role whose trust policy allows `sts:AssumeRoleWithWebIdentity` from that provider, and a workflow granted `id-token: write`. GitHub documents that without that permission the OIDC token cannot be requested. The cloud verifies the signature against the issuer's published keys, then evaluates the trust policy conditions against the token claims. The security of the whole arrangement lives in those conditions."),
      p("GitHub's `sub` claim is structured. Per the GitHub reference: `repo:ORG/REPO:ref:refs/heads/BRANCH` for a branch run, `repo:ORG/REPO:pull_request` for a pull request job with no environment, `repo:ORG/REPO:environment:NAME` when the job uses an environment, and `repo:ORG/REPO:ref:refs/tags/TAG` for tags. The default `aud` is the repository owner's URL; the AWS credentials action overrides it to the value AWS expects, so pin whichever one your provider registration uses. One recent change to plan for: GitHub's docs state that repositories created after July 15, 2026 default to an immutable subject that includes owner and repository IDs, `repo:OWNER@OWNER-ID/REPO@REPO-ID:ref:refs/heads/BRANCH`, and renames or transfers after that date also move to it. A trust policy written for the old name-based format will silently stop matching."),
      code('json', 'Trust policy for the deploy role. StringEquals on both aud and sub; compare with the broken variants in the table below.', r`{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Principal": { "Federated": "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com" },
    "Condition": {
      "StringEquals": {
        "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        "token.actions.githubusercontent.com:sub": "repo:acme/payments:ref:refs/heads/main"
      }
    }
  }]
}`),
      code('yaml', 'Workflow side. id-token: write is what lets the job request the JWT; contents: read keeps repo access minimal.', r`permissions:
  id-token: write
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::123456789012:role/gha-deploy
          aws-region: eu-west-1`),
      p("The condition semantics are easy to get wrong and cheap to test locally. The module below implements `StringEquals` and `StringLike` (the glob form) the way IAM condition operators behave and evaluates three policies against five subjects. Lab 1 reuses it as the trust-policy engine."),
      code('python', 'cond.py: StringEquals is exact; StringLike treats * as a glob. Both operators must pass for every listed claim.', r`from fnmatch import fnmatchcase


def string_equals(actual: str, expected: str) -> bool:
    return actual == expected


def string_like(actual: str, expected: str) -> bool:
    return fnmatchcase(actual, expected)


OPERATORS = {"StringEquals": string_equals, "StringLike": string_like}


def evaluate(conditions: dict, claims: dict) -> bool:
    for operator, pairs in conditions.items():
        match = OPERATORS[operator]
        for claim, expected in pairs.items():
            if claim not in claims or not match(str(claims[claim]), expected):
                return False
    return True


if __name__ == "__main__":
    pinned = {"StringEquals": {"aud": "sts.amazonaws.com", "sub": "repo:acme/payments:ref:refs/heads/main"}}
    org_wide = {"StringEquals": {"aud": "sts.amazonaws.com"}, "StringLike": {"sub": "repo:acme/*"}}
    audience_only = {"StringEquals": {"aud": "sts.amazonaws.com"}}
    subjects = [
        "repo:acme/payments:ref:refs/heads/main",
        "repo:acme/payments:pull_request",
        "repo:acme/payments:environment:production",
        "repo:acme/experiments:ref:refs/heads/main",
        "repo:mallory/payments:ref:refs/heads/main",
    ]
    print(f"{'sub':46} pinned  org-wide  aud-only")
    for sub in subjects:
        claims = {"aud": "sts.amazonaws.com", "sub": sub}
        row = [evaluate(p, claims) for p in (pinned, org_wide, audience_only)]
        print(f"{sub:46} {str(row[0]):7} {str(row[1]):9} {row[2]}")`),
      code('text', 'Output. The org-wide wildcard lets pull requests and a sibling repo in; audience-only lets in all of GitHub, including mallory.', r`sub                                            pinned  org-wide  aud-only
repo:acme/payments:ref:refs/heads/main         True    True      True
repo:acme/payments:pull_request                False   True      True
repo:acme/payments:environment:production      False   True      True
repo:acme/experiments:ref:refs/heads/main      False   True      True
repo:mallory/payments:ref:refs/heads/main      False   False     True`),
      callout('practice', 'Practice: what the vendors document', "The EKS docs describe IRSA as the same mechanism: the Kubernetes API server signs a projected service-account token, AWS verifies it against the cluster's OIDC discovery endpoint, and the role trust policy matches the token's `sub` (`system:serviceaccount:NAMESPACE:NAME`). The same page notes the cluster's signing key rotates every 7 days and that AWS keeps public keys until they expire, which is why a verifier must fetch the JWKS rather than hard-code a key. GitHub's own guidance is to scope trust to the repository and branch or environment you mean."),
    ],
  },
  {
    id: 'lab-1-oidc-federation',
    title: 'Lab 1: Build a local OIDC issuer and a mini-STS',
    blocks: [
      callout('practice', 'Lab 1 at a glance', "About 25 minutes. Needs Python 3.12 and network access for `pip install`. No Docker, no cloud account. Everything binds to 127.0.0.1. Ran end to end on this guide's author setup with PyJWT 2.15.1 and cryptography 51.0.1."),
      p("Goal: stand up an issuer that publishes discovery and JWKS and mints GitHub-shaped tokens, then write the relying party that verifies a token and applies a trust policy. You will see five tokens allowed or denied for five different reasons, then loosen the policy and watch the damage."),
      list([
        "Create a throwaway directory and virtualenv, then install the libraries: `python3 -m venv venv && ./venv/bin/pip install pyjwt cryptography`.",
        "Save `cond.py` from the previous section, then save `issuer.py`, `sts.py` and `try_token.py` below in the same directory.",
        "Start the issuer in one terminal: `./venv/bin/python issuer.py`. It generates a fresh RSA key in memory on every start.",
        "In another terminal, fetch the discovery document and the JWKS with curl and read the output.",
        "Run `./venv/bin/python try_token.py` and match each line to the check that fired.",
        "Run it again with the argument `loose` (Break it on purpose, below).",
        "Stop the issuer with Ctrl+C and delete the directory.",
      ], true),
      code('python', 'issuer.py: discovery, JWKS and a /token endpoint standing in for the CI runner. The private key never leaves this process; only n and e are published.', r`import base64
import json
import time
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

PORT = 8099
ISSUER = f"http://127.0.0.1:{PORT}"
KID = "lab-key-1"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PEM = KEY.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def b64uint(n: int) -> str:
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def jwks() -> dict:
    nums = KEY.public_key().public_numbers()
    return {"keys": [{"kty": "RSA", "use": "sig", "alg": "RS256", "kid": KID, "n": b64uint(nums.n), "e": b64uint(nums.e)}]}


def mint(sub: str, aud: str, ttl: int) -> str:
    now = int(time.time())
    claims = {"iss": ISSUER, "sub": sub, "aud": aud, "iat": now, "nbf": now, "exp": now + ttl, "jti": str(uuid.uuid4())}
    return jwt.encode(claims, PEM, algorithm="RS256", headers={"kid": KID})


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)
        if url.path == "/.well-known/openid-configuration":
            body = {"issuer": ISSUER, "jwks_uri": ISSUER + "/jwks.json", "id_token_signing_alg_values_supported": ["RS256"]}
        elif url.path == "/jwks.json":
            body = jwks()
        elif url.path == "/token":
            body = {"value": mint(q["sub"][0], q.get("aud", ["sts.lab"])[0], int(q.get("ttl", ["300"])[0]))}
        else:
            self.send_error(404)
            return
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()`),
      code('python', 'sts.py: what AWS does for AssumeRoleWithWebIdentity. Discover, fetch the key by kid, verify signature, issuer, audience and expiry with a pinned algorithm, then evaluate conditions.', r`import json
import urllib.request

import jwt

from cond import evaluate

ISSUER = "http://127.0.0.1:8099"
EXPECTED_AUD = "sts.lab"
PINNED = {"StringEquals": {"aud": "sts.lab", "sub": "repo:acme/payments:ref:refs/heads/main"}}


def assume_role(token: str, trust: dict = PINNED) -> dict:
    discovery = json.load(urllib.request.urlopen(ISSUER + "/.well-known/openid-configuration"))
    signing_key = jwt.PyJWKClient(discovery["jwks_uri"]).get_signing_key_from_jwt(token).key
    claims = jwt.decode(
        token,
        signing_key,
        algorithms=["RS256"],
        audience=EXPECTED_AUD,
        issuer=discovery["issuer"],
        options={"require": ["exp", "iat", "iss", "aud", "sub"]},
    )
    if not evaluate(trust, claims):
        raise PermissionError("trust policy not satisfied for sub=" + claims["sub"])
    return {"role": "lab-deploy", "session_seconds": claims["exp"] - claims["iat"]}`),
      code('python', 'try_token.py: five callers against the pinned policy, or the org-wide wildcard if you pass loose.', r`import json
import sys
import urllib.request
from urllib.parse import urlencode

from sts import PINNED, assume_role

LOOSE = {"StringEquals": {"aud": "sts.lab"}, "StringLike": {"sub": "repo:acme/*"}}
trust = LOOSE if "loose" in sys.argv else PINNED
MAIN = "repo:acme/payments:ref:refs/heads/main"

CASES = {
    "main branch": dict(sub=MAIN),
    "pull request": dict(sub="repo:acme/payments:pull_request"),
    "sibling repo": dict(sub="repo:acme/experiments:ref:refs/heads/main"),
    "wrong audience": dict(sub=MAIN, aud="sts.other"),
    "expired token": dict(sub=MAIN, ttl=-10),
}

for name, params in CASES.items():
    token = json.load(urllib.request.urlopen("http://127.0.0.1:8099/token?" + urlencode(params)))["value"]
    try:
        print(f"{name:15} ALLOW {assume_role(token, trust)}")
    except Exception as exc:
        print(f"{name:15} DENY  {type(exc).__name__}: {exc}")`),
      code('bash', 'Observation 1: what a relying party fetches. The n value is truncated here.', r`$ curl -s http://127.0.0.1:8099/.well-known/openid-configuration
{"issuer": "http://127.0.0.1:8099", "jwks_uri": "http://127.0.0.1:8099/jwks.json", "id_token_signing_alg_values_supported": ["RS256"]}
$ curl -s http://127.0.0.1:8099/jwks.json | cut -c1-200
{"keys": [{"kty": "RSA", "use": "sig", "alg": "RS256", "kid": "lab-key-1", "n": "zkzEXoZIcOxcG2HaUf2ia13hRkIY5BZZSFvurzQ9ovxyU4uRKow0PCJxQIpoYj7cibOvElGKS1xCIQztVh0vU89jw0YOhKZuKY8rRl_GcHp5DC9YnydWRWx`),
      code('text', 'Observation 2: pinned policy. The wrong audience and the expired token die in the library; the pull request and the sibling repo die in the trust policy.', r`$ ./venv/bin/python try_token.py
main branch     ALLOW {'role': 'lab-deploy', 'session_seconds': 300}
pull request    DENY  PermissionError: trust policy not satisfied for sub=repo:acme/payments:pull_request
sibling repo    DENY  PermissionError: trust policy not satisfied for sub=repo:acme/experiments:ref:refs/heads/main
wrong audience  DENY  InvalidAudienceError: Audience doesn't match
expired token   DENY  ExpiredSignatureError: Signature has expired`),
      callout('warning', 'Break it on purpose: the org-wide wildcard', "Run `./venv/bin/python try_token.py loose`. The policy now says `StringLike sub repo:acme/*`, a shape people write to 'cover all our repos'. Symptom: the pull-request token and the token from `acme/experiments` are both ALLOWed. Cause: the wildcard matches every subject in the organisation, including pull request jobs from anyone who can open one and repositories nobody reviews. Fix: StringEquals on the full subject, or an environment subject (`repo:acme/payments:environment:production`) guarded by GitHub environment protection rules. The audience and expiry checks still held, which is the point: they answer 'is this token valid', never 'is this caller the right one'."),
      code('text', 'Observation 3: loose policy. Same tokens, wider door.', r`$ ./venv/bin/python try_token.py loose
main branch     ALLOW {'role': 'lab-deploy', 'session_seconds': 300}
pull request    ALLOW {'role': 'lab-deploy', 'session_seconds': 300}
sibling repo    ALLOW {'role': 'lab-deploy', 'session_seconds': 300}
wrong audience  DENY  InvalidAudienceError: Audience doesn't match
expired token   DENY  ExpiredSignatureError: Signature has expired`),
      p("Cleanup: stop the issuer, then remove the lab directory. Nothing else was created."),
    ],
  },
  {
    id: 'lab-2-oauth-pkce',
    title: 'Lab 2: Authorization code with PKCE against a toy server',
    blocks: [
      callout('practice', 'Lab 2 at a glance', "About 20 minutes. Python 3.12 stdlib only, nothing to install. Servers bind to 127.0.0.1:8098. Ran end to end. The secret in the client-credentials case is a lab constant, not a credential for anything."),
      p("Goal: run an authorization server that enforces PKCE, exact redirect matching and single-use codes, then drive it with a client in five scenarios. The point is to see which attack each rule stops. The server is deliberately tiny and not production code: it has no user login, no consent screen and no token signing."),
      list([
        "Save `authz_server.py` and `pkce_client.py` into a new directory.",
        "Start the server: `python3 authz_server.py` in one terminal.",
        "In another terminal run `python3 pkce_client.py happy` and read the result.",
        "Run the scenarios `replay`, `stolen-code`, `bad-redirect`, `no-pkce` and `client-credentials` one at a time.",
        "For each failure, find the line in `authz_server.py` that produced the error.",
        "Stop the server with Ctrl+C.",
      ], true),
      code('python', 'authz_server.py: note CODES.pop (single use), the exact redirect_uri comparison, and compare_digest on the challenge.', r`import base64
import hashlib
import json
import secrets
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlencode, urlparse

PORT = 8098
CLIENTS = {
    "spa-web": {"redirect_uri": "http://127.0.0.1:9000/callback", "secret": None},
    "svc-reports": {"redirect_uri": None, "secret": "lab-only-client-secret"},
}
CODES: dict[str, dict] = {}


def s256(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode()


class Handler(BaseHTTPRequestHandler):
    def reply(self, status: int, body: dict, location: str = ""):
        data = json.dumps(body).encode()
        self.send_response(status)
        if location:
            self.send_header("Location", location)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        client = CLIENTS.get(q.get("client_id", ""))
        if url.path != "/authorize" or not client:
            return self.reply(404, {"error": "unknown_client"})
        if q.get("redirect_uri") != client["redirect_uri"]:
            return self.reply(400, {"error": "invalid_request", "error_description": "redirect_uri must match exactly"})
        if q.get("code_challenge_method") != "S256" or not q.get("code_challenge"):
            return self.reply(400, {"error": "invalid_request", "error_description": "PKCE with S256 is required"})
        code = secrets.token_urlsafe(16)
        CODES[code] = {"client_id": q["client_id"], "challenge": q["code_challenge"], "redirect_uri": q["redirect_uri"], "exp": time.time() + 60}
        # a real server authenticates the user and asks for consent here
        location = q["redirect_uri"] + "?" + urlencode({"code": code, "state": q.get("state", "")})
        self.reply(302, {}, location)

    def do_POST(self):
        form = {k: v[0] for k, v in parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode()).items()}
        grant = form.get("grant_type")
        if grant == "client_credentials":
            client = CLIENTS.get(form.get("client_id", ""))
            if not client or client["secret"] != form.get("client_secret"):
                return self.reply(401, {"error": "invalid_client"})
            return self.reply(200, {"access_token": secrets.token_urlsafe(24), "token_type": "Bearer", "expires_in": 300})
        if grant != "authorization_code":
            return self.reply(400, {"error": "unsupported_grant_type"})
        record = CODES.pop(form.get("code", ""), None)  # pop: a code works once
        ok = (
            record
            and record["exp"] > time.time()
            and record["client_id"] == form.get("client_id")
            and record["redirect_uri"] == form.get("redirect_uri")
            and secrets.compare_digest(record["challenge"], s256(form.get("code_verifier", "")))
        )
        if not ok:
            return self.reply(400, {"error": "invalid_grant"})
        self.reply(200, {"access_token": secrets.token_urlsafe(24), "token_type": "Bearer", "expires_in": 300})

    def log_message(self, *args):
        pass


HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()`),
      code('python', 'pkce_client.py: generates the verifier, sends only the challenge, checks state on return, and exchanges the code.', r`import base64
import hashlib
import http.client
import json
import secrets
import sys
from urllib.parse import parse_qs, urlencode, urlparse

HOST, PORT = "127.0.0.1", 8098
CALLBACK = "http://127.0.0.1:9000/callback"


def call(method: str, path: str, form: dict | None = None):
    conn = http.client.HTTPConnection(HOST, PORT)
    body = urlencode(form) if form else None
    conn.request(method, path, body, {"Content-Type": "application/x-www-form-urlencoded"} if form else {})
    resp = conn.getresponse()
    return resp.status, resp.getheader("Location"), json.loads(resp.read() or b"{}")


def pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def authorize(challenge: str, redirect_uri: str = CALLBACK, method: str = "S256") -> tuple[str, str]:
    state = secrets.token_urlsafe(8)
    query = urlencode({"client_id": "spa-web", "redirect_uri": redirect_uri, "response_type": "code", "state": state,
                       "code_challenge": challenge, "code_challenge_method": method})
    status, location, body = call("GET", "/authorize?" + query)
    if status != 302:
        print("  authorize ->", status, body)
        sys.exit(0)
    params = parse_qs(urlparse(location).query)
    assert params["state"][0] == state, "state mismatch: possible CSRF"
    return params["code"][0], state


def exchange(code: str, verifier: str, redirect_uri: str = CALLBACK):
    form = {"grant_type": "authorization_code", "client_id": "spa-web", "code": code,
            "redirect_uri": redirect_uri, "code_verifier": verifier}
    status, _, body = call("POST", "/token", form)
    return status, {k: (v[:6] + "...") if k == "access_token" else v for k, v in body.items()}


scenario = sys.argv[1] if len(sys.argv) > 1 else "happy"
verifier, challenge = pair()
if scenario == "happy":
    code, _ = authorize(challenge)
    print("exchange with the right verifier:", exchange(code, verifier))
elif scenario == "replay":
    code, _ = authorize(challenge)
    print("first use :", exchange(code, verifier))
    print("second use:", exchange(code, verifier))
elif scenario == "stolen-code":
    code, _ = authorize(challenge)
    attacker_guess, _ = pair()
    print("attacker holds the code, guesses a verifier:", exchange(code, attacker_guess))
elif scenario == "bad-redirect":
    authorize(challenge, redirect_uri="http://127.0.0.1:9000/callback/../evil")
elif scenario == "no-pkce":
    authorize("", method="plain")
elif scenario == "client-credentials":
    form = {"grant_type": "client_credentials", "client_id": "svc-reports", "client_secret": "lab-only-client-secret"}
    print("machine to machine:", call("POST", "/token", form)[::2])`),
      code('text', 'Observed output. Access tokens are truncated by the client; the last one is printed in full by the client-credentials case.', r`$ python pkce_client.py happy
exchange with the right verifier: (200, {'access_token': 'fdSPai...', 'token_type': 'Bearer', 'expires_in': 300})
$ python pkce_client.py replay
first use : (200, {'access_token': 'y4zhBO...', 'token_type': 'Bearer', 'expires_in': 300})
second use: (400, {'error': 'invalid_grant'})
$ python pkce_client.py stolen-code
attacker holds the code, guesses a verifier: (400, {'error': 'invalid_grant'})
$ python pkce_client.py bad-redirect
  authorize -> 400 {'error': 'invalid_request', 'error_description': 'redirect_uri must match exactly'}
$ python pkce_client.py no-pkce
  authorize -> 400 {'error': 'invalid_request', 'error_description': 'PKCE with S256 is required'}
$ python pkce_client.py client-credentials
machine to machine: (200, {'access_token': 'jGTNdAMItK0NXCuYu8em9jfbZr-qmdPP', 'token_type': 'Bearer', 'expires_in': 300})`),
      callout('warning', 'Debug this: the stolen code', "Scenario `stolen-code` returns `invalid_grant`. Walk it backwards. Symptom: the attacker holds a valid, unexpired code and still gets no token. The server computed SHA-256 of the verifier it was given and compared it to the challenge stored when the code was issued. The attacker never saw the verifier, because it never left the client, so the hashes differ. Now delete the `compare_digest` condition from `authz_server.py`, restart, and rerun `stolen-code`: it succeeds. That is the entire value of PKCE, and it is why RFC 9700 says the server must enforce the verifier whenever a challenge was sent."),
      p("Cleanup: Ctrl+C the server and delete the directory. Things this toy leaves out and a real server must do: authenticate the user, bind the code to the user and scopes, limit code lifetime to under a minute, rate-limit the token endpoint and issue signed, audience-restricted tokens."),
    ],
  },
  {
    id: 'host-and-cluster-identity',
    title: 'Identity for hosts, pods and services: IMDS, IRSA, Pod Identity, SPIFFE',
    blocks: [
      p("Inside a cloud, the platform already knows what each workload is, so it can hand out credentials without any stored secret. On EC2 that is the **instance profile**, delivered by the instance metadata service (IMDS). On ECS it is the **task role**, delivered through a credentials URI the agent injects (`AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`). The execution role is a different thing: it lets ECS pull images and read secrets for the task, and the application does not use it. AWS SDKs walk a **default credential chain**, so application code has no keys at all. When a service works on a laptop and fails with `NoCredentialsError` in a container, the task role is the first suspect, and a stale or empty `AWS_ACCESS_KEY_ID` that short-circuits the chain is the second."),
      code('bash', 'Triage inside an ECS container that throws NoCredentialsError. Prints which variables are set without printing values. Not run: needs an ECS task.', r`env | grep -E "^AWS_(CONTAINER|ROLE|WEB|ACCESS)" | sed "s/=.*/=<set>/"
curl -s "http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI" | head -c 40; echo
aws sts get-caller-identity --query Arn --output text`),
      p("The weak spot of instance credentials is that anything able to make the instance send an HTTP request to `169.254.169.254` can read them: a server-side request forgery bug, an open proxy, a container on the host. IMDSv2 makes this harder. Per the EC2 docs, a client first sends a `PUT` to `/latest/api/token` with a TTL header (one second to six hours), then sends the returned token in a header on every `GET`. A `PUT` carrying an `X-Forwarded-For` header is rejected, and the `PUT` response has a hop limit of 1 by default, so a container one network hop away does not get the token back. By default an instance accepts both versions; you opt into IMDSv2-only with `HttpTokens=required`. The docs say requests without a valid token then get 401."),
      p("The script below is a 30-line imitation of that contract, bound to localhost. It is not AWS, but it makes the behaviour that stops simple SSRF visible: a plain GET gets 401 because a GET-only bug cannot first perform the PUT."),
      code('python', 'fake_imds.py: the token handshake, not the real service. Real IMDS also enforces the hop limit at the IP layer, which this toy cannot show.', r`import secrets
from http.server import BaseHTTPRequestHandler, HTTPServer

TOKENS: set[str] = set()


class Imds(BaseHTTPRequestHandler):
    def do_PUT(self):
        if self.path != "/latest/api/token" or "X-Forwarded-For" in self.headers:
            self.send_error(403)
            return
        token = secrets.token_urlsafe(16)
        TOKENS.add(token)
        self.reply(200, token)

    def do_GET(self):
        if self.headers.get("X-aws-ec2-metadata-token") not in TOKENS:
            self.send_error(401)
            return
        self.reply(200, "lab-role (this is where temporary credentials would be listed)")

    def reply(self, status: int, text: str):
        self.send_response(status)
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text.encode())

    def log_message(self, *args):
        pass


HTTPServer(("127.0.0.1", 8169), Imds).serve_forever()`),
      code('bash', 'Start the fake with python3 fake_imds.py, then: plain GET, the PUT handshake, and a PUT with X-Forwarded-For.', r`$ curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8169/latest/meta-data/iam/security-credentials/
401
$ TOKEN=$(curl -s -X PUT http://127.0.0.1:8169/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
$ curl -s -w " [%{http_code}]\n" -H "X-aws-ec2-metadata-token: $TOKEN" http://127.0.0.1:8169/latest/meta-data/iam/security-credentials/
lab-role (this is where temporary credentials would be listed) [200]
$ curl -s -o /dev/null -w "%{http_code}\n" -X PUT -H "X-Forwarded-For: 203.0.113.9" http://127.0.0.1:8169/latest/api/token
403`),
      p("On Kubernetes the node role is the problem: every pod on a node can reach it unless IMDS is restricted. The two fixes give each service account its own role. **IRSA** registers the cluster's OIDC issuer as an IAM provider, trusts a role on `system:serviceaccount:NAMESPACE:NAME` plus `aud`, and annotates the service account with `eks.amazonaws.com/role-arn`. A webhook injects a projected token and the SDK calls `AssumeRoleWithWebIdentity`, which is exactly what Lab 1 simulated. **EKS Pod Identity** trusts the single principal `pods.eks.amazonaws.com` and keeps the mapping in an association API (cluster, namespace, service account, role). The EKS docs list its advantages: no per-cluster OIDC provider, one role reusable across clusters, and credentials issued per node by an agent DaemonSet. They also list limits as of this writing: up to 5,000 associations per cluster, Linux EC2 nodes only (no Fargate, no Windows, no Outposts, no self-managed clusters on EC2), and an agent that listens on `169.254.170.23`. IRSA still has a place wherever Pod Identity does not run."),
      code('yaml', 'IRSA wiring on the Kubernetes side. The role trust policy must carry the sub condition from the previous section, or any service account in the cluster can assume it. Not run: needs an EKS cluster.', r`apiVersion: v1
kind: ServiceAccount
metadata:
  name: orders-api
  namespace: orders
  annotations:
    eks.amazonaws.com/role-arn: arn:aws:iam::123456789012:role/orders-api`),
      p("Beyond AWS, the vendor-neutral standard is **SPIFFE**. A SPIFFE ID is a URI, `spiffe://trust-domain/workload-id`. A workload gets a short-lived **SVID** in one of two forms, an X.509 certificate or a JWT. The SPIFFE docs recommend X.509 where possible because bearer JWTs can be replayed if intercepted, and say JWT-SVIDs are for cases such as an L7 proxy in the path. SPIRE is the usual implementation: it attests the node, then the agent attests each workload by properties such as namespace and service account, and issues SVIDs over the Workload API. Two services then do mutual TLS and decide using the peer's SPIFFE ID, not its IP. This is what zero trust means in practice: authenticate the caller on every request instead of trusting the network. The openssl commands below issue a one-day certificate with a SPIFFE ID in the URI subject alternative name and check that it verifies against its CA."),
      code('bash', 'A SPIFFE-style X.509 SVID built with openssl 4.1.1. The identity is the URI SAN, not the subject. Short validity is the rotation mechanism.', r`openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout ca.key -out ca.crt -subj "/CN=lab-spire-ca" -days 30
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout api.key -out api.csr -subj "/O=lab"
printf "subjectAltName=URI:spiffe://lab.example/ns/payments/sa/api\nextendedKeyUsage=serverAuth,clientAuth\n" > ext.cnf
openssl x509 -req -in api.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out api.crt -days 1 -extfile ext.cnf
openssl x509 -in api.crt -noout -subject -issuer -dates -ext subjectAltName
openssl verify -CAfile ca.crt api.crt`),
      code('text', 'Output. Certificate valid for 24 hours.', r`$ openssl x509 -in api.crt -noout -subject -issuer -dates -ext subjectAltName
subject=O=lab
issuer=CN=lab-spire-ca
notBefore=Dec 20 09:53:00 2026 GMT
notAfter=Dec 21 09:53:00 2026 GMT
X509v3 Subject Alternative Name: 
    URI:spiffe://lab.example/ns/payments/sa/api
$ openssl verify -CAfile ca.crt api.crt
api.crt: OK`),
      callout('practice', 'Practice: when not to use a mesh', "A service mesh gives you mTLS and identity-based policy without code changes, at the cost of a proxy per pod or node, a control plane to upgrade and one more layer to debug. For a handful of services I would start with Kubernetes NetworkPolicy plus an authenticated gateway, and adopt a mesh or SPIRE-with-libraries when service count, polyglot stacks or compliance make uniform mTLS worth the operations. Keep NetworkPolicy even then: identity and network controls are separate layers."),
    ],
  },
  {
    id: 'stores-and-rotation',
    title: 'Secret stores, caching and rotation',
    blocks: [
      p("Some secrets cannot be federated away: a third-party API key, a database password for a legacy system. Those live in a store. Pick by data type. **AWS Secrets Manager** is built for secrets that rotate: versioned values with staging labels, scheduled rotation, replication and resource policies for cross-account sharing. **SSM Parameter Store** suits configuration and low-churn secrets; its `SecureString` type is KMS-encrypted while `String` is plain text, and it has no built-in rotation. **Vault** is the choice when you need dynamic credentials, one API across clouds and on-premises, or fine-grained policy, and the price is that you operate it. Check current pricing and quotas for each before you decide; they change and are not stated here."),
      p("Cross-account reads need permission on both sides: a resource policy on the secret allowing the other account, and an identity policy on the caller. If the secret uses a customer-managed KMS key, the key policy must allow the caller too, because the AWS-managed key cannot be shared across accounts. Copying a secret between accounts on a timer is the answer to avoid: it makes a second leak site and breaks rotation."),
      p("Consumption matters as much as storage. Fetching on every request adds latency and cost, risks throttling and makes the store a hard dependency of the hot path. Fetch at start or first use, cache in memory with a TTL of minutes, and refetch once on an authentication failure. Never write the value to disk, logs or a dumped environment."),
      p("Rotation in Secrets Manager runs a Lambda that the service calls four times with a `Step` parameter. The AWS docs describe them: `createSecret` stores a new random value as `AWSPENDING`; `setSecret` changes the credential in the database or service; `testSecret` logs in with the pending value; `finishSecret` moves the `AWSCURRENT` label to the new version and gives the old one `AWSPREVIOUS`. Readers asking for no stage get `AWSCURRENT`, so the switch is one label move at the very end. That makes the store consistent. It does not make the clients consistent: anything that cached the old password or holds a pool of connections that reconnect with it fails on the next login after the database changes."),
      p("The docs offer two strategies for database secrets. **Single user** updates one user's password; the docs call it the simplest and appropriate for most uses, and note a short window where calls can be denied between the database change and the secret update, to be covered with retries. **Alternating users** clones the user on the first rotation and flips which one is updated each time, so a stale cache still holds a working credential for one more rotation; the docs recommend it for applications that need high availability and warn that the clone must keep the same permissions as the original. The simulation below models both strategies and two kinds of client, with real stage labels, so you can count the failures instead of arguing about them."),
      code('python', 'rotation_sim.py: in-memory database and store with AWSPENDING/AWSCURRENT/AWSPREVIOUS. Each client makes 5 requests after each of 2 rotations.', r`class Db:
    def __init__(self):
        self.users: dict[str, str] = {}

    def login(self, user: str, password: str) -> bool:
        return self.users.get(user) == password


class Store:
    """Versions plus staging labels, like Secrets Manager."""

    def __init__(self):
        self.versions: dict[str, dict] = {}
        self.stage: dict[str, str] = {}

    def put(self, vid: str, value: dict, stages: list[str]):
        self.versions[vid] = value
        for s in stages:
            self.stage[s] = vid

    def get(self, stage: str = "AWSCURRENT") -> dict:
        return self.versions[self.stage[stage]]

    def finish(self, vid: str):
        self.stage["AWSPREVIOUS"] = self.stage["AWSCURRENT"]
        self.stage["AWSCURRENT"] = vid
        self.stage.pop("AWSPENDING", None)


def rotate(db: Db, store: Store, n: int, alternating: bool):
    current = store.get()
    new_user = ("app_b" if current["user"] == "app_a" else "app_a") if alternating else current["user"]
    new_pw = f"pw-{n}"
    store.put(f"v{n}", {"user": new_user, "password": new_pw}, ["AWSPENDING"])  # createSecret
    db.users[new_user] = new_pw                                                  # setSecret
    assert db.login(new_user, new_pw)                                            # testSecret
    store.finish(f"v{n}")                                                        # finishSecret


class Client:
    def __init__(self, db: Db, store: Store, retry: bool):
        self.db, self.store, self.retry = db, store, retry
        self.cached = store.get()
        self.failures = 0

    def request(self):
        if not self.db.login(**self.cached):
            self.failures += 1
            if self.retry:
                self.cached = self.store.get()


def scenario(alternating: bool, retry: bool) -> int:
    db, store = Db(), Store()
    db.users["app_a"] = "pw-0"
    store.put("v0", {"user": "app_a", "password": "pw-0"}, ["AWSCURRENT"])
    client = Client(db, store, retry)
    for n in (1, 2):
        rotate(db, store, n, alternating)
        for _ in range(5):
            client.request()
    return client.failures


print(f"{'strategy':22} {'client behaviour':24} failed logins in 10 requests over 2 rotations")
for alternating in (False, True):
    for retry in (False, True):
        name = "alternating users" if alternating else "single user"
        how = "refetch on failure" if retry else "cache forever"
        print(f"{name:22} {how:24} {scenario(alternating, retry)}")`),
      code('text', 'Output. Read it as: caching forever fails every request after the first rotation; refetch-on-failure loses one request per rotation; alternating users survives one rotation with a stale cache but not two.', r`strategy               client behaviour         failed logins in 10 requests over 2 rotations
single user            cache forever            10
single user            refetch on failure       2
alternating users      cache forever            5
alternating users      refetch on failure       1`),
      callout('example', 'Worked example: sizing the TTL', "A pool recycles connections every 30 minutes and rotation runs every 30 days. With single-user rotation, a connection that reconnects in the gap between the database change and the secret update fails once; the next reconnect succeeds. With a cache TTL of 5 minutes the longest a client can hold the old password after the label moves is 5 minutes, so failures are bounded to 5 minutes times the share of clients that cache and do not retry. Add refetch-on-failure and the bound drops to one failed request per client. Alternating users make the bound zero for one rotation. The arithmetic is a reason to build the retry, not to buy the strategy."),
      callout('practice', 'Practice: rolling rotation out to 200 secrets', "Inventory first: owner, consumer and kind. Database and AWS-native secrets have managed templates; third-party API keys need a custom function and some cannot be rotated automatically, so those get an owner and a calendar reminder. Prove each consumer reads through the store, caches briefly and retries before you turn rotation on. Pilot on a non-critical service, then go in waves by criticality with a long interval such as 30 days, and track coverage and rotation-caused incidents as metrics. The AWS docs warn that rotation functions are privileged deputies: check that the current credential is valid and that current and pending values point at the same host and user before changing anything."),
    ],
  },
  {
    id: 'vault-model',
    title: 'Vault: seal, auth, policy and leases',
    blocks: [
      p("Vault is a server that stores secrets and, more usefully, generates them. Four ideas carry most of it. **Sealing**: Vault starts sealed, able to reach storage but not decrypt it. Unsealing recovers the root key, by default from Shamir shares held by operators. With auto-unseal an external key service protects that key, and Vault produces recovery keys instead of unseal keys that cannot unseal it if the external service fails. **Auth methods** turn an identity (a Kubernetes service account, a cloud role, a JWT) into a token. **Policies** say which paths a token can touch, deny by default. **Leases**: every dynamic secret and every token has a TTL and a lease ID, and revoking a lease revokes what it granted."),
      p("The two secret families differ in who knows the value. The **KV engine** stores what you put in it; version 2 keeps old versions, so a bad write is recoverable. **Secrets engines** such as the database engine create credentials on demand: Vault holds a privileged connection, runs your creation statements to make a unique user with a random password, and drops it when the lease ends. Each consumer then has its own credential, audit logs name a workload, and a leak is useful for the TTL rather than for months. The Vault docs show `default_ttl` of 1h and `max_ttl` of 24h as the example role values, and tell you to rotate the engine's own root credentials through the rotate-root endpoint rather than reuse them in static roles, because rotation would break everything that shares them."),
      p("The commands below run against a throwaway dev server in a container (Vault 2.2.2 image, in-memory storage, auto-unsealed, root token set by an environment variable; never run dev mode for real data). They show KV versions, a least-privilege policy and what a token holding it can and cannot do, then what happens when Vault is sealed."),
      code('hcl', 'orders-read.hcl: one path, one capability. Anything not listed is denied.', r`path "secret/data/orders/*" {
  capabilities = ["read"]
}`),
      code('bash', 'Start the container first: docker run -d --name seclab-kv --cap-add=IPC_LOCK -e VAULT_DEV_ROOT_TOKEN_ID=lab-root -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=lab-root hashicorp/vault:2.2.2 ; define v() { docker exec seclab-kv vault "$@"; }', r`$ vault status
Key             Value
---             -----
Seal Type       shamir
Initialized     true
Sealed          false
Total Shares    1
Threshold       1
Version         2.2.2
Build Date      2026-11-11T13:53:02Z
Storage Type    inmem
Cluster Name    vault-cluster-e2f9bf2f
Cluster ID      61ebba80-bbc4-67ca-49fd-3252fc33661f
HA Enabled      false
$ vault kv put secret/orders/api key=lab-value-1
===== Secret Path =====
secret/data/orders/api

======= Metadata =======
Key                Value
---                -----
created_time       2026-12-20T09:53:27.786054423Z
custom_metadata    <nil>
deletion_time      n/a
destroyed          false
version            1
$ vault kv put secret/orders/api key=lab-value-2
---                -----
created_time       2026-12-20T09:53:28.34108134Z
custom_metadata    <nil>
deletion_time      n/a
destroyed          false
version            2
$ vault kv get -version=1 secret/orders/api
===== Secret Path =====
secret/data/orders/api

======= Metadata =======
Key                Value
---                -----
created_time       2026-12-20T09:53:27.786054423Z
custom_metadata    <nil>
deletion_time      n/a
destroyed          false
version            1

=== Data ===
Key    Value
---    -----
key    lab-value-1`),
      code('bash', 'Policy, limited token, denial and seal. The token commands pass VAULT_TOKEN with docker exec -e. Remove the container afterwards with docker rm -f seclab-kv.', r`$ vault policy write orders-read - < orders-read.hcl
Success! Uploaded policy: orders-read
$ vault kv get -field=key secret/orders/api            # with the orders-read token
lab-value-2
$ vault kv put secret/orders/api key=hijack             # with the orders-read token
Code: 403. Errors:
	* permission denied
$ vault kv get secret/billing/api                       # with the orders-read token
Code: 403. Errors:
	* permission denied
$ vault token capabilities secret/data/orders/api
read
$ vault operator seal
Success! Vault is sealed.
$ vault status | grep -E "Sealed"
Sealed             true
$ vault kv get secret/orders/api
Code: 503. Errors:
* Vault is sealed`),
      callout('practice', 'Practice: what an outage does', "Vault's seal docs describe sealed as reachable storage with no way to decrypt. The sealed run above returned 503 for a read, which is what every consumer sees if Vault is sealed or down. Running pods keep their credentials until the lease ends, so a short outage is invisible; renewals near expiry and new pods that must authenticate are what break. Design for it: highly available storage with tested snapshots, auto-unseal, TTLs longer than the outage you intend to tolerate against the exposure window you will accept, clients that retry with backoff, and a game day that kills the active node. Lab 3 shows the credential side of this."),
    ],
  },
  {
    id: 'lab-3-vault-dynamic',
    title: 'Lab 3: Vault dev container with dynamic Postgres credentials',
    blocks: [
      callout('practice', 'Lab 3 at a glance', "About 35 minutes. Needs Docker and the images hashicorp/vault:2.2.2 and postgres:16-alpine (16.16). Ran end to end. All passwords are lab constants; the dynamic ones are generated by Vault and shown here as <generated>."),
      p("Goal: have Vault create a unique Postgres user per request, use it, see its permissions, revoke it, watch it expire, and then see what a Vault outage does. You end with an intuition for the three numbers that matter: TTL, max TTL and your outage budget."),
      list([
        "Run the setup script to create a network, a Postgres container with a three-row table, and a dev-mode Vault.",
        "Enable the database secrets engine, register the Postgres connection and create a role from the creation statements file.",
        "Read credentials twice and compare. Then list Postgres roles with `\\du`.",
        "Write a policy that allows reading only `database/creds/orders-app`, create a token with it and use that token to fetch a credential.",
        "Log in as the dynamic user, read the table, try a DELETE, then revoke the lease and log in again.",
        "Break it on purpose: set a 10 second TTL, wait, and watch the login stop working. Then stop Vault and test an existing credential.",
        "Clean up the containers and network.",
      ], true),
      code('bash', 'lab3_setup.sh. VAULT_TOKEN inside the container means every docker exec vault command runs as root unless you override it.', r`docker network create seclab
docker run -d --name seclab-pg --network seclab -e POSTGRES_PASSWORD=lab-pg-root postgres:16-alpine
docker run -d --name seclab-vault --network seclab --cap-add=IPC_LOCK \
  -e VAULT_DEV_ROOT_TOKEN_ID=lab-root -e VAULT_ADDR=http://127.0.0.1:8200 -e VAULT_TOKEN=lab-root \
  hashicorp/vault:2.2.2
sleep 5
docker exec seclab-pg psql -U postgres -c "CREATE TABLE orders (id int); INSERT INTO orders VALUES (1), (2), (3);"`),
      code('sql', 'creation.sql, copied into the Vault container and referenced with creation_statements=@/tmp/creation.sql. VALID UNTIL makes Postgres itself refuse the user after the lease, as a second line of defence.', r`CREATE ROLE "{{name}}" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}';
GRANT SELECT ON ALL TABLES IN SCHEMA public TO "{{name}}";`),
      code('bash', 'Engine, connection, role, two credential reads and the roles Postgres now has. Define v() { docker exec seclab-vault vault "$@"; } first.', r`$ vault secrets enable database
Success! Enabled the database secrets engine at: database/
$ vault write database/config/orders-pg ...
Success! Data written to: database/config/orders-pg
$ vault write database/roles/orders-app ... default_ttl=1m max_ttl=5m
Success! Data written to: database/roles/orders-app
$ vault read database/creds/orders-app
Key                Value
---                -----
lease_id           database/creds/orders-app/cOT4a2Q1gfaMta7MqqrVaJbV
lease_duration     1m
lease_renewable    true
password           <generated>
username           v-token-orders-a-r5Z8w4Hw8W4qxjDu4hQ7-1797760457
$ vault read database/creds/orders-app   (second call)
Key                Value
---                -----
lease_id           database/creds/orders-app/oT5H5FDQTizpP9CmevjjIU0v
lease_duration     1m
lease_renewable    true
password           <generated>
username           v-token-orders-a-fCUw3jMlpIVolSjxenmD-1797760457
$ psql \du
                                                 List of roles
                    Role name                     |                         Attributes                         
--------------------------------------------------+------------------------------------------------------------
 postgres                                         | Superuser, Create role, Create DB, Replication, Bypass RLS
 v-token-orders-a-fCUw3jMlpIVolSjxenmD-1797760457 | Password valid until 2026-12-20 09:55:22+00
 v-token-orders-a-r5Z8w4Hw8W4qxjDu4hQ7-1797760457 | Password valid until 2026-12-20 09:55:22+00`),
      code('hcl', 'orders-app.hcl: the application token can read one credentials path and nothing else.', r`path "database/creds/orders-app" {
  capabilities = ["read"]
}`),
      code('bash', 'Using the limited token, the dynamic user, the privilege boundary and revocation. Vault returns before Postgres finishes; the role is gone when the next login runs.', r`$ vault policy write orders-app - < orders-app.hcl
Success! Uploaded policy: orders-app
$ vault read -format=json database/creds/orders-app   # as the orders-app token
username=v-token-orders-a-iz6QkioQaJH77594fvUc-1797760467
$ psql as the dynamic user: SELECT count(*) FROM orders
     3

$ psql as the dynamic user: DELETE FROM orders
ERROR:  permission denied for table orders
$ vault read sys/leases/lookup (as app token)
Code: 403. Errors:
	* permission denied
$ vault kv get secret/anything   # as the orders-app token
Code: 403. Errors:
$ vault lease revoke <lease_id>
All revocation operations queued successfully!
$ psql again with the revoked credentials
psql: error: connection to server at "localhost" (::1), port 5432 failed: FATAL:  role "v-token-orders-a-..." does not exist
$ psql \du
 postgres                                         | Superuse
 v-token-orders-a-fCUw3jMlpIVolSjxenmD-1797760457 | Password
 v-token-orders-a-r5Z8w4Hw8W4qxjDu4hQ7-1797760457 | Password`),
      callout('warning', 'Break it on purpose: expiry and outage', "Lower the role to default_ttl=10s and max_ttl=20s, read a credential, log in, wait 25 seconds and log in again. Symptom: the first login works and the second fails with role does not exist. Cause: Vault revoked the lease and dropped the user, exactly as intended, and any client holding that credential must now fetch a new one. Then stop the Vault container and test a credential you already hold: it still works, because Postgres does not call Vault on login. What you cannot do is mint a new one, so a new pod cannot start; docker exec itself refuses to run in a stopped container, which is the same thing the application sees as a connection error. Fix both ways: renew leases before expiry and retry on authentication failure, and pick TTLs that outlast your tolerated outage."),
      code('bash', 'The expiry and outage run. Times are wall-clock waits.', r`$ vault write database/roles/orders-app ... default_ttl=10s max_ttl=20s
updated
$ t=0s
 login ok 
$ t=25s (lease expired)
psql: error: connection to server at "localhost" (::1), port 5432 failed: FATAL: role "v-token-orders-a-..." does not exist 
$ vault read database/creds/orders-app  # fresh credential still works
 login ok 
$ docker stop seclab-vault   # Vault outage
stopped
$ existing credential during the outage
 login ok `),
      code('bash', 'Cleanup.', r`docker rm -f seclab-vault seclab-pg
docker network rm seclab`),
      p("Production differences you should not skip: use integrated storage with three or more nodes, auto-unseal, TLS, a real auth method for workloads (Kubernetes or cloud) instead of root tokens, audit devices, and rotate-root on the database engine so Vault's own Postgres password is not a lab constant."),
    ],
  },
  {
    id: 'git-kubernetes-gitops',
    title: 'Secrets in Git, Kubernetes and GitOps',
    blocks: [
      p("A Kubernetes Secret is base64, which is an encoding and not encryption. A Secret manifest committed to Git is a plaintext secret with extra steps. The demonstration takes two commands."),
      code('bash', 'Base64 is reversible by anyone. The value is a labelled canary, not a real password.', r`$ echo -n "CANARY-7f3a-not-a-real-password" | base64
Q0FOQVJZLTdmM2Etbm90LWEtcmVhbC1wYXNzd29yZA==
$ echo "Q0FOQVJZLTdmM2Etbm90LWEtcmVhbC1wYXNzd29yZA==" | base64 -d
CANARY-7f3a-not-a-real-password`),
      p("In a GitOps model (Argo CD or Flux applying whatever is in Git) there are two families of answer. **Encrypt in Git**: Sealed Secrets has a controller holding a private key and you commit `SealedSecret` objects made with `kubeseal`, decryptable only by that cluster; SOPS encrypts the values inside a YAML file with a KMS key or age, leaving keys readable so diffs stay reviewable, and a tool decrypts at apply time. Both keep the secret's life in Git and make rotation a manual re-encrypt and commit, and both make key management your job. The classic Sealed Secrets disaster is rebuilding the cluster from Git without having backed up the controller key: every object is present and none decrypts. **Reference, do not store**: the External Secrets Operator keeps only an `ExternalSecret` in Git, naming a path in Secrets Manager or Vault, and creates the Secret in the cluster. Values never enter Git and rotation in the store flows through on the refresh interval. I would choose ESO whenever a central store exists, and SOPS or Sealed Secrets for small setups and for bootstrap secrets such as the credentials ESO itself needs. Check the CRD version your installed operator serves; the manifest below shows the shape, not a version to copy."),
      code('yaml', 'ExternalSecret shape. refreshInterval is the rotation propagation delay; a zero value means sync once and never again. Pods also have to re-read the mounted file or restart to see a change. Not run: needs a cluster and a store.', r`apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: orders-db
  namespace: orders
spec:
  refreshInterval: 15m
  secretStoreRef:
    name: aws-sm
    kind: ClusterSecretStore
  target:
    name: orders-db
  data:
    - secretKey: password
      remoteRef:
        key: prod/orders/db
        property: password`),
      p("Inside the cluster, Secrets are stored in etcd. The Kubernetes docs state that the API objects can be encrypted at rest through an `EncryptionConfiguration` on the API server, in addition to any disk encryption, and give a warning worth memorising: if the first provider in the list is `identity`, you do not have at-rest encryption, because identity stores plain text. The first listed provider encrypts new writes; later ones are for reading old data. On managed clusters, find out what your provider does by default and whether you can use your own KMS key. This control stops someone who steals an etcd snapshot or a disk. It does nothing about anyone the API server will serve."),
      code('yaml', 'Provider order matters: the first provider encrypts writes, and identity last only reads old plaintext. The kms plugin fields follow the KMS v2 shape from the Kubernetes docs and depend on your plugin and version; this fragment was not run.', r`apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources: ["secrets"]
    providers:
      - kms:
          apiVersion: v2
          name: example-kms-plugin
          endpoint: unix:///var/run/kms.sock
          timeout: 3s
      - identity: {}`),
      p("The real boundary is RBAC. `list` and `watch` on secrets return the values, not just names. Anyone who can create a pod in a namespace can mount any Secret there. A ClusterRoleBinding with secrets access is a cluster-wide read. A compromised node exposes the secrets of pods scheduled on it. So: no wildcard on secrets, `resourceNames` where a single Secret is needed, no secret access for CI service accounts that only deploy, audit logging for secret reads, and short-lived values from an external store so that what leaks is already rotating. Audit with `kubectl auth can-i list secrets -A --as=system:serviceaccount:ci:deployer` for every service account, and review ClusterRoleBindings that reference roles listing secrets. Not run here (needs a cluster)."),
      code('bash', 'Who can read secrets cluster-wide. Not run: needs a cluster.', r`kubectl get clusterrolebindings -o json | jq -r '.items[] | select(.roleRef.kind=="ClusterRole") | [.metadata.name, .roleRef.name] | @tsv'
kubectl auth can-i list secrets -A --as=system:serviceaccount:ci:deployer`),
      callout('example', 'Worked example: a dashboard that became a credential dump', "A team adds a ClusterRole for a status dashboard with resources pods, events and secrets, verbs get, list, watch, because the dashboard copy-paste included it. The dashboard is internet-reachable behind SSO. A bug in it turns into a read primitive, and the attacker's first call is `list secrets` across every namespace: database passwords, registry credentials, third-party API keys, and the token of every service account that has one. Removing `secrets` from the role is a one-word diff. The expensive part is the rotation of everything it could have read, which is why least privilege on read verbs is worth the argument in review."),
    ],
  },
  {
    id: 'lab-4-secret-scanning',
    title: 'Lab 4: Secret scanning on a throwaway repository',
    blocks: [
      callout('practice', 'Lab 4 at a glance', "About 25 minutes. Needs git, Docker and the image zricethezav/gitleaks (v8.30.1 here). The history-rewrite step is labelled not run and the output for it is described, not pasted. The token is generated at run time, matches the GitHub token pattern and works nowhere. Never use a real credential in this lab."),
      p("Goal: commit a fake token, delete it in the next commit, and prove that deleting it fixed nothing. Then block a second leak before it is committed, and teach the scanner an internal token format. Gitleaks runs `git log -p` under the hood, so it sees every commit, which is exactly what a working-tree scan cannot do."),
      list([
        "Create a throwaway repo, commit a README, then commit `deploy.sh` containing a fake `ghp_` token generated with Python.",
        "Commit a second change that removes the token from the file. Check `git log`: the leak is two commits old.",
        "Scan the working tree with `gitleaks dir`, then the history with `gitleaks git`. Compare.",
        "Rewrite history to remove the string (not run, see below), then scan again.",
        "Install the pre-commit hook and a `.gitleaks.toml` with a custom rule, then try to commit a file containing a token in your own format.",
        "Break it on purpose: read the exit code of the failed commit and then think about what `--no-verify` does.",
        "Delete the throwaway directory.",
      ], true),
      code('bash', 'Setup and the two commits. The token is built from random characters at run time and never printed.', r`mkdir leakrepo && cd leakrepo
git init -q -b main . && git config user.email lab@example.com && git config user.name lab
echo "# demo" > README.md && git add . && git commit -qm "init"
FAKE="ghp_$(python3 -c 'import secrets,string;print("".join(secrets.choice(string.ascii_letters+string.digits) for _ in range(36)))')"
printf 'export GITHUB_TOKEN=%s\ncurl -H "Authorization: Bearer $GITHUB_TOKEN" https://api.github.com/user\n' "$FAKE" > deploy.sh
git add . && git commit -qm "add deploy script"
printf 'curl -H "Authorization: Bearer $GITHUB_TOKEN" https://api.github.com/user\n' > deploy.sh
git commit -qam "remove the token from deploy.sh"
git log --oneline`),
      code('bash', 'Working tree versus history. Define gitl() { docker run --rm -v "$PWD":/repo zricethezav/gitleaks:latest "$@"; }. --redact masks the match in output so the scan log does not become a second leak.', r`$ gitleaks dir /repo --redact --no-banner --no-color
9:55AM INF scanned ~81 bytes (81 bytes) in 52.9ms
9:55AM INF no leaks found
$ gitleaks git /repo --redact --no-banner --no-color -v
Finding:     REDACTED
Secret:      REDACTED
RuleID:      github-pat
Entropy:     4.646440
File:        deploy.sh
Line:        1
Commit:      108c67f39931b5d7864da28a2d454b0047e27113
Author:      lab
Email:       lab@example.com
Date:        2026-12-20T09:55:32Z
Fingerprint: 108c67f39931b5d7864da28a2d454b0047e27113:deploy.sh:github-pat:1
9:55AM INF 3 commits scanned.
9:55AM INF scanned ~142 bytes (142 bytes) in 276ms
9:55AM WRN leaks found: 1
(exit code of the git scan:)
1`),
      p("Read the result: the working tree is clean and the history is not. Deleting the line in a later commit removes it from the tip only. Anyone who cloned, any fork, any cached pull-request ref and any scraper that saw the first push still has it. So the order of response is fixed: **revoke or rotate the credential first**, then check what it did while exposed (for AWS keys, CloudTrail for that access key since the push), then clean history as hygiene, then prevent a repeat. For a public push assume bots saw it within minutes."),
      p("Rewriting history is done with `git filter-repo` and a replacement file. The step was not run in this lab environment because the sandbox that produced this guide blocked history rewrites, so treat the following as the shape of the commands and expect something like it. A `--replace-text` file with `regex:ghp_[A-Za-z0-9]{36}==>REMOVED` rewrites every commit, so every hash after the first changes, `git show HEAD~1:deploy.sh` shows the string `REMOVED` where the token was, and rescanning with gitleaks reports no leaks. Everyone who cloned must re-clone, and hosting caches may need a support request."),
      code('bash', 'History rewrite. Not run. filter-repo is a separate tool (pip install git-filter-repo).', r`cat > expressions.txt <<'EOF'
regex:ghp_[A-Za-z0-9]{36}==>REMOVED
EOF
git filter-repo --force --replace-text expressions.txt
git log --oneline          # every hash after the first one has changed
gitl git /repo --redact --no-banner --no-color`),
      p("Prevention has two layers. A **local hook** fails the commit before the secret exists in history. A **server-side check** (CI, and the hosting platform's own push protection) catches what a developer skips with `--no-verify` or a machine without the hook. The README for gitleaks documents a pre-commit integration and a config lookup order: `--config`, the `GITLEAKS_CONFIG` variable, `GITLEAKS_CONFIG_TOML`, then `.gitleaks.toml` in the target path, else the defaults. The hook below calls the container with `--pre-commit --staged`, and the custom rule extends the default rule set."),
      code('bash', 'pre-commit hook, installed as .git/hooks/pre-commit and made executable.', r`#!/bin/sh
docker run --rm -v "$(pwd)":/repo zricethezav/gitleaks:latest git /repo --pre-commit --staged --redact --no-banner --no-color`),
      code('toml', '.gitleaks.toml: keep the defaults and add a rule for an internal token format. Keywords make the scan faster by skipping files without them.', r`[extend]
useDefault = true

[[rules]]
id = "acme-internal-token"
description = "Acme internal API token"
regex = '''acme_live_[a-z0-9]{24}'''
keywords = ["acme_live_"]`),
      code('bash', 'Try to commit a file holding a token in the custom format. The token is random lowercase characters generated at run time.', r`printf 'TOKEN=acme_live_%s\n' "$(python3 -c 'import secrets,string;print("".join(secrets.choice(string.ascii_lowercase+string.digits) for _ in range(24)))')" > settings.txt
git add settings.txt .gitleaks.toml
git commit -m "add settings"; echo "git commit exit code: $?"
git status --short`),
      code('text', 'Observed. The commit is refused with exit code 1, the files remain staged and no new commit exists (git log still shows the earlier head).', r`9:56AM INF 0 commits scanned.
9:56AM INF scanned ~209 bytes (209 bytes) in 106ms
9:56AM WRN leaks found: 1
git commit exit code: 1
A  .gitleaks.toml
A  settings.txt
b7b372b remove the token from deploy.sh`),
      callout('warning', 'Break it on purpose: skipping the hook', "Run `git commit --no-verify -m skip` in the same repo. The hook is bypassed and the token is committed. This is why the local hook is a convenience and the CI scan plus platform push protection are the control. Make the scan a required check on the default branch, scan the full history once with a baseline of accepted findings (`--baseline-path`, from a saved report) so new findings stand out, and track time from push to revoke as a metric. The gitleaks README also states that the project is feature complete and receives only security patches, with the author moving focus to a successor, so check that against your own tooling plans."),
      p("Cleanup: delete the `leakrepo` directory. Nothing else was created. If you used the Docker image only for this lab, `docker image rm zricethezav/gitleaks` removes it."),
    ],
  },
  {
    id: 'env-logs-dumps',
    title: 'Environment variables, logs and dumps',
    blocks: [
      p("Twelve-factor guidance puts config in environment variables, and teams extend it to secrets. For secrets the cost is that environment variables leak sideways. They are readable from `/proc/<pid>/environ` by the same user or root, they show in container inspection output and orchestrator manifests, every child process inherits them, and crash dumps, debug endpoints and error reporters that print the environment capture them. The demonstration is one container and two commands; the value is a labelled canary."),
      code('bash', 'Run with: docker run --rm -e DB_PASSWORD=CANARY-7f3a-not-a-real-password alpine:3.20 sh -c <script>. Process 1 exposes it through /proc, and a child process inherits it.', r`DB_PASSWORD=CANARY-7f3a-not-a-real-password
--- child process inherits it:
1`),
      p("Alternatives, in order of preference on AWS: no value at all, because the application uses its role; the application fetches the secret at runtime into memory; or, on Kubernetes, the secret is mounted as a read-only file and only the path goes in an environment variable (`DB_PASSWORD_FILE=/run/secrets/db/password`). Mounted Secret volumes are backed by in-memory storage on the node, update when the Secret changes (the app must re-read), and are not inherited by children. Then the other half: logs. The most common leak is not an attacker but a helpful line added during an outage that logs a whole config object."),
      code('python', 'redact.py: a naive log of a config dict, then a logging.Filter that scrubs key=value shapes.', r`import logging
import re

SECRET_KEYS = re.compile(r"(password|token|secret|authorization)=\S+", re.IGNORECASE)


class Redact(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = SECRET_KEYS.sub(lambda m: m.group(1) + "=[REDACTED]", str(record.getMessage()))
        record.args = ()
        return True


logging.basicConfig(format="%(levelname)s %(message)s", level=logging.INFO)
log = logging.getLogger("payments")
cfg = {"host": "db.internal", "user": "app", "password": "CANARY-7f3a-not-a-real-password"}

log.info("connecting with %s", cfg)
log.addFilter(Redact())
log.info("connecting to password=%s at %s", cfg["password"], cfg["host"])
log.info("connecting with %s", cfg)`),
      code('text', 'Output. The filter fixes the key=value line but misses the dict, because the dict prints as quoted Python, not password=value.', r`INFO connecting with {'host': 'db.internal', 'user': 'app', 'password': 'CANARY-7f3a-not-a-real-password'}
INFO connecting to password=[REDACTED] at db.internal
INFO connecting with {'host': 'db.internal', 'user': 'app', 'password': 'CANARY-7f3a-not-a-real-password'}`),
      callout('warning', 'Debug this: the filter that did not filter', "Symptom: line 3 of the output still contains the canary even though a redaction filter is installed. Walk it back: the filter's regex looks for `password=` followed by non-space. The dict prints as `'password': 'CANARY...'`, a different shape, so no match. Pattern redaction is a safety net with gaps by construction. The structural fix is to never pass the config object to the logger: log `cfg['host']` and `cfg['user']` explicitly. Then prove it with a canary: put a known fake value through the staging environment and scan the log store for it. A hit means rotate and fix the code path; no hit means your control survived one test, which is all a canary can say."),
      list([
        "Never log objects that contain credentials; log named safe fields.",
        "Redact in the application and again in the log collector, since either alone has gaps.",
        "Plant a canary secret in staging and alert if it appears in any log, trace or error report.",
        "Disable or authenticate debug endpoints that dump environment or configuration.",
        "Treat anything a secret touched as in scope when you rotate after a leak: crash dumps and log archives included.",
      ]),
    ],
  },
  {
    id: 'kms-envelope',
    title: 'KMS and envelope encryption',
    blocks: [
      p("Encrypting data with a managed key service has one awkward constraint: you do not want to send big data to the service, and the key must never leave it. Envelope encryption resolves this with two key layers. AWS KMS's data-key documentation describes it: `GenerateDataKey` returns a plaintext data key for immediate use and a copy encrypted under your KMS key. You encrypt locally with the plaintext key, discard it, and store the encrypted copy beside the ciphertext. To read, you ask KMS to decrypt the small encrypted key and then decrypt locally. KMS never sees your data and the master key never leaves KMS."),
      p("Access to the master key is decided by the **key policy first**; IAM policies only count where the key policy allows them. Cross-account use needs both sides to allow. An **encryption context**, such as a tenant ID, is authenticated but not secret: decrypt only works with the same context, and it appears in CloudTrail, which gives you both a binding and an audit trail. At volume every decrypt is an API call with quotas and cost, so high-throughput paths cache data keys or use features such as S3 bucket keys; check current quotas and pricing for your region."),
      p("The script below is the same structure with a local stand-in for KMS: an in-memory master key wraps a fresh data key and binds it to a context with AES-GCM. It runs without AWS so you can see the failure modes. Use it to understand the shape, not as a crypto library; production code should use the AWS Encryption SDK or your cloud's client."),
      code('python', 'envelope.py: seal stores the wrapped data key next to the ciphertext. Both the wrap and the data encryption carry the tenant context as associated data.', r`import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MASTER = AESGCM.generate_key(bit_length=256)  # stands in for a KMS key that never leaves the service


def kms_generate_data_key(context: bytes) -> tuple[bytes, bytes]:
    data_key = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    wrapped = nonce + AESGCM(MASTER).encrypt(nonce, data_key, context)
    return data_key, wrapped


def kms_decrypt(wrapped: bytes, context: bytes) -> bytes:
    return AESGCM(MASTER).decrypt(wrapped[:12], wrapped[12:], context)


def seal(payload: bytes, tenant: str) -> dict:
    context = f"tenant={tenant}".encode()
    data_key, wrapped = kms_generate_data_key(context)
    nonce = os.urandom(12)
    return {"tenant": tenant, "nonce": nonce, "ct": AESGCM(data_key).encrypt(nonce, payload, context), "wrapped_key": wrapped}


def open_sealed(record: dict, tenant: str) -> bytes:
    context = f"tenant={tenant}".encode()
    data_key = kms_decrypt(record["wrapped_key"], context)
    return AESGCM(data_key).decrypt(record["nonce"], record["ct"], context)


record = seal(b"card ending 4242", "acme")
print("stored record keys     :", sorted(record))
print("wrapped key size       :", len(record["wrapped_key"]), "bytes (12 nonce + 32 key + 16 tag)")
print("decrypt, right tenant  :", open_sealed(record, "acme"))
for label, tenant in (("decrypt, wrong tenant ", "globex"),):
    try:
        open_sealed(record, tenant)
    except InvalidTag:
        print(label, ": InvalidTag (context mismatch, KMS refuses to unwrap)")
tampered = {**record, "ct": record["ct"][:-1] + bytes([record["ct"][-1] ^ 1])}
try:
    open_sealed(tampered, "acme")
except InvalidTag:
    print("decrypt, 1 bit flipped : InvalidTag (ciphertext is authenticated)")`),
      code('text', 'Output. Right context decrypts; wrong context and a flipped bit both raise InvalidTag.', r`stored record keys     : ['ct', 'nonce', 'tenant', 'wrapped_key']
wrapped key size       : 60 bytes (12 nonce + 32 key + 16 tag)
decrypt, right tenant  : b'card ending 4242'
decrypt, wrong tenant  : InvalidTag (context mismatch, KMS refuses to unwrap)
decrypt, 1 bit flipped : InvalidTag (ciphertext is authenticated)`),
      callout('warning', 'Break it on purpose: store the plaintext key', "Change `seal` to return `data_key` instead of `wrapped` in the `wrapped_key` field and rerun. Everything still works, which is the trap: anyone who reads the stored record can now decrypt without KMS, so the encryption protects nothing against database access and no log shows it. The review question for any envelope code is 'what exactly is stored beside the ciphertext, and is the plaintext key gone from memory after use'."),
      callout('practice', 'Practice: deleting a key is data loss', "KMS keys are scheduled for deletion with a waiting period. Once it ends, anything encrypted under the key is unrecoverable. The safe procedure for an unrecognised key is to disable it, watch CloudTrail and alarms for failed Decrypt calls through at least one full backup and batch cycle, and only then schedule deletion with a long waiting period. Automatic key rotation keeps old key material so old ciphertext still decrypts; it is not a way to invalidate anything. Verify these details against the current KMS docs for your key type; they were not re-read for this guide."),
    ],
  },
  {
    id: 'least-privilege-and-incidents',
    title: 'Least privilege, trust boundaries and stolen-credential response',
    blocks: [
      p("IAM is default deny. Least privilege means building an explicit allow list scoped by action, resource and condition, not subtracting from a wildcard. Starting from a role that has `s3:*` and `dynamodb:*` on `*`, work from evidence: generate a policy from observed CloudTrail activity (IAM Access Analyzer can do this, and last-accessed data shows services never used), then tighten resources, attach the new policy alongside, watch for AccessDenied, and remove the wildcard. Check that data events are logged or the generated policy will miss data-plane calls. This paragraph describes AWS features from the reviewed syllabus rather than a page opened for this guide, so verify the details in your account."),
      p("A linter catches the obvious shapes before they merge. The script below flags wildcard actions, `Resource: *` and the dangerous `iam:PassRole` on every role, run against a draft policy and its corrected version."),
      code('python', 'policy_lint.py: Allow statements only. Real linters (and IAM Access Analyzer validation) go much further; this shows the idea.', r`import json
import sys


def as_list(value) -> list:
    return value if isinstance(value, list) else [value]


def findings(policy: dict) -> list[str]:
    out = []
    for i, st in enumerate(as_list(policy["Statement"])):
        if st.get("Effect") != "Allow":
            continue
        actions, resources = as_list(st.get("Action", [])), as_list(st.get("Resource", []))
        for a in actions:
            if a == "*" or a.endswith(":*"):
                out.append(f"statement {i}: wildcard action {a}")
        if "*" in resources:
            out.append(f"statement {i}: Resource is *")
        if any(a.lower() == "iam:passrole" for a in actions) and "*" in resources:
            out.append(f"statement {i}: iam:PassRole on every role (privilege escalation path)")
    return out


for path in sys.argv[1:]:
    result = findings(json.load(open(path)))
    print(path, "->", "clean" if not result else "")
    for line in result:
        print("   ", line)`),
      code('json', 'draft.json: the version a team might ship. fixed.json scopes KMS to one key ARN and the two actions an S3 SSE-KMS writer needs; test it, since the exact set depends on how the bucket encrypts.', r`{"Version": "2012-10-17", "Statement": [
  {"Effect": "Allow", "Action": ["s3:PutObject"], "Resource": "arn:aws:s3:::acme-uploads/*"},
  {"Effect": "Allow", "Action": ["kms:*"], "Resource": "*"},
  {"Effect": "Allow", "Action": ["iam:PassRole", "ec2:RunInstances"], "Resource": "*"}
]}`),
      code('text', 'Output.', r`$ python policy_lint.py draft.json fixed.json
draft.json -> 
    statement 1: wildcard action kms:*
    statement 1: Resource is *
    statement 2: Resource is *
    statement 2: iam:PassRole on every role (privilege escalation path)
fixed.json -> clean`),
      p("Trust is also a permission. Three failure modes recur. **Confused deputy**: a vendor serving many customers from one AWS account can be tricked into using its access against your role by another customer; the defence is an external ID, a value the vendor assigns per customer and your trust policy requires with the `sts:ExternalId` condition, along with pinning the vendor's specific role rather than the account root. For AWS services acting for you, `aws:SourceArn` and `aws:SourceAccount` conditions do the same job. **Privilege escalation through PassRole**: if a developer can pass any role to a service they can launch an instance with an admin role and act as it, so scope `iam:PassRole` to specific role ARNs and to the service with `iam:PassedToService`. **Org-wide drift**: use Service Control Policies to set a ceiling on each account that no local admin can lift (deny disabling CloudTrail, leaving the organisation, creating long-lived IAM user keys), permissions boundaries for delegated role creation, and detective controls on IAM changes. SCPs filter and never grant, and do not apply to the management account, so keep workloads out of it. Test changes on one organisational unit first; SCP denials are hard to debug without published guidance."),
      p("Now the incident. GuardDuty reports that an instance role's credentials are being used from an IP outside AWS. There is no access key to deactivate: these are temporary session credentials, with keys starting `ASIA`. The AWS IAM docs describe the lever: attach a deny policy conditioned on `aws:TokenIssueTime` earlier than a cutoff, which is what the console's Revoke active sessions does. It denies every session issued before the time, plus roughly 30 seconds into the future to cover propagation, and sessions created after that are unaffected. It cannot be used on service-linked roles. Revoking sessions is not the whole response."),
      code('json', 'The revocation policy. Attach as an inline policy to the role; replace the timestamp with now. Remove it once the incident is closed so it does not linger as a confusing deny. Adapted from the IAM user guide; not run (needs an account).', r`{
  "Version": "2012-10-17",
  "Statement": {
    "Effect": "Deny",
    "Action": "*",
    "Resource": "*",
    "Condition": { "DateLessThan": { "aws:TokenIssueTime": "2026-12-12T03:00:00Z" } }
  }
}`),
      list([
        "Revoke sessions on the role (the deny above) and, if the leak path is known, isolate the host.",
        "Scope with CloudTrail: filter on the session's access key ID or role session name from the first foreign IP onward. Look for iam Create and Attach calls, AssumeRole hops into other accounts, odd-region RunInstances and GetSecretValue.",
        "Delete persistence the attacker created. New users, keys and roles survive revocation of the original session.",
        "Find the leak path (SSRF against IMDSv1, a dumped environment, a stolen container), replace the host rather than clean it and enforce IMDSv2.",
        "Rotate every secret the role could read, then measure time from finding to revocation and rehearse the runbook.",
      ], true),
    ],
  },
  {
    id: 'field-troubleshooting',
    title: 'Field troubleshooting',
    blocks: [
      p("Four failures that recur in real systems. Each lists the first three things to run, what they tell you, the cause, the fix and the prevention. Commands are shown as the pattern to use; they were not run against a real account for this guide."),
      callout('example', 'Scenario 1: the pipeline worked yesterday and now fails to assume the role', "Symptom: the deploy job fails with Not authorized to perform sts:AssumeRoleWithWebIdentity on a repo created last week. First three commands: decode the job's token claims (print `sub` only, never the token); compare that `sub` with the trust policy condition string; look in CloudTrail for the failed AssumeRoleWithWebIdentity event and read the error. What they tell you: the token's `sub` is in the newer immutable format (owner and repo IDs), or the job uses an environment so the subject is `...:environment:NAME` and the policy expects a branch. Root cause: the trust policy pins the old name-based subject. Fix: update the condition to the subject GitHub actually issues, or opt the repository into the format your policy uses. Prevention: write trust-policy tests like Lab 1's `cond.py` against a fixture of real subjects and run them in CI."),
      callout('example', 'Scenario 2: logins fail in a burst at the rotation time', "Symptom: authentication errors from several services for a minute or two at 02:00 every 30 days. First three commands: query the secret's version stages (`describe-secret`, look at the stage mapping), check the application's secret cache TTL and pool recycle settings, and graph auth failures against the rotation timestamp. What they tell you: the label moved at 02:00 and clients kept the old value until their cache expired. Root cause: single-user rotation with cache-forever or long-TTL clients. Fix: refetch once on auth failure, cache for minutes not hours, and consider alternating users if the application is high availability. Prevention: run rotation in staging with the same client libraries and alarm on rotation Lambda failures. `rotation_sim.py` reproduces the pattern."),
      callout('example', 'Scenario 3: the pod says it is running as the node role', "Symptom: AccessDenied reading a bucket and the SDK reports the node role. First three commands: `kubectl get pod -o yaml` and look for the injected web identity token volume and environment variables; check the service account annotation; compare pod creation time with the annotation time. What they tell you: IRSA injects the token and variables at pod creation, so pods created before the annotation never got them. Root cause: the pod predates the annotation, or the pod spec uses a different service account. Fix: restart the pods after annotating; check the trust policy `sub` is `system:serviceaccount:NAMESPACE:NAME`. Prevention: for new clusters prefer Pod Identity where available, restrict IMDS so a pod cannot borrow the node role and alarm on the node role being used by anything other than the node."),
      callout('example', 'Scenario 4: Vault is healthy but a deploy cannot start', "Symptom: new pods hang at startup and existing pods are fine. First three commands: `vault status` (sealed or standby), `vault read sys/leases/lookup` on the token or lease the pod uses (expired), and the pod's auth login path in the audit log. What they tell you: either Vault is sealed or unreachable, or the auth method's role or token TTL expired. Root cause in the Lab 3 pattern: Vault was down for longer than the leases, so renewal failed and fresh logins are what break. Fix: restore or unseal, then restart consumers; raise TTLs to cover your tolerated outage. Prevention: HA storage with snapshots, auto-unseal and a game day."),
      p("Where to go next: the sources below are the primary documents. Topics not covered: certificate authorities and PKI beyond the SPIFFE sketch, hardware security modules, secrets in build caches and container images, and compliance mapping. For the practice questions in this topic, the same ideas appear as short interview chains; this guide is the reference they point at."),
    ],
  },
  ],
  sources: [
    { title: 'GitHub Docs: OpenID Connect reference', url: 'https://docs.github.com/en/actions/reference/security/oidc', note: 'Opened. Source for sub claim formats, default audience, id-token: write and the immutable subject format after July 15, 2026.' },
    { title: 'RFC 7636: Proof Key for Code Exchange', url: 'https://datatracker.ietf.org/doc/html/rfc7636', note: 'Opened. Verifier length and charset, S256 definition and the appendix B worked example reproduced by pkce.py.' },
    { title: 'RFC 9700: OAuth 2.0 Security Best Current Practice', url: 'https://datatracker.ietf.org/doc/html/rfc9700', note: 'Opened (first 100,000 characters). PKCE, implicit, password grant, exact redirect matching and refresh token rules.' },
    { title: 'RFC 8725: JSON Web Token Best Current Practices', url: 'https://datatracker.ietf.org/doc/html/rfc8725', note: 'Opened. Algorithm verification, none, key confusion, issuer, subject and audience validation.' },
    { title: 'OpenID Connect Core 1.0', url: 'https://openid.net/specs/openid-connect-core-1_0.html', note: 'Opened (first 100,000 characters). ID token claims and validation rules.' },
    { title: 'AWS EC2: Use the Instance Metadata Service', url: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html', note: 'Opened. IMDSv2 token handshake, TTL range, hop limit default of 1 on the PUT response and X-Forwarded-For rejection.' },
    { title: 'Amazon EKS: IAM roles for service accounts', url: 'https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html', note: 'Opened. IRSA mechanics, discovery endpoint and the 7-day signing key rotation.' },
    { title: 'Amazon EKS: Pod Identity', url: 'https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html', note: 'Opened. Principal, agent, association limits and platform restrictions.' },
    { title: 'AWS Secrets Manager: Lambda rotation functions', url: 'https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotate-secrets_lambda-functions.html', note: 'Opened. The four steps and the staging labels.' },
    { title: 'AWS Secrets Manager: rotation strategies', url: 'https://docs.aws.amazon.com/secretsmanager/latest/userguide/rotation-strategy.html', note: 'Opened. Single user versus alternating users.' },
    { title: 'AWS IAM: Revoke role temporary credentials', url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_revoke-sessions.html', note: 'Opened. aws:TokenIssueTime deny, the 30 second propagation allowance and the service-linked role exception.' },
    { title: 'AWS KMS: Generate data keys', url: 'https://docs.aws.amazon.com/kms/latest/developerguide/data-keys.html', note: 'Opened. Envelope encryption flow with GenerateDataKey and Decrypt.' },
    { title: 'HashiCorp Vault: database secrets engine', url: 'https://developer.hashicorp.com/vault/docs/secrets/databases', note: 'Opened. Dynamic credentials, TTL example values and root credential rotation. Labs ran on Vault 2.2.2.' },
    { title: 'HashiCorp Vault: seal and unseal', url: 'https://developer.hashicorp.com/vault/docs/concepts/seal', note: 'Opened. Sealed state, Shamir default and auto-unseal recovery keys.' },
    { title: 'SPIFFE concepts', url: 'https://spiffe.io/docs/latest/spiffe-about/spiffe-concepts/', note: 'Opened. SPIFFE ID, SVID types, recommendation of X.509 and the Workload API. The URI SAN placement is shown by the openssl output, not quoted from the spec.' },
    { title: 'Kubernetes: Encrypting confidential data at rest', url: 'https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/', note: 'Opened (first 100,000 characters). Identity-first warning and provider order. The KMS v2 fragment was not verified against the unread remainder.' },
    { title: 'gitleaks README', url: 'https://github.com/gitleaks/gitleaks', note: 'Opened. Commands, redact flag, config lookup order, baseline and pre-commit usage. Labs ran on gitleaks 8.30.1 with Postgres 16.16, PyJWT 2.15.1, cryptography 51.0.1 and OpenSSL 4.1.1.' },
  ],
}
