import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'aws-depth',
  number: 14,
  title: 'AWS beyond the basics',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '☁️',
  blurb: 'IAM, accounts, compute trade-offs, cost.',
  chains: [
    // ───────────────────────── 1. IAM evaluation ─────────────────────────
    {
      id: 'aws-iam-eval',
      title: 'IAM policy evaluation and debugging AccessDenied',
      level: 'warmup',
      setup:
        'You are interviewing for a platform role. The interviewer wants to know whether you can reason about IAM from first principles instead of pasting policies until the error goes away.',
      steps: [
        {
          id: 'aws-iam-eval-1',
          kind: 'open',
          interviewer:
            'A request hits AWS with an identity policy that allows s3:GetObject, a bucket policy with no mention of the caller, and an SCP on the account. Walk me through how AWS decides allow or deny.',
          modelAnswer:
            "AWS evaluates every request the same way. First it gathers all the policies that apply: SCPs, resource policies, permission boundaries, session policies and identity policies. Then the rule is simple. An **explicit deny** in any of them wins immediately. If there is no deny, the request still needs an allow, and everything that acts as a guardrail has to permit it too: the SCP, the permission boundary and any session policy must each allow the action. If nothing matches at all, the result is an **implicit deny**.\n\nThe identity-versus-resource distinction matters for who supplies the allow. Within one account, an allow in either the identity policy or the resource policy is enough. Across accounts you need both sides: the caller's identity policy and the resource policy in the other account.\n\nSo in your scenario the request succeeds only if the identity policy allows GetObject, the SCP does not block it, and no policy has a deny. The bucket policy being silent is fine within the same account. I'd verify with the policy simulator rather than reasoning by eye.",
          keyPoints: [
            'Explicit deny always wins',
            'Without a deny, an allow is required; no match is an implicit deny',
            'SCPs, permission boundaries and session policies only limit, they never grant',
            'Same account: identity OR resource allow; cross-account: both',
            'Uses the policy simulator to verify',
          ],
          code: {
            lang: 'bash',
            caption: 'Ask AWS what a role may do, including the effect of boundaries.',
            source:
              'aws iam simulate-principal-policy \\\n  --policy-source-arn arn:aws:iam::111122223333:role/app-role \\\n  --action-names s3:GetObject \\\n  --resource-arns arn:aws:s3:::acme-data/reports/q3.csv',
          },
        },
        {
          id: 'aws-iam-eval-2',
          kind: 'mcq',
          bridge: 'Good, you have the shape of it. Now a case people get wrong in production.',
          interviewer:
            'An engineer has AdministratorAccess attached to their role, but the account sits in an OU whose SCP only allows ec2:* and s3:*. They try to create a DynamoDB table. What happens?',
          options: [
            {
              text: 'It succeeds, because AdministratorAccess allows everything.',
              why: 'The identity policy grants, but an SCP defines the maximum the account can ever use. An action not allowed by the SCP is denied regardless of the identity policy.',
            },
            {
              text: 'It fails, because the SCP does not allow dynamodb:* and SCPs set the ceiling of permissions.',
              why: 'Correct. SCPs never grant anything, but a principal in a member account needs the action allowed at every SCP level above it as well as in its own policies.',
            },
            {
              text: 'It succeeds, because SCPs only apply to IAM users, not roles.',
              why: 'SCPs apply to all principals in member accounts, users, roles and the root user alike. The management account is the exception, not roles.',
            },
            {
              text: 'It fails, but only because the SCP contains an explicit deny.',
              why: 'An allow-list SCP has no explicit deny. The failure is an implicit deny: nothing at the SCP level allows dynamodb:CreateTable.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-iam-eval-3',
          kind: 'oneword',
          bridge: 'Right. A quick vocabulary check before we get to debugging.',
          interviewer: 'What is the result when a request matches no policy statement at all?',
          accepted: ['implicit deny', 'implicit-deny', 'deny', 'default deny', 'an implicit deny'],
          explanation:
            'AWS denies by default. Without an explicit allow, the answer is an implicit deny. This is different from an explicit deny, which cannot be overridden by any allow.',
        },
        {
          id: 'aws-iam-eval-4',
          kind: 'open',
          bridge: 'Good. Now the real world: it is 2am and a deploy fails with AccessDenied.',
          interviewer:
            'A service starts failing with AccessDenied after a Terraform change. How do you find which policy blocked it, and how do you fix it without just granting star?',
          modelAnswer:
            "I start from evidence. The error gives me the principal, action and resource. Some services return an encoded authorization failure message, and I can decode it with `aws sts decode-authorization-message`, which tells me the context and whether it was an explicit or implicit deny. Then CloudTrail: I search for the failed event by event name or username and read `errorCode` and the principal ARN, so I confirm the role actually in use and not the one I assumed. For S3 object calls I need data events enabled for that to work.\n\nNext I use the **policy simulator** with the real action and resource ARN, and I check each layer: identity policy, resource policy, permission boundary, SCP, session policy and VPC endpoint policy. Explicit denies with conditions like `aws:SourceVpce` or `aws:RequestedRegion` are the usual culprits.\n\nFor the fix I add the narrowest allow: specific action, specific resource, plus a condition where it makes sense. Afterwards I use **IAM Access Analyzer** policy generation from CloudTrail activity to tighten the role to what it really uses.",
          keyPoints: [
            'Decodes the authorization failure message and reads CloudTrail errorCode and principal',
            'Checks every layer: identity, resource, boundary, SCP, session, VPC endpoint policy',
            'Uses the policy simulator with real ARNs',
            'Fixes with a narrow allow, not a wildcard',
            'Uses Access Analyzer to generate or tighten policies',
          ],
          code: {
            lang: 'bash',
            caption: 'Decode the opaque message that accompanies some AccessDenied errors.',
            source:
              'aws sts decode-authorization-message \\\n  --encoded-message "$ENCODED" \\\n  --query DecodedMessage --output text | jq .',
          },
        },
      ],
      takeaway:
        'Explicit deny wins, otherwise you need an allow that every guardrail also permits, and no match is an implicit deny. Debug with CloudTrail and the simulator, then tighten with Access Analyzer.',
    },

    // ───────────────────────── 2. Trust policies ─────────────────────────
    {
      id: 'aws-trust-assume',
      title: 'AssumeRole, trust policies and permission boundaries',
      level: 'core',
      setup:
        'The interviewer is reviewing how you give CI pipelines and third parties access to AWS without long-lived keys.',
      steps: [
        {
          id: 'aws-trust-assume-1',
          kind: 'open',
          interviewer:
            'Explain the difference between a role trust policy and the permission policies attached to the same role. Who can assume a role, and what do they get?',
          modelAnswer:
            "A role has two separate questions. The **trust policy** is a resource policy on the role that answers who may assume it: it names a principal, such as an account, a service, or a federated OIDC or SAML provider, and an action like `sts:AssumeRole` or `sts:AssumeRoleWithWebIdentity`, optionally with conditions. The **permission policies** answer what the session can do once assumed. Both must line up, and a caller also needs permission on their own side when the role is in a different account.\n\nWhat the caller gets is temporary credentials from STS, scoped to the role's permissions, optionally narrowed by a session policy. They expire, typically within an hour by default, so there is nothing to rotate or leak for long.\n\nThe trust policy is where mistakes become security incidents. A principal of `account root` with no conditions trusts every identity in that account that has sts:AssumeRole permission. For third parties I add `sts:ExternalId` to prevent the confused deputy problem, and for GitHub OIDC I pin both audience and subject. I'd also review trust policies with Access Analyzer's external access findings.",
          keyPoints: [
            'Trust policy decides who can assume; permission policies decide what they can do',
            'Assuming returns short-lived STS credentials',
            'Cross-account needs permission on both sides',
            'Conditions in trust policies: ExternalId, OIDC sub and aud',
            'Access Analyzer finds roles trusted by external principals',
          ],
        },
        {
          id: 'aws-trust-assume-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a trust policy someone wrote for our GitHub Actions deploy role.',
          interviewer:
            'This role is meant to be assumed only by the main branch of the acme/api repo. Click the line that makes it far too permissive.',
          code: {
            lang: 'text',
            source:
              '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Effect": "Allow",\n    "Principal": {"Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com"},\n    "Action": "sts:AssumeRoleWithWebIdentity",\n    "Condition": {"StringLike": {"token.actions.githubusercontent.com:sub": "repo:acme/*"}}\n  }]\n}',
          },
          bugLines: [7],
          explanation:
            'The StringLike with repo:acme/* lets any repository, branch or pull request in the acme organisation assume the role, and the audience is never checked. Pin the subject to the exact repo and ref and require aud to be sts.amazonaws.com.',
          fixedSource:
            '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Effect": "Allow",\n    "Principal": {"Federated": "arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com"},\n    "Action": "sts:AssumeRoleWithWebIdentity",\n    "Condition": {"StringEquals": {"token.actions.githubusercontent.com:aud": "sts.amazonaws.com", "token.actions.githubusercontent.com:sub": "repo:acme/api:ref:refs/heads/main"}}\n  }]\n}',
        },
        {
          id: 'aws-trust-assume-3',
          kind: 'mcq',
          bridge: 'Exactly. Now delegation: a team lead wants developers to create their own roles.',
          interviewer:
            'You attach a permission boundary that allows only s3:* and dynamodb:* to a developer who has an identity policy with iam:* and ec2:*. What can they effectively do?',
          options: [
            {
              text: 'Everything in iam:* and ec2:*, because the identity policy grants it.',
              why: 'A boundary caps what identity policies can grant. Actions outside the boundary are not effective even if the identity policy allows them.',
            },
            {
              text: 'Everything in s3:* and dynamodb:*, since the boundary grants those.',
              why: 'A boundary never grants anything by itself. The identity policy must also allow the action.',
            },
            {
              text: 'Nothing, because the identity policy and the boundary share no actions.',
              why: 'Correct. Effective permissions are the intersection of the identity policy and the boundary. Here the intersection is empty.',
            },
            {
              text: 'Only iam:* actions, because IAM is exempt from boundaries.',
              why: 'IAM actions are not exempt. Boundaries are commonly used precisely to limit what roles a developer may create.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'aws-trust-assume-4',
          kind: 'code-fill',
          bridge: 'Right. Last piece: a vendor needs to assume a role in our account.',
          interviewer: 'Complete the trust policy statement so the vendor must present the unique external ID we gave them.',
          lang: 'text',
          template:
            '{\n  "Effect": "Allow",\n  "Principal": {"AWS": "arn:aws:iam::999999999999:root"},\n  "Action": "sts:AssumeRole",\n  "Condition": {"___": {"sts:___": "a1b2c3-unique-per-customer"}}\n}',
          blanks: [['StringEquals'], ['ExternalId']],
          explanation:
            'The sts:ExternalId condition key prevents the confused deputy problem: a vendor serving many customers cannot be tricked into assuming your role on behalf of someone else, because they must supply the ID unique to you.',
        },
      ],
      takeaway:
        'Trust policies say who, permission policies say what. Pin OIDC subject and audience, use ExternalId for third parties, and remember boundaries only cap permissions.',
    },

    // ───────────────────────── 3. Accounts ─────────────────────────
    {
      id: 'aws-accounts',
      title: 'Multi-account strategy, SCPs and Identity Center',
      level: 'core',
      setup:
        'A growing startup runs everything in one AWS account. The interviewer wants to know how you would restructure it.',
      steps: [
        {
          id: 'aws-accounts-1',
          kind: 'open',
          interviewer:
            'Our production, staging and a few team sandboxes all live in a single AWS account. Why would you split them into multiple accounts, and how would you structure it?',
          modelAnswer:
            "An AWS account is the strongest isolation boundary I get. IAM inside one account is a policy layer, and a single over-broad policy or leaked key can cross from staging into production. Across accounts, nothing is shared unless I explicitly grant it. Accounts also give separate service quotas, clean cost attribution, and a limited blast radius if one is compromised.\n\nI'd use **AWS Organizations** with OUs. A typical layout is a management account that runs nothing, a security OU with a log-archive account and a security-tooling account, an infrastructure or shared-services OU, a workloads OU split into prod and non-prod, and a sandbox OU. Guardrails come from SCPs attached at the OU level, for example denying use of unapproved regions or disabling CloudTrail.\n\nI'd bootstrap it with **Control Tower** or a landing-zone Terraform setup rather than hand-building, and centralise CloudTrail and Config logs into the log-archive account. The trade-off is overhead: more accounts mean more pipelines, networking and cross-account roles, so I automate account vending.",
          keyPoints: [
            'Account is the real isolation and blast-radius boundary',
            'Organizations with OUs: security, shared services, prod, non-prod, sandbox',
            'Management account runs no workloads',
            'SCP guardrails at OU level and centralized logging account',
            'Automated account vending to offset the overhead',
          ],
        },
        {
          id: 'aws-accounts-2',
          kind: 'mcq',
          bridge: 'You mentioned SCPs. Let me check you know their limits.',
          interviewer: 'Which statement about service control policies is true?',
          options: [
            {
              text: 'An SCP can grant a role permissions it does not otherwise have.',
              why: 'SCPs only limit. An allow in an SCP does not give any principal a permission; identity or resource policies still have to grant it.',
            },
            {
              text: 'SCPs restrict the root user of member accounts but do not restrict the management account.',
              why: 'Correct. SCPs affect all principals in member accounts including root, but never the management account, which is why you keep workloads out of it.',
            },
            {
              text: 'SCPs apply only to IAM users and not to roles.',
              why: 'SCPs apply to every IAM principal in the member account, roles included.',
            },
            {
              text: 'An SCP on an OU is overridden by a more permissive identity policy.',
              why: 'An identity policy cannot exceed an SCP. The effective permission is the intersection.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-accounts-3',
          kind: 'code-fill',
          bridge: 'Good. Now write one: security wants to block activity outside our approved regions.',
          interviewer: 'Fill in the blanks for a deny-outside-region SCP.',
          lang: 'text',
          template:
            '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Sid": "DenyOutsideApprovedRegions",\n    "Effect": "___",\n    "NotAction": ["iam:*", "organizations:*", "route53:*", "cloudfront:*", "support:*"],\n    "Resource": "*",\n    "Condition": {"StringNotEquals": {"___": ["eu-west-1", "eu-central-1"]}}\n  }]\n}',
          blanks: [['Deny'], ['aws:RequestedRegion']],
          explanation:
            'The statement denies everything outside the approved regions via the aws:RequestedRegion condition key. NotAction exempts global services that are not served from a regional endpoint, otherwise the SCP would break IAM, Route 53 and CloudFront.',
        },
        {
          id: 'aws-accounts-4',
          kind: 'open',
          bridge: 'Nice. Last part: people. How do engineers actually log in to all these accounts?',
          interviewer:
            'We have twenty accounts and thirty engineers. Would you create IAM users in each account? What do you do instead and how does offboarding work?',
          modelAnswer:
            "No IAM users. They mean long-lived keys, passwords per account, and offboarding that requires touching twenty accounts. I'd use **IAM Identity Center** (the successor to AWS SSO) connected to the company identity provider such as Okta or Entra ID over SAML and SCIM.\n\nIn Identity Center I define permission sets, for example ReadOnly, Developer and Admin, and assign them to groups per account. Behind the scenes it creates roles in each account, and engineers get short-lived credentials through the browser portal or `aws sso login`. Nothing long-lived sits on laptops.\n\nOffboarding becomes one action: disable the user in the identity provider, SCIM deprovisions them, and their sessions expire within the session duration, which I keep short for admin sets. I'd require MFA at the IdP, and use approval or just-in-time elevation for production admin access.\n\nFor machines I don't use Identity Center at all. CI uses OIDC federation to a role, and workloads use instance, task or pod roles. And I keep a break-glass role with hardware MFA, monitored by CloudTrail alerts, in case the IdP is down.",
          keyPoints: [
            'No IAM users; Identity Center federated to the IdP',
            'Permission sets assigned to groups per account',
            'Short-lived credentials via aws sso login',
            'Offboarding via IdP and SCIM deprovisioning',
            'Break-glass access and OIDC or roles for machines',
          ],
          code: {
            lang: 'bash',
            caption: 'Engineer workflow with Identity Center.',
            source:
              'aws configure sso --profile acme-prod-dev\naws sso login --profile acme-prod-dev\naws sts get-caller-identity --profile acme-prod-dev',
          },
        },
      ],
      takeaway:
        'Accounts are the real security boundary; Organizations, SCP guardrails and Identity Center let you run many of them without long-lived credentials or manual access chores.',
    },

    // ───────────────────────── 4. Compute ─────────────────────────
    {
      id: 'aws-compute-choice',
      title: 'Choosing between EC2, ECS, EKS and Lambda',
      level: 'core',
      setup:
        'The interviewer is hiring someone who can defend compute choices by cost, control and operational burden rather than by fashion.',
      steps: [
        {
          id: 'aws-compute-choice-1',
          kind: 'open',
          interviewer:
            'A team of six is launching a stateless HTTP API plus a few background workers. They ask whether to use EC2, ECS on Fargate, EKS or Lambda. How do you advise them?',
          modelAnswer:
            "I'd ask about traffic shape, team skills and portability needs, then recommend. For a team of six with a stateless API and workers, my default is **ECS on Fargate** behind an ALB. There are no nodes to patch, scaling is per task, and the model is simple enough that nobody becomes a full-time platform engineer.\n\n**Lambda** wins when traffic is spiky or low, since you pay per invocation and scale to zero. The costs are cold starts, a 15 minute timeout, concurrency limits that you share with the rest of the account, and awkward local debugging. At steady high volume it usually gets more expensive than containers.\n\n**EKS** only makes sense if they need the Kubernetes ecosystem, portability, or lots of teams sharing a cluster. It adds control plane cost, upgrades, add-ons and networking complexity. **EC2** directly gives the most control and lowest unit price with Savings Plans, but you own patching and capacity.\n\nSo: Fargate by default, Lambda for event-driven glue and spiky workloads, EKS if the organisation already runs Kubernetes, EC2 for GPUs or special hardware. I'd revisit when Fargate cost per vCPU starts to matter.",
          keyPoints: [
            'Asks about traffic shape, team size and portability first',
            'Fargate as the low-ops default for containers',
            'Lambda: scale to zero versus cold starts, limits and cost at steady load',
            'EKS justified by ecosystem or many teams, with extra operational cost',
            'EC2 for control, GPUs and cheapest steady-state with commitments',
          ],
          code: {
            lang: 'hcl',
            caption: 'Fargate service: the small amount of Terraform that replaces node management.',
            source:
              'resource "aws_ecs_service" "api" {\n  name            = "api"\n  cluster         = aws_ecs_cluster.main.id\n  task_definition = aws_ecs_task_definition.api.arn\n  desired_count   = 3\n  launch_type     = "FARGATE"\n\n  network_configuration {\n    subnets         = var.private_subnet_ids\n    security_groups = [aws_security_group.api.id]\n  }\n\n  load_balancer {\n    target_group_arn = aws_lb_target_group.api.arn\n    container_name   = "api"\n    container_port   = 8080\n  }\n}',
          },
        },
        {
          id: 'aws-compute-choice-2',
          kind: 'mcq',
          bridge: 'Reasonable. Now push on Fargate versus EC2 capacity for ECS.',
          interviewer:
            'A batch workload needs GPUs and also runs a monitoring daemon on every host. Which ECS launch option fits?',
          options: [
            {
              text: 'Fargate, because it supports every instance type.',
              why: 'Fargate abstracts hosts and offers fixed CPU and memory combinations. You cannot pick GPU instance types or run host-level daemons.',
            },
            {
              text: 'ECS on EC2 with a GPU instance type and the daemon as a daemon-scheduled service.',
              why: 'Correct. Running on EC2 container instances gives access to GPU hardware and host-level agents, at the price of managing the nodes.',
            },
            {
              text: 'Lambda, because it is cheaper for long batch jobs.',
              why: 'Lambda has a 15 minute limit and no GPUs, so it does not fit long GPU batch work.',
            },
            {
              text: 'App Runner, because it exposes the underlying host.',
              why: 'App Runner is a fully managed service for web apps and hides the infrastructure; there are no hosts to access.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-compute-choice-3',
          kind: 'oneword',
          bridge: 'Good. Back to Lambda. Cold starts hurt the latency of the checkout endpoint.',
          interviewer:
            'Which Lambda feature keeps a set number of execution environments initialised ahead of time to avoid cold starts?',
          accepted: ['provisioned concurrency', 'provisioned', 'provisioned-concurrency'],
          explanation:
            'Provisioned concurrency pre-warms execution environments so invocations skip initialisation. You pay for the provisioned capacity whether or not it is used, so apply it to latency-critical functions only. SnapStart is a different mechanism for supported runtimes.',
        },
        {
          id: 'aws-compute-choice-4',
          kind: 'open',
          bridge: 'Right. Here is the Lambda failure I see most often in incidents.',
          interviewer:
            'A Lambda consumes an SQS queue and writes to a Postgres RDS instance. During a traffic spike the database runs out of connections and the whole account starts throttling other functions. What happened and how do you fix it?',
          modelAnswer:
            "Lambda scales out by running many concurrent execution environments, and each opens its own database connection. A spike in queue depth lets the SQS poller scale up the function, so hundreds of connections hit a database that has a fixed connection limit. Separately, all functions in a region share the account concurrency quota, so one runaway function can starve unrelated ones and cause throttling elsewhere.\n\nFixes in layers. First, set **reserved concurrency** on the function: it caps its maximum and guarantees it a slice of the account quota. For SQS I can also limit the event source mapping's maximum concurrency. Second, put **RDS Proxy** in front of the database so it pools connections and Lambda environments multiplex onto fewer real ones. Third, reuse the connection outside the handler, and keep timeouts below the SQS visibility timeout so messages are not reprocessed mid-run.\n\nI'd alarm on `ConcurrentExecutions`, `Throttles`, and database connections, and add a DLQ so poison messages do not retry forever.",
          keyPoints: [
            'Each concurrent environment opens its own DB connection',
            'Account-wide concurrency quota is shared and can starve other functions',
            'Reserved concurrency and event source max concurrency cap the blast',
            'RDS Proxy pools connections',
            'Visibility timeout above function timeout, DLQ, alarms on throttles',
          ],
          code: {
            lang: 'hcl',
            caption: 'Cap the function so a spike cannot exhaust the database or the account quota.',
            source:
              'resource "aws_lambda_function" "worker" {\n  function_name                  = "orders-worker"\n  role                           = aws_iam_role.worker.arn\n  runtime                        = "nodejs22.x"\n  handler                        = "index.handler"\n  filename                       = "worker.zip"\n  timeout                        = 30\n  reserved_concurrent_executions = 50\n}',
          },
        },
      ],
      takeaway:
        'Default to Fargate, use Lambda for spiky or event-driven work while watching concurrency and connections, and pick EKS or EC2 only when you can name the capability you need.',
    },

    // ───────────────────────── 5. S3 and storage ─────────────────────────
    {
      id: 'aws-s3-storage',
      title: 'S3 security, lifecycle, presigned URLs and block storage',
      level: 'core',
      setup:
        'You are being interviewed for a product company that stores user uploads and data exports in S3.',
      steps: [
        {
          id: 'aws-s3-storage-1',
          kind: 'open',
          interviewer:
            'Design how users upload large files to S3 and later download them, while keeping the bucket private and the storage bill under control.',
          modelAnswer:
            "I keep the bucket fully private: **Block Public Access** on at the account and bucket level, encryption with SSE-S3 or KMS, and a bucket policy that denies non-TLS requests. Uploads and downloads use **presigned URLs**: my API authenticates the user, then signs a short-lived `PUT` or `GET` URL for one key, so bytes go straight to S3 and never through my servers. A presigned URL acts with the permissions of whoever signed it, and with role credentials it dies when those credentials expire, so I use a role with a minimal policy and short expiry. For big files I use multipart upload, and I add an abort-incomplete-multipart lifecycle rule, since orphaned parts silently cost money.\n\nFor cost, I use lifecycle rules: transition cold data to Standard-IA or Glacier tiers, or use Intelligent-Tiering when access is unpredictable, and expire temporary exports. Retrieval fees and minimum storage durations matter, so I check access patterns first. S3 is strongly consistent for reads after writes, so I don't need workarounds for that. I'd also enable versioning on important buckets.",
          keyPoints: [
            'Block Public Access, encryption and TLS-only bucket policy',
            'Presigned URLs for direct upload and download with short expiry',
            'Multipart upload plus a lifecycle rule to abort incomplete uploads',
            'Lifecycle transitions or Intelligent-Tiering, aware of retrieval fees and minimum durations',
            'S3 offers strong read-after-write consistency',
          ],
        },
        {
          id: 'aws-s3-storage-2',
          kind: 'code-bug',
          bridge: 'Good. Someone on the team wrote this policy to enforce HTTPS.',
          interviewer: 'It was intended to force encrypted transport. Click the line that makes it dangerous.',
          code: {
            lang: 'text',
            source:
              '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Sid": "RequireTLS",\n    "Effect": "Allow",\n    "Principal": "*",\n    "Action": "s3:*",\n    "Resource": ["arn:aws:s3:::acme-data", "arn:aws:s3:::acme-data/*"],\n    "Condition": {"Bool": {"aws:SecureTransport": "false"}}\n  }]\n}',
          },
          bugLines: [5],
          explanation:
            'The effect is Allow, so the policy grants every principal full access to the bucket over plain HTTP. A TLS-enforcement statement must be a Deny, which then overrides any allow when the request is not using TLS.',
          fixedSource:
            '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Sid": "RequireTLS",\n    "Effect": "Deny",\n    "Principal": "*",\n    "Action": "s3:*",\n    "Resource": ["arn:aws:s3:::acme-data", "arn:aws:s3:::acme-data/*"],\n    "Condition": {"Bool": {"aws:SecureTransport": "false"}}\n  }]\n}',
        },
        {
          id: 'aws-s3-storage-3',
          kind: 'mcq',
          bridge: 'Yes, deny is the pattern. Now a different storage question.',
          interviewer:
            'Twenty Fargate tasks across three AZs must read and write the same shared directory of files. Which storage fits?',
          options: [
            {
              text: 'EBS volumes, one attached to each task.',
              why: 'An EBS volume is block storage tied to one AZ and, in general, attached to one instance or task, so tasks would not share the data.',
            },
            {
              text: 'EFS, mounted by all tasks.',
              why: 'Correct. EFS is a managed NFS file system that many tasks across AZs can mount concurrently. The trade-offs are higher latency and higher per-GB cost than EBS.',
            },
            {
              text: 'Instance store on the host.',
              why: 'Instance store is ephemeral host-local storage, is not shared between hosts, and does not apply to Fargate.',
            },
            {
              text: 'S3 mounted as a local disk with full POSIX semantics.',
              why: 'S3 is object storage. Mounting tools exist but do not give full POSIX semantics or low-latency random writes.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-s3-storage-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, show me you can mint that upload URL.',
          interviewer: 'Fill in the boto3 call that creates a 15 minute presigned upload URL.',
          lang: 'python',
          template:
            'import boto3\n\ns3 = boto3.client("s3")\nurl = s3.generate_presigned_url(\n    ClientMethod="___",\n    Params={"Bucket": "acme-uploads", "Key": "u/42/avatar.png", "ContentType": "image/png"},\n    ExpiresIn=900,\n)',
          blanks: [['put_object', 'PutObject']],
          explanation:
            'put_object signs a PUT so the client can upload directly to that single key. ExpiresIn is in seconds, so 900 is 15 minutes. The signature binds to the signed headers, so the client must send the same ContentType.',
        },
      ],
      takeaway:
        'Keep buckets private, enforce TLS with a Deny, move bytes via short-lived presigned URLs, and let lifecycle rules, including aborting incomplete multipart uploads, control cost.',
    },

    // ───────────────────────── 6. Databases and caching ─────────────────────────
    {
      id: 'aws-data-services',
      title: 'RDS, Aurora, DynamoDB and caching',
      level: 'core',
      setup:
        'The interviewer is probing how you reason about availability and scale for managed data services.',
      steps: [
        {
          id: 'aws-data-services-1',
          kind: 'open',
          interviewer:
            'A teammate says we do not need read replicas because we have Multi-AZ on our RDS instance. Explain the difference and what each is for.',
          modelAnswer:
            "They solve different problems. **Multi-AZ** is for availability and durability. RDS keeps a standby in another AZ with synchronous replication, and on failure of the primary, or during maintenance, it promotes the standby and flips the DNS endpoint. With the classic Multi-AZ instance deployment, the standby does not serve reads, so it adds no capacity.\n\n**Read replicas** are for scaling reads or offloading reporting. They replicate asynchronously, so they can lag and a read right after a write may be stale. They can be promoted manually, which is a recovery option, but promotion is not automatic failover and may lose recent writes.\n\nSo I would run both if I need both: Multi-AZ for resilience, replicas when read load or analytics justify it. Aurora blends the model: storage is replicated across three AZs, replicas share the same storage so lag is typically small, and a replica can be promoted on failover, usually faster than classic Multi-AZ.\n\nOn failover the app sees dropped connections and must reconnect through the cluster endpoint, so I test failover in staging and make sure DNS caching and connection pools recover, then alarm on `ReplicaLag`.",
          keyPoints: [
            'Multi-AZ is availability via synchronous standby; classic standby serves no reads',
            'Read replicas are asynchronous and scale reads, with lag',
            'Replica promotion is not the same as automatic failover',
            'Aurora shares storage across AZs so replicas lag little and fail over faster',
            'Tests failover and connection retry behaviour; monitors replica lag',
          ],
        },
        {
          id: 'aws-data-services-2',
          kind: 'mcq',
          bridge: 'Good. Let me ask what the application actually experiences during a failover.',
          interviewer: 'The primary RDS instance fails and Multi-AZ promotes the standby. What does your application observe?',
          options: [
            {
              text: 'Nothing; connections are transparently migrated to the standby.',
              why: 'Existing TCP connections to the old primary break. Failover is not transparent to open connections.',
            },
            {
              text: 'A short outage and dropped connections; the endpoint DNS name points to the new primary, so the app must reconnect.',
              why: 'Correct. The DB endpoint is a DNS name that is repointed to the standby, typically within a minute or two, so apps need retry logic and shouldn’t cache DNS too long.',
            },
            {
              text: 'The application must be reconfigured with the standby IP address.',
              why: 'The standby has no separate endpoint to configure. You keep using the same DNS endpoint, which is why hard-coding IPs breaks failover.',
            },
            {
              text: 'Only write queries fail, while reads continue on the standby.',
              why: 'In classic Multi-AZ the standby does not accept reads, so both reads and writes fail until the promotion completes.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-data-services-3',
          kind: 'oneword',
          bridge: 'Good. Switching to DynamoDB. Throttling shows up while overall capacity is far from used.',
          interviewer:
            'What name is given to a single partition key value or partition that receives a disproportionate share of traffic and gets throttled?',
          accepted: ['hot partition', 'hot key', 'hot shard', 'hot-partition', 'hotkey', 'hot partitions'],
          explanation:
            'A hot partition happens when a poor key choice, such as a date or a single tenant ID, concentrates traffic on one partition. Fix it with higher cardinality keys, write sharding with suffixes, or by restructuring access patterns. Adaptive capacity helps but is not a design strategy.',
        },
        {
          id: 'aws-data-services-4',
          kind: 'open',
          bridge: 'Right. Now a read-heavy case on a relational database.',
          interviewer:
            'The product catalog endpoint hammers Aurora with the same reads. You are adding ElastiCache. How do you use it, and what can go wrong?',
          modelAnswer:
            "I'd use the **cache-aside** pattern: the app checks Redis first, on a miss reads from Aurora, writes the result to Redis with a **TTL**, and on updates it deletes or refreshes the key. It's simple and the cache is optional, so if Redis is down the system is slower but still correct.\n\nWhat goes wrong: stale data, since the cache and database can disagree until the TTL expires or the invalidation runs. A **cache stampede**, where a hot key expires and thousands of requests hit the database at once, which I mitigate with jittered TTLs, request coalescing, or a lock for recomputation. Cold cache after a restart. And treating the cache as a source of truth.\n\nOperationally I'd run it Multi-AZ with a replica and automatic failover, in private subnets with encryption in transit, and size memory for the working set with an eviction policy that fits. I'd measure hit ratio, evictions, latency and database load before and after. If hit ratio is low, the cache is just extra latency.",
          keyPoints: [
            'Cache-aside with TTL and invalidation on write',
            'Cache is an optimisation, not the source of truth',
            'Stampede mitigation: jitter, coalescing, locking',
            'Multi-AZ replica, private subnets, encryption',
            'Measures hit ratio, evictions and database load',
          ],
          code: {
            lang: 'python',
            caption: 'Cache-aside with jittered TTL.',
            source:
              'import json, random\n\ndef get_product(product_id, redis, db):\n    key = f"product:{product_id}"\n    cached = redis.get(key)\n    if cached:\n        return json.loads(cached)\n    row = db.fetch_product(product_id)\n    ttl = 300 + random.randint(0, 60)\n    redis.set(key, json.dumps(row), ex=ttl)\n    return row',
          },
        },
      ],
      takeaway:
        'Multi-AZ buys availability, replicas buy read capacity, and failover still breaks connections. Cache-aside plus TTL jitter protects the database, as long as the cache is never the source of truth.',
    },

    // ───────────────────────── 7. Messaging ─────────────────────────
    {
      id: 'aws-messaging',
      title: 'SQS, SNS, EventBridge and Kinesis',
      level: 'core',
      setup:
        'An order service needs to notify several downstream systems. The interviewer asks you to pick the right messaging primitive.',
      steps: [
        {
          id: 'aws-messaging-1',
          kind: 'open',
          interviewer:
            'When an order is placed, billing, shipping and analytics all need to react, and a clickstream of millions of events per hour also needs processing. Which AWS messaging services do you use, and why?',
          modelAnswer:
            "I'd use different tools for different shapes. For the order event fan-out I'd publish to **SNS** or an **EventBridge** bus and give billing and shipping each their own **SQS** queue subscribed to it. The queues give each consumer independent retries, buffering and a dead-letter queue, so a slow shipping service doesn't hurt billing. EventBridge is my pick when I want content-based routing rules, events from AWS services and SaaS, schema discovery or archive and replay. SNS is simpler and lower overhead for plain fan-out.\n\nFor the clickstream I'd use **Kinesis Data Streams** or MSK. Kinesis is an ordered, replayable log partitioned by shard, retained for a configurable window, with multiple consumers reading the same data. SQS deletes messages after processing, so it can't replay or serve several independent readers of one stream.\n\nKey properties to state: standard SQS is at-least-once and unordered, so consumers must be idempotent. FIFO queues give ordering per message group at lower throughput. I'd alarm on queue age and DLQ depth, not just queue length.",
          keyPoints: [
            'SNS or EventBridge fan-out into per-consumer SQS queues',
            'Queues decouple consumers with retries and DLQs',
            'EventBridge for rule-based routing and AWS or SaaS events',
            'Kinesis for ordered, replayable streams with multiple readers',
            'At-least-once delivery means idempotent consumers',
          ],
        },
        {
          id: 'aws-messaging-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a worker somebody wrote for the billing queue.',
          interviewer: 'A deploy kills the worker mid-run and some invoices are never generated. Click the line responsible.',
          code: {
            lang: 'python',
            source:
              'import boto3\n\nsqs = boto3.client("sqs")\n\ndef poll(queue_url):\n    resp = sqs.receive_message(QueueUrl=queue_url, MaxNumberOfMessages=10, WaitTimeSeconds=20)\n    for m in resp.get("Messages", []):\n        sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=m["ReceiptHandle"])\n        handle(m["Body"])',
          },
          bugLines: [8],
          explanation:
            'The message is deleted before it is handled, so a crash between delete and handle loses it forever. Delete only after successful processing; if the worker dies, the visibility timeout expires and SQS redelivers the message. That makes handling at-least-once, so handle must be idempotent.',
          fixedSource:
            'import boto3\n\nsqs = boto3.client("sqs")\n\ndef poll(queue_url):\n    resp = sqs.receive_message(QueueUrl=queue_url, MaxNumberOfMessages=10, WaitTimeSeconds=20)\n    for m in resp.get("Messages", []):\n        handle(m["Body"])\n        sqs.delete_message(QueueUrl=queue_url, ReceiptHandle=m["ReceiptHandle"])',
        },
        {
          id: 'aws-messaging-3',
          kind: 'mcq',
          bridge: 'Right. Now the opposite problem: messages that are processed twice.',
          interviewer:
            'Handling a message takes up to 90 seconds, but the queue visibility timeout is 30 seconds. What do you see?',
          options: [
            {
              text: 'Nothing special; SQS extends visibility automatically.',
              why: 'SQS does not extend visibility on its own. The consumer must call ChangeMessageVisibility or the timeout must be configured long enough.',
            },
            {
              text: 'Messages are delivered again to other consumers while the first is still working, causing duplicates.',
              why: 'Correct. Once the timeout expires the message becomes visible again and another poll can receive it. Set the timeout above the worst-case processing time and make handlers idempotent.',
            },
            {
              text: 'Messages are dropped after 30 seconds.',
              why: 'Messages are not dropped by visibility timeout. They become visible again until deleted or the retention period ends.',
            },
            {
              text: 'The message goes straight to the dead-letter queue.',
              why: 'A DLQ is only used once ReceiveCount exceeds maxReceiveCount. A single timeout expiry just makes the message visible again.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-messaging-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, wire up the safety net for poison messages.',
          interviewer: 'Fill in the Terraform for a redrive policy that sends repeatedly failing messages to a dead-letter queue.',
          lang: 'hcl',
          template:
            'resource "aws_sqs_queue" "billing" {\n  name                       = "billing"\n  visibility_timeout_seconds = 120\n  redrive_policy = ___({\n    deadLetterTargetArn = aws_sqs_queue.billing_dlq.___\n    maxReceiveCount     = 5\n  })\n}',
          blanks: [['jsonencode'], ['arn']],
          explanation:
            'The redrive policy is a JSON string, so jsonencode produces it from an HCL object. deadLetterTargetArn must reference the DLQ ARN. After maxReceiveCount failed receives, SQS moves the message to the DLQ so you can inspect it instead of retrying forever.',
        },
      ],
      takeaway:
        'Fan out through SNS or EventBridge into per-consumer SQS queues, use Kinesis for replayable streams, delete only after success, and always configure visibility timeout and a DLQ.',
    },

    // ───────────────────────── 8. Networking ─────────────────────────
    {
      id: 'aws-network-services',
      title: 'VPC connectivity, endpoints, load balancers and edge',
      level: 'deep',
      setup:
        'The interviewer wants to see how you connect many VPCs and services privately, and how traffic reaches users.',
      steps: [
        {
          id: 'aws-network-services-1',
          kind: 'open',
          interviewer:
            'We have fifteen VPCs across accounts, and a team wants to call a private service owned by another team. Compare VPC peering, Transit Gateway and PrivateLink, and tell me when you would use each.',
          modelAnswer:
            "They differ in what they expose. **VPC peering** connects two VPCs with no hourly fee, but it is non-transitive and needs non-overlapping CIDRs, so fifteen VPCs means a mesh that is hard to manage. **Transit Gateway** is a regional hub: each VPC attaches once, and route tables control who can reach whom. It's right for many VPCs plus on-prem VPN or Direct Connect, at the cost of per-attachment hourly charges and per-GB processing.\n\nBoth give network-level reachability, which is more than the other team usually needs. **PrivateLink** exposes a single service, fronted by an NLB, as an endpoint in the consumer's VPC. It works even with overlapping CIDRs, only that service is reachable, and traffic stays on the AWS network. That's my answer here: the other team publishes an endpoint service, and the consumer creates an interface endpoint. It's the least-privilege network option.\n\nCaveats are cost per endpoint per AZ plus data processing, and for Transit Gateway, inspection and routing design. I'd use TGW for the shared backbone and PrivateLink for service-to-service exposure.",
          keyPoints: [
            'Peering is non-transitive and does not scale to a mesh',
            'Transit Gateway is a regional hub with route-table control, charged per attachment and per GB',
            'PrivateLink exposes one service via NLB, tolerates overlapping CIDRs',
            'PrivateLink is the least-privilege option for service sharing',
            'Mentions cost and operational trade-offs',
          ],
        },
        {
          id: 'aws-network-services-2',
          kind: 'mcq',
          bridge: 'Good. Now the front door.',
          interviewer:
            'You need to expose a gRPC service on a static IP per AZ, with very high throughput and TLS passed through to the backend. Which load balancer?',
          options: [
            {
              text: 'ALB, because it supports HTTP/2.',
              why: 'ALB terminates at layer 7, has no static IPs per AZ without extra fronting, and does not offer plain TLS passthrough to targets.',
            },
            {
              text: 'NLB, because it works at layer 4, provides a static or Elastic IP per AZ and can pass TLS through.',
              why: 'Correct. NLB is the choice for static IPs, extreme throughput, non-HTTP protocols and TLS passthrough. You lose layer 7 routing and WAF attachment.',
            },
            {
              text: 'Classic Load Balancer, because it supports both.',
              why: 'The Classic Load Balancer is legacy and not a recommended choice for new designs.',
            },
            {
              text: 'Route 53 alone with round-robin A records.',
              why: 'DNS round robin has no health-aware connection handling and gives no load balancing behaviour for established connections.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-network-services-3',
          kind: 'oneword',
          bridge: 'Yes. Now the cost angle. A pipeline pulls terabytes from S3 and the NAT bill is huge.',
          interviewer:
            'Which type of VPC endpoint, available for S3 and DynamoDB and with no hourly or per-GB charge, adds a route-table entry so traffic bypasses the NAT gateway?',
          accepted: ['gateway endpoint', 'gateway', 'gateway vpc endpoint', 'gateway endpoints'],
          explanation:
            'Gateway endpoints for S3 and DynamoDB are free and work through route table prefix lists. Other services use interface endpoints, which are powered by PrivateLink and do carry hourly and data charges, though often less than NAT.',
        },
        {
          id: 'aws-network-services-4',
          kind: 'open',
          bridge: 'Good catch. Last: users in Europe and Asia complain about latency and we need to survive a regional outage.',
          interviewer:
            'How would you use Route 53 and CloudFront to improve latency and failover for a web app deployed in two regions?',
          modelAnswer:
            "For static and cacheable content I put **CloudFront** in front. Edge locations serve cached responses near users, and the origin is private: S3 through Origin Access Control, or an ALB restricted so only CloudFront can reach it. It also terminates TLS at the edge and can attach AWS WAF. For dynamic traffic CloudFront still helps by keeping persistent connections to the origin over the AWS backbone.\n\nFor multi-region, **Route 53** decides which region's endpoint a user gets. I'd use **latency-based routing** for performance, with **health checks** on each region so an unhealthy endpoint is removed from answers. For active-passive I'd use a failover record set. I use alias records pointing at the load balancers, which are free and can evaluate target health.\n\nCaveats: DNS TTLs and resolver caching mean failover takes time, so I keep TTLs modest. The hard part is state: the database and sessions must be replicated, for example Aurora Global Database or DynamoDB global tables, or failing over traffic just moves the problem. I'd test the failover with a game day and measure how long it takes in practice.",
          keyPoints: [
            'CloudFront caches at the edge and keeps origins private with OAC',
            'Route 53 latency routing with health checks across regions',
            'Alias records, modest TTLs, and realistic expectations of DNS failover time',
            'Data replication is the hard part of multi-region',
            'Validates with a failover test',
          ],
          code: {
            lang: 'hcl',
            caption: 'Gateway endpoint so S3 traffic skips the NAT gateway.',
            source:
              'resource "aws_vpc_endpoint" "s3" {\n  vpc_id            = aws_vpc.main.id\n  service_name      = "com.amazonaws.eu-west-1.s3"\n  vpc_endpoint_type = "Gateway"\n  route_table_ids   = aws_route_table.private[*].id\n}',
          },
        },
      ],
      takeaway:
        'Use PrivateLink to share a single service, Transit Gateway as a shared backbone, NLB for layer 4 needs, gateway endpoints to dodge NAT charges, and remember multi-region failover is mostly about data.',
    },

    // ───────────────────────── 9. Operations ─────────────────────────
    {
      id: 'aws-ops-secrets',
      title: 'Operations tooling and secrets',
      level: 'core',
      setup:
        'The interviewer is checking whether you can observe, audit and operate an AWS estate.',
      steps: [
        {
          id: 'aws-ops-secrets-1',
          kind: 'open',
          interviewer:
            'Describe how CloudWatch, CloudTrail, Config and Systems Manager each contribute to operating an AWS environment. What question does each one answer?',
          modelAnswer:
            "I think of them by the question they answer. **CloudWatch** asks how the system is behaving right now: metrics, logs, alarms and dashboards. I'd set alarms on symptoms like latency and error rate, not only CPU, and use log metric filters and Logs Insights for investigation.\n\n**CloudTrail** asks who did what: it records API calls, with management events on by default and data events, such as S3 object access, opt-in. I want an organisation trail, multi-region, log file validation on, delivered to a locked-down bucket in a log-archive account. It's the audit record and the first stop for AccessDenied and incident forensics.\n\n**Config** asks what a resource looked like and whether it complies: it records configuration history and evaluates rules like encrypted volumes or no public buckets, with optional remediation.\n\n**Systems Manager** is how I operate instances: Session Manager replaces SSH and bastions, Patch Manager handles patching, Run Command runs fleet commands, and Parameter Store holds config. I'd route alarms and Config findings to EventBridge so they hit a pager or auto-remediate.",
          keyPoints: [
            'CloudWatch: metrics, logs and alarms on symptoms',
            'CloudTrail: who did what, org trail, data events opt-in, log validation',
            'Config: resource history and compliance rules',
            'Systems Manager: Session Manager, Patch Manager, Run Command',
            'Routes findings into alerting or remediation',
          ],
        },
        {
          id: 'aws-ops-secrets-2',
          kind: 'mcq',
          bridge: 'Good. You mentioned Parameter Store. Where do secrets belong?',
          interviewer:
            'You need to store a database password that must rotate every 30 days automatically, and a handful of plain feature-flag settings. Which choice is the best fit?',
          options: [
            {
              text: 'Parameter Store for both, since it is free for standard parameters.',
              why: 'Parameter Store has no built-in rotation. You would have to build the rotation yourself, whereas Secrets Manager provides it.',
            },
            {
              text: 'Secrets Manager for the password with managed rotation, Parameter Store for the flags.',
              why: 'Correct. Secrets Manager charges per secret but offers native rotation (for example for RDS). Parameter Store is cheaper and suits plain configuration.',
            },
            {
              text: 'Secrets Manager for both, because plain config also needs encryption.',
              why: 'Works but wastes money. Parameter Store supports SecureString where encryption is needed and costs less for simple config.',
            },
            {
              text: 'Environment variables baked into the container image.',
              why: 'Anything in the image or Terraform state leaks widely and cannot rotate without a redeploy.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-ops-secrets-3',
          kind: 'code-bug',
          bridge: 'Right. Here is the ECS container definition from a recent pull request.',
          interviewer: 'It deploys and works. Click the line a security reviewer should block.',
          code: {
            lang: 'text',
            source:
              '{\n  "name": "api",\n  "image": "123456789012.dkr.ecr.eu-west-1.amazonaws.com/api:1.4.2",\n  "environment": [{"name": "DB_PASSWORD", "value": "hunter2-prod"}],\n  "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/ecs/api", "awslogs-region": "eu-west-1", "awslogs-stream-prefix": "api"}}\n}',
          },
          bugLines: [4],
          explanation:
            'The password is a plain-text environment value, visible in the task definition, the console, version control and API responses. Use the secrets field with valueFrom pointing at a Secrets Manager or Parameter Store ARN. The task execution role then needs permission to read it.',
          fixedSource:
            '{\n  "name": "api",\n  "image": "123456789012.dkr.ecr.eu-west-1.amazonaws.com/api:1.4.2",\n  "secrets": [{"name": "DB_PASSWORD", "valueFrom": "arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/api/db-AbCdEf"}],\n  "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/ecs/api", "awslogs-region": "eu-west-1", "awslogs-stream-prefix": "api"}}\n}',
        },
        {
          id: 'aws-ops-secrets-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, the audit trail itself.',
          interviewer: 'Fill in the flags so the trail covers every region and every account in the organisation.',
          lang: 'bash',
          template:
            'aws cloudtrail create-trail --name org-trail --s3-bucket-name acme-trail-logs \\\n  --___ --___ --enable-log-file-validation\naws cloudtrail start-logging --name org-trail',
          blanks: [['is-multi-region-trail'], ['is-organization-trail']],
          explanation:
            'A multi-region trail captures API activity in every region, which matters because attackers favour regions you do not watch. An organisation trail, created from the management or a delegated administrator account, logs every member account. Log file validation lets you prove the logs were not altered.',
        },
      ],
      takeaway:
        'CloudWatch shows behaviour, CloudTrail shows actions, Config shows state and compliance, Systems Manager operates hosts, and secrets that rotate belong in Secrets Manager, never in plain environment values.',
    },

    // ───────────────────────── 10. FinOps ─────────────────────────
    {
      id: 'aws-finops',
      title: 'Cost surprises and FinOps',
      level: 'warmup',
      setup:
        'Finance has noticed the AWS bill grew 40% in a quarter with no matching traffic growth. The interviewer asks you to investigate.',
      steps: [
        {
          id: 'aws-finops-1',
          kind: 'open',
          interviewer:
            'Why do NAT Gateways and cross-AZ data transfer so often surprise teams on the bill, and what do you do about them?',
          modelAnswer:
            "Both charge by volume in ways that are invisible in the architecture diagram. A **NAT Gateway** bills hourly per gateway and again per GB processed, so every byte from private subnets to S3, ECR, package mirrors or the internet pays a processing fee. A chatty workload pulling container images and talking to AWS APIs through NAT can cost more than the compute behind it.\n\n**Cross-AZ traffic** is billed at roughly a cent per GB in each direction. Load balancers spreading evenly across AZs, a service in AZ-a calling a database primary in AZ-b, Kafka or Redis replication, and a single shared NAT in the wrong AZ all quietly generate it.\n\nMy approach: find it first with Cost Explorer grouped by usage type, looking for `NatGateway-Bytes` and `DataTransfer-Regional-Bytes`. Then fix: add **gateway endpoints** for S3 and DynamoDB, interface endpoints for heavy services like ECR, one NAT per AZ with AZ-affine routing, topology-aware routing in Kubernetes where it fits, and cache or compress traffic. The trade-off is that keeping traffic in-AZ can reduce resilience, so I accept cross-AZ cost where the failure-isolation matters.",
          keyPoints: [
            'NAT Gateway has hourly plus per-GB processing charges',
            'Cross-AZ transfer is charged in both directions',
            'Finds it with Cost Explorer by usage type',
            'Gateway and interface endpoints, per-AZ NAT, topology-aware routing',
            'Weighs savings against availability',
          ],
          code: {
            lang: 'bash',
            caption: 'Break the bill down by usage type to find the offenders.',
            source:
              'aws ce get-cost-and-usage \\\n  --time-period Start=2026-11-01,End=2026-12-01 \\\n  --granularity MONTHLY \\\n  --metrics UnblendedCost \\\n  --group-by Type=DIMENSION,Key=USAGE_TYPE \\\n  --query \'ResultsByTime[0].Groups[?to_number(Metrics.UnblendedCost.Amount) > `100`]\'',
          },
        },
        {
          id: 'aws-finops-2',
          kind: 'mcq',
          bridge: 'Good. Now compute commitments.',
          interviewer:
            'Your steady baseline runs on Fargate and EC2 and may change instance families over the next year, while a batch fleet is fault-tolerant. What is the best mix?',
          options: [
            {
              text: 'Standard Reserved Instances for everything.',
              why: 'Standard RIs lock you to an instance family and region and do not cover Fargate, so they fit poorly when the mix may change.',
            },
            {
              text: 'A Compute Savings Plan for the baseline and Spot for the fault-tolerant batch fleet.',
              why: 'Correct. Compute Savings Plans apply flexibly across EC2 families, Fargate and Lambda, and Spot offers deep discounts for interruptible work, with a short interruption notice you must handle.',
            },
            {
              text: 'Spot for the baseline services and on-demand for the batch jobs.',
              why: 'This is inverted. Spot instances can be reclaimed, so they suit interruptible batch, not the steady baseline.',
            },
            {
              text: 'On-demand only, to avoid commitment risk.',
              why: 'Safe but expensive. A steady baseline is exactly what commitments are for.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-finops-3',
          kind: 'oneword',
          bridge: 'Right. Finance now wants a per-team cost breakdown.',
          interviewer:
            'Tags do not appear in Cost Explorer or the cost report until you do what to them in the Billing console? Name the kind of tag.',
          accepted: ['cost allocation tag', 'cost allocation tags', 'cost-allocation tag', 'activated cost allocation tag', 'allocation tag'],
          explanation:
            'Tags must be activated as cost allocation tags in the Billing console before they show up in cost reports, and they only apply going forward. Enforce tagging with SCP or tag policies and Config rules so the data is actually complete.',
        },
        {
          id: 'aws-finops-4',
          kind: 'open',
          bridge: 'Good. Pull it together as you would for leadership.',
          interviewer:
            'Write me the short version of a cost report: how do you find the top three line items, decide what to cut, and make sure surprises are caught early next time?',
          modelAnswer:
            "I start in Cost Explorer grouped by service, then drill into usage type and by tag or account. The top three usually are compute, data transfer or NAT, and storage or databases. For each I ask whether it is waste, wrong shape or wrong pricing model.\n\nWaste means idle or oversized resources: I'd use Compute Optimizer and utilisation metrics to rightsize, delete unattached EBS volumes and old snapshots, and schedule non-prod to shut down at night. Wrong shape means architectural, like NAT traffic that endpoints can remove or cross-AZ chatter. Wrong pricing means steady load on on-demand, so I'd cover the stable baseline with Savings Plans after rightsizing, since committing to waste locks it in, and use Spot where interruption is acceptable.\n\nFor each item I'd report current monthly cost, the proposed change, expected saving, and risk, ordered by saving per effort.\n\nTo catch surprises I'd set **AWS Budgets** with alerts at thresholds and forecast, turn on **Cost Anomaly Detection**, enforce cost allocation tags so every dollar has an owner, and review the bill monthly with the teams that generate it.",
          keyPoints: [
            'Drills down by service, usage type, tag and account',
            'Separates waste, wrong shape and wrong pricing model',
            'Rightsizes before committing to Savings Plans',
            'Reports saving, effort and risk per item',
            'Budgets, anomaly detection and enforced tagging for early warning',
          ],
        },
      ],
      takeaway:
        'Find cost with Cost Explorer by usage type, remove NAT and cross-AZ waste, rightsize before committing, and keep tags, budgets and anomaly alerts on so the next surprise is small.',
    },

    // ───────────────────────── 11. Task roles ─────────────────────────
    {
      id: 'aws-task-role',
      title: 'Least privilege for containers: task roles and pod roles',
      level: 'core',
      setup:
        'You are asked to run a service on ECS Fargate or EKS with no static credentials and least privilege.',
      steps: [
        {
          id: 'aws-task-role-1',
          kind: 'open',
          interviewer:
            'On ECS there is a task execution role and a task role. On EKS there is IRSA or Pod Identity. Explain how the application gets AWS credentials in each case and why this beats access keys.',
          modelAnswer:
            "On ECS the **task execution role** is used by the ECS agent, not by my code: it pulls the image from ECR, writes logs, and fetches secrets for injection. The **task role** is what my application assumes: ECS exposes temporary credentials to the container through a metadata endpoint, and the AWS SDK picks them up automatically through the default credential chain. So the app can call S3 or SQS with no keys in config.\n\nOn EKS, pods should not inherit the node's instance role, which would give every pod on the node the same permissions. With **IRSA**, the cluster's OIDC provider issues a projected service account token, and the role's trust policy trusts that provider restricted to a specific namespace and service account. **EKS Pod Identity** achieves the same with simpler setup and without per-cluster OIDC trust configuration.\n\nThe benefits over access keys are that credentials are short-lived and rotated automatically, scoped per workload, and nothing sits in an image or environment variable. I'd then scope the policy to exact actions and resources, and use Access Analyzer to verify nothing is unused.",
          keyPoints: [
            'Execution role is for the platform: pull image, logs, secrets',
            'Task role is what the application code uses via the SDK credential chain',
            'EKS pods use IRSA or Pod Identity instead of the node role',
            'Trust is scoped to a specific service account',
            'Short-lived, automatically rotated credentials; narrow the policy afterwards',
          ],
        },
        {
          id: 'aws-task-role-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the policy attached to a task role that only reads and writes one prefix.',
          interviewer: 'Click the line that breaks least privilege.',
          code: {
            lang: 'text',
            source:
              '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Effect": "Allow",\n    "Action": ["s3:GetObject", "s3:PutObject"],\n    "Resource": "*"\n  }]\n}',
          },
          bugLines: [6],
          explanation:
            'The wildcard resource lets the task read and overwrite objects in every bucket the account can reach. Scope the resource to the one bucket and prefix the service uses.',
          fixedSource:
            '{\n  "Version": "2012-10-17",\n  "Statement": [{\n    "Effect": "Allow",\n    "Action": ["s3:GetObject", "s3:PutObject"],\n    "Resource": "arn:aws:s3:::acme-invoices/tenant-data/*"\n  }]\n}',
        },
        {
          id: 'aws-task-role-3',
          kind: 'code-fill',
          bridge: 'Right. Now attach the right role to the right place.',
          interviewer: 'Fill in the Fargate task definition so the app gets its own role and the task uses the required network mode.',
          lang: 'hcl',
          template:
            'resource "aws_ecs_task_definition" "api" {\n  family                   = "api"\n  requires_compatibilities = ["FARGATE"]\n  network_mode             = "___"\n  cpu                      = 512\n  memory                   = 1024\n  execution_role_arn       = aws_iam_role.execution.arn\n  ___                      = aws_iam_role.app.arn\n  container_definitions    = file("api.json")\n}',
          blanks: [['awsvpc'], ['task_role_arn']],
          explanation:
            'Fargate requires the awsvpc network mode, giving each task its own network interface and security groups. task_role_arn is the role the application code assumes, separate from execution_role_arn which the ECS agent uses.',
        },
      ],
      takeaway:
        'Execution role is for the platform, task or pod role is for your code, and both should be narrow. Prefer workload identity over keys, and scope resources to exact ARNs.',
    },

    // ───────────────────────── 12. Well-Architected ─────────────────────────
    {
      id: 'aws-well-architected',
      title: 'Using the Well-Architected Framework',
      level: 'warmup',
      setup:
        'The last topic. The interviewer wants to know if you can use frameworks as practical checklists rather than buzzwords.',
      steps: [
        {
          id: 'aws-well-architected-1',
          kind: 'open',
          interviewer:
            'How would you use the Well-Architected Framework to review a new service before launch? Which pillars matter and what would you actually check?',
          modelAnswer:
            "I treat it as a structured review checklist, not a certification. The pillars are operational excellence, security, reliability, performance efficiency, cost optimization and sustainability. I would not weight them equally: I would ask which two or three matter most for this service, then go deep on them.\n\nFor a typical launch I'd check concrete things. **Security**: least-privilege roles, encryption in transit and at rest, no public data stores, CloudTrail and GuardDuty on. **Reliability**: Multi-AZ, health checks, timeouts and retries with backoff, tested backups and restore, quotas, and a defined RTO and RPO. **Operational excellence**: dashboards, alarms on user-facing symptoms, runbooks, infrastructure as code, and deployment rollback. **Performance**: right compute choice and load test results. **Cost**: tags, budgets, rightsizing and commitments.\n\nThe output is a short list of risks with owners and deadlines, ranked high to low, and a decision to accept some knowingly. The AWS Well-Architected Tool supports this, but the value is the conversation and the follow-through. I'd repeat the review after major changes.",
          keyPoints: [
            'Names the pillars and prioritises the ones relevant to the service',
            'Turns each pillar into concrete checks',
            'Covers security, reliability and operations specifics',
            'Outputs ranked risks with owners, and accepts some knowingly',
            'Repeats the review after significant changes',
          ],
        },
        {
          id: 'aws-well-architected-2',
          kind: 'mcq',
          bridge: 'Good. A concrete reliability scenario.',
          interviewer:
            'A review finds that a service depends on a single-AZ database with nightly backups that have never been restored. Which pillar issue is the most urgent?',
          options: [
            {
              text: 'Cost optimization, because Multi-AZ doubles the database cost.',
              why: 'Cost matters, but the immediate risk is data loss and extended outage, which is a reliability concern.',
            },
            {
              text: 'Reliability: there is a single point of failure and unproven recovery.',
              why: 'Correct. A single AZ means an AZ failure takes the service down, and untested backups mean you cannot trust your RTO or RPO. Fix with Multi-AZ and a restore drill.',
            },
            {
              text: 'Sustainability, because nightly backups use extra storage.',
              why: 'Backup storage is trivial next to the risk of unrecoverable data.',
            },
            {
              text: 'Performance efficiency, because single-AZ databases are slower.',
              why: 'Single-AZ is not inherently slower. The problem is availability and recoverability.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-well-architected-3',
          kind: 'oneword',
          bridge: 'Right. Quick one to close.',
          interviewer: 'Which pillar was added most recently, bringing the framework to six pillars?',
          accepted: ['sustainability'],
          explanation:
            'Sustainability was added as the sixth pillar, after operational excellence, security, reliability, performance efficiency and cost optimization. It focuses on minimising environmental impact, for example through rightsizing and efficient utilisation.',
        },
      ],
      takeaway:
        'Use the pillars as a prioritised checklist: pick the ones that matter, check concrete controls, record risks with owners, and repeat after major change.',
    },

    // ───────────────────────── 13. ALB 5xx triage ─────────────────────────
    {
      id: 'aws-alb-5xx',
      title: 'Intermittent 502 and 504 behind an ALB',
      level: 'core',
      setup:
        'Users report sporadic 502s and a few 504s. The targets look healthy and the interviewer wants your triage order.',
      steps: [
        {
          id: 'aws-alb-5xx-1',
          kind: 'open',
          interviewer:
            'Users see sporadic 502s, and a few 504s, through an ALB in front of ECS tasks. Health checks are green. How do you tell where the error comes from, and what are the usual causes?',
          modelAnswer:
            "First I split errors the load balancer generated from errors the target returned. In CloudWatch, `HTTPCode_ELB_5XX_Count` is the ALB's own, and `HTTPCode_Target_5XX_Count` is what the app sent. In the ALB access logs, a `target_status_code` of `-` with an `elb_status_code` of 502 means the target never produced a valid response.\n\nThe classic cause of sporadic 502s with healthy targets is a **keep-alive mismatch**. The ALB reuses connections to targets and its idle timeout defaults to 60 seconds. If the app closes idle connections sooner, Node's default `keepAliveTimeout` is 5 seconds for example, the ALB sometimes sends a request on a connection the app just closed, and gets a reset. The fix is setting the app's keep-alive timeout above the ALB idle timeout. Other 502 causes are the app crashing mid-request, or malformed responses.\n\nA **504** means the target didn't answer within the idle timeout, so I look at `TargetResponseTime` and slow endpoints, and fix the slow path before raising the timeout. A **503** means no healthy targets. If errors cluster at deploys, I check the target group's deregistration delay and that tasks drain before stopping, because ECS stops tasks after SIGTERM with a grace period.\n\nI'd alarm on ELB 5xx rate and `UnHealthyHostCount` separately, so the two kinds of failure page differently.",
          keyPoints: [
            'Split ELB-generated from target-generated 5xx with metrics and access logs',
            'Sporadic 502 with healthy targets: app keep-alive shorter than the ALB idle timeout',
            '504 means the target was too slow; 503 means no healthy targets',
            'Errors at deploy time point to draining and deregistration delay',
            'Alarm on the different failure types separately',
          ],
          code: {
            lang: 'bash',
            caption: 'Find ALB-generated 502s in the access logs (Athena or a local copy).',
            source:
              "zcat alb-logs/*.gz | awk '$9 == 502 && $10 == \"-\" {print $1, $2, $13, $14}' | head",
          },
        },
        {
          id: 'aws-alb-5xx-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the Node entrypoint behind that ALB, with the default idle timeout of 60 seconds.',
          interviewer: 'Which line produces occasional 502s at low traffic?',
          code: {
            lang: 'typescript',
            source:
              "const http = require('http')\nconst app = require('./app')\nconst server = http.createServer(app)\nserver.keepAliveTimeout = 5000\nserver.listen(8080)",
          },
          bugLines: [4],
          explanation:
            'The server closes idle connections after 5 seconds while the ALB keeps them open for up to 60, so the ALB occasionally writes a request onto a connection the app just closed and returns 502. Set the keep-alive timeout above the ALB idle timeout (and headersTimeout slightly higher than that), for example 65 seconds.',
          fixedSource:
            "const http = require('http')\nconst app = require('./app')\nconst server = http.createServer(app)\nserver.keepAliveTimeout = 65000\nserver.headersTimeout = 66000\nserver.listen(8080)",
        },
        {
          id: 'aws-alb-5xx-3',
          kind: 'mcq',
          bridge: 'Good. Now the deploy-time variant.',
          interviewer:
            'Each ECS deploy produces a short burst of 502s and 504s. Tasks are replaced one by one and the old ones stop immediately. Which change helps most?',
          options: [
            {
              text: 'Raise the ALB idle timeout to 4000 seconds.',
              why: 'A longer idle timeout does not stop requests landing on tasks that are shutting down, and it makes real hangs last longer.',
            },
            {
              text: 'Make the app handle SIGTERM by finishing in-flight requests, and let the target group deregistration delay and ECS stop timeout give it time to drain.',
              why: 'Correct. The target is deregistered, in-flight requests complete, and only then does the task stop. Pair it with minimumHealthyPercent so capacity stays up during the rollout.',
            },
            {
              text: 'Disable health checks during deploys.',
              why: 'Without health checks the ALB would route to tasks that are not ready, which makes the errors worse.',
            },
            {
              text: 'Switch the listener to HTTP/1.0.',
              why: 'The protocol version has nothing to do with draining tasks.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Separate ELB-generated from target-generated 5xx first. Sporadic 502s with healthy targets are usually a keep-alive timeout shorter than the ALB idle timeout, and deploy-time bursts are a draining problem.',
    },
  ],
}
