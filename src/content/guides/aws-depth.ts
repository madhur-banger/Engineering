import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'aws-depth',
  intro:
    "This guide covers the parts of AWS that decide whether a system is safe, reliable and affordable once it is past the tutorial stage: how IAM actually evaluates a request, how roles and federation replace long-lived keys, how accounts and service control policies bound the damage, how S3 and presigned URLs behave, how to choose between Fargate and Lambda and what each one breaks on, how a VPC routes traffic and why NAT shows up on the bill, how queues and caches fail, and how to read a cost report. Every concept is paired with code you can run on a laptop. Because a real AWS account is the wrong place to experiment, the labs use a small policy-evaluation model written in Python, an in-process emulator (moto) that really enforces IAM identity policies, and plain scripts for cost and networking arithmetic. LocalStack works for the S3 and SQS labs by changing one endpoint URL. Nothing here calls a real AWS account.",
  readingMinutes: 85,
  sections: [
    {
      id: 'mental-model',
      title: 'The mental model: accounts, principals and signed requests',
      blocks: [
        { type: 'p', text: "AWS is a very large set of HTTPS APIs. The console, the CLI, Terraform and every SDK do the same thing underneath: build an HTTP request, sign it with credentials, send it to a regional service endpoint. The service then asks two separate questions. First, authentication: whose credentials signed this, and is the signature valid. Second, authorization: is that identity allowed to do this action on this resource, right now, given the context of the request. Almost every AWS security problem you will debug is the second question. Almost every credential leak is the first." },
        { type: 'p', text: "The signing scheme is Signature Version 4. The caller hashes the request, derives a signing key from the secret key plus the date, region and service name, and sends the result in an `Authorization` header (or in the query string, which is how presigned URLs work). The secret key itself never travels. The credential scope in the header (`date/region/service/aws4_request`) is why a signature made for one region or service is useless against another, and why a clock that is off by more than a few minutes produces `SignatureDoesNotMatch` or `RequestExpired` errors that look like permission problems but are not." },
        { type: 'terms', items: [
          { term: 'Account', meaning: 'The container for resources and the hardest isolation boundary AWS offers. Quotas, billing, and the root of every permission decision are per account.' },
          { term: 'Principal', meaning: 'The identity making a request: an IAM user, an IAM role session, an AWS service, a federated user, or the account root user.' },
          { term: 'Role', meaning: 'An identity with permissions but no password or access key. Something assumes it and receives short-lived credentials from STS.' },
          { term: 'ARN', meaning: 'Amazon Resource Name, the global identifier for anything: arn:partition:service:region:account-id:resource. S3 buckets omit region and account, IAM omits region.' },
          { term: 'Action', meaning: 'The API operation being authorized, written service:Operation, for example s3:GetObject or sts:AssumeRole.' },
          { term: 'Condition key', meaning: 'A fact about the request that a policy can test, such as aws:SourceVpce, aws:RequestedRegion, aws:SecureTransport or sts:ExternalId.' },
          { term: 'Implicit deny', meaning: 'The default outcome. If nothing explicitly allows a request, it is denied. An explicit Deny is different: no Allow anywhere can override it.' },
        ] },
        { type: 'p', text: "Why accounts matter more than people expect: inside one account, IAM is a policy layer over shared resources, so one over-broad policy or one leaked key can reach everything. Between accounts nothing is shared unless someone grants it explicitly on both sides. That is why mature organizations run tens or hundreds of accounts and treat the account as the unit of blast radius, the unit of billing and the unit of quota. Later sections build on this, but first look at what a request really is. The script below points boto3 at a local emulator, hooks the point just before the bytes are sent, and prints the parts of the `Authorization` header." },
        { type: 'code', lang: 'python', caption: 'sigv4.py. Run against moto_server on port 5555 (setup is in Lab 1). The access key and secret are made up; the emulator does not care. Look at which headers are signed and what the Credential scope contains.', source: r`import boto3

sts = boto3.client("sts", endpoint_url="http://localhost:5555", region_name="eu-west-1",
                   aws_access_key_id="AKIAEXAMPLEKEY", aws_secret_access_key="not-a-real-secret")


def show(request, **_):
    print(request.method, request.url)
    auth = request.headers["Authorization"]
    if isinstance(auth, bytes):
        auth = auth.decode()
    algorithm, rest = auth.split(" ", 1)
    print("algorithm:     ", algorithm)
    for part in rest.split(", "):
        name, value = part.split("=", 1)
        print(f"{name + ':':<15}", value if name != "Signature" else value[:12] + "...")
    date = request.headers["X-Amz-Date"]
    print("X-Amz-Date:    ", date.decode() if isinstance(date, bytes) else date)


sts.meta.events.register("before-send.sts.GetCallerIdentity", show)
print(sts.get_caller_identity()["Arn"])` },
        { type: 'code', lang: 'text', caption: 'Real output from the run above. The signature is truncated on purpose and changes every second because x-amz-date is part of what is signed.', source: r`POST http://localhost:5555/
algorithm:      AWS4-HMAC-SHA256
Credential:     AKIAEXAMPLEKEY/20261222/eu-west-1/sts/aws4_request
SignedHeaders:  content-type;host;x-amz-date
Signature:      707f04bca0ce...
X-Amz-Date:     20261222T210526Z
arn:aws:sts::123456789012:user/moto` },
        { type: 'callout', tone: 'note', title: 'Port 5000 is taken on a Mac', text: "Moto's default port 5000 is already used by the AirPlay Receiver in recent macOS, and the symptom is a confusing 403 from CreateBucket that has nothing to do with AWS. All labs here use port 5555. If you see an unexpected 403 from the emulator, check what is listening with `lsof -i :5555` before suspecting your code." },
      ],
    },

    {
      id: 'iam-evaluation',
      title: 'IAM policy evaluation from first principles',
      blocks: [
        { type: 'p', text: "Every authorization decision combines several kinds of policy. Learn what each kind can and cannot do and the rest follows. Identity-based policies attach to a user, group or role and grant. Resource-based policies attach to the thing being accessed (a bucket, a queue, a KMS key, a role's trust policy) and grant to named principals. Permissions boundaries and session policies only cap what identity policies can grant. Service control policies (SCPs) and resource control policies (RCPs) from AWS Organizations cap an entire account. VPC endpoint policies cap what flows through an endpoint. Only the first two kinds ever grant anything; the rest are ceilings." },
        { type: 'table', caption: 'Which policy type grants and which only limits.', head: ['Policy type', 'Attached to', 'Can grant', 'Effect on the final answer'], rows: [
          ['Identity-based', 'User, group, role', 'Yes', 'Must contain an Allow unless a resource policy grants directly'],
          ['Resource-based', 'Bucket, queue, key, role trust', 'Yes', 'Same account: union with identity. Cross-account: both sides must allow'],
          ['Permissions boundary', 'User or role', 'No', 'Intersection with identity policy'],
          ['Session policy', 'Passed at AssumeRole', 'No', 'Intersection with identity policy for that session'],
          ['SCP', 'Org root, OU, account', 'No', 'Every level needs an Allow; any Deny wins. Member accounts only'],
          ['RCP', 'Org root, OU, account', 'No', 'Caps resources in the account regardless of caller'],
          ['VPC endpoint policy', 'Endpoint', 'No', 'Caps requests that arrive through the endpoint'],
        ] },
        { type: 'p', text: "AWS documents the order the enforcement code walks. It first looks for an explicit Deny in every applicable policy, and one match ends the evaluation with Deny. Then it checks that RCPs and SCPs contain an Allow for the request, then resource-based policies, then identity-based policies, then the permissions boundary, then the session policy. Failing to find an Allow at any gate is an implicit deny. The result for a same-account request is: an explicit Deny anywhere means Deny; otherwise an Allow in the identity policy or the resource policy is enough, provided every ceiling (SCP, boundary, session policy) also allows it." },
        { type: 'p', text: "Three details cause most surprises. First, for a cross-account request neither side is sufficient alone: the caller's identity policy and the resource's policy must both allow. Second, within one account a resource policy that names an IAM role session ARN directly grants permission even past an identity policy's silence or a boundary, while one that names only the role ARN is still limited by the boundary and session policy. Third, role trust policies and KMS key policies are exceptions to the union rule: the policy on the role or key must itself name the principal. Below, a policy document in its real form, then a small model of the whole algorithm so you can run the rules instead of memorizing them." },
        { type: 'code', lang: 'json', caption: 'A policy document. Each statement has Effect, Action (or NotAction), Resource, and an optional Condition. Resource policies add Principal. Wildcards are glob patterns, not regular expressions.', source: r`{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadReports",
      "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": "arn:aws:s3:::acme-data/reports/*"
    },
    {
      "Sid": "DenyPlainHttp",
      "Effect": "Deny",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::acme-data", "arn:aws:s3:::acme-data/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}` },
        { type: 'code', lang: 'python', caption: 'iameval.py: a teaching model of the algorithm, about 80 lines. It models Action, NotAction, Resource globs, four condition operators, same-account versus cross-account, SCP levels, boundary and session policy. It does not model Principal matching, NotResource, variables, or the role-session exception. Read decide() top to bottom; it is the documented order.', source: r`"""A teaching model of AWS policy evaluation. Not a replacement for the real engine."""
from fnmatch import fnmatchcase
from dataclasses import dataclass, field


def _list(x):
    return x if isinstance(x, list) else [x]


def _match(patterns, value):
    return any(fnmatchcase(value.lower(), p.lower()) for p in _list(patterns))


def _cond_ok(cond, ctx):
    for op, pairs in (cond or {}).items():
        for key, wanted in pairs.items():
            have = ctx.get(key)
            if op == "StringEquals":
                ok = have in _list(wanted)
            elif op == "StringNotEquals":
                ok = have not in _list(wanted)
            elif op == "StringLike":
                ok = have is not None and any(fnmatchcase(have, w) for w in _list(wanted))
            elif op == "Bool":
                ok = str(have).lower() == str(_list(wanted)[0]).lower()
            else:
                raise ValueError(f"operator not modelled: {op}")
            if not ok:
                return False
    return True


def _hits(stmt, action, resource, ctx):
    in_action = _match(stmt["Action"], action) if "Action" in stmt else not _match(stmt["NotAction"], action)
    return in_action and _match(stmt.get("Resource", "*"), resource) and _cond_ok(stmt.get("Condition"), ctx)


def verdict(policy, action, resource, ctx):
    """Return 'deny', 'allow' or None (no statement matched) for one policy document."""
    effects = {s["Effect"] for s in _list(policy["Statement"]) if _hits(s, action, resource, ctx)}
    return "deny" if "Deny" in effects else "allow" if "Allow" in effects else None


@dataclass
class Request:
    action: str
    resource: str
    ctx: dict = field(default_factory=dict)
    identity: list = field(default_factory=list)
    resource_policy: dict | None = None
    scps: list = field(default_factory=list)          # one list of policies per level: root, OU, account
    boundary: dict | None = None
    session: dict | None = None
    same_account: bool = True


def decide(r: Request) -> str:
    layers = {"scp": [p for level in r.scps for p in level], "identity": r.identity, "boundary": [r.boundary] if r.boundary else [],
              "session": [r.session] if r.session else [], "resource": [r.resource_policy] if r.resource_policy else []}
    for name, docs in layers.items():
        for d in docs:
            if verdict(d, r.action, r.resource, r.ctx) == "deny":
                return f"DENY  (explicit deny in {name} policy)"
    for i, level in enumerate(r.scps):
        if not any(verdict(p, r.action, r.resource, r.ctx) == "allow" for p in level):
            return f"DENY  (implicit: SCP level {i} does not allow)"
    ident = any(verdict(d, r.action, r.resource, r.ctx) == "allow" for d in r.identity)
    res = bool(r.resource_policy) and verdict(r.resource_policy, r.action, r.resource, r.ctx) == "allow"
    if r.same_account:
        if not (ident or res):
            return "DENY  (implicit: no identity or resource allow)"
    elif not (ident and res):
        return "DENY  (implicit: cross-account needs both identity and resource allow)"
    if r.boundary and verdict(r.boundary, r.action, r.resource, r.ctx) != "allow":
        return "DENY  (implicit: outside permissions boundary)"
    if r.session and verdict(r.session, r.action, r.resource, r.ctx) != "allow":
        return "DENY  (implicit: outside session policy)"
    return "ALLOW"` },
        { type: 'callout', tone: 'warning', title: 'What this model is not', text: "It is a learning tool. The real engine supports more operators, policy variables like ${aws:username}, multi-valued context keys with ForAnyValue and ForAllValues, and service-specific behaviour such as S3 ACLs, KMS grants and the role-session rule. Use the real IAM policy simulator or Access Analyzer for decisions about a real account. Use this model to build the reflex: look for a deny, look for ceilings, then look for a grant." },
      ],
    },

    {
      id: 'iam-cases-and-debugging',
      title: 'Worked IAM cases and debugging AccessDenied',
      blocks: [
        { type: 'p', text: "The script below runs eleven requests through the model, each chosen to isolate one rule. Read the request, predict the answer, then check the output. If you cannot predict case 7 or case 9, reread the previous section before going on; those two are the ones people get wrong in production." },
        { type: 'code', lang: 'python', caption: 'cases.py (Lab 1 runs it). Helpers build policies; each dictionary entry is one request. Requests 12 to 14 at the bottom are the TLS-policy break-it exercise from Lab 1.', source: r`from iameval import Request, decide

def pol(*stmts):
    return {"Version": "2012-10-17", "Statement": list(stmts)}

def allow(action, resource="*", **kw):
    return {"Effect": "Allow", "Action": action, "Resource": resource, **kw}

def deny(action, resource="*", **kw):
    return {"Effect": "Deny", "Action": action, "Resource": resource, **kw}

FULL = pol(allow("*"))
OBJ = "arn:aws:s3:::acme-data/reports/q3.csv"
admin = pol(allow("*"))
s3_read = pol(allow("s3:GetObject", "arn:aws:s3:::acme-data/*"))

cases = {
 "1 identity allow, no SCP":            Request("s3:GetObject", OBJ, identity=[s3_read]),
 "2 no allow anywhere":                 Request("s3:GetObject", OBJ),
 "3 admin, SCP allows only ec2,s3":     Request("dynamodb:CreateTable", "*", identity=[admin],
                                               scps=[[FULL], [pol(allow(["ec2:*", "s3:*"]))]]),
 "4 same, but s3 action":               Request("s3:GetObject", OBJ, identity=[admin],
                                               scps=[[FULL], [pol(allow(["ec2:*", "s3:*"]))]]),
 "5 allow + explicit deny":             Request("s3:GetObject", OBJ, identity=[s3_read],
                                               resource_policy=pol(deny("s3:*", "*",
                                               Condition={"Bool": {"aws:SecureTransport": "false"}})),
                                               ctx={"aws:SecureTransport": "false"}),
 "6 same over TLS":                     Request("s3:GetObject", OBJ, identity=[s3_read],
                                               resource_policy=pol(deny("s3:*", "*",
                                               Condition={"Bool": {"aws:SecureTransport": "false"}})),
                                               ctx={"aws:SecureTransport": "true"}),
 "7 boundary s3/ddb vs identity iam/ec2": Request("ec2:RunInstances", "*", identity=[pol(allow(["iam:*", "ec2:*"]))],
                                               boundary=pol(allow(["s3:*", "dynamodb:*"]))),
 "8 resource-only allow, same account": Request("s3:GetObject", OBJ, resource_policy=s3_read),
 "9 resource-only allow, cross account": Request("s3:GetObject", OBJ, resource_policy=s3_read, same_account=False),
 "10 cross account, both sides allow":  Request("s3:GetObject", OBJ, identity=[s3_read], resource_policy=s3_read, same_account=False),
 "11 session policy narrows admin":     Request("s3:PutObject", OBJ, identity=[admin], session=pol(allow("s3:GetObject"))),
}
for name, req in cases.items():
    print(f"{name:<40} {decide(req)}")

print()
anon_http = dict(ctx={"aws:SecureTransport": "false"})
cond = {"Bool": {"aws:SecureTransport": "false"}}
buggy = pol(allow("s3:*", "*", Principal="*", Condition=cond))
fixed = pol(deny("s3:*", "*", Principal="*", Condition=cond), allow("s3:GetObject", "*"))
print("12 buggy 'Allow' TLS policy, plain HTTP:", decide(Request("s3:GetObject", OBJ, resource_policy=buggy, **anon_http)))
print("13 fixed 'Deny' TLS policy, plain HTTP:", decide(Request("s3:GetObject", OBJ, resource_policy=fixed, **anon_http)))
print("14 fixed 'Deny' TLS policy, HTTPS:     ", decide(Request("s3:GetObject", OBJ, resource_policy=fixed, ctx={"aws:SecureTransport": "true"})))` },
        { type: 'code', lang: 'text', caption: 'Real output of cases.py. Cases 3 and 7 are implicit denies from ceilings; case 5 is an explicit deny that no allow can beat; case 9 is the cross-account rule.', source: r`1 identity allow, no SCP                 ALLOW
2 no allow anywhere                      DENY  (implicit: no identity or resource allow)
3 admin, SCP allows only ec2,s3          DENY  (implicit: SCP level 1 does not allow)
4 same, but s3 action                    ALLOW
5 allow + explicit deny                  DENY  (explicit deny in resource policy)
6 same over TLS                          ALLOW
7 boundary s3/ddb vs identity iam/ec2    DENY  (implicit: outside permissions boundary)
8 resource-only allow, same account      ALLOW
9 resource-only allow, cross account     DENY  (implicit: cross-account needs both identity and resource allow)
10 cross account, both sides allow       ALLOW
11 session policy narrows admin          DENY  (implicit: outside session policy)

12 buggy 'Allow' TLS policy, plain HTTP: ALLOW
13 fixed 'Deny' TLS policy, plain HTTP: DENY  (explicit deny in resource policy)
14 fixed 'Deny' TLS policy, HTTPS:      ALLOW` },
        { type: 'callout', tone: 'example', title: 'Worked example: why AdministratorAccess did not create the DynamoDB table', text: "Case 3. The engineer's role has an identity policy that allows every action, so the identity gate passes. The account sits under an OU whose SCP allow list names only ec2:* and s3:*. SCP evaluation needs an Allow at every level from the root to the account, so level 1 (the OU) has no Allow matching dynamodb:CreateTable and the answer is an implicit deny before the identity policy is even consulted. Granting the engineer more IAM permissions changes nothing, because the ceiling is above them. The fix is a change to the SCP, made by whoever owns the organization, and the evidence that it was the SCP is the error text naming a service control policy." },
        { type: 'p', text: "Debugging an AccessDenied is the same algorithm run backwards, with evidence. Start from the error: it carries the principal, action and resource. Many services now name the missing or blocking policy type in the message, for example that no identity-based policy allows the action, or that an explicit deny in a service control policy applies. Read that sentence before anything else, because it removes most of the search space." },
        { type: 'p', text: "Some services return an encoded authorization failure message instead. The `sts:DecodeAuthorizationMessage` API turns it into JSON that says whether it was an explicit deny, which statements matched, and the request context, including the exact principal and the condition-key values AWS saw. The caller needs permission for that API, and it is a call against a real account, so the commands below are reference only and are not part of any lab. The second source of truth is CloudTrail, which records every denied API call with an `errorCode`, the real principal ARN (often not the role you assumed was in use), and the request parameters. For S3 object-level calls you only get events if data events are enabled on a trail." },
        { type: 'code', lang: 'bash', caption: 'Reference commands for a real account (not run here, they need credentials). The first decodes the opaque message; the second finds recent denied calls by one role; the third asks the policy simulator about the exact request.', source: r`aws sts decode-authorization-message --encoded-message "$ENCODED" \
  --query DecodedMessage --output text | jq '{allowed, explicitDeny, matchedStatements, context}'

aws cloudtrail lookup-events --lookup-attributes AttributeKey=Username,AttributeValue=app-role \
  --max-results 20 --query 'Events[].CloudTrailEvent' --output text \
  | jq -r 'select(.errorCode != null) | [.eventTime, .eventName, .errorCode, .userIdentity.arn] | @tsv'

aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::111122223333:role/app-role \
  --action-names s3:GetObject \
  --resource-arns arn:aws:s3:::acme-data/reports/q3.csv` },
        { type: 'code', lang: 'json', caption: 'The trimmed shape of a denied CloudTrail record. These field names are the standard CloudTrail record fields; the values are illustrative. userIdentity.arn shows the assumed-role session that really made the call, which is where you catch the wrong-role mistake.', source: r`{
  "eventTime": "2026-12-01T02:14:09Z",
  "eventSource": "s3.amazonaws.com",
  "eventName": "GetObject",
  "errorCode": "AccessDenied",
  "errorMessage": "User: arn:aws:sts::111122223333:assumed-role/app-role/i-0abc is not authorized to perform: s3:GetObject on resource: \"arn:aws:s3:::acme-data/reports/q3.csv\" with an explicit deny in a resource-based policy",
  "userIdentity": { "type": "AssumedRole", "arn": "arn:aws:sts::111122223333:assumed-role/app-role/i-0abc" },
  "requestParameters": { "bucketName": "acme-data", "key": "reports/q3.csv" }
}` },
        { type: 'p', text: "The order I work in: read the message, find the real principal in CloudTrail, then check layers from the outside in. Is there an SCP or RCP in play (ask whoever owns the organization, or look at the account's effective policies)? Is a permissions boundary attached to the role? Is there a resource policy on the target, and does it contain a Deny with a condition such as `aws:SourceVpce` or `aws:RequestedRegion` that this request fails? Only then look at the identity policy. When you do fix it, add the narrowest Allow that covers the failing action and resource, and afterwards let IAM Access Analyzer generate a policy from CloudTrail activity to see what the role really uses, so you can remove the rest." },
      ],
    },

    {
      id: 'roles-trust-federation',
      title: 'Roles, trust policies and short-lived credentials',
      blocks: [
        { type: 'p', text: "A role answers two independent questions, and each has its own policy. The trust policy (formally the role's assume-role policy document, a resource-based policy on the role) says who may assume it. The permission policies say what the resulting session may do. When something assumes the role, the Security Token Service (STS) returns an access key, a secret and a session token that expire, by default after an hour. Nothing is stored, nothing needs rotating, and a leaked credential stops working on its own. This is why the standing advice is: no IAM users with access keys for people or workloads, roles everywhere." },
        { type: 'p', text: "Who ends up assuming roles, and how, is a short list. People sign in through IAM Identity Center or another federated identity provider and receive a role session. EC2, ECS tasks, Lambda and EKS pods get a role from the platform, delivered through a metadata or credentials endpoint that the SDK reads automatically. CI systems such as GitHub Actions present an OpenID Connect token and exchange it with `sts:AssumeRoleWithWebIdentity`. Partners assume a role in your account with `sts:AssumeRole`. In every case the trust policy is the front door, and a wide-open trust policy is the most common serious IAM mistake because it looks like harmless boilerplate." },
        { type: 'p', text: "Three conditions turn a trust policy from permissive to correct. For third parties, `sts:ExternalId` closes the confused deputy hole: a vendor serving many customers could otherwise be tricked into acting on your role for someone else, so the role insists on the unique value you gave that vendor. For OIDC, the `aud` claim must be the audience you expect and the `sub` claim must name the exact repository and ref (or GitHub environment); GitHub's own guide says to evaluate `sub` and warns that a `StringLike` pattern such as `repo:org/repo:*` admits every branch, pull request and environment in that repository. For AWS services, the ECS documentation recommends `aws:SourceAccount` and `aws:SourceArn` conditions on the `ecs-tasks.amazonaws.com` principal for the same confused-deputy reason." },
        { type: 'code', lang: 'json', caption: 'Three trust policies side by side. The first admits only the main branch of one repository with the right audience. The second is the vendor pattern with ExternalId. The third is the ECS task role trust from the ECS documentation, with account and ARN conditions.', source: r`{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": { "StringEquals": {
    "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
    "token.actions.githubusercontent.com:sub": "repo:acme/api:ref:refs/heads/main"
  } }
}
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::999999999999:root" },
  "Action": "sts:AssumeRole",
  "Condition": { "StringEquals": { "sts:ExternalId": "a1b2c3-unique-per-customer" } }
}
{
  "Effect": "Allow",
  "Principal": { "Service": "ecs-tasks.amazonaws.com" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "ArnLike": { "aws:SourceArn": "arn:aws:ecs:eu-west-1:111122223333:*" },
    "StringEquals": { "aws:SourceAccount": "111122223333" }
  }
}` },
        { type: 'p', text: "Delegation adds one more concept. If you want developers to create their own roles without becoming administrators, attach a permissions boundary to them and require that roles they create carry the same boundary. The effective permissions of anything inside it are the intersection of its identity policies and the boundary, so a developer with `iam:*` and a boundary that only allows `s3:*` and `dynamodb:*` can do nothing at all (case 7 in the previous section). The boundary is a ceiling, never a grant." },
        { type: 'p', text: "The script below tests trust-policy conditions the same way the model tests permissions. It runs five GitHub tokens against a loose `StringLike` condition and the pinned `StringEquals` version. The point is to see exactly who the loose version lets in." },
        { type: 'code', lang: 'python', caption: 'trust.py. Reuses the condition matcher from iameval.py. Each token is the pair of claims AWS compares against the trust policy conditions.', source: r`from iameval import _cond_ok

ISS = "token.actions.githubusercontent.com"
LOOSE = {"StringLike": {f"{ISS}:sub": "repo:acme/*"}}
PINNED = {"StringEquals": {f"{ISS}:aud": "sts.amazonaws.com",
                           f"{ISS}:sub": "repo:acme/api:ref:refs/heads/main"}}

tokens = {
    "acme/api on main":          {f"{ISS}:aud": "sts.amazonaws.com", f"{ISS}:sub": "repo:acme/api:ref:refs/heads/main"},
    "acme/api pull request":     {f"{ISS}:aud": "sts.amazonaws.com", f"{ISS}:sub": "repo:acme/api:pull_request"},
    "acme/intern-sandbox main":  {f"{ISS}:aud": "sts.amazonaws.com", f"{ISS}:sub": "repo:acme/intern-sandbox:ref:refs/heads/main"},
    "acme/api, wrong audience":  {f"{ISS}:aud": "evil.example.com",  f"{ISS}:sub": "repo:acme/api:ref:refs/heads/main"},
    "other-org/api on main":     {f"{ISS}:aud": "sts.amazonaws.com", f"{ISS}:sub": "repo:other-org/api:ref:refs/heads/main"},
}
print(f"{'token':<28}{'loose':<8}pinned")
for name, claims in tokens.items():
    print(f"{name:<28}{str(_cond_ok(LOOSE, claims)):<8}{_cond_ok(PINNED, claims)}")` },
        { type: 'code', lang: 'text', caption: 'Real output. The loose pattern admits a pull-request build (which an outside contributor can influence) and a forgotten sandbox repository, and it never checks the audience. The pinned version admits exactly one.', source: r`token                       loose   pinned
acme/api on main            True    True
acme/api pull request       True    False
acme/intern-sandbox main    True    False
acme/api, wrong audience    True    False
other-org/api on main       False   False` },
        { type: 'callout', tone: 'warning', title: 'Check which sub format your repository uses', text: "GitHub's current OIDC guide says repositories created after July 15, 2026, or ones that opted in to immutable subject claims, put owner and repository IDs in the subject, for example repo:octo-org@123456/octo-repo@456789:ref:refs/heads/octo-branch. A trust policy copied from an older tutorial pins the old format and will fail closed (AccessDenied on assume), which is the safe failure, but it is confusing the first time. Print the real claims from a workflow run and copy the value, rather than composing it by hand." },
        { type: 'callout', tone: 'practice', title: 'In practice: task role versus execution role on ECS', text: "The ECS documentation separates two roles. The task role is what your application code uses through the SDK: ECS vends temporary credentials to the container, and CloudTrail shows the task ARN in the session context. The task execution role is for the ECS agent: pulling images from ECR, writing logs, and fetching secrets to inject. The same documentation is blunt that containers are not a security boundary on EC2 container instances, where a container may reach co-located tasks' credentials and the instance role unless you block the metadata service, while each Fargate task gets its own isolation boundary. So: one narrow task role per service, and Fargate when the isolation matters." },
      ],
    },

    {
      id: 'accounts-scps-identity-center',
      title: 'Multi-account design, SCPs and Identity Center',
      blocks: [
        { type: 'p', text: "One account per environment is the default for any company past a handful of engineers, and the reasons are mechanical, not fashionable. An account boundary stops a policy mistake in staging from reaching production data. Quotas are per account, so a runaway test cannot exhaust production's Lambda concurrency. Bills split cleanly by account without tagging discipline. And if one account is compromised, the attacker starts with nothing in the others. The price is overhead: more pipelines, cross-account roles and networking, which is why accounts are created by automation (AWS Control Tower or a landing-zone Terraform module), not by hand." },
        { type: 'code', lang: 'text', caption: 'A typical AWS Organizations layout. SCPs attach to the root, to an OU, or to a single account, and apply to everything below. The management account runs no workloads: SCPs do not restrict it, so anything running there is outside your guardrails.', source: r`Root
├── Management account        (billing, Organizations; no workloads)
├── Security OU
│   ├── log-archive           (org CloudTrail and Config logs, write-once)
│   └── security-tooling      (GuardDuty, Access Analyzer admin)
├── Infrastructure OU
│   └── shared-network        (Transit Gateway, DNS, egress)
├── Workloads OU
│   ├── Prod OU    -> acme-api-prod, acme-data-prod
│   └── NonProd OU -> acme-api-staging, acme-api-dev
└── Sandbox OU                (per-team, budget-capped, region-restricted)` },
        { type: 'p', text: "Service control policies are the guardrail layer. They never grant anything; they define the maximum an account's principals can ever do, including the account's root user. Two rules from the Organizations documentation explain nearly every SCP surprise. To allow an action in an account, an Allow must exist at every level from the root down through each OU to the account itself; that is why AWS attaches a managed `FullAWSAccess` SCP everywhere by default, and why detaching it without a replacement blocks everything. To deny an action, a Deny at any one level is enough, and no lower level can override it." },
        { type: 'p', text: "That gives two styles. An allow-list SCP replaces `FullAWSAccess` with the specific services an OU may use. It is strict and also brittle, because every new service or action you need is blocked until someone edits the policy. A deny-list SCP keeps `FullAWSAccess` and adds Deny statements for things that must never happen: leaving the organization, disabling CloudTrail, creating resources outside approved regions, removing a security baseline role. The Organizations documentation notes that Deny statements are the powerful way to apply a restriction across a broad part of the organization, and that relying only on Allow statements can lead to unintended access when allows overlap. I would start with deny lists, and use allow lists only for sandboxes." },
        { type: 'code', lang: 'python', caption: 'scp.py. The standard region guard: deny everything outside two approved regions, with NotAction exempting global services that have no regional endpoint. Note FullAWSAccess staying attached next to the guard at the OU level.', source: r`from iameval import Request, decide

APPROVED = ["eu-west-1", "eu-central-1"]
region_guard = {"Version": "2012-10-17", "Statement": [{
    "Effect": "Deny",
    "NotAction": ["iam:*", "organizations:*", "route53:*", "cloudfront:*", "support:*"],
    "Resource": "*",
    "Condition": {"StringNotEquals": {"aws:RequestedRegion": APPROVED}}}]}
full_access = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}]}
admin = full_access
scps = [[full_access], [full_access, region_guard], [full_access]]    # root, OU, account (FullAWSAccess stays attached next to the guard)

for action, region in [("ec2:RunInstances", "eu-west-1"), ("ec2:RunInstances", "us-east-1"),
                       ("iam:CreateRole", "us-east-1"), ("s3:CreateBucket", "ap-south-1")]:
    r = Request(action, "*", ctx={"aws:RequestedRegion": region}, identity=[admin], scps=scps)
    print(f"{action:<20} in {region:<10} {decide(r)}")

print("deny-only SCP at root, no FullAWSAccess:",
      decide(Request("ec2:RunInstances", "*", ctx={"aws:RequestedRegion": "eu-west-1"}, identity=[admin], scps=[[region_guard]])))` },
        { type: 'code', lang: 'text', caption: 'Real output. IAM is exempt through NotAction so it keeps working from any region; EC2 outside the approved list is an explicit deny; the last line is the documented trap of a deny-only SCP with no Allow at the root.', source: r`ec2:RunInstances     in eu-west-1  ALLOW
ec2:RunInstances     in us-east-1  DENY  (explicit deny in scp policy)
iam:CreateRole       in us-east-1  ALLOW
s3:CreateBucket      in ap-south-1 DENY  (explicit deny in scp policy)
deny-only SCP at root, no FullAWSAccess: DENY  (implicit: SCP level 0 does not allow)` },
        { type: 'callout', tone: 'example', title: 'Worked example: the deny-only SCP that froze an organization', text: "Someone attaches the region guard at the root and, in the same change, detaches FullAWSAccess because it looks redundant next to a policy that is only denies. Now the root level has no Allow statement. Every request from every member account fails the Allow-at-every-level test, so the last line of the output above is the result for the whole organization: implicit deny for everything, including the engineers who would fix it. The Organizations scenario documentation describes exactly this case (a root with only a Deny and no allow gives member accounts no service access). Recovery needs the management account, which SCPs do not restrict. Prevention: change SCPs in a pipeline with a policy test like scp.py, and attach the new policy to a test OU first." },
        { type: 'p', text: "People sign in through IAM Identity Center, not through IAM users in each account. You connect it to the company identity provider (Okta, Entra ID, Google Workspace) with SAML for sign-in and SCIM for provisioning. You define permission sets (ReadOnly, Developer, Admin), assign groups to accounts, and Identity Center creates a role in each account and hands the engineer short-lived credentials through the access portal or `aws sso login`. Offboarding is one action in the identity provider, since SCIM removes the user and existing sessions expire within their duration. Keep admin sessions short, require MFA at the provider, and keep one break-glass role with hardware MFA and an alert on every use, because the identity provider itself can be down when you need access most." },
        { type: 'callout', tone: 'practice', title: 'In practice: what the SCP documentation tells you to do', text: "The Organizations user guide suggests using service last accessed data from IAM to tighten SCPs to the services you really use, and it states that a Deny at the root affects every account beneath it regardless of lower-level allows (its scenario 6). Teams that run many accounts follow that by shipping deny-list guardrails (regions, organization leave, security-service tampering) at the root or workloads OU, and keeping stricter allow lists for sandbox accounts where mistakes are cheap." },
      ],
    },

    {
      id: 'lab-1-iam-evaluation',
      title: 'Lab 1: Evaluate policies, then watch an emulator enforce them',
      blocks: [
        { type: 'p', text: "Goal: predict IAM decisions with the model, then see a real enforcement engine reject a request for the same reasons. You will run the eleven cases, change one policy and see the answer flip, and watch an emulator return AccessDenied for a deny statement and for a policy that names the wrong ARN. By the end you will have debugged two policies from symptom to cause." },
        { type: 'callout', tone: 'practice', title: 'Lab 1 setup: about 30 minutes, Python 3.12, no Docker', text: "Prerequisites: Python 3.12 and a terminal. Everything runs in a throwaway directory and a virtual environment; nothing touches a real AWS account. The emulator is moto (an in-process AWS API emulator). It enforces IAM identity policies on signed requests, but it ignores Condition blocks, so conditions are tested with the model, not with moto. Run this lab as written; only the S3 and SQS labs need the moto server." },
        { type: 'list', ordered: true, items: [
          'Create the working directory and virtual environment, and install the two packages (commands below).',
          'Save the code from the earlier sections as iameval.py (section IAM policy evaluation from first principles), cases.py (section Worked IAM cases) and trust.py and scp.py (their own sections), plus enforce.py from this lab.',
          'Run python cases.py. For each of the first eleven lines write down your prediction before you compare it with the output.',
          'Run enforce.py and read the four result lines against the policy at the top of the file.',
          'Do the two break-it exercises below, then clean up.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Throwaway workspace. The two environment variables are dummy values: boto3 insists on some credentials, and the emulator accepts anything for the seeding calls.', source: r`mkdir -p /tmp/aws-lab && cd /tmp/aws-lab
python3.12 -m venv .venv && . .venv/bin/activate
pip install "moto[server]" boto3
export AWS_ACCESS_KEY_ID=x AWS_SECRET_ACCESS_KEY=y AWS_DEFAULT_REGION=us-east-1
python cases.py` },
        { type: 'code', lang: 'python', caption: 'enforce.py. mock_aws starts the emulator in-process. set_initial_no_auth_action_count(4) means the first four API calls (create user, attach policy, create key, create bucket) skip authentication so you can seed state; every call after that must be signed with the new user key and is checked against that user policy.', source: r`import json
import boto3
from botocore.exceptions import ClientError
from moto import mock_aws
from moto.core import set_initial_no_auth_action_count

POLICY = {
    "Version": "2012-10-17",
    "Statement": [
        {"Effect": "Allow", "Action": "s3:*", "Resource": "*"},
        {"Effect": "Deny", "Action": "s3:DeleteObject", "Resource": "arn:aws:s3:::acme-data/*"},
    ],
}


def attempt(label, fn):
    try:
        fn()
        print(f"{label:<28} ALLOWED")
    except ClientError as e:
        status = e.response["ResponseMetadata"]["HTTPStatusCode"]
        print(f"{label:<28} {e.response['Error']['Code']} (HTTP {status})")


def setup():
    iam = boto3.client("iam", region_name="us-east-1")
    iam.create_user(UserName="dev")
    iam.put_user_policy(UserName="dev", PolicyName="p", PolicyDocument=json.dumps(POLICY))
    key = iam.create_access_key(UserName="dev")["AccessKey"]
    boto3.client("s3", region_name="us-east-1").create_bucket(Bucket="acme-data")
    return key


@mock_aws
@set_initial_no_auth_action_count(4)
def run():
    key = setup()
    s3 = boto3.client(
        "s3", region_name="us-east-1",
        aws_access_key_id=key["AccessKeyId"], aws_secret_access_key=key["SecretAccessKey"],
    )
    attempt("put acme-data/a.txt", lambda: s3.put_object(Bucket="acme-data", Key="a.txt", Body=b"x"))
    attempt("delete acme-data/a.txt", lambda: s3.delete_object(Bucket="acme-data", Key="a.txt"))
    attempt("list acme-data", lambda: s3.list_objects_v2(Bucket="acme-data"))
    attempt("dynamodb list tables", lambda: boto3.client(
        "dynamodb", region_name="us-east-1",
        aws_access_key_id=key["AccessKeyId"], aws_secret_access_key=key["SecretAccessKey"]).list_tables())


run()` },
        { type: 'code', lang: 'text', caption: 'Real output. Put and list pass. Delete hits the explicit Deny on objects. The DynamoDB call is not covered by any Allow, so it is an implicit deny (moto reports a bare 403 for that service rather than an error code).', source: r`put acme-data/a.txt          ALLOWED
delete acme-data/a.txt       AccessDenied (HTTP 403)
list acme-data               ALLOWED
dynamodb list tables         403 (HTTP 403)` },
        { type: 'p', text: "Break it on purpose, part 1: the TLS policy that allows instead of denies. Cases 12 to 14 at the bottom of cases.py model a bucket policy written to force HTTPS. The first version uses `Effect: Allow` with the condition `aws:SecureTransport` equal to `false`. Read the output for case 12: the plain-HTTP request is allowed. Symptom: a policy named RequireTLS grants anonymous access over plain HTTP. Cause: a condition narrows when a statement applies; it does not turn an Allow into a restriction. An Allow whose condition is 'the request is insecure' grants access exactly when the request is insecure. Fix: a Deny with the same condition, which then overrides every allow, as case 13 shows, while case 14 shows normal HTTPS traffic still passes. Edit `buggy` in cases.py to use `deny(...)`, rerun, and confirm case 12 flips." },
        { type: 'p', text: "Break it on purpose, part 2: debug this policy. In enforce.py change the first statement's `Resource` from `*` to `arn:aws:s3:::acme-data` (the bucket, with no object suffix) and rerun. Predict the result before you look, then compare." },
        { type: 'code', lang: 'text', caption: 'Real output after the Resource edit. Listing still works, but put and delete are now AccessDenied even though the action is s3:*.', source: r`put acme-data/a.txt          AccessDenied (HTTP 403)
delete acme-data/a.txt       AccessDenied (HTTP 403)
list acme-data               ALLOWED
dynamodb list tables         403 (HTTP 403)` },
        { type: 'p', text: "Cause: S3 has two resource shapes. Bucket-level actions such as ListBucket target `arn:aws:s3:::acme-data`; object-level actions such as GetObject, PutObject and DeleteObject target `arn:aws:s3:::acme-data/key`. A statement on the bucket ARN alone matches the first kind and never the second, so object writes fall through to an implicit deny. This is the single most common reason a correct-looking S3 policy fails. Fix: list both ARNs (`acme-data` and `acme-data/*`) or split the statement by action type. Finally, delete the Deny statement from the original and rerun; delete now succeeds, which proves the previous AccessDenied came from that one statement and nothing else." },
        { type: 'code', lang: 'text', caption: 'Real output with the Deny statement removed (original Resource of *). Only the delete line changes.', source: r`put acme-data/a.txt          ALLOWED
delete acme-data/a.txt       ALLOWED
list acme-data               ALLOWED
dynamodb list tables         403 (HTTP 403)` },
        { type: 'code', lang: 'bash', caption: 'Cleanup. The emulator state lived in the Python process, so there is nothing else to remove.', source: r`deactivate
rm -rf /tmp/aws-lab` },
      ],
    },

    {
      id: 's3-security-lifecycle-presigned',
      title: 'S3: private by default, presigned URLs and lifecycle rules',
      blocks: [
        { type: 'p', text: "S3 stores objects under keys inside buckets, and it is strongly consistent: a read after a successful write returns the new data, so you do not need workarounds. The security model has three layers you should set on every bucket: Block Public Access (at account and bucket level, so no policy or ACL can accidentally publish data), default encryption (SSE-S3 or a KMS key when you need key-level audit and revocation), and a bucket policy that denies requests not made over TLS. TLS enforcement must be a `Deny`; Lab 1 showed what an `Allow` does instead." },
        { type: 'p', text: "Uploads and downloads should bypass your servers. Your API authenticates the user, then signs a short-lived URL for one key and one HTTP method, and the client talks to S3 directly. AWS describes presigned URLs as bearer tokens: anyone holding the URL has the permissions of the principal that signed it, for as long as it lives. Expiry is the lesser of the time you set (up to 7 days with an IAM user and SigV4; the console allows 1 minute to 12 hours) and the lifetime of the signing credentials. A URL signed with role credentials dies when the role session expires, even if you asked for longer, which is the usual reason a URL expires early on ECS or Lambda." },
        { type: 'p', text: "Because the signature binds the method, host and signed headers, the client must send the same `Content-Type` that you signed. You can narrow URLs further with the `s3:signatureAge` condition key (a deny on signatures older than a limit) and with network-path conditions such as `aws:SourceVpce`. S3 does not log URL creation, only use, and the logs identify the signer, not the person holding the URL, so AWS's guidance is to sign with a distinct role session per issuance and record the issuance yourself." },
        { type: 'code', lang: 'json', caption: 'Bucket policy with two deny statements: plain HTTP, and any presigned request whose signature is older than 10 minutes (s3:signatureAge is in milliseconds; this value is the example from the S3 documentation).', source: r`{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RequireTLS", "Effect": "Deny", "Principal": "*", "Action": "s3:*",
      "Resource": ["arn:aws:s3:::acme-uploads", "arn:aws:s3:::acme-uploads/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    },
    {
      "Sid": "ShortLivedSignatures", "Effect": "Deny", "Principal": "*", "Action": "s3:*",
      "Resource": "arn:aws:s3:::acme-uploads/*",
      "Condition": { "NumericGreaterThan": { "s3:signatureAge": "600000" } }
    }
  ]
}` },
        { type: 'p', text: "Cost control is lifecycle rules. A rule matches a prefix or tag and can transition objects to cheaper storage classes after N days, expire them, and, importantly, abort incomplete multipart uploads. Multipart upload splits big files into parts; parts of an upload that was started and never finished stay in the bucket, are billed, and are invisible in a normal object listing. AWS recommends an `AbortIncompleteMultipartUpload` rule on every bucket. Moving data to Standard-IA or Glacier tiers lowers the per-GB price but adds retrieval fees and minimum storage durations, so look at the access pattern first, or use Intelligent-Tiering when you cannot predict it." },
        { type: 'code', lang: 'json', caption: 'Lifecycle configuration used in Lab 2: abort stale multipart uploads after 7 days, cool exports to Standard-IA after 30 days and delete after a year, delete scratch objects after a day.', source: r`{
  "Rules": [
    { "ID": "abort-stale-multipart", "Status": "Enabled", "Filter": { "Prefix": "" },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 } },
    { "ID": "cool-exports", "Status": "Enabled", "Filter": { "Prefix": "exports/" },
      "Transitions": [{ "Days": 30, "StorageClass": "STANDARD_IA" }], "Expiration": { "Days": 365 } },
    { "ID": "drop-tmp", "Status": "Enabled", "Filter": { "Prefix": "tmp/" }, "Expiration": { "Days": 1 } }
  ]
}` },
        { type: 'table', caption: 'Picking storage for a container workload.', head: ['Need', 'Use', 'Why', 'Catch'], rows: [
          ['Objects, any size, many readers', 'S3', 'Durable, cheap, HTTP API, scales without capacity planning', 'No POSIX semantics, no low-latency random writes'],
          ['One instance needs a fast disk', 'EBS', 'Block device, low latency', 'Tied to one AZ, normally attached to one instance'],
          ['Many tasks across AZs share a directory', 'EFS', 'Managed NFS, mountable concurrently', 'Higher latency and cost per GB than EBS'],
          ['Scratch space on a host', 'Instance store', 'Fastest, free with the instance', 'Lost when the instance stops; not on Fargate'],
        ] },
        { type: 'code', lang: 'python', caption: 'The server side of an upload flow: authenticate, authorize the key for this user, then sign. Pin signature_version to s3v4 explicitly (see the callout in Lab 2) and keep the expiry short.', source: r`import boto3
from botocore.config import Config

s3 = boto3.client("s3", config=Config(signature_version="s3v4"))

def upload_url(user_id: str, filename: str) -> str:
    key = f"u/{user_id}/{filename}"          # key derived server-side; never trust a client-supplied path
    return s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": "acme-uploads", "Key": key, "ContentType": "image/png"},
        ExpiresIn=900,                       # 15 minutes, in seconds
    )` },
      ],
    },

    {
      id: 'lab-2-s3-presign-lifecycle',
      title: 'Lab 2: Presigned uploads, lifecycle rules and orphaned multipart parts',
      blocks: [
        { type: 'p', text: "Goal: run a private bucket the way the previous section describes, upload and download through presigned URLs, store a lifecycle configuration, and see an abandoned multipart upload that an object listing would never show you. Then change one setting and watch the URL change shape." },
        { type: 'callout', tone: 'practice', title: 'Lab 2 setup: about 25 minutes, Python 3.12, two terminals', text: "Prerequisites: the virtual environment from Lab 1. Terminal A runs the emulator; terminal B runs the script. The emulator stores bucket settings and returns them, and it signs and accepts presigned requests, but it does not evaluate bucket-policy conditions, so the TLS and signatureAge policies from the previous section are reviewed with the evaluation model, not enforced here. To use LocalStack instead (not run for this guide), start it with Docker and change EP to its endpoint, http://localhost:4566." },
        { type: 'list', ordered: true, items: [
          'In terminal A, activate the virtual environment and start the emulator on port 5555.',
          'In terminal B, activate the same environment, export the dummy credentials, and save s3lab.py.',
          'Run python s3lab.py and compare the output with the block below.',
          'Read the presigned query keys: X-Amz-Expires is the 900 seconds you asked for, and SignedHeaders includes content-type because you signed it.',
          'Do the two break-it exercises, then stop the emulator.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Terminal A. Leave it running. Port 5000 is avoided on purpose (macOS AirPlay Receiver listens there).', source: r`cd /tmp/aws-lab && . .venv/bin/activate
moto_server -p 5555` },
        { type: 'code', lang: 'python', caption: 's3lab.py. Block Public Access, lifecycle rules, a presigned PUT and GET performed with plain urllib (no AWS credentials on the client side), then a multipart upload that is listed and aborted.', source: r`import urllib.request
from urllib.parse import urlparse, parse_qs
import boto3
from botocore.config import Config

EP = "http://localhost:5555"
s3 = boto3.client("s3", endpoint_url=EP, region_name="us-east-1",
                  aws_access_key_id="test", aws_secret_access_key="test",
                  config=Config(signature_version="s3v4"))
B = "acme-uploads"
s3.create_bucket(Bucket=B)

s3.put_public_access_block(Bucket=B, PublicAccessBlockConfiguration={
    "BlockPublicAcls": True, "IgnorePublicAcls": True,
    "BlockPublicPolicy": True, "RestrictPublicBuckets": True})

s3.put_bucket_lifecycle_configuration(Bucket=B, LifecycleConfiguration={"Rules": [
    {"ID": "abort-stale-multipart", "Status": "Enabled", "Filter": {"Prefix": ""},
     "AbortIncompleteMultipartUpload": {"DaysAfterInitiation": 7}},
    {"ID": "cool-exports", "Status": "Enabled", "Filter": {"Prefix": "exports/"},
     "Transitions": [{"Days": 30, "StorageClass": "STANDARD_IA"}], "Expiration": {"Days": 365}},
    {"ID": "drop-tmp", "Status": "Enabled", "Filter": {"Prefix": "tmp/"}, "Expiration": {"Days": 1}}]})

for r in s3.get_bucket_lifecycle_configuration(Bucket=B)["Rules"]:
    print("lifecycle:", r["ID"], {k: v for k, v in r.items() if k not in ("ID", "Status", "Filter")})

put_url = s3.generate_presigned_url("put_object", ExpiresIn=900,
    Params={"Bucket": B, "Key": "u/42/avatar.png", "ContentType": "image/png"})
q = parse_qs(urlparse(put_url).query)
print("presigned query keys:", sorted(q))
print("X-Amz-Expires:", q["X-Amz-Expires"], "SignedHeaders:", q["X-Amz-SignedHeaders"])

req = urllib.request.Request(put_url, data=b"\x89PNG fake", method="PUT", headers={"Content-Type": "image/png"})
print("PUT via presigned URL ->", urllib.request.urlopen(req).status)
get_url = s3.generate_presigned_url("get_object", Params={"Bucket": B, "Key": "u/42/avatar.png"}, ExpiresIn=60)
print("GET via presigned URL ->", urllib.request.urlopen(get_url).read())

mp = s3.create_multipart_upload(Bucket=B, Key="exports/big.bin")
s3.upload_part(Bucket=B, Key="exports/big.bin", UploadId=mp["UploadId"], PartNumber=1, Body=b"x" * 5 * 1024 * 1024)
print("in-progress uploads:", [(u["Key"]) for u in s3.list_multipart_uploads(Bucket=B).get("Uploads", [])])
s3.abort_multipart_upload(Bucket=B, Key="exports/big.bin", UploadId=mp["UploadId"])
print("after abort:", s3.list_multipart_uploads(Bucket=B).get("Uploads", []))` },
        { type: 'code', lang: 'text', caption: 'Real output from the run. The multipart upload shows up in list_multipart_uploads although no object exists under exports/big.bin; after the abort the list is empty. (Do not expect identical signatures or timings, none are printed.)', source: r`lifecycle: abort-stale-multipart {'AbortIncompleteMultipartUpload': {'DaysAfterInitiation': 7}}
lifecycle: cool-exports {'Expiration': {'Days': 365}, 'Transitions': [{'Days': 30, 'StorageClass': 'STANDARD_IA'}]}
lifecycle: drop-tmp {'Expiration': {'Days': 1}}
presigned query keys: ['X-Amz-Algorithm', 'X-Amz-Credential', 'X-Amz-Date', 'X-Amz-Expires', 'X-Amz-Signature', 'X-Amz-SignedHeaders']
X-Amz-Expires: ['900'] SignedHeaders: ['content-type;host']
PUT via presigned URL -> 200
GET via presigned URL -> b'\x89PNG fake'
in-progress uploads: ['exports/big.bin']
after abort: []` },
        { type: 'p', text: "Break it on purpose, part 1: remove `config=Config(signature_version=\"s3v4\")` from the client and rerun. Symptom: the script crashes with a `KeyError: 'X-Amz-Expires'`, because the URL no longer contains that parameter. Print the keys and you see the legacy query-string scheme instead." },
        { type: 'code', lang: 'text', caption: 'Real output of the presigned-keys line without the config line (boto3 1.45.7, custom endpoint, us-east-1). There is no X-Amz-Algorithm, X-Amz-SignedHeaders or X-Amz-Expires: this is Signature Version 2 style signing.', source: r`presigned query keys: ['AWSAccessKeyId', 'Expires', 'Signature', 'content-type']` },
        { type: 'p', text: "Cause: for us-east-1 and for custom endpoints the SDK can fall back to the older presigning scheme. Several S3 features (the extra checksum algorithms, newer regions, `s3:signatureAge` conditions) assume SigV4, so a URL that works in testing can be rejected, or silently weaker, elsewhere. Fix: always set `signature_version` to `s3v4` and pass the real bucket Region when you presign." },
        { type: 'p', text: "Break it on purpose, part 2: comment out the `abort_multipart_upload` line and rerun the second half. Symptom: the final line prints the orphaned upload instead of an empty list. Cause: parts of an unfinished upload remain in the bucket and are billed, yet `list_objects_v2` would show nothing, which is why the bill grows with no visible objects. Fix: the `abort-stale-multipart` lifecycle rule you stored at the top, which tells S3 to delete such parts after 7 days. To find existing orphans in a real bucket, list in-progress uploads with `aws s3api list-multipart-uploads --bucket NAME` (reference only, needs credentials)." },
        { type: 'code', lang: 'bash', caption: 'Cleanup. Ctrl-C stops the emulator in terminal A; everything lived in its memory.', source: r`pkill -f moto_server
deactivate
rm -rf /tmp/aws-lab` },
      ],
    },

    {
      id: 'compute-choice-containers-lambda',
      title: 'Compute: Fargate, Lambda, EKS or EC2, and what each one breaks on',
      blocks: [
        { type: 'p', text: "Pick compute by operating burden first, unit price second. For a small team with a stateless HTTP API and some workers, my default is ECS on Fargate behind an Application Load Balancer: there are no nodes to patch, scaling is per task, and the model is small enough that nobody becomes a full-time platform engineer. Lambda wins for spiky, low-volume or event-driven work, where scale-to-zero pricing beats an always-on task. EKS is justified by the Kubernetes ecosystem, portability or many teams sharing a cluster, and it brings control-plane cost, upgrades and add-on management. Plain EC2 (or ECS on EC2) is for GPUs, host-level daemons, special hardware, or the cheapest steady state with commitments, and you own patching and capacity." },
        { type: 'code', lang: 'json', caption: 'The container definition that matters for security: secrets come from Secrets Manager through valueFrom (never an environment value), and the task definition names two different roles (shown as the HCL attributes after it). Not run: it needs a real cluster.', source: r`{
  "name": "api",
  "image": "123456789012.dkr.ecr.eu-west-1.amazonaws.com/api:1.4.2",
  "secrets": [
    { "name": "DB_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/api/db-AbCdEf" }
  ],
  "logConfiguration": { "logDriver": "awslogs",
    "options": { "awslogs-group": "/ecs/api", "awslogs-region": "eu-west-1", "awslogs-stream-prefix": "api" } }
}` },
        { type: 'code', lang: 'hcl', caption: 'Fargate requires awsvpc networking, so every task gets its own network interface and security groups. execution_role_arn is for the ECS agent (pull image, write logs, fetch the secret above); task_role_arn is what your code assumes. Not run (needs the AWS provider and a real account); validate with terraform validate before using.', source: r`resource "aws_ecs_task_definition" "api" {
  family                   = "api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.app.arn
  container_definitions    = file("api.json")
}` },
        { type: 'p', text: "Lambda's constraints are the part to learn. Per the current Lambda quotas page, the default is 1,000 concurrent executions per Region (new accounts start lower and are raised with usage), a function can run up to 30 minutes (older material says 15; check the page for your account), memory runs 128 MB to 10,240 MB with CPU allocated in proportion (one vCPU at 1,769 MB), synchronous payloads are limited to 6 MB, and a function can add 1,000 execution environments every 10 seconds. Concurrency is a simple product: requests per second multiplied by average duration in seconds. Each concurrent execution is its own execution environment, and if your code opens a database connection, it is its own connection." },
        { type: 'p', text: "That product is the root of the classic Lambda incident. A queue backlog makes the SQS poller scale the function out, hundreds of environments each open a Postgres connection, and the database runs out of connections. Because the concurrency pool is shared by every function in the Region, the runaway function also starves unrelated ones, which then show throttles. Reserved concurrency fixes both ends: it is a ceiling for that function and a guaranteed slice of the pool, at no charge, and AWS keeps at least 100 units unreserved so you cannot reserve everything. Provisioned concurrency is the opposite tool: pre-initialized environments to avoid cold starts, billed whether used or not, so use it for latency-critical paths only. Put a connection pooler such as RDS Proxy between functions and the database, and cap the SQS event source mapping's maximum concurrency too." },
        { type: 'code', lang: 'python', caption: 'conc.py. Little-law concurrency, the unreserved pool left after two reservations, and the database connection ceiling with and without a cap.', source: r`ACCOUNT_LIMIT, MIN_UNRESERVED, DB_MAX_CONNECTIONS = 1000, 100, 100
rps, duration_s = 400, 0.25
print("steady concurrency = rps x duration =", rps * duration_s)

reserved = {"orders-worker": 50, "checkout-api": 300}
unreserved = ACCOUNT_LIMIT - sum(reserved.values())
print(f"unreserved pool left for every other function: {unreserved} (reservations may not push it below {MIN_UNRESERVED})")

print("one DB connection per execution environment, DB limit", DB_MAX_CONNECTIONS)
for label, ceiling in [("no reservation (shares the unreserved pool)", unreserved), ("reserved 50", reserved["orders-worker"])]:
    verdict = "EXHAUSTED" if ceiling > DB_MAX_CONNECTIONS else "ok"
    print(f"  {label:<46} ceiling {ceiling:>3} -> {verdict}")` },
        { type: 'code', lang: 'text', caption: 'Real output. 400 requests per second at 250 ms is 100 concurrent environments in steady state. Without a reservation the worker can climb to the whole unreserved pool (650), which is 6.5 times the database limit; with 50 reserved it cannot exceed half of it.', source: r`steady concurrency = rps x duration = 100.0
unreserved pool left for every other function: 650 (reservations may not push it below 100)
one DB connection per execution environment, DB limit 100
  no reservation (shares the unreserved pool)    ceiling 650 -> EXHAUSTED
  reserved 50                                    ceiling  50 -> ok` },
        { type: 'code', lang: 'hcl', caption: 'The corresponding Terraform, not run here: a reservation on the function and a cap on the queue poller. Keep the visibility timeout above the function timeout so a slow invocation is not delivered twice.', source: r`resource "aws_lambda_function" "worker" {
  function_name                  = "orders-worker"
  role                           = aws_iam_role.worker.arn
  runtime                        = "nodejs22.x"
  handler                        = "index.handler"
  filename                       = "worker.zip"
  timeout                        = 30
  reserved_concurrent_executions = 50
}

resource "aws_lambda_event_source_mapping" "orders" {
  event_source_arn = aws_sqs_queue.orders.arn
  function_name    = aws_lambda_function.worker.arn
  batch_size       = 10
  scaling_config { maximum_concurrency = 40 }
}` },
        { type: 'callout', tone: 'practice', title: 'In practice: containers are not the isolation boundary on EC2', text: "The ECS task-role documentation states that Fargate tasks each run in their own isolation boundary (own kernel, CPU, memory and network interface), whereas on EC2 container instances containers can potentially reach other tasks' credentials and the instance role through the instance metadata service unless you block it. If a workload has strict isolation needs, that single paragraph is a good reason to choose Fargate over ECS on EC2." },
      ],
    },

    {
      id: 'vpc-routing-endpoints-edge',
      title: 'Networking: VPC routing, endpoints, load balancers and the edge',
      blocks: [
        { type: 'p', text: "A VPC is a private IP range you carve into subnets, one or more per Availability Zone. What makes a subnet public or private is only its route table: a route to an internet gateway makes it public; a route to a NAT gateway for outbound-only access makes it private. Routing picks the most specific matching prefix, so a prefix-list route to an S3 gateway endpoint beats the catch-all route to the NAT gateway for S3-bound packets. AWS reserves five addresses in every IPv4 subnet (the first four and the last), and subnets range from /28 to /16, so plan address space generously: renumbering a VPC later means rebuilding it." },
        { type: 'code', lang: 'python', caption: 'net.py. Carves a /16 into six /20 subnets (three public, three private, one of each per AZ), then resolves three destinations with longest-prefix match against a route table. The S3 prefixes are made-up stand-ins for the AWS-managed prefix list.', source: r`import ipaddress as ip

vpc = ip.ip_network("10.0.0.0/16")
subnets = list(vpc.subnets(new_prefix=20))[:6]
names = ["public-a", "public-b", "public-c", "private-a", "private-b", "private-c"]
for n, s in zip(names, subnets):
    print(f"{n:<10} {str(s):<14} usable={s.num_addresses - 5}")

S3_PREFIX_LIST = [ip.ip_network("52.95.128.0/20"), ip.ip_network("3.5.0.0/19")]   # made-up stand-ins for pl-xxxx
ROUTES = [
    ("10.0.0.0/16", "local"),
    ("0.0.0.0/0", "nat-0abc"),
    *[(str(p), "vpce-s3 (gateway endpoint)") for p in S3_PREFIX_LIST],
]

def route(dst):
    dst = ip.ip_address(dst)
    hits = [(ip.ip_network(c), t) for c, t in ROUTES if dst in ip.ip_network(c)]
    return max(hits, key=lambda h: h[0].prefixlen)

for dst in ["10.0.17.9", "52.95.130.4", "93.184.216.34"]:
    net, target = route(dst)
    print(f"{dst:<15} matches {str(net):<15} -> {target}")` },
        { type: 'code', lang: 'text', caption: 'Real output. 4096 addresses minus 5 reserved is 4091 usable per /20. The S3-bound packet takes the endpoint route (a /20) over the default route (a /0) because /20 is more specific.', source: r`public-a   10.0.0.0/20    usable=4091
public-b   10.0.16.0/20   usable=4091
public-c   10.0.32.0/20   usable=4091
private-a  10.0.48.0/20   usable=4091
private-b  10.0.64.0/20   usable=4091
private-c  10.0.80.0/20   usable=4091
10.0.17.9       matches 10.0.0.0/16     -> local
52.95.130.4     matches 52.95.128.0/20  -> vpce-s3 (gateway endpoint)
93.184.216.34   matches 0.0.0.0/0       -> nat-0abc` },
        { type: 'p', text: "Endpoints decide where AWS-service traffic goes. A gateway endpoint (S3 and DynamoDB only) adds a route to your route tables. AWS documents it as having no additional charge, but it is limited to the Region where you created it and cannot be used from on-premises networks, across VPC peering to another Region, or through a transit gateway. An interface endpoint (PrivateLink) puts a network interface in your subnet for most other services, with an hourly and per-GB charge. Interface endpoints for chatty services such as ECR and CloudWatch Logs often cost less than sending the same bytes through NAT, but check with your own numbers (Lab 4)." },
        { type: 'code', lang: 'hcl', caption: 'A gateway endpoint for S3. Terraform adds the prefix-list route to each listed route table, which is what net.py simulates. Not run: needs the AWS provider.', source: r`resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.eu-west-1.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = aws_route_table.private[*].id
}` },
        { type: 'p', text: "To connect VPCs, choose by what you need to expose. Peering links two VPCs with no hourly fee, but it is non-transitive and needs non-overlapping CIDRs, so fifteen VPCs become a hard-to-manage mesh. Transit Gateway is a regional hub: each VPC attaches once and route tables decide who reaches whom, and it also terminates VPN and Direct Connect. Both give network-level reachability, which is usually more than needed. PrivateLink exposes one service (fronted by a Network Load Balancer) as an endpoint in the consumer's VPC, works with overlapping CIDRs, and makes only that service reachable. When one team wants to call another team's API, that is the least-privilege answer." },
        { type: 'p', text: "At the front door, the Application Load Balancer works at layer 7 (host and path routing, WAF, HTTP/2 and gRPC to targets) and its idle timeout defaults to 60 seconds. The Network Load Balancer works at layer 4, offers a static or Elastic IP per AZ, extreme throughput and TLS passthrough, and you give up layer 7 routing. For users in several regions, CloudFront caches at the edge, terminates TLS near the user and keeps the origin private (Origin Access Control for S3, or an ALB that only accepts CloudFront). Route 53 latency-based records with health checks pick the region, using alias records that can evaluate target health. DNS failover is bounded by TTLs and resolver caching, and multi-region is mostly a data problem: replicate the database before you route traffic to the second region." },
        { type: 'code', lang: 'json', caption: 'Bucket policy from the S3 gateway endpoint documentation: deny object access unless the request arrives through one specific endpoint. It also blocks console access, as the documentation warns, so test on a non-production bucket first.', source: r`{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "Allow-access-to-specific-VPCE",
    "Effect": "Deny",
    "Principal": "*",
    "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
    "Resource": ["arn:aws:s3:::acme-data", "arn:aws:s3:::acme-data/*"],
    "Condition": { "StringNotEquals": { "aws:sourceVpce": "vpce-1a2b3c4d" } }
  }]
}` },
      ],
    },

    {
      id: 'data-services-and-caching',
      title: 'RDS, Aurora, DynamoDB and cache-aside',
      blocks: [
        { type: 'p', text: "Multi-AZ and read replicas solve different problems. Classic RDS Multi-AZ keeps a synchronous standby in another AZ for availability; the standby serves no reads, and on failover the endpoint's DNS name is repointed, so every open connection breaks and the application must reconnect. Read replicas replicate asynchronously to add read capacity, so reads can be stale, and promoting one is a manual recovery step that can lose recent writes. Aurora shares storage across three AZs, so replicas lag little and fail over faster. Test failover in staging and alarm on replica lag." },
        { type: 'p', text: "DynamoDB throttles per partition, so a skewed key (one tenant, today's date) throttles while table-level capacity looks idle. The fix is a higher-cardinality key or write sharding, not more capacity. For read-heavy relational load, cache-aside with a TTL is the safe pattern: read the cache, on a miss read the database and fill the cache, delete the key on update. The cache is an optimization, never the source of truth. Its failure mode is the stampede: a hot key expires and every caller hits the database at once. Jitter the TTLs and let one caller recompute." },
        { type: 'code', lang: 'python', caption: 'stampede.py. 200 threads request an expired hot key. The naive version reads the database once per caller; the single-flight version takes a lock, rechecks the cache, and reads once.', source: r`import threading, time

cache, db_hits = {}, 0
counter_lock, key_lock = threading.Lock(), threading.Lock()


def slow_db_read(key):
    global db_hits
    with counter_lock:
        db_hits += 1
    time.sleep(0.05)
    return f"row-for-{key}"


def get_naive(key):
    if key not in cache:
        cache[key] = slow_db_read(key)
    return cache[key]


def get_single_flight(key):
    if key not in cache:
        with key_lock:                       # one caller recomputes, the others wait and then hit the cache
            if key not in cache:
                cache[key] = slow_db_read(key)
    return cache[key]


def storm(getter, callers=200):
    global db_hits
    cache.clear()
    db_hits = 0
    threads = [threading.Thread(target=getter, args=("product:42",)) for _ in range(callers)]
    for t in threads: t.start()
    for t in threads: t.join()
    return db_hits


print("200 callers hit an expired hot key at once")
print("  naive cache-aside      -> database reads:", storm(get_naive))
print("  single-flight recompute -> database reads:", storm(get_single_flight))` },
        { type: 'code', lang: 'text', caption: 'Real output. The naive count is usually 200 but can be lower if some threads start after the first read completes (timing dependent).', source: r`200 callers hit an expired hot key at once
  naive cache-aside      -> database reads: 200
  single-flight recompute -> database reads: 1` },
      ],
    },
    {
      id: 'messaging-sqs-sns-eventbridge-kinesis',
      title: 'Messaging: SQS, SNS, EventBridge and Kinesis',
      blocks: [
        { type: 'p', text: "Use different primitives for different shapes. For fan-out, publish to SNS or an EventBridge bus and subscribe one SQS queue per consumer, so each has its own buffering, retries and dead-letter queue. EventBridge adds content-based routing, AWS and SaaS event sources and archive and replay; SNS is simpler. For a high-volume ordered stream with several independent readers and replay, use Kinesis Data Streams (or MSK); SQS deletes a message once it is processed." },
        { type: 'p', text: "SQS semantics drive consumer design. When you receive a message it stays in the queue but becomes invisible for the visibility timeout (30 seconds by default). Delete it only after the work succeeds; if the worker dies, the message reappears. Delivery is at-least-once, so handlers must be idempotent. If processing can outlast the timeout, the message is delivered again to another consumer while the first is still working; set the timeout above the worst case or extend it with ChangeMessageVisibility (the 12 hour ceiling counts from first receipt). After maxReceiveCount failed receives, a redrive policy moves the message to a dead-letter queue. Alarm on queue age and DLQ depth, not only length." },
        { type: 'code', lang: 'hcl', caption: 'Queue with a redrive policy. Not run: needs the AWS provider.', source: r`resource "aws_sqs_queue" "billing" {
  name                       = "billing"
  visibility_timeout_seconds = 120
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.billing_dlq.arn
    maxReceiveCount     = 5
  })
}` },
      ],
    },

    {
      id: 'lab-3-sqs-visibility-dlq',
      title: 'Lab 3: Visibility timeouts, redelivery and the dead-letter queue',
      blocks: [
        { type: 'p', text: "Goal: watch a message come back after a worker crash, count receives until it lands in the dead-letter queue, and see why deleting before handling loses work." },
        { type: 'callout', tone: 'practice', title: 'Lab 3 setup: about 20 minutes, emulator from Lab 2', text: "Prerequisites: the moto_server on port 5555 from Lab 2 and the same virtual environment. The queue timeouts are 1 to 2 seconds so the lab is quick. For LocalStack (not run), change the endpoint to http://localhost:4566." },
        { type: 'list', ordered: true, items: [
          'Start moto_server -p 5555 and export the dummy credentials.',
          'Save sqslab.py and run it. Each attempt prints the receive count.',
          'Save worker.py and run it. Compare the two queues.',
          'Do the break-it exercise, then clean up.',
        ] },
        { type: 'code', lang: 'python', caption: 'sqslab.py. Visibility timeout 2 seconds, redrive after 3 receives. The consumer never deletes, simulating a crash on every attempt.', source: r`import json, time
import boto3

sqs = boto3.client("sqs", endpoint_url="http://localhost:5555", region_name="us-east-1",
                   aws_access_key_id="test", aws_secret_access_key="test")
dlq = sqs.create_queue(QueueName="billing-dlq")["QueueUrl"]
dlq_arn = sqs.get_queue_attributes(QueueUrl=dlq, AttributeNames=["QueueArn"])["Attributes"]["QueueArn"]
q = sqs.create_queue(QueueName="billing", Attributes={
    "VisibilityTimeout": "2",
    "RedrivePolicy": json.dumps({"deadLetterTargetArn": dlq_arn, "maxReceiveCount": "3"})})["QueueUrl"]

sqs.send_message(QueueUrl=q, MessageBody=json.dumps({"order": 1042}))

def receive(url):
    r = sqs.receive_message(QueueUrl=url, MaxNumberOfMessages=1, AttributeNames=["ApproximateReceiveCount"])
    return r.get("Messages", [])

t0 = time.time()
for attempt in range(1, 5):
    msgs = receive(q)
    count = msgs[0]["Attributes"]["ApproximateReceiveCount"] if msgs else None
    print(f"t={time.time()-t0:4.1f}s attempt {attempt}: received={bool(msgs)} receiveCount={count}")
    if not msgs:
        break
    print("         worker crashes before delete_message; waiting for visibility timeout")
    time.sleep(2.2)

moved = receive(dlq)
print("DLQ now holds:", [m["Body"] for m in moved])` },
        { type: 'code', lang: 'text', caption: 'Real output (the t= timings are machine dependent). Three deliveries, then the fourth receive finds nothing because SQS moved the message to the DLQ.', source: r`t= 0.0s attempt 1: received=True receiveCount=1
         worker crashes before delete_message; waiting for visibility timeout
t= 2.2s attempt 2: received=True receiveCount=2
         worker crashes before delete_message; waiting for visibility timeout
t= 4.4s attempt 3: received=True receiveCount=3
         worker crashes before delete_message; waiting for visibility timeout
t= 6.7s attempt 4: received=False receiveCount=None
DLQ now holds: ['{"order": 1042}']` },
        { type: 'code', lang: 'python', caption: 'worker.py. The same message is processed by a worker that deletes first (bug) and one that deletes after handling (fix). The set stands in for a unique constraint on invoice id.', source: r`import json, time
import boto3

sqs = boto3.client("sqs", endpoint_url="http://localhost:5555", region_name="us-east-1",
                   aws_access_key_id="test", aws_secret_access_key="test")
invoiced = set()          # stands in for a unique constraint on invoice_id in your database


def handle(body, crash):
    order = json.loads(body)["order"]
    if crash:
        raise RuntimeError("deploy killed the worker")
    if order in invoiced:
        print(f"  order {order}: already invoiced, skipping duplicate")
        return
    invoiced.add(order)
    print(f"  order {order}: invoice created")


def poll(url, delete_first, crash):
    for m in sqs.receive_message(QueueUrl=url, MaxNumberOfMessages=10).get("Messages", []):
        try:
            if delete_first:
                sqs.delete_message(QueueUrl=url, ReceiptHandle=m["ReceiptHandle"])
            handle(m["Body"], crash)
            if not delete_first:
                sqs.delete_message(QueueUrl=url, ReceiptHandle=m["ReceiptHandle"])
        except RuntimeError as e:
            print("  crashed:", e)


def depth(url):
    a = sqs.get_queue_attributes(QueueUrl=url, AttributeNames=["All"])["Attributes"]
    return int(a["ApproximateNumberOfMessages"]) + int(a["ApproximateNumberOfMessagesNotVisible"])


for label, delete_first in [("delete BEFORE handling (bug)", True), ("delete AFTER handling (fix)", False)]:
    url = sqs.create_queue(QueueName=f"q-{int(delete_first)}", Attributes={"VisibilityTimeout": "1"})["QueueUrl"]
    sqs.send_message(QueueUrl=url, MessageBody=json.dumps({"order": 7 + int(delete_first)}))
    print(label)
    poll(url, delete_first, crash=True)
    time.sleep(1.2)
    print(f"  messages left after the crash: {depth(url)}")
    poll(url, delete_first, crash=False)
    poll(url, delete_first, crash=False)
    print(f"  messages left at the end: {depth(url)}")` },
        { type: 'code', lang: 'text', caption: 'Real output. With delete-before-handle the crash leaves 0 messages and order 8 is never invoiced; with delete-after the message survives and order 7 is invoiced on retry.', source: r`delete BEFORE handling (bug)
  crashed: deploy killed the worker
  messages left after the crash: 0
  messages left at the end: 0
delete AFTER handling (fix)
  crashed: deploy killed the worker
  messages left after the crash: 1
  order 7: invoice created
  messages left at the end: 0` },
        { type: 'p', text: "Break it on purpose: change `maxReceiveCount` to 1 in sqslab.py and rerun. Symptom: the message reaches the DLQ after one failed attempt, so a single transient error (a deploy, a network blip) sends good messages to the DLQ. Cause: the redrive threshold counts receives, not distinct bugs. Fix: choose 3 to 5 so transient failures retry, and alarm on DLQ depth so a real poison message is noticed." },
        { type: 'code', lang: 'bash', caption: 'Cleanup.', source: r`pkill -f moto_server
deactivate
rm -rf /tmp/aws-lab` },
      ],
    },
    {
      id: 'ops-secrets-observability',
      title: 'Operations: CloudWatch, CloudTrail, Config, Systems Manager and secrets',
      blocks: [
        { type: 'p', text: "Each tool answers one question. CloudWatch: how is the system behaving now (metrics, logs, alarms; alarm on symptoms such as latency and error rate, not only CPU). CloudTrail: who did what (management events on by default, data events such as S3 object access opt-in; use an organization, multi-region trail with log file validation, delivered to a locked-down log-archive account). Config: what did a resource look like and does it comply. Systems Manager: operate hosts without SSH (Session Manager, Patch Manager, Run Command). Secrets that must rotate belong in Secrets Manager, which has managed rotation; Parameter Store is cheaper for plain configuration and has no built-in rotation. Never put a password in a task definition environment value." },
        { type: 'code', lang: 'bash', caption: 'Reference commands for a real management account (not run). The two flags make one trail cover every region and every account.', source: r`aws cloudtrail create-trail --name org-trail --s3-bucket-name acme-trail-logs \
  --is-multi-region-trail --is-organization-trail --enable-log-file-validation
aws cloudtrail start-logging --name org-trail` },
      ],
    },
    {
      id: 'cost-finops',
      title: 'Cost: where the bill comes from and how to read it',
      blocks: [
        { type: 'p', text: "Bills grow from usage types that never appear on the architecture diagram. A NAT gateway bills per hour and per GB processed, so every byte from a private subnet to S3, ECR or the internet pays. Cross-AZ traffic is billed per GB on both the sending and the receiving side. Find these with Cost Explorer grouped by usage type (look for NatGateway-Bytes and DataTransfer-Regional-Bytes). Then fix the shape: gateway endpoints for S3 and DynamoDB, interface endpoints for heavy services, a NAT gateway per AZ with same-AZ routing. Fix the pricing model last: rightsize first, then cover the steady baseline with a Compute Savings Plan, use Spot for interruptible batch, and turn on Budgets, Cost Anomaly Detection and activated cost allocation tags so every dollar has an owner." },
        { type: 'code', lang: 'python', caption: 'cost.py. Rates come from the pricing pages read for this guide (NAT: US East Ohio; Lambda and Fargate: published per-second rates). They change; edit RATES before trusting any number. The cross-AZ rate is $0.01 per GB on each side, a figure the VPC pricing page states for peering traffic across AZs and which is widely cited for EC2; confirm it on the EC2 pricing page.', source: r`"""Back-of-envelope AWS cost model. Edit RATES from the pricing pages before trusting any number."""
RATES = {
    "nat_per_hour": 0.045,         # NAT gateway, per gateway-hour (VPC pricing page, US East Ohio)
    "nat_per_gb": 0.045,           # NAT gateway, per GB processed (same page)
    "az_per_gb_each_side": 0.01,   # cross-AZ: billed on the sender and again on the receiver
    "lambda_gb_second": 0.0000166667,
    "lambda_per_request": 0.20 / 1_000_000,
    "fargate_vcpu_second": 0.000011244,
    "fargate_gb_second": 0.000001235,
}
HOURS_PER_MONTH = 730
GB_PER_TB = 1024


def nat_month(tb_through_nat, gateways=1):
    fixed = gateways * HOURS_PER_MONTH * RATES["nat_per_hour"]
    variable = tb_through_nat * GB_PER_TB * RATES["nat_per_gb"]
    return fixed, variable


def cross_az_month(tb):
    return tb * GB_PER_TB * RATES["az_per_gb_each_side"] * 2


def lambda_per_request(memory_gb, seconds):
    return memory_gb * seconds * RATES["lambda_gb_second"] + RATES["lambda_per_request"]


def fargate_task_month(vcpu, memory_gb):
    seconds = HOURS_PER_MONTH * 3600
    return seconds * (vcpu * RATES["fargate_vcpu_second"] + memory_gb * RATES["fargate_gb_second"])


fixed, var = nat_month(tb_through_nat=20)
print(f"NAT, 1 gateway, 20 TB/month from S3: fixed ${'${'}fixed:,.2f} + processing ${'${'}var:,.2f} = ${'${'}fixed + var:,.2f}")
print(f"  same traffic through an S3 gateway endpoint: processing $0.00 (saves ${'${'}var:,.2f})")
print(f"Cross-AZ, 5 TB/month: ${'${'}cross_az_month(5):,.2f}")

per_req = lambda_per_request(memory_gb=1.0, seconds=0.100)
task = fargate_task_month(vcpu=0.5, memory_gb=1.0)
breakeven = task / per_req
print(f"Lambda 1 GB x 100 ms: ${'${'}per_req:.10f} per request")
print(f"Fargate 0.5 vCPU / 1 GB, always on: ${'${'}task:,.2f} per task-month")
print(f"Break-even: {breakeven:,.0f} requests/month = {breakeven / (HOURS_PER_MONTH * 3600):.1f} requests/second")` },
      ],
    },
    {
      id: 'lab-4-cost-model',
      title: 'Lab 4: Price a NAT bill and find the Lambda versus Fargate break-even',
      blocks: [
        { type: 'p', text: "Goal: turn the cost model into numbers you can defend. You will price 20 TB a month through a NAT gateway, see the same traffic through a gateway endpoint, and compute the request rate at which Lambda stops being cheaper than one always-on Fargate task." },
        { type: 'callout', tone: 'practice', title: 'Lab 4 setup: about 15 minutes, Python only', text: "Prerequisites: Python 3.12. No emulator or cloud account. Work the arithmetic by hand first, then confirm with the script." },
        { type: 'list', ordered: true, items: [
          'Save cost.py from the previous section and run it.',
          'Check by hand: 20 TB is 20 x 1024 = 20,480 GB; at $0.045 per GB that is $921.60; one gateway for 730 hours at $0.045 is $32.85.',
          'Check the break-even: a 1 GB, 100 ms invocation costs 0.1 GB-seconds x $0.0000166667 + $0.0000002 = about $0.0000018667; $18.02 divided by that is about 9.65 million requests a month.',
          'Do the break-it step, then clean up (nothing to remove).',
        ] },
        { type: 'code', lang: 'text', caption: 'Real output. 9.65 million requests a month is about 3.7 requests per second; above that, one always-on 0.5 vCPU task is cheaper than Lambda if it can serve that rate (one task normally can).', source: r`NAT, 1 gateway, 20 TB/month from S3: fixed $32.85 + processing $921.60 = $954.45
  same traffic through an S3 gateway endpoint: processing $0.00 (saves $921.60)
Cross-AZ, 5 TB/month: $102.40
Lambda 1 GB x 100 ms: $0.0000018667 per request
Fargate 0.5 vCPU / 1 GB, always on: $18.02 per task-month
Break-even: 9,653,659 requests/month = 3.7 requests/second` },
        { type: 'p', text: "Break it on purpose: set `az_per_gb_each_side` to 0 and rerun, which is what many people assume the cross-AZ cost is. The 5 TB line drops from $102.40 to $0. Symptom: a forecast that misses a real line item. Cause: cross-AZ traffic is billed on both sides, so one GB crossing costs two charges. Fix: put the numbers in the model before the design review, and route same-AZ where failure isolation allows." },
      ],
    },
    {
      id: 'lab-5-alb-keepalive',
      title: 'Lab 5: Reproduce an ALB 502 with a keep-alive mismatch',
      blocks: [
        { type: 'p', text: "Sporadic 502s with healthy targets are usually the app closing idle connections sooner than the load balancer expects. The ALB idle timeout defaults to 60 seconds; Node's default keepAliveTimeout is 5 seconds. Triage order: split ALB-generated errors (HTTPCode_ELB_5XX_Count, or elb_status_code 502 with target_status_code - in access logs) from target-generated ones; a 504 means the target was too slow; a 503 means no healthy targets; deploy-time bursts point to draining (handle SIGTERM and set the deregistration delay). The fix for the keep-alive case is app timeout above the balancer's idle timeout." },
        { type: 'callout', tone: 'practice', title: 'Lab 5 setup: about 15 minutes, Node 20', text: "Prerequisites: Node 20, no packages. The script plays the load balancer with a raw TCP socket: it sends a request, parks the connection unread, and reuses it after an idle gap. Node closes an idle connection about one second after keepAliveTimeout (measured: 2.09 s for a 1000 ms setting on Node 20.20.2)." },
        { type: 'list', ordered: true, items: [
          'Save keepalive.cjs.',
          'Run KEEP_ALIVE_MS=1000 node keepalive.cjs with the balancer reusing after 2.5 s.',
          'Run KEEP_ALIVE_MS=2000 node keepalive.cjs and compare.',
        ] },
        { type: 'code', lang: 'typescript', caption: 'keepalive.cjs (CommonJS JavaScript). The raw socket is paused after the first response so the server FIN sits unread, like a FIN still in flight on a real network.', source: r`const http = require('http')
const net = require('net')

const KEEP_ALIVE_MS = Number(process.env.KEEP_ALIVE_MS || 1000)
const server = http.createServer((req, res) => res.end('ok'))
server.keepAliveTimeout = KEEP_ALIVE_MS
server.headersTimeout = KEEP_ALIVE_MS + 1000

const REQUEST = 'GET / HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Plays the load balancer: sends one request, parks the connection in its pool
// without looking at it, then reuses it after ${'`'}idleMs${'`'}. Pausing the socket means the
// server's FIN sits unread in the kernel, exactly like a FIN still in flight on the network.
function reuseAfter(port, idleMs) {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1')
    let stage = 1
    sock.on('connect', () => sock.write(REQUEST))
    sock.on('error', (e) => resolve(e.code))
    sock.on('end', () => stage === 2 && resolve('server had closed the connection (FIN)'))
    sock.on('close', () => stage === 2 && resolve('closed without a response'))
    let seen = ''
    sock.on('data', async (buf) => {
      seen += buf
      if (stage === 1 && seen.endsWith('ok')) {
        stage = 0
        sock.pause()
        await sleep(idleMs)
        stage = 2
        sock.write(REQUEST, (err) => err && resolve(err.code))
        sock.resume()
        setTimeout(() => resolve('no response (connection already closed)'), 1000)
      } else if (stage === 2) {
        resolve('200 ok')
        sock.destroy()
      }
    })
  })
}

const BALANCER_IDLE_MS = Number(process.env.BALANCER_IDLE_MS || 2500)

server.listen(0, async () => {
  const { port } = server.address()
  const result = await reuseAfter(port, BALANCER_IDLE_MS)
  console.log(${'`'}app keepAliveTimeout=${'${'}KEEP_ALIVE_MS} ms, balancer reuses a pooled connection after ${'${'}BALANCER_IDLE_MS} ms idle -> ${'${'}result}${'`'})
  server.close()
})` },
        { type: 'code', lang: 'text', caption: 'Real output. First run: app closes at about 2 s, balancer writes at 2.5 s, EPIPE (the ALB would return 502). Second run: closes at about 3 s, the connection is still open, 200.', source: r`app keepAliveTimeout=1000 ms, balancer reuses a pooled connection after 2500 ms idle -> EPIPE
app keepAliveTimeout=2000 ms, balancer reuses a pooled connection after 2500 ms idle -> 200 ok` },
        { type: 'p', text: "Break it on purpose: run with KEEP_ALIVE_MS=1000 and BALANCER_IDLE_MS=500. It passes, which is why this bug hides at high traffic (connections never idle long) and shows at low traffic. Fix in production: server.keepAliveTimeout = 65000 and headersTimeout a little higher, against the 60 second ALB default. Cleanup: nothing to remove." },
      ],
    },
    {
      id: 'well-architected-review',
      title: 'Using the Well-Architected Framework as a launch checklist',
      blocks: [
        { type: 'p', text: "Treat the six pillars (operational excellence, security, reliability, performance efficiency, cost optimization, sustainability) as a review checklist, not a certificate. Pick the two or three that matter most for the service, turn each into concrete checks, and end with ranked risks that have owners and dates. A single-AZ database with never-restored backups is a reliability risk before it is a cost question: fix with Multi-AZ and a restore drill." },
        { type: 'code', lang: 'yaml', caption: 'A risk register in the form a review should produce. Illustrative values.', source: r`service: orders-api
review_date: 2026-12-01
risks:
  - pillar: reliability
    finding: single-AZ database, nightly backup never restored
    severity: high
    action: enable Multi-AZ; run a restore drill and record RTO and RPO
    owner: data-platform
    due: 2026-12-15
  - pillar: security
    finding: task role allows s3:* on Resource "*"
    severity: high
    action: scope to arn:aws:s3:::acme-invoices/tenant-data/*
    owner: orders-team
    due: 2026-12-08
  - pillar: cost
    finding: 20 TB/month to S3 through NAT
    severity: medium
    action: add S3 gateway endpoint
    owner: platform
    due: 2026-12-10` },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: four incidents, evidence first',
      blocks: [
        { type: 'callout', tone: 'example', title: 'Incident 1: deploy fails with AccessDenied after a Terraform change', text: "Symptom: a service gets AccessDenied after a role change. First three commands: read the error text for the policy type it names; look up the denied event in CloudTrail for errorCode and the real principal ARN; run the policy simulator with the real action and resource ARN. The outputs show whether it was explicit or implicit and which layer. Root cause (typical): a resource ARN missing the /* object suffix, or an SCP or boundary ceiling. Fix: the narrowest allow. Prevention: policy tests in CI like cases.py, and Access Analyzer to trim." },
        { type: 'callout', tone: 'example', title: 'Incident 2: Lambda consumer exhausts database connections', text: "Symptom: connection errors on the database and throttles on unrelated functions. First commands: CloudWatch ConcurrentExecutions and Throttles for the function; database connection count; the event source mapping settings. Concurrency equals rate times duration, one connection per environment. Root cause: no reserved concurrency and no pooler. Fix: reserve concurrency, cap the mapping, add RDS Proxy. Prevention: alarms on throttles and connections (see conc.py)." },
        { type: 'callout', tone: 'example', title: 'Incident 3: the AWS bill is up 40 percent with flat traffic', text: "Symptom: cost jump. First commands: Cost Explorer grouped by service, then by usage type; check for NatGateway-Bytes and DataTransfer-Regional-Bytes; list endpoints in the VPC. Root cause: S3 or ECR traffic through NAT, or cross-AZ chatter. Fix: gateway and interface endpoints, same-AZ routing. Prevention: Budgets, Cost Anomaly Detection, tagging (see cost.py)." },
        { type: 'callout', tone: 'example', title: 'Incident 4: sporadic 502s behind an ALB, targets healthy', text: "Symptom: occasional 502 at low traffic. First commands: compare HTTPCode_ELB_5XX_Count with HTTPCode_Target_5XX_Count; in access logs filter elb_status_code 502 with target_status_code -; check the app keep-alive setting. Root cause: app keep-alive shorter than the 60 second ALB idle timeout. Fix: 65 second keepAliveTimeout. Prevention: a test like Lab 5." },
        { type: 'callout', tone: 'note', title: 'What this guide does not cover', text: "It does not cover EKS pod identity and IRSA in depth, RDS and DynamoDB internals, KMS key policies, Kinesis sharding, or Direct Connect. Labs use an emulator that ignores Condition blocks; use the real IAM policy simulator and Access Analyzer for decisions on a real account. Next: the AWS documentation pages in the sources list." },
      ],
    },

    {
      id: 'reference-artefacts',
      title: 'Reference artefacts: policy tests, workflows, queries and shutdown handling',
      blocks: [
        { type: 'p', text: "These are the pieces you will actually write after the labs. The first is the most valuable: policy decisions as unit tests, so a role change that breaks or over-grants access fails in CI before it reaches an account. Everything here that needs a real account is reference only and was not run; the test file runs against iameval.py." },
        { type: 'code', lang: 'python', caption: 'test_policies.py. Run with pytest after pip install pytest. Each test pins one decision, including the two ceilings and the TLS deny. Same model and same limits as iameval.py: it checks your reasoning, not the real engine.', source: r`from iameval import Request, decide

ADMIN = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}]}
ONLY_EC2_S3 = {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": ["ec2:*", "s3:*"], "Resource": "*"}]}
TLS_DENY = {"Version": "2012-10-17", "Statement": [{
    "Effect": "Deny", "Action": "s3:*", "Resource": "*",
    "Condition": {"Bool": {"aws:SecureTransport": "false"}}}]}
OBJ = "arn:aws:s3:::acme-data/reports/q3.csv"


def test_scp_ceiling_beats_admin():
    r = Request("dynamodb:CreateTable", "*", identity=[ADMIN], scps=[[ADMIN], [ONLY_EC2_S3]])
    assert decide(r).startswith("DENY")


def test_scp_allows_listed_service():
    r = Request("s3:GetObject", OBJ, identity=[ADMIN], scps=[[ADMIN], [ONLY_EC2_S3]])
    assert decide(r) == "ALLOW"


def test_tls_deny_blocks_plain_http_even_for_admin():
    r = Request("s3:GetObject", OBJ, identity=[ADMIN], resource_policy=TLS_DENY,
                ctx={"aws:SecureTransport": "false"})
    assert "explicit deny" in decide(r)


def test_tls_deny_lets_https_through():
    r = Request("s3:GetObject", OBJ, identity=[ADMIN], resource_policy=TLS_DENY,
                ctx={"aws:SecureTransport": "true"})
    assert decide(r) == "ALLOW"


def test_boundary_is_an_intersection():
    r = Request("ec2:RunInstances", "*", identity=[ADMIN], boundary=ONLY_EC2_S3)
    assert decide(r) == "ALLOW"
    r = Request("iam:CreateUser", "*", identity=[ADMIN], boundary=ONLY_EC2_S3)
    assert "boundary" in decide(r)` },
        { type: 'code', lang: 'text', caption: 'Real output of python -m pytest -q test_policies.py (pytest installed into the lab virtual environment).', source: r`.....                                                                    [100%]
5 passed in 0.02s` },
        { type: 'code', lang: 'yaml', caption: 'GitHub Actions job that assumes the pinned role from the trust section. id-token: write lets the job request the OIDC token; it grants no repository write access. Reference only.', source: r`name: deploy
on:
  push:
    branches: [main]
permissions:
  id-token: write
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::111122223333:role/deploy-api
          aws-region: eu-west-1
      - run: aws sts get-caller-identity` },
        { type: 'code', lang: 'hcl', caption: 'The region-guard SCP from the accounts section as Terraform, so it is reviewed and tested like code. Reference only; attach to a test OU first.', source: r`resource "aws_organizations_policy" "region_guard" {
  name = "deny-outside-approved-regions"
  type = "SERVICE_CONTROL_POLICY"
  content = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Deny"
      NotAction = ["iam:*", "organizations:*", "route53:*", "cloudfront:*", "support:*"]
      Resource  = "*"
      Condition = { StringNotEquals = { "aws:RequestedRegion" = ["eu-west-1", "eu-central-1"] } }
    }]
  })
}

resource "aws_organizations_policy_attachment" "workloads" {
  policy_id = aws_organizations_policy.region_guard.id
  target_id = var.workloads_ou_id
}` },
        { type: 'code', lang: 'json', caption: 'A least-privilege task role policy: two object actions on one prefix, plus list on the bucket restricted to that prefix. Both ARN shapes appear, as Lab 1 taught.', source: r`{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::acme-invoices/tenant-data/*" },
    { "Effect": "Allow", "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::acme-invoices",
      "Condition": { "StringLike": { "s3:prefix": ["tenant-data/*"] } } }
  ]
}` },
        { type: 'code', lang: 'sql', caption: 'Athena query over CloudTrail logs: who is being denied, by what, how often. Needs a CloudTrail table; reference only.', source: r`SELECT useridentity.arn AS principal,
       eventsource,
       eventname,
       errorcode,
       count(*) AS denials
FROM cloudtrail_logs
WHERE errorcode IN ('AccessDenied', 'UnauthorizedOperation')
  AND eventtime > to_iso8601(current_timestamp - interval '1' day)
GROUP BY 1, 2, 3, 4
ORDER BY denials DESC
LIMIT 25;` },
        { type: 'code', lang: 'yaml', caption: 'docker-compose.yml for LocalStack, the Docker alternative to moto_server for Labs 2 and 3. Not run for this guide; change the lab endpoint to http://localhost:4566.', source: r`services:
  localstack:
    image: localstack/localstack
    ports:
      - "4566:4566"
    environment:
      - SERVICES=s3,sqs,sts,iam` },
        { type: 'code', lang: 'typescript', caption: 'Graceful shutdown for a container behind an ALB: on SIGTERM stop accepting work, let in-flight requests finish, and exit before ECS sends SIGKILL. Pair it with the keep-alive settings from Lab 5. Reference only.', source: r`import http from 'node:http'

const server = http.createServer((_req, res) => res.end('ok'))
server.keepAliveTimeout = 65_000 // above the ALB 60 s idle timeout
server.headersTimeout = 66_000

process.on('SIGTERM', () => {
  server.close(() => process.exit(0)) // stops new connections, waits for in-flight requests
  setTimeout(() => process.exit(1), 25_000).unref() // hard stop inside the stop timeout
})

server.listen(8080)` },
        { type: 'code', lang: 'bash', caption: 'Cost and ALB log triage commands for a real account (reference only). The first groups one month by usage type; the second prints ALB-generated 502s from downloaded access logs.', source: r`aws ce get-cost-and-usage --time-period Start=2026-11-01,End=2026-12-01 \
  --granularity MONTHLY --metrics UnblendedCost \
  --group-by Type=DIMENSION,Key=USAGE_TYPE \
  --query 'ResultsByTime[0].Groups[?to_number(Metrics.UnblendedCost.Amount) > ${'`'}100${'`'}]'

zcat alb-logs/*.gz | awk '$9 == 502 && $10 == "-" {print $1, $2, $13, $14}' | head` },
      ],
    },
  ],
  sources: [
    { title: 'IAM User Guide: Policy evaluation logic', url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html', note: 'Opened Dec 2026. Source for identity plus resource policy union, boundary intersection, and SCP/RCP intersection.' },
    { title: 'IAM User Guide: How AWS enforcement code logic evaluates requests', url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_policy-eval-denyallow.html', note: 'Opened Dec 2026. The ordered steps (explicit deny, RCP, SCP, resource-based, identity-based, boundary, session) and the role-session exception for resource policies.' },
    { title: 'AWS Organizations: SCP evaluation', url: 'https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_evaluation.html', note: 'Opened Dec 2026. FullAWSAccess, allow needed at every level, deny at any level wins.' },
    { title: 'Amazon S3: Download and upload objects with presigned URLs', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html', note: 'Opened Dec 2026. Expiry limits, temporary-credential lifetime cap, bearer-token warning, signatureAge condition, auditing.' },
    { title: 'Amazon S3: Abort incomplete multipart uploads with a lifecycle rule', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html', note: 'Opened Dec 2026. AbortIncompleteMultipartUpload and DaysAfterInitiation.' },
    { title: 'Amazon SQS: Visibility timeout', url: 'https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html', note: 'Opened Dec 2026. 30 second default, ChangeMessageVisibility, 12 hour ceiling, at-least-once delivery.' },
    { title: 'AWS Lambda: Quotas', url: 'https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html', note: 'Opened Dec 2026. 1,000 default concurrency, 30 minute timeout, 10,240 MB memory, 6 MB synchronous payload. New accounts start lower.' },
    { title: 'AWS Lambda: Reserved concurrency', url: 'https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html', note: 'Opened Dec 2026. Reserved versus provisioned concurrency, 100-unit unreserved floor, concurrency = rate x duration.' },
    { title: 'Amazon ECS: Task IAM role', url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html', note: 'Opened Dec 2026. Task role versus execution role, ecs-tasks.amazonaws.com trust, confused-deputy conditions, containers are not a security boundary on EC2.' },
    { title: 'GitHub Docs: Configuring OpenID Connect in AWS', url: 'https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws', note: 'Opened Dec 2026. aud and sub claims, StringEquals versus StringLike, id-token: write.' },
    { title: 'Amazon VPC: Subnet CIDR blocks', url: 'https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html', note: 'Opened Dec 2026. Five reserved addresses per IPv4 subnet, /28 to /16 subnet sizes.' },
    { title: 'AWS PrivateLink: Gateway endpoints for Amazon S3', url: 'https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html', note: 'Opened Dec 2026. No charge, route-table based, same-Region only, not reachable from on-premises or through a transit gateway.' },
    { title: 'Amazon VPC pricing', url: 'https://aws.amazon.com/vpc/pricing/', note: 'Opened Dec 2026. NAT gateway $0.045 per hour and $0.045 per GB in US East (Ohio); $0.01 per GB each direction for cross-AZ peering traffic. The page did not list N. Virginia rates.' },
    { title: 'AWS Lambda pricing', url: 'https://aws.amazon.com/lambda/pricing/', note: 'Opened Dec 2026. x86 duration $0.0000166667 per GB-second and $0.20 per million requests.' },
    { title: 'AWS Fargate pricing', url: 'https://aws.amazon.com/fargate/pricing/', note: 'Opened Dec 2026. Per-second billing with a one minute minimum; hourly rates were derived from the page examples (about $0.0405 per vCPU-hour, $0.0044 per GB-hour).' },
    { title: 'AWS Billing: Pricing for NAT gateways', url: 'https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-pricing.html', note: 'Opened Dec 2026. Hourly plus per-GB billing and the advice to use same-AZ gateways and endpoints.' },
  ],
}
