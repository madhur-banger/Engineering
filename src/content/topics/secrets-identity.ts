import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'secrets-identity',
  number: 16,
  title: 'Secrets & identity',
  tier: 'Tier 3 · Security',
  emoji: '🔑',
  blurb: 'OIDC federation, IRSA, rotation, least privilege.',
  chains: [
    // ───────────────────────── A. GitHub Actions OIDC ─────────────────────────
    {
      id: 'sec-gha-oidc',
      title: 'GitHub Actions to AWS without static keys',
      level: 'core',
      setup:
        "You're interviewing for a platform role. The team's deploy pipeline still uses an IAM user's access keys stored as GitHub secrets, and the interviewer wants to see how you would remove them.",
      steps: [
        {
          id: 'sec-gha-oidc-1',
          kind: 'open',
          interviewer:
            'Our GitHub Actions deploy job uses an IAM user access key that has not been rotated in two years. How would you get rid of it, and what actually happens on the wire when the job gets AWS access?',
          modelAnswer:
            "I would replace the key with OIDC federation. In AWS I create an IAM OIDC identity provider for `token.actions.githubusercontent.com` and a deploy role whose trust policy allows `sts:AssumeRoleWithWebIdentity` from that provider.\n\nAt runtime the job asks GitHub for a short-lived signed JWT, which needs `permissions: id-token: write`. The token carries claims such as `iss`, `aud`, and `sub`, where sub encodes the repo and ref or environment. The job sends that token to STS, STS verifies the signature against GitHub's published keys, evaluates the role's trust policy conditions against the claims, and returns temporary credentials, one hour by default, with the role's max session duration as the ceiling.\n\nThe win is that there is nothing to leak, rotate or forget: no secret exists at rest, and the credentials die on their own. The risk moves into the trust policy, because if it is loose, any repository on GitHub that can mint a token might assume my role. So I pin `aud` and `sub` tightly, and I would verify it in CloudTrail by checking `AssumeRoleWithWebIdentity` events and the subject that appears there.",
          keyPoints: [
            'OIDC provider plus role with AssumeRoleWithWebIdentity trust',
            'Job requests a short-lived JWT (id-token: write) and exchanges it at STS',
            'STS validates signature and trust-policy conditions on claims',
            'No long-lived secret exists to leak or rotate',
            'The security now lives in the aud and sub conditions',
          ],
          code: {
            lang: 'hcl',
            caption: 'Provider and role. The sub condition is what makes it safe.',
            source:
              'resource "aws_iam_openid_connect_provider" "github" {\n  url             = "https://token.actions.githubusercontent.com"\n  client_id_list  = ["sts.amazonaws.com"]\n}\n\nresource "aws_iam_role" "deploy" {\n  name = "gha-deploy"\n  assume_role_policy = jsonencode({\n    Version = "2012-10-17"\n    Statement = [{\n      Effect    = "Allow"\n      Action    = "sts:AssumeRoleWithWebIdentity"\n      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }\n      Condition = {\n        StringEquals = {\n          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"\n          "token.actions.githubusercontent.com:sub" = "repo:acme/payments:ref:refs/heads/main"\n        }\n      }\n    }]\n  })\n}',
          },
        },
        {
          id: 'sec-gha-oidc-2',
          kind: 'mcq',
          bridge: 'You mentioned the sub claim. Let me check you know what to put in the condition.',
          interviewer:
            'You want only the main branch of acme/payments to assume the production deploy role. Which trust policy condition is the right one?',
          options: [
            {
              text: 'StringLike on sub with the value repo:acme/*',
              why: 'This lets every repository in the org, including a forgotten experiment or a fork-based PR workflow, assume the role. It is far too broad for a production role.',
            },
            {
              text: 'StringEquals on aud with the value sts.amazonaws.com and nothing else',
              why: 'The audience only says the token was meant for AWS STS. Every GitHub repo requests the same audience, so on its own it authorizes the whole of GitHub.',
            },
            {
              text: 'StringEquals on sub with the value repo:acme/payments:ref:refs/heads/main, plus aud',
              why: 'This pins the exact repo and branch. Any other branch, repo or pull request yields a different sub and is rejected at STS.',
            },
            {
              text: 'A condition on the source IP range of GitHub-hosted runners',
              why: 'Runner IP ranges are shared by every GitHub customer and change often, so an IP condition would not identify your repo at all.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sec-gha-oidc-3',
          kind: 'code-bug',
          bridge: 'Right. A teammate sent this Terraform for a new repo and says it is locked down. Find the problem.',
          interviewer: 'This role is meant to be assumable only from the main branch of acme/payments. What is wrong with the trust policy?',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_iam_role" "deploy" {\n  name = "gha-deploy"\n  assume_role_policy = jsonencode({\n    Version = "2012-10-17"\n    Statement = [{\n      Effect    = "Allow"\n      Action    = "sts:AssumeRoleWithWebIdentity"\n      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }\n      Condition = {\n        StringEquals = { "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com" }\n        StringLike   = { "token.actions.githubusercontent.com:sub" = "repo:acme/*" }\n      }\n    }]\n  })\n}',
          },
          bugLines: [11],
          explanation:
            'The sub condition uses a wildcard on the whole org, so any repository under acme, on any branch or from a pull request, can assume the role. Pin the full subject with StringEquals, for example repo:acme/payments:ref:refs/heads/main, or use an environment-based subject if you gate deploys on a protected GitHub environment.',
          fixedSource:
            'resource "aws_iam_role" "deploy" {\n  name = "gha-deploy"\n  assume_role_policy = jsonencode({\n    Version = "2012-10-17"\n    Statement = [{\n      Effect    = "Allow"\n      Action    = "sts:AssumeRoleWithWebIdentity"\n      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }\n      Condition = {\n        StringEquals = {\n          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"\n          "token.actions.githubusercontent.com:sub" = "repo:acme/payments:ref:refs/heads/main"\n        }\n      }\n    }]\n  })\n}',
        },
        {
          id: 'sec-gha-oidc-4',
          kind: 'code-fill',
          bridge: 'Good catch. Now the workflow side, so the job can actually use that role.',
          interviewer: 'Complete the workflow so the job can request the OIDC token and assume the role.',
          lang: 'yaml',
          template:
            'permissions:\n  ___: write\n  contents: read\n\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: aws-actions/configure-aws-credentials@v4\n        with:\n          ___: arn:aws:iam::123456789012:role/gha-deploy\n          aws-region: eu-west-1',
          blanks: [['id-token'], ['role-to-assume']],
          explanation:
            'The id-token: write permission lets the job request a signed OIDC token from GitHub; without it the exchange fails. role-to-assume tells the credentials action which role to call AssumeRoleWithWebIdentity on. Keep contents: read so the job has no more repo access than needed.',
        },
      ],
      takeaway:
        'OIDC federation turns a stored secret into a short-lived, verifiable claim. The security moves into the trust policy, so pin aud and sub exactly.',
    },

    // ───────────────────────── B. IRSA and Pod Identity ─────────────────────────
    {
      id: 'sec-irsa-pod-identity',
      title: 'IRSA and EKS Pod Identity',
      level: 'core',
      setup:
        'A Kubernetes interview. The cluster runs on EKS and every pod currently shares the node role, so the interviewer asks how you would give each service its own AWS permissions.',
      steps: [
        {
          id: 'sec-irsa-pod-identity-1',
          kind: 'open',
          interviewer:
            'All our pods inherit the EC2 node role, so the orders service can read the billing bucket. How would you give each workload its own AWS identity on EKS?',
          modelAnswer:
            "The node role is the problem: anything on the node, or anything that can reach the instance metadata endpoint, gets every permission of every pod. I'd give each service account its own role.\n\nWith **IRSA**, the cluster has an OIDC issuer, I register it as an IAM OIDC provider, and create a role whose trust policy matches the `sub` claim `system:serviceaccount:orders:orders-api` and `aud` of `sts.amazonaws.com`. I annotate the service account with `eks.amazonaws.com/role-arn`. The pod gets a projected service-account token and the AWS SDK exchanges it through `AssumeRoleWithWebIdentity`.\n\nWith **EKS Pod Identity** I install the Pod Identity agent add-on, create a role trusting the `pods.eks.amazonaws.com` service principal, and create an association between cluster, namespace, service account and role. No OIDC provider per cluster and no annotation.\n\nFor a new cluster I'd lean towards Pod Identity because roles are reusable across clusters and there is less trust-policy plumbing. I'd keep IRSA where I need it outside EKS, such as self-managed clusters. I'd verify with CloudTrail that the orders pod shows up as its own session, and that the node role has been stripped down.",
          keyPoints: [
            'Node role sharing is the problem: blast radius is the whole node',
            'IRSA: OIDC provider, trust on service-account sub, annotation, projected token',
            'Pod Identity: agent add-on, pods.eks.amazonaws.com trust, association API',
            'Pod Identity roles are reusable across clusters without per-cluster provider',
            'Verify per-pod sessions in CloudTrail and shrink the node role',
          ],
          code: {
            lang: 'yaml',
            caption: 'IRSA: the annotation is the only Kubernetes-side wiring.',
            source:
              'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: orders-api\n  namespace: orders\n  annotations:\n    eks.amazonaws.com/role-arn: arn:aws:iam::123456789012:role/orders-api',
          },
        },
        {
          id: 'sec-irsa-pod-identity-2',
          kind: 'mcq',
          bridge: 'Fine. Now suppose the role is wired up but the pod still gets AccessDenied reading the bucket.',
          interviewer:
            'With IRSA, the pod calls S3 and the SDK reports it is running as the node role, not the annotated role. What is the most likely cause?',
          options: [
            {
              text: 'The pod was created before the annotation was added, so the token was never injected',
              why: 'The webhook that injects the token file and environment variables acts at pod creation. Existing pods keep their old spec, so restarting the pods after annotating the service account is the usual fix.',
            },
            {
              text: 'S3 does not support temporary credentials from web identity',
              why: 'S3 accepts any valid AWS credentials, including those from AssumeRoleWithWebIdentity.',
            },
            {
              text: 'The role must also be attached to the EC2 instance profile',
              why: 'That would defeat the point. IRSA credentials come from STS, not from the instance profile.',
            },
            {
              text: 'IRSA only works if the cluster uses the Calico CNI',
              why: 'IRSA is independent of the CNI. It relies on the OIDC issuer, a mutating webhook and an SDK that understands the web identity token file.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sec-irsa-pod-identity-3',
          kind: 'code-fill',
          bridge: 'Yes, restarts catch people out. Now the trust side of the same role.',
          interviewer: 'Fill in the claim names so only the orders-api service account in the orders namespace can assume this IRSA role.',
          lang: 'hcl',
          template:
            'Condition = {\n  StringEquals = {\n    "oidc.eks.eu-west-1.amazonaws.com/id/EXAMPLE:___" = "system:serviceaccount:orders:orders-api"\n    "oidc.eks.eu-west-1.amazonaws.com/id/EXAMPLE:___" = "sts.amazonaws.com"\n  }\n}',
          blanks: [['sub'], ['aud']],
          explanation:
            'The sub claim of the projected token is system:serviceaccount:<namespace>:<name>, which is what scopes the role to one service account. aud must be sts.amazonaws.com, the audience the injected token is issued for. Omitting the sub condition is the classic IRSA mistake, because any service account in the cluster could then assume the role.',
        },
        {
          id: 'sec-irsa-pod-identity-4',
          kind: 'open',
          bridge: 'Okay. Last one: your security lead asks which of the two you would standardise on.',
          interviewer: 'Compare IRSA and Pod Identity and tell me which one you would choose for a fleet of ten EKS clusters.',
          modelAnswer:
            "For ten clusters I'd choose **Pod Identity**, and I'd say why in terms of operational cost.\n\nWith IRSA every cluster has its own OIDC issuer URL, and every role's trust policy hard-codes that issuer plus the service account subject. Ten clusters means ten providers, and either role-per-cluster or trust policies that list every issuer. Rebuilding a cluster changes the issuer ID, which silently breaks trust until someone updates it.\n\nWith Pod Identity the trust policy names the `pods.eks.amazonaws.com` principal and the mapping lives in an association managed through the EKS API, so one role can be reused across clusters and the association can go into Terraform per cluster. It also supports session tags, so I can write ABAC-style policies using cluster, namespace and service account tags.\n\nThe trade-offs: it needs the agent DaemonSet running, it is EKS-specific, and the SDK must be recent enough to support the container credential endpoint. IRSA stays the answer for Fargate setups or non-EKS clusters where Pod Identity is not available. I'd migrate service by service and watch CloudTrail for AccessDenied after each cutover.",
          keyPoints: [
            'IRSA couples trust policies to each cluster issuer URL',
            'Pod Identity trusts a service principal; mapping lives in associations',
            'Roles are reusable across clusters; session tags enable ABAC',
            'Costs: agent DaemonSet, EKS-only, SDK version requirement',
            'Incremental migration with CloudTrail monitoring',
          ],
        },
      ],
      takeaway:
        'Give each workload its own role: IRSA via the cluster OIDC issuer, or Pod Identity via the EKS association API. Always scope trust to one service account.',
    },

    // ───────────────────────── C. Instance and task roles ─────────────────────────
    {
      id: 'sec-instance-roles',
      title: 'Instance roles, task roles and the metadata service',
      level: 'warmup',
      setup:
        "A short warm-up on compute credentials. The interviewer is checking that you reach for roles by default and that you know the metadata endpoint's weak spots.",
      steps: [
        {
          id: 'sec-instance-roles-1',
          kind: 'open',
          interviewer:
            'A developer proposes putting AWS access keys in an environment file on an EC2 instance, because the app needs to read one S3 bucket. What do you say instead?',
          modelAnswer:
            "I'd attach an **instance profile** with a role scoped to that one bucket and let the SDK pick it up through the default credential chain. The app code has no keys at all.\n\nThe mechanism is that the instance metadata service hands out temporary credentials for the role, and the SDK refreshes them automatically before they expire. Compared with a key file there is nothing to rotate, nothing to leak into backups or AMIs, and a stolen credential stops working after its expiry.\n\nThe same idea applies elsewhere: ECS **task roles** for containers, Lambda execution roles, and EKS Pod Identity or IRSA. The rule I follow is that long-lived IAM user keys are a last resort, for example for an on-premises system that cannot federate, and then I use IAM Roles Anywhere if possible.\n\nI would still scope the role tightly: `s3:GetObject` on `arn:aws:s3:::bucket/prefix/*` rather than `s3:*`. To check, I'd look at CloudTrail for the role session and run Access Analyzer's policy generation after a few weeks to trim unused permissions.",
          keyPoints: [
            'Instance profile or task role instead of stored keys',
            'SDK default credential chain refreshes temporary credentials',
            'Nothing to rotate or leak; credentials expire on their own',
            'Same pattern for ECS, Lambda, EKS; Roles Anywhere for off-AWS',
            'Still scope the role to the minimum resources',
          ],
        },
        {
          id: 'sec-instance-roles-2',
          kind: 'oneword',
          bridge: 'Good. Now the weak spot of instance roles. A server-side request forgery bug in the app can fetch those credentials from the metadata endpoint.',
          interviewer: 'Which version of the EC2 instance metadata service requires a session token obtained with a PUT request, making simple SSRF much harder to exploit?',
          accepted: ['IMDSv2', 'IMDS v2', 'metadata service v2', 'v2'],
          explanation:
            'IMDSv2 requires a PUT to obtain a session token and then a header on each GET. A typical SSRF that can only trigger GET requests cannot do the PUT, and a hop limit of 1 also stops containers on the host from reaching it (check the hop limit your AMI or launch template actually sets, because some defaults are 2). Enforce it by setting HttpTokens to required, and use an account-level default so new instances inherit it.',
        },
        {
          id: 'sec-instance-roles-3',
          kind: 'mcq',
          bridge: 'Right. And in a container world that matters even more.',
          interviewer:
            'You run containers on an EC2 host that has a powerful instance role, and you want pods or tasks to be unable to borrow it through the metadata endpoint. What is the best control?',
          options: [
            {
              text: 'Rely on the container firewall to hide port 80',
              why: 'The metadata endpoint is a link-local IP, not a published port. Without an explicit control, a container can usually reach it.',
            },
            {
              text: 'Require IMDSv2 with a hop limit of 1 and give workloads their own roles',
              why: 'The hop limit of 1 means the extra network hop from a container bridge drops the token response, and per-workload roles mean a pod has no reason to touch the instance role at all.',
            },
            {
              text: 'Base64-encode the role name so it is not guessable',
              why: 'The role name is returned by the endpoint itself. Obscurity does not protect anything here.',
            },
            {
              text: 'Rotate the instance role every 24 hours',
              why: 'Credentials from the metadata service already rotate frequently. A stolen set is valid until expiry anyway, so rotation does not stop the borrowing.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-instance-roles-4',
          kind: 'open',
          bridge: 'Makes sense. One more scenario to see how you debug it.',
          interviewer:
            'Your service runs fine on a laptop with a local profile but throws NoCredentialsError inside the ECS container. Walk me through how you find the cause.',
          modelAnswer:
            "I'd start from the **default credential chain**. Each SDK checks environment variables, shared config and profiles, web identity, then container or instance credentials; the exact order differs a little by SDK, so check yours. On ECS the container credentials come from a URI in `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`, which only exists if the task definition has a **task role**. Note that the execution role is a different thing: it lets ECS pull images and read secrets, but the application doesn't use it.\n\nSo first I check the task definition for a `taskRoleArn`, and then I run `env | grep AWS_` inside the container to see whether the relative URI is set. If it is, I curl it from inside the container and see if credentials return. If the variable is missing, the task was launched with an older revision or no task role.\n\nA second suspect is a stale environment variable, such as an empty `AWS_ACCESS_KEY_ID`, that short-circuits the chain. I'd also check that the role's trust policy lists `ecs-tasks.amazonaws.com`. To prevent a repeat I would add a startup check that calls `sts get-caller-identity` and logs the role ARN, never the credentials.",
          keyPoints: [
            'Explains the default credential chain order',
            'Task role versus execution role distinction',
            'Checks AWS_CONTAINER_CREDENTIALS_RELATIVE_URI inside the container',
            'Checks trust policy principal ecs-tasks.amazonaws.com',
            'Adds a get-caller-identity startup check without logging secrets',
          ],
          code: {
            lang: 'bash',
            caption: 'Quick triage inside the container.',
            source:
              'env | grep -E "^AWS_(CONTAINER|ROLE|WEB)" | sed "s/=.*/=<set>/"\ncurl -s "http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI" | head -c 80\naws sts get-caller-identity',
          },
        },
      ],
      takeaway:
        'Default to roles: instance profiles, task roles, execution roles. Enforce IMDSv2, and give each workload its own role so nobody needs the host role.',
    },

    // ───────────────────────── D. Secret stores ─────────────────────────
    {
      id: 'sec-secret-stores',
      title: 'Secrets Manager vs Parameter Store vs Vault',
      level: 'core',
      setup:
        'A design discussion at a company that is moving to a multi-account AWS setup and wants one clear answer on where application secrets should live.',
      steps: [
        {
          id: 'sec-secret-stores-1',
          kind: 'open',
          interviewer:
            'We need a home for database passwords, third-party API keys and some plain config. Compare AWS Secrets Manager, SSM Parameter Store and HashiCorp Vault, and tell me what you would pick.',
          modelAnswer:
            "I'd split by what the data is. **Secrets Manager** is for credentials that rotate: it has built-in rotation via Lambda, versioning with stages, cross-region replication and resource policies for cross-account sharing, and it costs per secret per month plus API calls. **Parameter Store** is for configuration and low-churn secrets; standard parameters are cheap or free, `SecureString` uses KMS, and it has no native rotation, so I'd only use it for secrets I rotate by hand or that rarely change.\n\n**Vault** is the choice when I need things AWS doesn't give me directly: dynamic credentials generated per request, a uniform API across clouds and on-prem, fine-grained policies, and an audit log. The price is operating it: unsealing, HA storage, upgrades. HCP Vault reduces that but still costs.\n\nMy recommendation for an AWS-centric team: Secrets Manager for rotated credentials, Parameter Store for non-sensitive config, and Vault only if we have multi-cloud needs or want dynamic database credentials at scale. I'd measure cost per secret, rotation coverage, and how many apps still read secrets at startup only.",
          keyPoints: [
            'Secrets Manager: native rotation, versions, replication, resource policies',
            'Parameter Store: cheap config and SecureString, no native rotation',
            'Vault: dynamic secrets, multi-cloud, audit; costs operational effort',
            'Recommendation tied to team context and needs',
            'Measures: cost, rotation coverage, secret-read patterns',
          ],
        },
        {
          id: 'sec-secret-stores-2',
          kind: 'oneword',
          bridge: 'That matches my experience. Quick check on one detail you mentioned.',
          interviewer: 'What is the name of the Parameter Store parameter type that encrypts its value with a KMS key?',
          accepted: ['SecureString', 'secure string'],
          explanation:
            'SecureString parameters are encrypted with KMS, either the AWS-managed key or your own customer-managed key. String and StringList are stored as plain text, so they must never carry credentials.',
        },
        {
          id: 'sec-secret-stores-3',
          kind: 'mcq',
          bridge: 'Good. Now the cross-account angle, since we have many accounts.',
          interviewer:
            'A service in account B must read a secret that lives in account A in Secrets Manager. Which setup works?',
          options: [
            {
              text: 'Grant secretsmanager:GetSecretValue in the role in account B only',
              why: 'Cross-account access needs permission on both sides. The identity policy alone is not enough because the secret lives in another account.',
            },
            {
              text: 'Add a resource policy on the secret allowing account B and allow GetSecretValue in the role; if encrypted with a customer-managed KMS key, also grant kms:Decrypt in the key policy',
              why: 'Both the secret resource policy and the caller identity policy must allow, and the default AWS-managed key cannot be shared across accounts, so a customer-managed key with a matching key policy is required.',
            },
            {
              text: 'Copy the secret value into account B once a week with a cron job',
              why: 'Copying creates a second place for the secret to leak and breaks rotation. Secrets Manager has resource policies and replication for exactly this reason.',
            },
            {
              text: 'Make the secret name public so account B can find it',
              why: 'Secret names are not an access control. Access is controlled by IAM policies, resource policies and KMS key policies.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-secret-stores-4',
          kind: 'open',
          bridge: 'Exactly. Last thing: how does the application actually consume the secret?',
          interviewer:
            'An app reads the database password from Secrets Manager. When and how should it fetch it, and what goes wrong if you do it naively on every request?',
          modelAnswer:
            "Fetching on every request is the naive version: it adds latency, costs money per API call, can hit throttling, and makes Secrets Manager a hard dependency on the hot path, so a regional blip becomes an outage.\n\nInstead I'd fetch at startup, or lazily on first use, and **cache in memory with a short TTL**, say a few minutes. AWS provides client-side caching libraries for this. The cache also gives me graceful rotation: on an authentication failure I refetch once and retry, because the password may have just changed.\n\nI'd never write the value to disk, logs or an environment variable that gets dumped. For Kubernetes I might let External Secrets Operator sync it into a Secret, and then I must make sure the app re-reads the mounted file or the pod restarts on change.\n\nWhat I'd measure is `GetSecretValue` call volume, error and throttle rates, and how long after a rotation until the last old connection fails. If the app holds long-lived connection pools, I would size the TTL and pool lifetime against the rotation window.",
          keyPoints: [
            'Per-request fetch costs latency, money and availability',
            'Cache in memory with TTL, refresh on auth failure',
            'Never persist to disk, logs or dumped environment',
            'Connection pool lifetime must fit the rotation window',
            'Measure call volume, throttles and failures after rotation',
          ],
          code: {
            lang: 'typescript',
            caption: 'Tiny TTL cache with refetch on authentication failure.',
            source:
              "import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager'\n\nconst client = new SecretsManagerClient({})\nlet cached: { value: string; fetchedAt: number } | undefined\nconst TTL_MS = 5 * 60 * 1000\n\nexport async function dbPassword(forceRefresh = false): Promise<string> {\n  const fresh = cached && Date.now() - cached.fetchedAt < TTL_MS\n  if (fresh && !forceRefresh) return cached!.value\n  const out = await client.send(new GetSecretValueCommand({ SecretId: 'prod/orders/db' }))\n  cached = { value: out.SecretString!, fetchedAt: Date.now() }\n  return cached.value\n}",
          },
        },
      ],
      takeaway:
        'Pick the store by data type: rotating credentials in Secrets Manager, config in Parameter Store, dynamic multi-cloud needs in Vault. Cache reads, never fetch per request.',
    },

    // ───────────────────────── E. Rotation ─────────────────────────
    {
      id: 'sec-rotation',
      title: 'Automatic rotation without downtime',
      level: 'deep',
      setup:
        'A deeper round on operations. The interviewer wants to see whether you understand how rotation avoids breaking running applications.',
      steps: [
        {
          id: 'sec-rotation-1',
          kind: 'open',
          interviewer:
            'We turned on automatic rotation for an RDS password in Secrets Manager and the next rotation caused a burst of login failures. Explain how rotation works and why that can happen.',
          modelAnswer:
            "Secrets Manager rotation runs a Lambda through four steps: `createSecret`, `setSecret`, `testSecret` and `finishSecret`. It writes the new value as a version with the staging label `AWSPENDING`, changes the password in the database, tests logging in with the pending credentials, and only then moves `AWSCURRENT` to the new version. The old one becomes `AWSPREVIOUS`.\n\nSo the secret itself changes atomically at the end, but the application is the weak link. Any process that cached the old password, or holds a pool of connections that reconnect with it, will fail the next login after the database has changed. That's the burst we saw.\n\nThere are two fixes. First, make clients refetch on authentication failure and use a short cache TTL. Second, use the **alternating users** strategy, where the rotation flips between two database users, so the previous password stays valid for one more cycle and a stale cache still works.\n\nI'd also check that the rotation Lambda can reach both the database and the Secrets Manager endpoint through a VPC endpoint. I'd measure auth-failure counts around the rotation window and alarm on rotation failures.",
          keyPoints: [
            'Four steps: create, set, test, finish with AWSPENDING and AWSCURRENT labels',
            'The failure comes from clients holding the old password',
            'Refetch on auth failure and short TTLs',
            'Alternating-users strategy keeps the previous password valid',
            'Network path for the Lambda and alarms on rotation failures',
          ],
        },
        {
          id: 'sec-rotation-2',
          kind: 'mcq',
          bridge: 'Right. Let me poke at the staging labels.',
          interviewer:
            'During rotation, the new password has been written to the secret and set in the database, but testSecret has not run yet. Which version should applications calling GetSecretValue with no stage specified receive?',
          options: [
            {
              text: 'The AWSPENDING version, since it is the newest',
              why: 'Pending is a work-in-progress label. Handing it out before the tests pass would send applications a password that might not work.',
            },
            {
              text: 'The AWSCURRENT version, which is still the previous working password until finishSecret moves the label',
              why: 'Without a stage, GetSecretValue returns AWSCURRENT. Only finishSecret moves that label, which is what makes the cutover a single atomic step.',
            },
            {
              text: 'An error until rotation finishes',
              why: 'Reads are not blocked during rotation. Applications keep getting the current version.',
            },
            {
              text: 'Both versions as a list',
              why: 'GetSecretValue returns one version at a time, selected by stage label or version ID.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-rotation-3',
          kind: 'code-bug',
          bridge: 'Good. Here is a custom rotation function a teammate wrote for an API key. Something is off.',
          interviewer: 'Review the createSecret step. What is the bug?',
          code: {
            lang: 'python',
            source:
              'import boto3\nsm = boto3.client("secretsmanager")\n\ndef create_secret(arn, token):\n    try:\n        sm.get_secret_value(SecretId=arn, VersionId=token, VersionStage="AWSPENDING")\n        return\n    except sm.exceptions.ResourceNotFoundException:\n        pass\n    new = sm.get_random_password(ExcludePunctuation=True)["RandomPassword"]\n    sm.put_secret_value(SecretId=arn, ClientRequestToken=token, SecretString=new, VersionStages=["AWSCURRENT"])',
          },
          bugLines: [11],
          explanation:
            'The new value is stored directly as AWSCURRENT. That flips what every reader gets before setSecret has changed the password at the provider and before testSecret has verified it, so applications receive a credential that does not work yet. createSecret must stage the value as AWSPENDING; only finishSecret promotes it.',
          fixedSource:
            'import boto3\nsm = boto3.client("secretsmanager")\n\ndef create_secret(arn, token):\n    try:\n        sm.get_secret_value(SecretId=arn, VersionId=token, VersionStage="AWSPENDING")\n        return\n    except sm.exceptions.ResourceNotFoundException:\n        pass\n    new = sm.get_random_password(ExcludePunctuation=True)["RandomPassword"]\n    sm.put_secret_value(SecretId=arn, ClientRequestToken=token, SecretString=new, VersionStages=["AWSPENDING"])',
        },
        {
          id: 'sec-rotation-4',
          kind: 'open',
          bridge: 'Yes, that would be an outage. Zooming out to the process.',
          interviewer:
            'You have 200 secrets across teams and no rotation at all. How do you roll out rotation without breaking production?',
          modelAnswer:
            "I'd treat it as a migration with an inventory, a pilot and guardrails, rather than flipping a switch.\n\nFirst, **inventory**: which secrets exist, who consumes them, and what kind they are. Database credentials and AWS-native ones get managed rotation templates; third-party API keys need a custom Lambda, and some can't be rotated automatically at all, so those get an owner and a calendar reminder.\n\nSecond, **prove the consumers** are rotation-safe: they must read through the secret store, cache briefly, and retry on auth failure. I'd find the ones that copy a secret into a config file or a build artifact, because those will break.\n\nThird, **pilot** on a non-critical service with alternating users, watch auth failures and rotation Lambda errors, then roll out in waves by criticality. I'd start with a long interval, such as 30 days, and shorten it as confidence grows.\n\nFinally, I'd enforce it with an AWS Config rule or a check in CI that flags secrets without rotation, and track coverage as a metric. The success measure is percentage of secrets rotated on schedule with zero rotation-caused incidents.",
          keyPoints: [
            'Inventory and classify secrets by rotatability',
            'Verify consumers cache briefly and retry on auth failure',
            'Pilot, then waves, with alternating users for safety',
            'Enforce with Config rules or CI and track coverage',
            'Success metric includes zero rotation-caused incidents',
          ],
        },
      ],
      takeaway:
        'Rotation is a four-step protocol that flips AWSCURRENT only at the end. The risk lives in clients that cache, so design for refetch-on-failure and overlap.',
    },

    // ───────────────────────── F. Vault dynamic secrets ─────────────────────────
    {
      id: 'sec-vault-dynamic',
      title: 'Vault dynamic database credentials',
      level: 'deep',
      setup:
        'The team is evaluating Vault. The interviewer asks how dynamic secrets differ from stored ones and what you give up in return.',
      steps: [
        {
          id: 'sec-vault-dynamic-1',
          kind: 'open',
          interviewer:
            'What is the idea behind Vault dynamic database credentials, and why would that beat a rotated static password?',
          modelAnswer:
            "With a static secret, even a rotated one, many consumers share the same password for days or weeks, and I can't tell who used it. With the **database secrets engine**, Vault holds a privileged connection to the database and, when an app asks, creates a brand-new database user with a random password, tied to a **lease** with a TTL. When the lease expires or is revoked, Vault drops the user.\n\nThe benefits are real. Each instance has its own credential, so audit logs map to a specific workload, a leaked credential is useful for minutes or hours and not months, and revocation is a single command. It also removes the shared-password rotation coordination problem.\n\nThe costs: Vault becomes critical infrastructure on the path to start any pod, so it needs HA and a plan for outages. The database needs to handle many users being created and dropped, and connection limits or role grant counts can bite. Apps must renew leases or refetch before expiry, which is why people use the Vault Agent or the Kubernetes sidecar injector.\n\nI'd measure lease creation rate, failures, and database user counts, and I'd alert if renewals start failing.",
          keyPoints: [
            'Vault creates a unique DB user per request with a TTL lease',
            'Per-workload credentials and short exposure windows',
            'Revocation is one command and expiry is automatic',
            'Costs: Vault availability, DB user churn, lease renewal in apps',
            'Vault Agent or injector handles renewal',
          ],
        },
        {
          id: 'sec-vault-dynamic-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the configuration for a Postgres role.',
          interviewer: 'Complete the Vault commands so the app role gets credentials that live for one hour by default.',
          lang: 'bash',
          template:
            'vault secrets enable database\n\nvault write database/roles/orders-app \\\n  db_name=orders-pg \\\n  creation_statements="CREATE ROLE \\"{{name}}\\" WITH LOGIN PASSWORD \'{{password}}\' VALID UNTIL \'{{expiration}}\'; GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA public TO \\"{{name}}\\";" \\\n  ___=1h \\\n  max_ttl=24h\n\nvault ___ database/creds/orders-app',
          blanks: [['default_ttl'], ['read']],
          explanation:
            'default_ttl is the lease length if the client does not ask for something else, and max_ttl is the ceiling across renewals. Reading database/creds/<role> triggers Vault to run the creation statements and return the generated username and password with a lease ID.',
        },
        {
          id: 'sec-vault-dynamic-3',
          kind: 'mcq',
          bridge: 'Fine. Now an incident: a pod with live credentials was compromised.',
          interviewer:
            'A pod holding dynamic Postgres credentials was compromised. What is the fastest correct response with Vault?',
          options: [
            {
              text: 'Rotate the Vault root token',
              why: 'The root token controls Vault itself and has nothing to do with the leaked database user. Rotating it does not end the leased credential.',
            },
            {
              text: 'Wait for the TTL to expire',
              why: 'That might leave the attacker minutes or hours. Revocation is available precisely so you do not have to wait.',
            },
            {
              text: 'Revoke the lease, or the whole role prefix, so Vault drops the database users immediately, then investigate',
              why: 'Revoking a lease, or a prefix of leases with vault lease revoke -prefix, runs the role revocation statements and removes the database user right away, closing the access.',
            },
            {
              text: 'Restart the database',
              why: 'A restart disrupts every other service, and the attacker can log in again with the same still-valid user afterwards.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sec-vault-dynamic-4',
          kind: 'open',
          bridge: 'And that points to the trade-off I want you to defend.',
          interviewer:
            'Vault goes down at 3 a.m. What happens to running applications and to new deployments, and how would you design for it?',
          modelAnswer:
            "It depends on what each application is holding. Running pods already have valid credentials until their leases expire, so a short outage is invisible. The problems are renewals that fail near expiry, and new pods that cannot authenticate to Vault at all, so autoscaling and deploys stall.\n\nTo design for it, first make Vault highly available: integrated storage (Raft) with at least three nodes across zones, tested snapshots, and a documented unseal path, preferably auto-unseal using a cloud KMS so a restart doesn't need humans.\n\nSecond, make **TTLs longer than the outage budget** I'm willing to tolerate, so that a one-hour outage doesn't expire one-hour leases. That trades against exposure time, so I'd pick maybe several hours for the default and keep max_ttl bounded.\n\nThird, give applications sensible behaviour: retry with backoff, keep serving on existing connections, and let Vault Agent keep renewing. I'd keep a break-glass procedure for critical services.\n\nI'd measure Vault request latency and error rate, seal status, lease renewal failures and time to restore from a snapshot, and I'd run a game day that kills the active node.",
          keyPoints: [
            'Existing credentials survive until lease expiry; new auth fails',
            'HA with Raft, snapshots and auto-unseal',
            'TTL must exceed the tolerated outage; trade-off with exposure',
            'Clients retry with backoff and keep existing connections',
            'Monitoring and a game day to prove recovery',
          ],
        },
      ],
      takeaway:
        'Dynamic secrets give per-workload, short-lived, revocable credentials, at the price of making Vault a critical dependency that you must run and rehearse.',
    },

    // ───────────────────────── G. GitOps secrets ─────────────────────────
    {
      id: 'sec-gitops-secrets',
      title: 'Secrets in GitOps: ESO, Sealed Secrets, SOPS',
      level: 'core',
      setup:
        'The platform team runs Argo CD and wants everything in Git, but nobody wants plaintext secrets in the repository. The interviewer asks you to choose an approach.',
      steps: [
        {
          id: 'sec-gitops-secrets-1',
          kind: 'open',
          interviewer:
            'Our cluster state is all in Git via Argo CD, but Kubernetes Secrets are only base64. How do you handle secrets in this model? Compare External Secrets Operator, Sealed Secrets and SOPS.',
          modelAnswer:
            "First, base64 is an encoding, not encryption, so a Secret manifest in Git is a plaintext secret. There are two families of fix.\n\n**Encrypt in Git.** With **Sealed Secrets**, a controller in the cluster holds a private key and I commit `SealedSecret` objects made with `kubeseal`; only that cluster can decrypt them. With **SOPS**, I encrypt the values in a YAML file using a KMS key or age, keep the keys readable so diffs stay useful, and a tool like Flux or an Argo plugin decrypts at apply time. Both keep the secret's lifecycle in Git, but rotation is manual: someone re-encrypts and commits, and key management becomes my problem.\n\n**Reference, don't store.** With **External Secrets Operator**, Git holds only an `ExternalSecret` that points at a path in Secrets Manager or Vault, and the operator creates the Kubernetes Secret and refreshes it. The secret value never enters Git, and rotation in the store flows through automatically.\n\nMy recommendation is ESO whenever a central store exists, since rotation and audit come for free, and SOPS or Sealed Secrets for small setups or bootstrap secrets such as ESO's own credentials. I'd verify with a gitleaks scan and by checking that no Secret objects exist in the repo.",
          keyPoints: [
            'Base64 is not encryption',
            'Sealed Secrets: cluster-held private key, kubeseal, cluster-bound',
            'SOPS: encrypt values with KMS or age, decrypt at apply time',
            'ESO: Git holds references; store handles rotation and audit',
            'Recommendation with bootstrap exceptions and a verification scan',
          ],
        },
        {
          id: 'sec-gitops-secrets-2',
          kind: 'mcq',
          bridge: 'Fair. Now a failure mode of one of those options.',
          interviewer:
            'With Sealed Secrets, the cluster is lost in a disaster and rebuilt from Git, but none of the SealedSecret objects decrypt. What is the most likely cause?',
          options: [
            {
              text: 'The Git repository was corrupted',
              why: 'The objects are present and readable, so the repository is fine. The problem is the key needed to decrypt them.',
            },
            {
              text: 'The new cluster generated a fresh controller key pair, and the sealing key from the old cluster was never backed up',
              why: 'SealedSecrets are encrypted to the controller public key. A new cluster has a new private key unless you restore the old one, so back up the sealing key securely or re-seal everything.',
            },
            {
              text: 'Kubernetes does not support custom resources after a rebuild',
              why: 'Custom resources work after a rebuild as long as the CRD is installed. This is a key availability issue.',
            },
            {
              text: 'Argo CD strips encrypted fields during sync',
              why: 'Argo CD applies the manifest as written. It does not modify encrypted payloads.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-gitops-secrets-3',
          kind: 'code-fill',
          bridge: 'Right. For SOPS, show me how you would encrypt only the secret values.',
          interviewer: 'Complete the command so that only the data and stringData fields of the manifest are encrypted, using an age recipient.',
          lang: 'bash',
          template:
            'sops ___ --age age1examplepublickey... \\\n  ___ \'^(data|stringData)$\' \\\n  secret.yaml > secret.enc.yaml',
          blanks: [['--encrypt', '-e'], ['--encrypted-regex']],
          explanation:
            'The encrypt flag selects encryption, and encrypted-regex limits encryption to keys matching the pattern, so apiVersion, kind and metadata stay in plaintext. Reviewers can then see what changed in a diff without seeing values. The age recipient is a public key, so only holders of the private key can decrypt.',
        },
        {
          id: 'sec-gitops-secrets-4',
          kind: 'code-bug',
          bridge: 'Good. Finally, an ESO manifest from a PR. The team says rotation should flow through but it did not.',
          interviewer: 'The database password rotated in Secrets Manager but the Kubernetes Secret still has the old value days later. Where is the bug?',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: external-secrets.io/v1beta1\nkind: ExternalSecret\nmetadata:\n  name: orders-db\n  namespace: orders\nspec:\n  refreshInterval: "0s"\n  secretStoreRef:\n    name: aws-sm\n    kind: ClusterSecretStore\n  target:\n    name: orders-db\n  data:\n    - secretKey: password\n      remoteRef:\n        key: prod/orders/db\n        property: password',
          },
          bugLines: [7],
          explanation:
            'A refreshInterval of zero tells the operator to sync once and never refresh, so later rotations in Secrets Manager never reach the cluster. Use an interval such as 15m, balancing freshness against API calls and cost. Remember that pods also need to re-read the mounted file or be restarted to pick up the change.',
          fixedSource:
            'apiVersion: external-secrets.io/v1beta1\nkind: ExternalSecret\nmetadata:\n  name: orders-db\n  namespace: orders\nspec:\n  refreshInterval: 15m\n  secretStoreRef:\n    name: aws-sm\n    kind: ClusterSecretStore\n  target:\n    name: orders-db\n  data:\n    - secretKey: password\n      remoteRef:\n        key: prod/orders/db\n        property: password',
        },
      ],
      takeaway:
        'Base64 is not secrecy. Either encrypt before Git (Sealed Secrets, SOPS) or keep values out of Git entirely (ESO), and plan key backup and refresh intervals.',
    },

    // ───────────────────────── H. Leaked secrets ─────────────────────────
    {
      id: 'sec-git-leak',
      title: 'A secret was committed to Git',
      level: 'warmup',
      setup:
        'Incident-response flavour. A developer just told you they pushed a cloud key to a public repository ten minutes ago.',
      steps: [
        {
          id: 'sec-git-leak-1',
          kind: 'open',
          interviewer:
            'A developer pushed an AWS access key to a public GitHub repository and then force-pushed a commit that deletes it. Is the problem solved? Walk me through what you do.',
          modelAnswer:
            "No. Once a secret has been public, I assume it is compromised, because bots scan new commits within minutes and forks, clones, caches and pull request refs keep the old objects.\n\nSo the order is: **revoke and rotate first**. I deactivate the access key, create a replacement via a role if possible, and check CloudTrail for the key's activity since the push, looking for unusual regions, `iam` calls, new users or access keys, and expensive resource creation. If I find anything I treat it as an incident and clean up what the attacker made.\n\nOnly after that do I clean the history, using `git filter-repo` or BFG, and ask GitHub support to purge cached views and dangling commits if needed. That is hygiene and not protection, since I can't recall copies others have taken.\n\nThen I fix the cause: enable push protection and secret scanning, add a pre-commit hook and a CI scan with gitleaks, and replace the static key with OIDC or a role so there is nothing to commit next time. I'd measure time from push to revoke, and the number of secrets caught pre-commit versus after push.",
          keyPoints: [
            'Assume compromised; rotate and revoke before cleaning history',
            'Review CloudTrail activity for the leaked key',
            'History rewriting is hygiene, not protection',
            'Add push protection, secret scanning and pre-commit scans',
            'Remove the need for static keys, track time-to-revoke',
          ],
        },
        {
          id: 'sec-git-leak-2',
          kind: 'mcq',
          bridge: 'Good priorities. Which of these first steps would you reject?',
          interviewer: 'Which response to the leaked key is the weakest?',
          options: [
            {
              text: 'Deactivate the key in IAM immediately',
              why: 'This is the correct first move. It stops further use of the credential within moments.',
            },
            {
              text: 'Run git rm on the file and push a new commit',
              why: 'The secret remains in every earlier commit, so anybody who cloned or scraped the repo still has it. Deleting it from the tip fixes nothing about exposure.',
            },
            {
              text: 'Check CloudTrail for activity by that key',
              why: 'This is part of scoping the incident so you can find and undo anything the attacker did.',
            },
            {
              text: 'Enable secret scanning push protection on the organisation',
              why: 'This prevents a repeat and belongs in the follow-up actions.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-git-leak-3',
          kind: 'oneword',
          bridge: 'Exactly. Complete the thought in one word.',
          interviewer: 'After a credential has been exposed, what must you do to it, before anything else, since deleting it from history is not enough?',
          accepted: ['rotate', 'revoke', 'rotate it', 'revoke it', 'rotation', 'rotating'],
          explanation:
            'Rotating or revoking invalidates the exposed value, which is the only step that actually removes the attacker capability. History rewriting only tidies the repository, and cannot reach copies that already exist elsewhere.',
        },
        {
          id: 'sec-git-leak-4',
          kind: 'code-fill',
          bridge: 'Now the prevention tooling. How do you scan the repository and its history?',
          interviewer: 'Complete the commands to scan the whole repository history for secrets without printing the secret values, and then rewrite history to replace known leaked strings.',
          lang: 'bash',
          template:
            'gitleaks detect --source . ___\n\ngit ___ --replace-text expressions.txt',
          blanks: [['--redact'], ['filter-repo']],
          explanation:
            'gitleaks detect scans commit history by default, and --redact masks the findings in its output so the scan log does not become a new leak. git filter-repo with --replace-text rewrites history using a file of patterns. Newer gitleaks releases also expose the same scan as a git subcommand, but the idea is unchanged. Rotate the secret first, then rewrite.',
        },
      ],
      takeaway:
        'Treat any exposed secret as compromised: revoke, check logs, then clean history. The durable fix is to have no static credentials to leak.',
    },

    // ───────────────────────── I. Environment variables and logs ─────────────────────────
    {
      id: 'sec-env-logs',
      title: 'Secrets in environment variables, logs and dumps',
      level: 'core',
      setup:
        'A code and design review. The service takes its credentials from environment variables and the on-call engineers have noticed a few odd things in the logs.',
      steps: [
        {
          id: 'sec-env-logs-1',
          kind: 'open',
          interviewer:
            'Twelve-factor apps put config in environment variables, and plenty of teams do the same for secrets. What are the risks of that for secrets, and what would you do instead?',
          modelAnswer:
            "Environment variables are convenient but leak in many ways. They are readable in `/proc/<pid>/environ` by the same user or root, they show up in `docker inspect` and in orchestrator manifests, and they are inherited by every child process, including ones that shouldn't have the secret. Crash dumps, debug endpoints and error reporters that print the environment capture them, and shell tooling such as `ps eww` can reveal them on some systems.\n\nWhat I'd do instead depends on the platform. In Kubernetes I'd mount the secret as a **read-only file** on a tmpfs volume, and have the app read it at startup and on change. That avoids the inherited-environment problem and works well with rotation. On AWS I'd skip handing over the value at all: the app uses its role, and fetches the secret at runtime from Secrets Manager into memory.\n\nI'd also redact: configure error reporters and loggers to scrub fields like `password`, `token` and `authorization`. To verify, I'd grep a staging crash dump and the log pipeline for a canary secret value. I'd measure leaks found by log scanning, and I'd keep a CI check for debug endpoints that dump the environment.",
          keyPoints: [
            'Env vars visible via /proc, inspect output, child processes, dumps',
            'Prefer mounted files on tmpfs or runtime fetch into memory',
            'Roles over handing out the value at all',
            'Redaction in loggers and error reporters',
            'Verify with a canary secret and log scanning',
          ],
        },
        {
          id: 'sec-env-logs-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the Kubernetes version of the file-based approach.',
          interviewer: 'Complete the pod spec fragment so the secret is mounted read-only as files.',
          lang: 'yaml',
          template:
            'containers:\n  - name: api\n    env:\n      - name: DB_PASSWORD_FILE\n        value: /run/secrets/db/password\n    volumeMounts:\n      - name: db\n        mountPath: /run/secrets/db\n        ___: true\nvolumes:\n  - name: db\n    ___:\n      secretName: orders-db',
          blanks: [['readOnly'], ['secret']],
          explanation:
            'readOnly: true on the mount stops the container from altering the files, and a secret volume projects the Secret as files held in memory-backed storage on the node. Only the path is placed in an environment variable, not the value, and the app reads the file itself.',
        },
        {
          id: 'sec-env-logs-3',
          kind: 'code-bug',
          bridge: 'Now the log side. This helper was added during an outage and nobody removed it.',
          interviewer: 'Find the line that leaks a credential.',
          code: {
            lang: 'python',
            source:
              'import logging\nimport os\nimport psycopg\nlog = logging.getLogger("payments")\n\ndef connect():\n    cfg = {"host": os.environ["DB_HOST"], "user": "app", "password": read_secret("db-password")}\n    log.info("connecting with %s", cfg)\n    return psycopg.connect(**cfg)',
          },
          bugLines: [8],
          explanation:
            'The whole config dict, including the password, is written to the log at info level, so it ends up in the log pipeline, dashboards and backups. Log only non-sensitive fields such as host and user. Also add a redaction filter as defence in depth.',
          fixedSource:
            'import logging\nimport os\nimport psycopg\nlog = logging.getLogger("payments")\n\ndef connect():\n    cfg = {"host": os.environ["DB_HOST"], "user": "app", "password": read_secret("db-password")}\n    log.info("connecting to %s as %s", cfg["host"], cfg["user"])\n    return psycopg.connect(**cfg)',
        },
        {
          id: 'sec-env-logs-4',
          kind: 'mcq',
          bridge: 'Yes. Last question: you want a safety net for the cases people miss.',
          interviewer: 'Which control best catches secrets that slip into logs despite code review?',
          options: [
            {
              text: 'Make the log level warn in production',
              why: 'Secrets can be logged at any level, including in error messages and stack traces, so a level change reduces volume but not the risk.',
            },
            {
              text: 'Central redaction in the logging pipeline plus scanning log storage for known secret patterns and canary values',
              why: 'A redaction filter in the app and the collector, and a scanner with canaries to prove it works, catches leaks that code review missed and alerts you to rotate.',
            },
            {
              text: 'Encrypt the log disk at rest',
              why: 'Encryption at rest protects against stolen disks but not against anyone with access to the log search tool.',
            },
            {
              text: 'Ask developers to be careful',
              why: 'Human care matters but it is not a control. Systems need automated enforcement because leaks are accidents.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Prefer files or runtime fetches over environment variables, never log config objects, and back review with redaction and canary scans.',
    },

    // ───────────────────────── J. Least privilege in practice ─────────────────────────
    {
      id: 'sec-least-privilege',
      title: 'Least privilege in practice',
      level: 'core',
      setup:
        'The interviewer shows you an IAM role that was created with a wildcard policy "to get things working" and has been in production for a year.',
      steps: [
        {
          id: 'sec-least-privilege-1',
          kind: 'open',
          interviewer:
            'A service role has `s3:*` and `dynamodb:*` on all resources, and nobody knows what it really needs. How do you get it down to least privilege without breaking production?',
          modelAnswer:
            "I'd work from evidence, not guesswork. IAM is **default deny**, so least privilege means building up an explicit allow list scoped by action, resource and condition, rather than subtracting from a wildcard.\n\nStep one: use **IAM Access Analyzer policy generation**, which reads CloudTrail for the role over a chosen window and produces a policy with the actions actually called. I also look at the service last-accessed data to see which services were never used. Step two: tighten resources. Instead of `*`, I name the specific bucket prefix and table ARN, and add conditions where they help, like `aws:SourceVpce` or requiring TLS.\n\nStep three: roll out safely. I attach the new policy beside the old one, watch CloudTrail for AccessDenied, then remove the wildcard. Data events for S3 may not be enabled by default, so I'd confirm that, otherwise the generated policy will miss data-plane calls.\n\nFinally I stop it recurring: roles in Terraform reviewed in PRs, a policy validator in CI, an SCP guardrail for the dangerous actions, and **roles instead of users**. I'd measure unused permissions per role and how many findings Access Analyzer reports.",
          keyPoints: [
            'Default deny; build an allow list scoped by action, resource, condition',
            'Access Analyzer policy generation from CloudTrail plus last-accessed data',
            'Check that data events are logged or the generated policy is incomplete',
            'Attach new policy alongside, watch AccessDenied, then remove the wildcard',
            'Prevent regression with IaC review, validators and SCPs',
          ],
        },
        {
          id: 'sec-least-privilege-2',
          kind: 'code-bug',
          bridge: 'Here is the replacement policy the team drafted. Does it meet the goal?',
          interviewer: 'The service only uploads files to one bucket, encrypted with one KMS key. Which lines make this policy broader than it should be?',
          code: {
            lang: 'hcl',
            source:
              'data "aws_iam_policy_document" "uploader" {\n  statement {\n    effect    = "Allow"\n    actions   = ["s3:PutObject"]\n    resources = ["arn:aws:s3:::acme-uploads/*"]\n  }\n  statement {\n    effect    = "Allow"\n    actions   = ["kms:*"]\n    resources = ["*"]\n  }\n}',
          },
          bugLines: [9, 10],
          explanation:
            'The KMS statement grants every KMS action on every key in the account, including key deletion and policy changes, and lets the role decrypt anything. Scope it to the one key ARN and the actions S3 needs to write SSE-KMS objects: kms:GenerateDataKey, plus kms:Decrypt if the service uses multipart uploads or also reads. Test it, because the exact set depends on how the bucket encrypts.',
          fixedSource:
            'data "aws_iam_policy_document" "uploader" {\n  statement {\n    effect    = "Allow"\n    actions   = ["s3:PutObject"]\n    resources = ["arn:aws:s3:::acme-uploads/*"]\n  }\n  statement {\n    effect    = "Allow"\n    actions   = ["kms:GenerateDataKey", "kms:Decrypt"]\n    resources = [aws_kms_key.uploads.arn]\n  }\n}',
        },
        {
          id: 'sec-least-privilege-3',
          kind: 'mcq',
          bridge: 'Good eye. Now which tool answers a different question.',
          interviewer:
            'You want to know which of your S3 buckets and IAM roles are accessible from outside your AWS organisation. Which feature do you use?',
          options: [
            {
              text: 'IAM Access Analyzer external access findings',
              why: 'Access Analyzer uses automated reasoning over resource policies, role trust policies and similar to report resources shared outside your zone of trust, which is the question being asked.',
            },
            {
              text: 'AWS Cost Explorer',
              why: 'Cost Explorer shows spend. It has no view of resource sharing or policies.',
            },
            {
              text: 'VPC flow logs',
              why: 'Flow logs record network traffic metadata and do not evaluate IAM or resource policies.',
            },
            {
              text: 'Trusted Advisor service limits',
              why: 'Service limits show quota usage, not policy exposure.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sec-least-privilege-4',
          kind: 'open',
          bridge: 'Yes. One more judgement call before we finish.',
          interviewer:
            'Developers complain that tight IAM slows them down and ask for admin in the dev account. How do you balance velocity and least privilege?',
          modelAnswer:
            "I'd accept that the dev account can be looser, but with **boundaries** that make loose safe. Developers get broad permissions inside a sandbox account via short-lived SSO roles, with a **permissions boundary** or SCP that blocks the truly dangerous things: disabling CloudTrail, leaving the organisation, creating IAM users with keys, or touching production networking. Spend is limited with budgets and alerts.\n\nFor production, no standing human admin. Access is read-only by default, with just-in-time elevation that is approved and logged, and changes go through pipelines whose role is scoped per service.\n\nThe real fix for velocity is making the right way easy: reusable Terraform modules that produce a correctly scoped role per service, a self-service flow for requesting additional permissions, and fast feedback with the policy simulator and Access Analyzer validation in CI, so people discover denials at PR time and not in production.\n\nI'd track time to grant a new permission, number of break-glass uses, and unused permissions on roles. If developers still route around the controls, that is a signal that the guardrails are too slow, not that they should be removed.",
          keyPoints: [
            'Looser sandboxes protected by SCPs or permission boundaries',
            'No standing human admin in production; just-in-time elevation',
            'Make the secure path easy with modules and self-service',
            'Policy validation in CI for fast feedback',
            'Metrics: time to grant, break-glass use, unused permissions',
          ],
        },
      ],
      takeaway:
        'Start from deny, generate policy from observed use, scope by resource and condition, and make the secure path faster than the insecure one.',
    },

    // ───────────────────────── K. IAM guardrails and escalation ─────────────────────────
    {
      id: 'sec-iam-guardrails',
      title: 'Cross-account trust, confused deputy and privilege escalation',
      level: 'deep',
      setup:
        'A senior round. The interviewer moves from basic least privilege to the subtler ways IAM trust goes wrong.',
      steps: [
        {
          id: 'sec-iam-guardrails-1',
          kind: 'open',
          interviewer:
            'A SaaS vendor asks you to create a role in your account that their account can assume to read your CloudWatch metrics. What can go wrong, and how do you set it up safely?',
          modelAnswer:
            "The classic risk is the **confused deputy** problem. If the vendor serves many customers with one AWS account, and my role trusts that account without more, another customer who learns my role ARN could trick the vendor's service into assuming my role on their behalf.\n\nThe standard defence is an **external ID**: a unique secret-ish value the vendor generates per customer, which I require in the trust policy through the `sts:ExternalId` condition. The vendor must supply it when assuming, so a different customer cannot make the call on my behalf.\n\nBeyond that I'd keep the role read-only and narrow, such as `cloudwatch:GetMetricData` and `ListMetrics`, add a **permissions boundary** or SCP so nobody can later widen it into something dangerous, and cap session duration. I'd pin the principal to the vendor's specific role rather than the account root, and watch `AssumeRole` events in CloudTrail so I'd notice unexpected use.\n\nFor AWS services acting on my behalf, the equivalent is `aws:SourceArn` and `aws:SourceAccount` conditions in resource policies. I'd review all third-party roles quarterly.",
          keyPoints: [
            'Names the confused deputy problem',
            'ExternalId condition per customer in the trust policy',
            'Narrow read-only permissions plus boundary or SCP',
            'Trust the vendor role, not the account root; monitor AssumeRole',
            'aws:SourceArn and SourceAccount for AWS service principals',
          ],
        },
        {
          id: 'sec-iam-guardrails-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the trust policy condition.',
          interviewer: 'Complete the Terraform condition so the vendor must present the agreed external ID.',
          lang: 'hcl',
          template:
            'Condition = {\n  ___ = {\n    "___" = "7f3a9c1e-vendor-acme-prod"\n  }\n}',
          blanks: [['StringEquals'], ['sts:ExternalId']],
          explanation:
            'StringEquals on the sts:ExternalId condition key makes AssumeRole succeed only when the caller passes the matching ExternalId parameter. It is not a password; its job is to stop a third party being tricked into using its access on behalf of the wrong customer.',
        },
        {
          id: 'sec-iam-guardrails-3',
          kind: 'mcq',
          bridge: 'Now a subtler one. A developer role has iam:PassRole and ec2:RunInstances.',
          interviewer:
            'Why is iam:PassRole on Resource * a privilege escalation risk?',
          options: [
            {
              text: 'It allows the holder to delete roles',
              why: 'PassRole does not delete anything. It lets you hand a role to a service.',
            },
            {
              text: 'The holder can launch a service resource, such as an EC2 instance or Lambda, with a more powerful role and then use that resource to act with those permissions',
              why: 'PassRole is how you give a role to a service. If any admin-level role can be passed, you can attach it to a resource you control and use its credentials, so scope PassRole to specific role ARNs and to the intended service with iam:PassedToService.',
            },
            {
              text: 'It disables MFA for the role',
              why: 'PassRole has no relationship to MFA settings.',
            },
            {
              text: 'It lets the holder read all secrets',
              why: 'Reading secrets needs its own permissions. The risk is indirect, through the powerful role the resource runs as.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-iam-guardrails-4',
          kind: 'open',
          bridge: 'Right. So how do you stop people widening permissions in a big organisation?',
          interviewer:
            'We have 80 accounts and teams manage their own IAM. How do you ensure nobody can grant themselves admin or disable logging?',
          modelAnswer:
            "I'd use layered guardrails that don't depend on every team being careful. At the top, **Service Control Policies** in AWS Organizations set the maximum permissions for each account, regardless of what its admins attach. SCPs can deny disabling CloudTrail or GuardDuty, leaving the organisation, using unapproved regions, creating IAM users with access keys, or removing the guardrails themselves. Remember that SCPs never grant anything, they only filter, and they do not apply to the management account, so I keep workloads out of it.\n\nInside accounts, **permissions boundaries** cap what roles created by delegated admins can have, so a team can create roles for its services but never above the boundary. I'd require the boundary on role creation using a condition on `iam:PermissionsBoundary`.\n\nThen detection: Access Analyzer, Config rules and CloudTrail alerts for IAM changes, with an automated ticket to the owner. Infrastructure changes go through pipelines that run policy checks before apply.\n\nThe trade-off is friction and debuggability: SCP denials are confusing without good error documentation, so I'd publish a guide and test changes on one OU first. I'd track the number of non-compliant findings and the time to remediation.",
          keyPoints: [
            'SCPs set account ceilings and protect logging and guardrails',
            'SCPs filter and never grant',
            'Permissions boundaries for delegated role creation',
            'Detective controls: Access Analyzer, Config, CloudTrail alerts',
            'Staged rollout by OU and measured remediation time',
          ],
        },
      ],
      takeaway:
        'Trust is also a permission. Use external IDs and source conditions against confused deputies, scope PassRole, and wrap accounts in SCPs and boundaries.',
    },

    // ───────────────────────── L. Workload identity and zero trust ─────────────────────────
    {
      id: 'sec-zero-trust',
      title: 'Workload identity, SPIFFE and zero trust',
      level: 'deep',
      setup:
        'The last round. The interviewer asks about service-to-service trust inside a microservices platform that currently relies on the private network being safe.',
      steps: [
        {
          id: 'sec-zero-trust-1',
          kind: 'open',
          interviewer:
            'Our internal services trust any caller on the private network, so the payments API has no authentication. A pen tester says that is a problem. Why, and what would you replace it with?',
          modelAnswer:
            "Network location is a weak identity. Once an attacker gets one foothold, a compromised pod, a leaked VPN credential or an SSRF bug, they sit inside the trusted zone and every internal service accepts them. IP addresses also don't say which workload is calling, and they are reused and shared in cloud environments. That's the core of **zero trust**: never grant trust just because of where a request comes from; authenticate and authorise every call.\n\nI'd give each workload a cryptographic identity and use **mutual TLS**, so both sides prove who they are. A service mesh such as Istio or Linkerd can issue short-lived certificates per workload automatically and enforce mTLS without app changes. On top of authentication I'd add authorisation policy, for example only the orders service identity may call the payments API's charge endpoint.\n\nThe trade-offs are operational: certificate issuance and rotation, mesh upgrades, sidecar overhead and harder debugging. I'd roll out in permissive mode first, watch which calls are still plaintext, then switch to strict. I'd measure the percentage of traffic over mTLS, policy denials, and certificate expiry incidents.",
          keyPoints: [
            'Network location is not identity; one foothold defeats the perimeter',
            'Zero trust: authenticate and authorise every request',
            'Per-workload cryptographic identity with mTLS',
            'Mesh automates short-lived certificates and policy',
            'Permissive-to-strict rollout and traffic coverage metrics',
          ],
        },
        {
          id: 'sec-zero-trust-2',
          kind: 'oneword',
          bridge: 'Good. You said cryptographic identity. In SPIFFE vocabulary, what is the document that proves it?',
          interviewer: 'In SPIFFE, what is the short-lived identity document, an X.509 certificate or a JWT, issued to a workload called? Give the three-or-four-letter acronym.',
          accepted: ['SVID', 'SVIDs', 'X509-SVID', 'JWT-SVID'],
          explanation:
            'A SPIFFE Verifiable Identity Document (SVID) carries the workload SPIFFE ID, for example spiffe://example.org/ns/payments/sa/api, in either an X.509 certificate or a JWT. SPIRE is the common implementation that attests workloads and issues SVIDs.',
        },
        {
          id: 'sec-zero-trust-3',
          kind: 'mcq',
          bridge: 'Right. And how does a system decide to hand an SVID to a workload at all?',
          interviewer:
            'In SPIRE, how does the server decide that a given process is entitled to a particular SPIFFE ID?',
          options: [
            {
              text: 'The workload sends a password it was built with',
              why: 'Baking a password into an image recreates the shared-secret problem that workload identity is meant to remove.',
            },
            {
              text: 'Attestation: the node is attested first, and the agent then attests workloads using properties such as Kubernetes namespace, service account or Unix user, matched against registration entries',
              why: 'Identity is derived from verifiable properties of the platform, not from something the workload simply asserts, so the entitlement follows where and what the workload actually is.',
            },
            {
              text: 'Anything on the same subnet is given the same SPIFFE ID',
              why: 'Subnet membership is exactly the network-location trust that zero trust rejects.',
            },
            {
              text: 'An operator signs each certificate by hand',
              why: 'Manual signing does not scale and defeats short lifetimes. SPIRE automates issuance and rotation.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sec-zero-trust-4',
          kind: 'open',
          bridge: 'Fine. Last question, since this is an interview about judgement.',
          interviewer:
            'Is a service mesh always the right way to get workload identity? When would you not use one?',
          modelAnswer:
            "No. A mesh buys uniform mTLS, identity-based policy and telemetry without changing application code, but it brings real costs: an extra proxy per pod or per node, added latency and memory, a control plane to upgrade, and one more layer to debug when requests fail. For a handful of services or a small team that cost may exceed the benefit.\n\nAlternatives exist. I could use **SPIRE with libraries** so the service itself does mTLS using SVIDs, or rely on **cloud-native identity** such as IAM auth between AWS services, or use platform features like Kubernetes `NetworkPolicy` plus service-account tokens validated by the receiver. For public-facing or cross-organisation calls, standard OAuth 2.0 client credentials or signed JWTs may be a better fit than mTLS.\n\nI'd choose a mesh when there are many services, polyglot stacks, and compliance demanding encryption and authenticated calls everywhere. I'd skip it for small systems and start with network policy and an authenticated gateway. Either way I'd keep `NetworkPolicy` as defence in depth, since identity and network controls complement each other.\n\nI'd decide by measuring added latency, operational toil, and the share of services covered by authenticated calls.",
          keyPoints: [
            'Mesh benefits: uniform mTLS, policy and telemetry without code changes',
            'Costs: proxies, latency, control plane operations, debugging',
            'Alternatives: SPIRE libraries, cloud-native auth, OAuth or JWT',
            'Choose by scale, polyglot stacks and compliance',
            'Keep network policy as defence in depth',
          ],
        },
      ],
      takeaway:
        'Trust identity, not network position. SPIFFE gives workloads verifiable short-lived identities, and a mesh is one way to enforce them, not the only way.',
    },

    // ───────────────────────── M. Stolen AWS credentials ─────────────────────────
    {
      id: 'sec-cred-incident',
      title: 'Stolen AWS credentials at 3 a.m.',
      level: 'core',
      setup:
        'You are on call. GuardDuty fires a finding that credentials from one of your EC2 instance roles are being used from an IP address outside AWS.',
      steps: [
        {
          id: 'sec-cred-incident-1',
          kind: 'open',
          interviewer:
            'GuardDuty says the temporary credentials of an instance role are being used from an unknown external IP. What do you do in the first thirty minutes, and why is deleting the access key not an option here?',
          modelAnswer:
            "There is no long-lived access key to delete. These are STS session credentials, so the move is to **revoke the sessions**: in the IAM console, \"Revoke active sessions\" on the role attaches an inline deny policy with an `aws:TokenIssueTime` condition, so every token issued before now is rejected while new sessions from the legitimate instance still work.\n\nThen I scope what the attacker did. In CloudTrail I filter on the session's access key ID (it starts with `ASIA`) or the role session name, and look at everything after the first foreign IP: `iam:Create*` and `AttachUserPolicy` for persistence, `sts:AssumeRole` hops into other accounts, `ec2:RunInstances` in odd regions, S3 reads if data events are on, and `GetSecretValue`. If they created IAM users or keys, those survive the revocation, so I delete them.\n\nThird, find the leak. Was it SSRF against IMDSv1, a stolen container, a dumped environment? I'd quarantine or replace the instance rather than clean it, and enforce IMDSv2 afterwards. Finally I rotate any secret the role could read, because I have to assume they were read.\n\nI'd measure time from finding to revocation, and I'd practise this as a runbook, because nobody remembers the deny-policy trick at 3 a.m.",
          keyPoints: [
            'Role sessions cannot be deactivated like an IAM user key; revoke sessions with an aws:TokenIssueTime deny',
            'Scope with CloudTrail by access key ID or session name, looking for persistence and role hops',
            'Delete persistence the attacker created, since it survives revocation',
            'Find and fix the leak path, replace the host, enforce IMDSv2',
            'Rotate anything the role could read; track time to revoke',
          ],
        },
        {
          id: 'sec-cred-incident-2',
          kind: 'mcq',
          bridge: 'Good. Let me check you pick the right lever for the credential type.',
          interviewer:
            'The stolen credentials were issued by AssumeRole and are valid for another 50 minutes. Which action actually invalidates them?',
          options: [
            {
              text: 'Deactivate the access key shown in the CloudTrail event',
              why: 'Temporary keys beginning with ASIA belong to a session, not to an IAM user, so there is nothing to deactivate. That works for AKIA keys only.',
            },
            {
              text: 'Delete the EC2 instance',
              why: 'The credentials already left the instance. Terminating it does not stop anyone using the copied token until it expires.',
            },
            {
              text: 'Add a deny to the role for sessions issued before now, using aws:TokenIssueTime',
              why: 'This is what Revoke active sessions does. Every token issued earlier is denied, while sessions created after the cutoff are unaffected.',
            },
            {
              text: 'Wait; one hour is short enough',
              why: 'An attacker can do a great deal in an hour, including creating persistence that outlives the session.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sec-cred-incident-3',
          kind: 'code-fill',
          bridge: 'Right. Write the revocation policy you would attach to the role.',
          interviewer: 'Complete the inline policy statement so it denies every session issued before the given time.',
          lang: 'text',
          template:
            '{\n  "Effect": "Deny",\n  "Action": "*",\n  "Resource": "*",\n  "Condition": {\n    "___": {\n      "___": "2026-12-12T03:00:00Z"\n    }\n  }\n}',
          blanks: [['DateLessThan'], ['aws:TokenIssueTime']],
          explanation:
            'DateLessThan on aws:TokenIssueTime matches any session whose token was issued before the timestamp, which is exactly the set the attacker could hold. New sessions get a later issue time and pass. Remove the policy afterwards or it will linger as a confusing deny.',
        },
        {
          id: 'sec-cred-incident-4',
          kind: 'oneword',
          bridge: 'Fine. Last, what raised the alarm in the first place?',
          interviewer: 'Which AWS managed threat detection service flags instance credentials being used from outside AWS?',
          accepted: ['GuardDuty', 'Amazon GuardDuty', 'AWS GuardDuty'],
          explanation:
            'GuardDuty has findings for instance credential exfiltration, where credentials issued to an instance are used from another IP. It works from CloudTrail, VPC flow and DNS logs, so it needs to be on in every account and region you use, with findings routed to a pager.',
        },
      ],
      takeaway:
        'Temporary credentials are revoked by session cutoff, not by deleting a key. Scope with CloudTrail, remove persistence, fix the leak path, then rotate what was reachable.',
    },

    // ───────────────────────── N. Kubernetes Secrets ─────────────────────────
    {
      id: 'sec-k8s-secrets',
      title: 'Kubernetes Secrets: etcd, RBAC and blast radius',
      level: 'core',
      setup:
        'A cluster security review. The auditor asks how well the Secrets in your Kubernetes cluster are actually protected.',
      steps: [
        {
          id: 'sec-k8s-secrets-1',
          kind: 'open',
          interviewer:
            'Are Kubernetes Secrets secure by default? Tell me where they can be read from and what you would harden.',
          modelAnswer:
            "Not really. A Secret is base64 in etcd, and unless **encryption at rest** is configured it sits in etcd and its backups in plaintext. On a self-managed cluster I'd configure an `EncryptionConfiguration` with a KMS provider so each value is envelope-encrypted; on a managed service such as EKS, GKE or AKS I'd check how it is encrypted by default and turn on customer-managed KMS keys if policy requires it. Check your version for the details.\n\nBut encryption at rest only protects against stolen disks and backups. The API server decrypts for anyone it authorises, so the bigger risk is **RBAC**. `list` and `watch` on secrets return the values, not just names, which surprises people. Anyone who can create a pod in a namespace can mount any Secret in it, and a `ClusterRoleBinding` with secrets access is a cluster-wide read. A compromised node also exposes the secrets of pods scheduled there.\n\nSo: minimal RBAC with no wildcard on secrets, `resourceNames` where possible, no secret access for CI service accounts that only need to deploy, audit logging at Metadata level for secret reads, and short-lived values from an external store (ESO, Vault) so that what leaks is already rotating.\n\nI'd check by running `kubectl auth can-i list secrets --as=...` for every service account, and scanning for bindings that grant it.",
          keyPoints: [
            'Base64 in etcd; encryption at rest with a KMS provider protects disks and backups only',
            'RBAC is the real boundary: list and watch expose values',
            'Pod create in a namespace implies read of its Secrets',
            'Audit logging and external stores with rotation',
            'Verify with kubectl auth can-i across service accounts',
          ],
          code: {
            lang: 'bash',
            caption: 'Who can read secrets cluster-wide? Start here.',
            source:
              'kubectl get clusterrolebindings -o json | jq -r \'.items[] | select(.roleRef.kind=="ClusterRole") | [.metadata.name, .roleRef.name] | @tsv\'\nkubectl auth can-i list secrets -A --as=system:serviceaccount:ci:deployer',
          },
        },
        {
          id: 'sec-k8s-secrets-2',
          kind: 'code-bug',
          bridge: 'Good. This ClusterRole was added so a dashboard could show deployment status. Review it.',
          interviewer: 'Which line gives the dashboard far more access than it needs?',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: rbac.authorization.k8s.io/v1\nkind: ClusterRole\nmetadata:\n  name: status-dashboard\nrules:\n  - apiGroups: [""]\n    resources: ["pods", "events", "secrets"]\n    verbs: ["get", "list", "watch"]',
          },
          bugLines: [7],
          explanation:
            'Listing secrets cluster-wide returns every value in every namespace, so a read-only dashboard becomes a credential dump if it is compromised. Drop secrets from the resources. If something really needs one Secret, grant get on it with resourceNames in a namespaced Role.',
          fixedSource:
            'apiVersion: rbac.authorization.k8s.io/v1\nkind: ClusterRole\nmetadata:\n  name: status-dashboard\nrules:\n  - apiGroups: [""]\n    resources: ["pods", "events"]\n    verbs: ["get", "list", "watch"]',
        },
        {
          id: 'sec-k8s-secrets-3',
          kind: 'mcq',
          bridge: 'Yes. Now the question auditors love to ask about etcd encryption.',
          interviewer:
            'You enable KMS encryption for Secrets in etcd. Which of these attacks does that mitigate?',
          options: [
            {
              text: 'A user with RBAC permission to get secrets reading them through the API',
              why: 'The API server decrypts transparently for authorised callers, so RBAC users still see plaintext. Encryption at rest does not change that.',
            },
            {
              text: 'Someone obtaining an etcd snapshot or the underlying disk without access to the KMS key',
              why: 'The stored values are ciphertext and need the KMS key to decrypt, so a stolen backup or volume does not reveal the Secrets.',
            },
            {
              text: 'A compromised pod that mounts the Secret as a volume',
              why: 'The kubelet delivers decrypted data to the pod, so the pod sees plaintext regardless.',
            },
            {
              text: 'A secret printed in application logs',
              why: 'That is an application leak, unrelated to how etcd stores the object.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Encryption at rest covers stolen disks; RBAC, audit and external rotating stores cover everything else. Treat list on secrets as read of all values.',
    },

    // ───────────────────────── O. KMS and envelope encryption ─────────────────────────
    {
      id: 'sec-kms-envelope',
      title: 'KMS, envelope encryption and key lifecycle',
      level: 'deep',
      setup:
        'A senior round on encryption in practice. The interviewer wants the mechanics, the access model, and what goes wrong operationally.',
      steps: [
        {
          id: 'sec-kms-envelope-1',
          kind: 'open',
          interviewer:
            'Explain envelope encryption with AWS KMS. Why not just call Encrypt on the data, and how does access to the key actually get decided?',
          modelAnswer:
            "KMS `Encrypt` only handles small payloads, around 4 KB, and I do not want to ship large data to KMS anyway. So I call `GenerateDataKey`, which returns a plaintext data key and the same key encrypted under my KMS key. I encrypt locally with AES-GCM, throw the plaintext key away, and store the encrypted data key next to the ciphertext. To read, I call `Decrypt` on the small encrypted key and decrypt locally. KMS never sees my data and the key material never leaves KMS.\n\nAccess is decided by the **key policy first**. IAM policies only matter if the key policy delegates to the account, which the default statement does; cross-account use needs both the key policy and the caller's IAM policy to allow. I also bind an **encryption context**, such as tenant ID, so a ciphertext only decrypts with the same context, and it appears in CloudTrail, which makes audit and conditions possible.\n\nOperationally: every Decrypt is an API call with a per-region request quota and a small per-request cost, so high-volume paths use caching of data keys or S3 bucket keys. Deleting a key is data loss, so I disable it first, watch for failures, and rely on the waiting period (7 to 30 days) before deletion. Check current pricing and quotas for your region.",
          keyPoints: [
            'GenerateDataKey: plaintext key used locally, encrypted key stored with data',
            'Encrypt is for small payloads; KMS never sees the bulk data',
            'Key policy is the root of authorisation; IAM works only if the key policy allows it',
            'Encryption context for binding and audit',
            'Quotas and cost at volume; disable before delete',
          ],
        },
        {
          id: 'sec-kms-envelope-2',
          kind: 'oneword',
          bridge: 'Good. You mentioned a value bound to the ciphertext. What is it called?',
          interviewer: 'What is the non-secret set of key-value pairs passed to KMS that must match on decrypt and is logged in CloudTrail called?',
          accepted: ['encryption context', 'encryptioncontext'],
          explanation:
            'The encryption context is additional authenticated data. It is not encrypted and not secret, but a Decrypt with a different context fails, and policies can require specific context values. It is also visible in CloudTrail, which helps audit who decrypted which tenant data.',
        },
        {
          id: 'sec-kms-envelope-3',
          kind: 'code-bug',
          bridge: 'Fine. A teammate wrote this envelope helper. What is wrong with it?',
          interviewer: 'Find the line that defeats the point of envelope encryption.',
          code: {
            lang: 'python',
            source:
              'import os, boto3\nfrom cryptography.hazmat.primitives.ciphers.aead import AESGCM\nkms = boto3.client("kms")\n\ndef seal(payload: bytes, key_id: str) -> dict:\n    dk = kms.generate_data_key(KeyId=key_id, KeySpec="AES_256")\n    nonce = os.urandom(12)\n    ct = AESGCM(dk["Plaintext"]).encrypt(nonce, payload, None)\n    return {"nonce": nonce, "ct": ct, "key": dk["Plaintext"]}',
          },
          bugLines: [9],
          explanation:
            'The record stores the plaintext data key next to the ciphertext, so anyone who reads the record can decrypt it without ever touching KMS. Store dk["CiphertextBlob"] instead and discard the plaintext. A further improvement is passing an EncryptionContext to generate_data_key and the matching associated data to AESGCM.',
          fixedSource:
            'import os, boto3\nfrom cryptography.hazmat.primitives.ciphers.aead import AESGCM\nkms = boto3.client("kms")\n\ndef seal(payload: bytes, key_id: str) -> dict:\n    dk = kms.generate_data_key(KeyId=key_id, KeySpec="AES_256")\n    nonce = os.urandom(12)\n    ct = AESGCM(dk["Plaintext"]).encrypt(nonce, payload, None)\n    return {"nonce": nonce, "ct": ct, "key": dk["CiphertextBlob"]}',
        },
        {
          id: 'sec-kms-envelope-4',
          kind: 'mcq',
          bridge: 'Right. Last, an operational decision.',
          interviewer:
            'Cost review finds a KMS key nobody recognises. A teammate wants to schedule its deletion today. What is the safest approach?',
          options: [
            {
              text: 'Schedule deletion with the minimum waiting period; it can always be restored',
              why: 'Once the waiting period ends the key material is gone and anything encrypted under it is unrecoverable. The waiting period is your only safety net, not something to minimise.',
            },
            {
              text: 'Disable the key, watch CloudTrail and alarms for failed Decrypt calls for a few weeks, then schedule deletion with a long waiting period',
              why: 'Disabling is reversible and surfaces hidden dependencies, such as old backups or rarely run jobs, before anything is destroyed.',
            },
            {
              text: 'Delete the key alias only',
              why: 'Aliases are just names. The key and its usage continue, and anything referring to the alias will break.',
            },
            {
              text: 'Rotate the key, which makes the old material unusable',
              why: 'Automatic rotation keeps old key material so previous ciphertext still decrypts. It does not invalidate anything.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Envelope encryption keeps bulk data out of KMS; the key policy decides access; disable before you delete because deletion is data loss.',
    },
  ],
}
