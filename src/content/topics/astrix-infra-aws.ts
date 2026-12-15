import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'astrix-infra-aws',
  number: 54,
  title: 'AstriX 6: Infrastructure with Terraform and AWS',
  tier: 'Projects',
  emoji: '☁️',
  blurb: 'VPC, ALB, ECS Fargate, CloudFront and S3, SSM and IAM.',
  chains: [
    {
      id: 'aws-overview',
      title: 'What AstriX runs on AWS',
      level: 'warmup',
      setup:
        "An interviewer opens your resume at the AstriX line that says 'Terraform on AWS'. They want the whole picture first, then they will test whether you know what is and is not in the repo.",
      steps: [
        {
          id: 'aws-overview-1',
          kind: 'open',
          interviewer: 'Give me the one-minute tour. What does AstriX run on AWS, and what does a browser request touch?',
          modelAnswer:
            "There is one environment, dev, in us-east-1, built from nine local Terraform modules. The React app is built by Vite, sits in a private S3 bucket, and CloudFront serves it using an origin access control. The Express API runs as containers on ECS Fargate in private subnets, behind an internet-facing Application Load Balancer in public subnets.\n\nSecrets live in SSM Parameter Store as SecureStrings under a customer-managed KMS key, and GitHub Actions deploys through OIDC, so there are no long-lived AWS keys. Postgres and Redis are not AWS resources here. The backend reads their URLs from SSM and reaches external managed services through the NAT gateway.\n\nSo a page load goes browser to CloudFront to S3, and an API call goes browser straight to the ALB, then to a task on port 3000. If pushed: I verified with grep that there is no RDS, WAF, VPC endpoint or Route 53 zone in the code.",
          keyPoints: [
            'Single dev environment in us-east-1, nine modules composed in one root',
            'Frontend path: CloudFront + OAC to a private S3 bucket',
            'API path: ALB in public subnets to Fargate tasks in private subnets, not through CloudFront',
            'Postgres and Redis are external (the setup guide names Neon), reached via NAT',
            'Names what is absent: RDS, WAF, VPC endpoints, Route 53 zone',
            '[confirm: whether this environment is still deployed and who pays for it]',
          ],
          code: {
            lang: 'text',
            caption: 'The two request paths. The API does not go through CloudFront.',
            source: `Browser --HTTPS--> CloudFront --OAC/SigV4--> S3 (private)   static SPA
Browser --HTTPS--> ALB (public subnets) --HTTP:3000--> Fargate task (private subnets)
Task --egress--> NAT --> Internet: Neon Postgres, Redis, Google OAuth, Resend`,
          },
        },
        {
          id: 'aws-overview-2',
          kind: 'mcq',
          bridge: 'Good. Now a trap: which of these does your Terraform actually create?',
          interviewer: 'Which of these is NOT created by the AstriX Terraform?',
          options: [
            { text: 'An RDS or ElastiCache instance', why: 'Correct: the repo has no aws_db_instance or aws_elasticache resources. DATABASE_URL and REDIS_URL point at external services.' },
            { text: 'An ECR repository with scan-on-push', why: 'It is created by the ecr module, so this is not the answer.' },
            { text: 'A CloudFront distribution with an origin access control', why: 'The cloudfront_s3 module creates both, so this is not the answer.' },
            { text: 'A customer-managed KMS key for SSM parameters', why: 'The parameter-store module creates the key, with rotation enabled, so this is not the answer.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aws-overview-3',
          kind: 'oneword',
          bridge: 'Right, the data tier is external. Next, a Fargate detail.',
          interviewer: 'The ALB target group for a Fargate service must use which target type: instance, ip or lambda?',
          accepted: ['ip', 'target_type ip', 'type ip'],
          explanation:
            'Fargate tasks use awsvpc networking, so each task has its own ENI and private IP. There is no EC2 instance to register, so the target group registers task IPs (target_type = "ip"). ECS registers and deregisters them through the service load_balancer block.',
        },
        {
          id: 'aws-overview-4',
          kind: 'open',
          bridge: 'You said the browser calls the ALB directly. That looks unusual.',
          interviewer: 'Why does the browser talk to the ALB directly instead of putting the API behind CloudFront?',
          modelAnswer:
            "Honestly it started as a decision and became a limitation. An earlier revision had an /api/* behaviour on CloudFront pointing at the ALB. It was removed because caching and forwarding cookie-authenticated responses at the edge risks one user's response reaching another, and it complicates cookies.\n\nThe cost is real: the API is exposed on a shared elb.amazonaws.com hostname, it is cross-site from the SPA so it needs CORS and SameSite=None cookies, there is no WAF in front of it, and because there is no custom domain I can only offer a self-signed certificate on the ALB, which browsers do not trust.\n\nWhat I would do next is buy a domain, put the API on api.example.com with a DNS-validated ACM cert, and optionally front it with CloudFront using a cache policy that disables caching and forwards the cookie and authorization headers. Gap I name first: the module still exports an api_url_via_cloudfront output for a route that no longer exists.",
          keyPoints: [
            'Earlier /api/* behaviour was removed because of caching and cookie risks',
            'Consequences: cross-site cookies and CORS, no edge WAF, untrusted self-signed cert',
            'Fix path: real domain, ACM cert, optionally CloudFront with caching disabled for the API',
            'Names the stale api_url_via_cloudfront output as a leftover',
          ],
        },
      ],
      takeaway:
        'Be able to draw the two paths and say which pieces are not in AWS. Naming the gaps (external data tier, no WAF, direct ALB exposure) before they are found is the strength.',
    },
    {
      id: 'aws-vpc-nat',
      title: 'VPC, subnets and the NAT decision',
      level: 'warmup',
      setup: 'The interviewer wants to know whether you understand networking, or just copied a module.',
      steps: [
        {
          id: 'aws-vpc-nat-1',
          kind: 'open',
          interviewer: 'What makes a subnet public or private in your VPC, and how did you lay out the CIDRs?',
          modelAnswer:
            "A subnet is public because its route table has a default route, 0.0.0.0/0, to an internet gateway. Private subnets send 0.0.0.0/0 to a NAT gateway instead. Nothing on the subnet object itself says public or private.\n\nThe VPC is 10.0.0.0/16. Public subnets are 10.0.1.0/24 and 10.0.2.0/24 and hold the ALB nodes and the NAT. Private subnets are 10.0.10.0/24 and 10.0.20.0/24 and hold the Fargate tasks, one subnet per AZ. Each /24 has 251 usable addresses because AWS reserves five. Every Fargate task takes one ENI address, so even a rolling deploy at 200 percent of four tasks is nowhere near the limit.\n\nThe local VPC route wins by longest prefix, so ALB to task traffic never touches the NAT or the internet gateway. If pushed: I left room, like 10.0.30.0/24, for database subnets later, since you cannot resize a subnet.",
          keyPoints: [
            'Public means a route to an IGW, not a flag on the subnet',
            '10.0.0.0/16 VPC, two public /24 and two private /24 across two AZs',
            '251 usable IPs per /24, one ENI per Fargate task',
            'Local route wins by longest prefix, so intra-VPC traffic skips NAT',
          ],
          code: {
            lang: 'hcl',
            caption: 'infra/modules/networking/main.tf: the NAT lives in a public subnet and private routes point at it.',
            source: `resource "aws_nat_gateway" "main" {
  count         = local.nat_gateway_count
  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = aws_subnet.public[count.index].id
  depends_on    = [aws_internet_gateway.main]
}`,
          },
        },
        {
          id: 'aws-vpc-nat-2',
          kind: 'mcq',
          bridge: 'You said 251. Let me check that.',
          interviewer: 'How many usable IPv4 addresses does a /24 subnet have in a VPC?',
          options: [
            { text: '256', why: 'That is the raw count. AWS reserves the first four addresses and the last one in every subnet.' },
            { text: '254', why: 'That is the classic on-premises answer (minus network and broadcast). AWS reserves three more.' },
            { text: '251', why: 'Correct: network address, VPC router, DNS, one reserved for future use, and the broadcast address are reserved.' },
            { text: '250', why: 'Close, but only five are reserved, not six.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'aws-vpc-nat-3',
          kind: 'code-fill',
          bridge: 'Fine. Show me the route that makes a subnet private.',
          interviewer: 'Complete the route so private subnets send internet-bound traffic through the NAT gateway.',
          lang: 'hcl',
          template: `resource "aws_route" "private_nat" {
  route_table_id         = aws_route_table.private[0].id
  destination_cidr_block = "___"
  ___                    = aws_nat_gateway.main[0].id
}`,
          blanks: [['0.0.0.0/0'], ['nat_gateway_id']],
          explanation:
            'The default route 0.0.0.0/0 targets the NAT gateway through nat_gateway_id. The public equivalent uses gateway_id with the internet gateway.',
        },
        {
          id: 'aws-vpc-nat-4',
          kind: 'open',
          bridge: 'You use a single NAT. Defend that.',
          interviewer: 'You have one NAT gateway for two AZs. Defend it, and tell me what you would change.',
          modelAnswer:
            "A NAT gateway costs roughly 32 dollars a month plus per-GB processing, and this is a dev environment, so single_nat_gateway is true. The cost is that the NAT sits in AZ a. If AZ a fails, the private subnet in AZ b is healthy but loses all egress: new tasks cannot pull images, and running tasks cannot reach Neon, Redis, Google or SSM on restart. That is a single point of failure that defeats the two-AZ design.\n\nThe module already supports single_nat_gateway = false, which builds a NAT and EIP per AZ with one private route table per AZ. A precondition fails the plan if there are fewer public than private subnets.\n\nFor production I would use per-AZ NAT, and I would also consider VPC endpoints. Today every image layer, SSM fetch and log write goes through the NAT and pays per-GB processing. Interface endpoints cost money per AZ, so for a single small task they do not pay back; gateway endpoints for S3 are free.",
          keyPoints: [
            'Single NAT is a cost choice with an AZ-failure consequence',
            'single_nat_gateway = false gives per-AZ NAT and per-AZ route tables, guarded by a precondition',
            'No VPC endpoints exist, so ECR, SSM and Logs traffic all pays NAT processing',
            'Gateway endpoint for S3 is free, interface endpoints are billed per AZ and hour',
          ],
        },
      ],
      takeaway: 'Public equals IGW route. The single NAT is a deliberate cost trade with a known AZ-failure blast radius, and the module already has the switch.',
    },
    {
      id: 'aws-sg',
      title: 'Security groups: the real boundary',
      level: 'core',
      setup: 'The interviewer asks how the container is protected, given it is in a private subnet but the ALB is public.',
      steps: [
        {
          id: 'aws-sg-1',
          kind: 'open',
          interviewer: 'How do you make sure only the load balancer can reach the application containers?',
          modelAnswer:
            "The ECS tasks security group has one ingress rule: the app port, 3000, with the source set to the ALB's security group ID rather than a CIDR. That is the tiered security group pattern. The rule follows the ALB's network interfaces as it scales and changes IPs, and nothing else in the VPC, even in the same subnet, can reach the task.\n\nSecurity groups are stateful, so replies to allowed inbound flows are allowed automatically and I do not need ephemeral-port rules. The tasks have no public IPs and sit in private subnets, so there are two layers: no route in from the internet, and the SG on top.\n\nThe weak side is egress. Both groups allow all outbound. For the task that is pragmatic because Neon, Redis and Google are on arbitrary internet IPs, but a compromised container could exfiltrate anywhere. The ALB's egress could easily be tightened to the task SG on port 3000.",
          keyPoints: [
            'Ingress by security group reference, not CIDR',
            'Stateful: no return-traffic rules needed',
            'Private subnet and no public IP add a second layer',
            'Admits egress is all-open and the ALB egress could be tightened',
          ],
          code: {
            lang: 'hcl',
            caption: 'infra/modules/security/main.tf: the key boundary.',
            source: `ingress {
  description     = "App port from ALB"
  from_port       = var.app_port
  to_port         = var.app_port
  protocol        = "tcp"
  security_groups = [aws_security_group.alb.id]
}`,
          },
        },
        {
          id: 'aws-sg-2',
          kind: 'mcq',
          bridge: 'OK. Now compare that with the other control people mention.',
          interviewer: 'Which statement about security groups versus network ACLs is correct?',
          options: [
            { text: 'Security groups are stateless and evaluated in rule-number order', why: 'That describes NACLs. Security groups are stateful and evaluate all rules together.' },
            { text: 'Security groups are stateful, allow-only, attach to the ENI, and can reference other security groups', why: 'Correct. NACLs are stateless, attach to subnets, support deny rules and match only on CIDR.' },
            { text: 'Network ACLs can reference a security group ID as the source', why: 'NACL rules only take CIDR blocks.' },
            { text: 'Both are stateful, but NACLs apply per instance', why: 'NACLs apply at the subnet boundary and are stateless.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-sg-3',
          kind: 'code-bug',
          bridge: 'Here is a version a teammate proposed in review. Find the problem.',
          interviewer: 'A teammate simplified the tasks security group. What did they break?',
          code: {
            lang: 'hcl',
            caption: 'Proposed change to the ECS tasks security group.',
            source: `resource "aws_security_group" "ecs_tasks" {
  name   = "astrix-dev-ecs-tasks-sg"
  vpc_id = var.vpc_id

  ingress {
    description = "App port"
    from_port   = var.app_port
    to_port     = var.app_port
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/16"]
  }
}`,
          },
          bugLines: [10],
          explanation:
            'Allowing the whole VPC CIDR means anything in the VPC, not just the ALB, can reach the container on the app port, and a future bastion or Lambda would inherit access. Use security_groups = [aws_security_group.alb.id] so only the ALB can connect. Another subtle point: with no egress block, the AWS provider removes the default allow-all egress, so the task also could not pull images or reach Neon. The real file declares egress explicitly.',
          fixedSource: `resource "aws_security_group" "ecs_tasks" {
  name   = "astrix-dev-ecs-tasks-sg"
  vpc_id = var.vpc_id

  ingress {
    description     = "App port from ALB"
    from_port       = var.app_port
    to_port         = var.app_port
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}`,
        },
        {
          id: 'aws-sg-4',
          kind: 'open',
          bridge: 'Your groups have create_before_destroy. Why?',
          interviewer: 'Why do your security groups have create_before_destroy, and what happens without it?',
          modelAnswer:
            "Security group names must be unique in a VPC, and a group that is attached to a network interface cannot be deleted. If a change forces replacement, Terraform's default is destroy then create. It would try to delete the old group while the ALB or tasks still use it and fail with a dependency violation, or leave a window with no group.\n\nWith create_before_destroy, Terraform creates the new group first, updates dependents to point at it, and only then deletes the old one. The catch is the unique name: if the name is fixed, the new and old groups collide, so for groups that need this you usually use name_prefix. I would check that before trusting it.\n\nIf pushed: replacement of the tasks security group is rare, because most changes, such as adding a rule, update in place. I still keep the lifecycle rule because the failure mode is an outage rather than an error message.",
          keyPoints: [
            'SG in use by an ENI cannot be deleted; names are unique per VPC',
            'create_before_destroy swaps in the new group before deleting the old',
            'Fixed names can collide, name_prefix is the usual workaround [confirm: whether the module uses name or name_prefix]',
            'Most SG edits are in-place so replacement is rare',
          ],
        },
      ],
      takeaway: 'SG-to-SG references are the boundary; know stateful vs stateless, and say plainly that egress is wide open.',
    },
    {
      id: 'aws-alb-health',
      title: 'ALB, target group and health-check arithmetic',
      level: 'core',
      setup: 'An interviewer will pick one number from your target group and ask you what it means in seconds.',
      steps: [
        {
          id: 'aws-alb-health-1',
          kind: 'open',
          interviewer: 'Your health check is 30 seconds interval, healthy 2, unhealthy 3. How long until a bad task stops getting traffic, and how long until a new one starts?',
          modelAnswer:
            "A target is taken out of service after the unhealthy threshold of consecutive failures, so three failures at thirty seconds is about 90 seconds of exposure. A new target must pass two consecutive checks, so about 60 seconds before it is healthy in the ALB's eyes. These are approximate because the interval is approximate and the checks are per load balancer node.\n\nOn top of that the ECS service has a 60 second health check grace period: for the first minute after a task starts, ECS ignores unhealthy results from the load balancer and the container health check, so a slow-starting Node process is not killed before it is ready.\n\nIf I wanted faster detection I would shorten the interval and threshold, accepting more health-check traffic, and note that AWS defaults are different from mine: 30 second interval, but healthy 5 and unhealthy 2.",
          keyPoints: [
            'Detection time is roughly unhealthy_threshold times interval, about 90 s here',
            'Recovery is healthy_threshold times interval, about 60 s here',
            'Service grace period of 60 s ignores health failures after task start',
            'Knows AWS default thresholds differ (healthy 5, unhealthy 2) from the repo settings',
          ],
          code: {
            lang: 'hcl',
            caption: 'infra/modules/alb/main.tf: the target group health check.',
            source: `health_check {
  enabled             = true
  healthy_threshold   = 2
  unhealthy_threshold = 3
  timeout             = 5
  interval            = 30
  path                = var.health_check_path
  matcher             = "200-299"
}`,
          },
        },
        {
          id: 'aws-alb-health-2',
          kind: 'oneword',
          bridge: 'Now the extreme case.',
          interviewer: 'When every registered target is unhealthy, an ALB does not return an error immediately. It routes to all targets anyway. What is that behaviour called: fail ___?',
          accepted: ['open', 'fail open', 'fails open'],
          explanation:
            'AWS documents this as fail-open: if all targets in all enabled AZs are unhealthy, the load balancer routes to all of them regardless of health. It avoids a hard blackout but sends users to broken backends, which matters for a deep /health check.',
        },
        {
          id: 'aws-alb-health-3',
          kind: 'mcq',
          bridge: 'You changed deregistration delay. Why?',
          interviewer: 'Your target group sets deregistration_delay = 30. What is the default, and what is the trade-off of lowering it?',
          options: [
            { text: 'Default 300 s. Lower values speed up rolling deploys but cut off in-flight requests longer than the delay', why: 'Correct. The task must also handle SIGTERM and finish requests inside the window.' },
            { text: 'Default 30 s. Lowering it has no downside', why: 'The default is 300 seconds, and a short delay can cut long requests.' },
            { text: 'Default 60 s. It only affects health checks', why: 'It controls connection draining after deregistration, not health checking.' },
            { text: 'Default 0 s. It is only used for blue/green', why: 'It applies to every deregistration, including normal rolling updates.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aws-alb-health-4',
          kind: 'code-fill',
          bridge: 'Last piece. Port 80 should not serve plaintext.',
          interviewer: 'Fill in the port 80 listener action that permanently redirects to HTTPS.',
          lang: 'hcl',
          template: `default_action {
  type = "redirect"

  redirect {
    port        = "___"
    protocol    = "HTTPS"
    status_code = "___"
  }
}`,
          blanks: [['443'], ['HTTP_301']],
          explanation:
            'A permanent redirect to port 443 uses status_code HTTP_301. The module wraps this in dynamic blocks so that exactly one default_action exists depending on redirect_http_to_https.',
        },
      ],
      takeaway: 'Convert every health-check number into seconds, remember fail-open, and know the draining trade-off.',
    },
    {
      id: 'aws-tls-acm',
      title: 'TLS on the ALB: a self-signed cert and the fix',
      level: 'core',
      setup: 'The interviewer notices you have HTTPS on the ALB but no domain. They suspect a problem.',
      steps: [
        {
          id: 'aws-tls-acm-1',
          kind: 'open',
          interviewer: 'You terminate HTTPS on the ALB without a custom domain. Where does the certificate come from, and what is wrong with it?',
          modelAnswer:
            "You cannot get an ACM public certificate for an elb.amazonaws.com name, because you cannot prove you own AWS's domain. So the acm module generates a self-signed RSA-4096 certificate with the tls provider and imports it into ACM so the listener can attach it.\n\nThere are several problems. Browsers do not trust a self-signed issuer, so a fetch from the CloudFront-served SPA to the API fails unless someone manually accepted the cert for that origin. The cert has only a Common Name and no subject alternative name, and modern browsers validate against SANs. Imported certificates are not auto-renewed, it expires in 365 days, and the private key is stored in Terraform state.\n\nSo HTTPS works for curl -k and smoke tests, not for real users. The proper fix is a domain, a DNS-validated ACM certificate, and the API at something like api.example.com. I would say plainly that the dormant custom-domain path in the module is built but never exercised.",
          keyPoints: [
            'ACM cannot issue certs for AWS-owned hostnames',
            'Self-signed + imported means untrusted, CN-only, no auto-renew, key in state',
            'HTTPS is fine for curl -k but not for browser fetch from the SPA',
            'Real fix: domain + DNS-validated ACM cert; the module path exists but is dormant',
          ],
        },
        {
          id: 'aws-tls-acm-2',
          kind: 'mcq',
          bridge: 'You mentioned ACM. Which region?',
          interviewer: 'When you later add a custom domain to CloudFront, in which region must its ACM certificate live?',
          options: [
            { text: 'The same region as the S3 bucket', why: 'CloudFront is global and has its own requirement, independent of the bucket region.' },
            { text: 'us-east-1 (N. Virginia)', why: 'Correct. CloudFront only reads viewer certificates from us-east-1. An ALB certificate must be in the ALB region, which is also us-east-1 here.' },
            { text: 'Any region, ACM replicates automatically', why: 'ACM certificates are regional and are not replicated.' },
            { text: 'eu-west-1, because of GDPR edge locations', why: 'There is no such rule; the requirement is us-east-1.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-tls-acm-3',
          kind: 'open',
          bridge: 'Say you buy a domain tomorrow. Walk me through the Terraform.',
          interviewer: 'Walk me through the Terraform for a DNS-validated certificate on a Route 53 zone you already own.',
          modelAnswer:
            "Three resources. First aws_acm_certificate with domain_name, validation_method DNS, and create_before_destroy so a replacement does not strand the listener. Second, aws_route53_record with for_each over the certificate's domain_validation_options, keyed by domain name, writing the validation CNAME with allow_overwrite and a short TTL. Third, aws_acm_certificate_validation with the certificate ARN and the list of record FQDNs, which blocks until ACM sees the records and issues the cert.\n\nThe important detail is that the listener must use the ARN from the validation resource, not the raw certificate resource, so Terraform waits for issuance before attaching it.\n\nI know our module gets this slightly wrong: its certificate_arn output returns the unvalidated certificate ARN. It is harmless today because the path is dormant, but I would fix it before enabling it. Once validated, ACM renews automatically as long as the validation CNAME stays in place.",
          keyPoints: [
            'aws_acm_certificate + route53 records via for_each + aws_acm_certificate_validation',
            'Use the validation resource output so the listener waits for issuance',
            'Names the module bug: output returns the unvalidated ARN',
            'Auto-renewal depends on the validation record remaining',
          ],
          code: {
            lang: 'hcl',
            caption: 'The validation resource is what the listener should consume.',
            source: `resource "aws_acm_certificate_validation" "api" {
  certificate_arn         = aws_acm_certificate.api.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}`,
          },
        },
        {
          id: 'aws-tls-acm-4',
          kind: 'code-bug',
          bridge: 'Show me you would catch that bug in review.',
          interviewer: 'This is the acm module output when the custom-domain path is on. What is wrong?',
          code: {
            lang: 'hcl',
            caption: 'Output of a custom-domain ACM module.',
            source: `resource "aws_acm_certificate" "custom_domain" {
  domain_name       = var.custom_domain_name
  validation_method = "DNS"
}

resource "aws_acm_certificate_validation" "custom_domain" {
  certificate_arn         = aws_acm_certificate.custom_domain.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}

output "certificate_arn" {
  value = aws_acm_certificate.custom_domain.arn
}`,
          },
          bugLines: [12],
          explanation:
            'The output exposes the certificate ARN directly, so a listener that consumes it has no dependency on validation completing and may attach a certificate that is still PENDING_VALIDATION. Output aws_acm_certificate_validation.custom_domain.certificate_arn instead, which only resolves after issuance.',
          fixedSource: `output "certificate_arn" {
  value = aws_acm_certificate_validation.custom_domain.certificate_arn
}`,
        },
      ],
      takeaway: 'The self-signed cert is the honest weak spot; know the ACM DNS-validation chain and why the validation resource ARN is the one to consume.',
    },
    {
      id: 'aws-ecs-model',
      title: 'ECS vocabulary, Fargate, and launch type',
      level: 'warmup',
      setup: 'A panelist from a platform team asks you to explain ECS as if they had only used Kubernetes.',
      steps: [
        {
          id: 'aws-ecs-model-1',
          kind: 'open',
          interviewer: 'Explain cluster, task definition, task and service. Why Fargate for this app?',
          modelAnswer:
            "A cluster is a logical grouping. A task definition is an immutable, versioned blueprint: image, CPU and memory, roles, environment and secrets, logging and health check. A task is one running instance of it. A service is the scheduler that keeps the desired number of tasks running, replaces failed ones, registers them with the ALB and runs deployments.\n\nFargate means AWS runs the compute: I pay per vCPU-second and GB-second for the size I request, and each task gets its own ENI in my subnet because it uses awsvpc networking. There are no nodes to patch or scale.\n\nFor this app, one stateless Express service, that is the smallest operational surface. EKS would add a control-plane fee and a lot of machinery for one service, and Lambda is a worse fit for connection-pooled Postgres and Redis clients. The trade-offs are higher unit price than EC2, no host access, and image pulls on every task start. Our task is 0.5 vCPU and 1 GB.",
          keyPoints: [
            'Definitions: cluster, task definition (immutable revisions), task, service',
            'Fargate: serverless compute, awsvpc ENI per task, pay per vCPU and GB size',
            'Why not EKS or Lambda for one stateless service',
            'Trade-offs: higher unit price, no host access, image pull on each start',
          ],
        },
        {
          id: 'aws-ecs-model-2',
          kind: 'oneword',
          bridge: 'You said awsvpc. Name it precisely.',
          interviewer: 'Which ECS network mode is required for Fargate tasks?',
          accepted: ['awsvpc', 'aws vpc'],
          explanation:
            'Fargate requires awsvpc: each task gets its own elastic network interface, private IP and security groups. That is why the service config takes subnets and security groups and the target group uses target_type ip.',
        },
        {
          id: 'aws-ecs-model-3',
          kind: 'mcq',
          bridge: 'Your cluster registers FARGATE and FARGATE_SPOT. Let me test something subtle.',
          interviewer: 'The cluster has a default capacity provider strategy (FARGATE, weight 1, base 1) but the service sets launch_type = "FARGATE". Which one applies?',
          options: [
            { text: 'The cluster default strategy, because the cluster is the source of truth', why: 'The default strategy is only used when the service specifies neither launch type nor strategy.' },
            { text: 'The service launch_type; the cluster default strategy is not used, so Spot weights have no effect', why: 'Correct. A service uses either launchType or capacityProviderStrategy, and specifying a launch type means the strategy must be omitted.' },
            { text: 'Both are merged, with Spot used for the base count', why: 'They are mutually exclusive on a service.' },
            { text: 'Terraform raises an error at plan time', why: 'It is valid; the settings simply do nothing together.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-ecs-model-4',
          kind: 'open',
          bridge: 'So the Spot variables are decorative. How would you really use Spot?',
          interviewer: 'What would it take to run part of this service on Fargate Spot, and what are the risks?',
          modelAnswer:
            "I would remove launch_type from the service and give it a capacity_provider_strategy: for example a base of one or two on FARGATE so there is always on-demand capacity, and a weight split sending the rest to FARGATE_SPOT. Both providers are already registered on the cluster.\n\nThe risk is interruption: Spot capacity can be reclaimed with a short warning, roughly two minutes as documented, and the app must handle SIGTERM within that window. So I would only do it with desired count of at least two so one interruption does not take the service down, rely on the deployment circuit breaker, and make sure the graceful shutdown drains requests. Discount is large, often cited as up to about 70 percent, but I would quote that as list-price marketing and measure the bill.\n\nFor a dev environment with one to two small tasks the savings are a few dollars, so I would not prioritise it over fixing the NAT and autoscaling floor.",
          keyPoints: [
            'Swap launch_type for capacity_provider_strategy with base and weight',
            'Keep an on-demand base so interruptions do not remove all capacity',
            'Needs graceful SIGTERM handling and desired count of at least 2',
            'Savings are small at this scale, priorities are elsewhere',
          ],
          code: {
            lang: 'hcl',
            caption: 'Sketch: capacity provider strategy on the service instead of launch_type.',
            source: `capacity_provider_strategy {
  capacity_provider = "FARGATE"
  base              = 1
  weight            = 1
}

capacity_provider_strategy {
  capacity_provider = "FARGATE_SPOT"
  weight            = 3
}`,
          },
        },
      ],
      takeaway: 'Know the four ECS nouns, awsvpc, and that launch_type bypasses the cluster strategy so the Spot knobs in the repo do nothing today.',
    },
    {
      id: 'aws-roles',
      title: 'Execution role versus task role',
      level: 'core',
      setup: 'IAM is the area interviewers probe hardest. Expect a trick about which role does what.',
      steps: [
        {
          id: 'aws-roles-1',
          kind: 'open',
          interviewer: 'Your task definition has two roles. What is the difference, and why not give the app the execution role?',
          modelAnswer:
            "The execution role is for the ECS and Fargate agent acting on my behalf before and around my code: pulling the image from ECR, writing logs through the awslogs driver, and fetching SSM parameters for the secrets block. The task role is what my application code gets through the container credentials endpoint when it calls the AWS SDK.\n\nBoth trust ecs-tasks.amazonaws.com, but they hold different permissions and go to different actors. If I gave the app the execution role, a compromised container could read every secret under the path and pull any image the role can reach. Separating them is plain least privilege.\n\nHere, the execution role has the AWS managed task execution policy plus an inline policy for SSM reads scoped to the astrix dev path and kms:Decrypt on one key. And honestly the right task role for this app is empty, because the backend makes no AWS API calls at all.",
          keyPoints: [
            'Execution role: ECR pull, logs, SSM secrets at start; used by the agent, not the code',
            'Task role: credentials for the application via the SDK',
            'Mixing them lets a compromised app read all secrets',
            'This app needs no task role permissions at all',
          ],
        },
        {
          id: 'aws-roles-2',
          kind: 'mcq',
          bridge: 'Concretely, which one needs the SSM permission?',
          interviewer: 'You inject DATABASE_URL using the container definition secrets block. Which role needs ssm:GetParameters (and kms:Decrypt for a customer-managed key)?',
          options: [
            { text: 'The task role, since the app reads the variable', why: 'The app never calls SSM here. The value arrives as an environment variable.' },
            { text: 'The execution role', why: 'Correct. The agent resolves secrets at task start using the execution role, and AWS documents ssm:GetParameters and kms:Decrypt for it.' },
            { text: 'The GitHub Actions deployment role', why: 'CI never reads these SecureStrings, and in this repo it has no kms:Decrypt.' },
            { text: 'The ECS service-linked role', why: 'That role manages ECS resources like ENIs, not secret injection.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-roles-3',
          kind: 'code-bug',
          bridge: 'Now read this task role statement the way an auditor would.',
          interviewer: 'The frontend bucket is astrix-dev-frontend. What is the risk in this statement?',
          code: {
            lang: 'hcl',
            caption: 'Task role inline policy (excerpt).',
            source: `{
  Sid    = "S3Access"
  Effect = "Allow"
  Action = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"]
  Resource = [
    "arn:aws:s3:::astrix-dev-*",
    "arn:aws:s3:::astrix-dev-*/*"
  ]
}`,
          },
          bugLines: [6, 7],
          explanation:
            'The prefix wildcard matches astrix-dev-frontend, so a compromised container could overwrite the SPA assets that CloudFront serves to every user (s3:PutObject). The backend uses no S3 at all, so the statement should not exist; if one is needed, name the exact bucket ARN and the minimum actions.',
          fixedSource: `{
  Sid      = "ReadUploads"
  Effect   = "Allow"
  Action   = ["s3:GetObject"]
  Resource = ["arn:aws:s3:::astrix-dev-uploads/*"]
}`,
        },
        {
          id: 'aws-roles-4',
          kind: 'open',
          bridge: 'So what would you ship instead?',
          interviewer: 'What would the least-privilege task role look like, and what changes if you later enable ECS Exec?',
          modelAnswer:
            "For the current backend, a task role with no policies, or no task role at all. It is Express, Postgres and Redis over the network, plus Resend over HTTPS, so there are no AWS SDK calls to authorise. I would delete the unused SNS, SQS, DynamoDB, X-Ray and S3 grants rather than comment on them, because unused permissions are free attack surface.\n\nIf I enabled ECS Exec for debugging, the task role would need the ssmmessages permissions, because Exec uses Systems Manager Session Manager channels from inside the task, and enable_execute_command on the service. I would add those only for the debugging window, scoped to that role, and log sessions, since Exec gives a shell inside production.\n\nThe broader point is that wildcard policy templates are convenient and quietly dangerous. I would also add a Terraform policy check such as tfsec or an IAM Access Analyzer review to catch unused access.",
          keyPoints: [
            'Empty task role for an app with no AWS API calls',
            'Delete unused grants rather than leaving a template',
            'ECS Exec needs ssmmessages permissions on the task role and enable_execute_command',
            'Review with tooling such as Access Analyzer or tfsec',
          ],
        },
      ],
      takeaway: 'Execution role is the platform, task role is your code; the task role here is over-granted and should be empty.',
    },
    {
      id: 'aws-secrets',
      title: 'Secrets: from SSM to the container',
      level: 'core',
      setup: 'A security-minded interviewer asks how secrets get into the running process and what happens when one changes.',
      steps: [
        {
          id: 'aws-secrets-1',
          kind: 'open',
          interviewer: 'Trace a secret such as DATABASE_URL from the repo to the running container.',
          modelAnswer:
            "Nothing sensitive is in git or the image. Terraform creates SSM Parameter Store SecureStrings under /astrix/dev/, encrypted with a customer-managed KMS key. The task definition has a secrets block mapping environment variable names to parameter ARNs with valueFrom.\n\nWhen a task starts, the ECS agent uses the execution role to call ssm:GetParameters, KMS decrypts through SSM, and the agent injects the values as plain environment variables into the container process. The container never holds SSM credentials for this, and neither the task role nor the CI role sees the values.\n\nOne consequence: secrets are resolved once at start. If I rotate a parameter, running tasks keep the old value until a new task starts, so I need a new deployment. AWS documents exactly that and says to use force new deployment for a service.\n\nIf pushed: the values for some parameters still pass through terraform.tfvars and therefore state, which I count as a weakness.",
          keyPoints: [
            'SecureStrings under a path, CMK-encrypted',
            'secrets block with valueFrom parameter ARN; agent injects at task start using the execution role',
            'Rotation requires a new task or force-new-deployment',
            'Admits some values transit tfvars and state',
          ],
        },
        {
          id: 'aws-secrets-2',
          kind: 'code-fill',
          bridge: 'Show me the container definition fragment.',
          interviewer: 'Fill in the container definition so DATABASE_URL comes from SSM.',
          lang: 'hcl',
          template: `___ = [
  {
    name      = "DATABASE_URL"
    ___ = "arn:aws:ssm:us-east-1:<ACCOUNT_ID>:parameter/astrix/dev/DATABASE_URL"
  }
]`,
          blanks: [['secrets'], ['valueFrom', 'value_from']],
          explanation:
            'The secrets array holds name and valueFrom. In the jsonencoded container definition the key is camelCase valueFrom, because it is the ECS API field, not a Terraform argument.',
        },
        {
          id: 'aws-secrets-3',
          kind: 'mcq',
          bridge: 'Operational scenario now.',
          interviewer: 'You overwrite the JWT secret with aws ssm put-parameter --overwrite while two tasks are running. What happens to those tasks?',
          options: [
            { text: 'They pick up the new value within a minute', why: 'ECS does not refresh injected environment variables.' },
            { text: 'They keep the old value until replaced; a new deployment is needed', why: 'Correct. Injection happens at container start. Use update-service --force-new-deployment.' },
            { text: 'ECS kills them immediately and restarts with the new value', why: 'ECS does not watch parameter changes.' },
            { text: 'Only the task role re-fetches it', why: 'The task role is not involved in injection.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-secrets-4',
          kind: 'open',
          bridge: 'You use ignore_changes on the values and a CHANGE_ME placeholder. Explain the thinking.',
          interviewer: 'Why do some parameters use ignore_changes on value, and others a CHANGE_ME placeholder? Why not Secrets Manager?',
          modelAnswer:
            "ignore_changes on value means Terraform creates the parameter once, then never overwrites a later out-of-band put-parameter. That allows rotation outside Terraform, at the cost that Terraform no longer reflects the real value.\n\nFor the Resend key and the metrics token I go further: Terraform creates the parameter with the literal CHANGE_ME, and an operator sets the real value by hand. So the real secret never enters tfvars or state. The backend refuses to boot in production while either is still CHANGE_ME, so a forgotten step fails loudly. It is the cleanest pattern in the repo; the database URL, JWT secrets and Google secret do flow through tfvars and state.\n\nI chose Parameter Store because standard parameters are free, while Secrets Manager charges per secret per month, and ECS injection works with both. What I give up is built-in rotation. If I needed automatic database credential rotation I would move that one secret.",
          keyPoints: [
            'ignore_changes allows out-of-band rotation, accepting drift',
            'CHANGE_ME placeholder keeps the real value out of state, backend refuses to boot on it',
            'Other secrets pass through tfvars and state: a stated weakness',
            'SSM standard tier is free; Secrets Manager adds rotation at a per-secret cost',
          ],
          code: {
            lang: 'hcl',
            caption: 'infra/modules/parameter-store/main.tf: create once, never overwrite.',
            source: `resource "aws_ssm_parameter" "database_url" {
  name   = "/\${var.project_name}/\${var.environment}/DATABASE_URL"
  type   = "SecureString"
  value  = var.database_url
  key_id = local.parameter_kms_key_id

  lifecycle {
    ignore_changes = [value]
  }
}`,
          },
        },
      ],
      takeaway: 'Secrets are injected once at start by the execution role; rotation needs a redeploy, and only the CHANGE_ME pattern keeps values out of state.',
    },
    {
      id: 'aws-kms',
      title: 'KMS key policy versus IAM',
      level: 'deep',
      setup: 'You mentioned a customer-managed key. The interviewer wants to know why an IAM policy alone was not enough.',
      steps: [
        {
          id: 'aws-kms-1',
          kind: 'open',
          interviewer: 'Explain your KMS key policy. Why was an IAM policy on the execution role not enough?',
          modelAnswer:
            "For a customer-managed KMS key, the key policy is the primary authority. IAM identity policies only count if the key policy delegates to IAM, which the standard statement does by naming the account root as principal with kms:*. Without that statement, even an administrator's IAM policy is useless for that key and the key can become unmanageable.\n\nMy key policy has that delegation statement, plus an explicit statement letting the ECS execution role call kms:Decrypt and DescribeKey, conditioned on kms:ViaService equal to ssm.us-east-1.amazonaws.com. That condition means the role can decrypt only when the call is made through Systems Manager, so a leaked role cannot use the key directly on arbitrary ciphertext. The role also has a matching identity-side Decrypt scoped to the key ARN.\n\nRotation is on, which rotates backing material yearly and keeps old versions so existing ciphertext still decrypts. If pushed: I would add prevent_destroy on the key, since deleting it makes every SecureString unrecoverable after the deletion window.",
          keyPoints: [
            'Key policy is authoritative; the account-root statement delegates to IAM',
            'Execution role statement limited by kms:ViaService to ssm in the region',
            'Automatic rotation keeps old key material for old ciphertext',
            'Suggests prevent_destroy because key deletion is unrecoverable',
          ],
        },
        {
          id: 'aws-kms-2',
          kind: 'mcq',
          bridge: 'Test the principle.',
          interviewer: 'A customer-managed key policy has only one statement allowing the execution role to decrypt. An admin with full IAM permissions tries to manage the key. What happens?',
          options: [
            { text: 'Allowed, because IAM admin permissions always work on KMS', why: 'Only if the key policy enables IAM policies for the key, typically through the account-root statement.' },
            { text: 'Denied: with no statement delegating to IAM, identity policies do not grant access to that key', why: 'Correct, and it is why the account-root statement is the default and should be kept.' },
            { text: 'Allowed, but only for encryption', why: 'There is no such split; without a policy allow or delegation, access is denied.' },
            { text: 'Allowed after 24 hours via root override', why: 'There is no such mechanism; recovery goes through AWS Support or the root user.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-kms-3',
          kind: 'code-bug',
          bridge: 'Read this condition the way a reviewer would.',
          interviewer: 'The execution role cannot decrypt parameters after this change. Find the line.',
          code: {
            lang: 'hcl',
            caption: 'Key policy statement for the ECS execution role.',
            source: `{
  Sid       = "AllowECSExecutionRoleDecrypt"
  Effect    = "Allow"
  Principal = { AWS = var.ecs_task_execution_role_arn }
  Action    = ["kms:Decrypt", "kms:DescribeKey"]
  Resource  = "*"
  Condition = {
    StringEquals = {
      "kms:ViaService" = "ecs.us-east-1.amazonaws.com"
    }
  }
}`,
          },
          bugLines: [9],
          explanation:
            'The decrypt happens through SSM, so the ViaService value must be ssm.us-east-1.amazonaws.com. With ecs.* the condition never matches and the call is denied, which surfaces as a task failing at start with a ResourceInitializationError about unable to retrieve secrets.',
          fixedSource: `"kms:ViaService" = "ssm.us-east-1.amazonaws.com"`,
        },
        {
          id: 'aws-kms-4',
          kind: 'open',
          bridge: 'The iam and parameter-store modules reference each other. How does Terraform accept that?',
          interviewer: 'The iam module needs the KMS key ARN, and the parameter-store module needs the execution role ARN. Why is that not a cycle?',
          modelAnswer:
            "Terraform builds its dependency graph per resource, not per module. The execution role resource has no dependencies. The KMS key's policy references that role's ARN, so the key depends on the role. The inline IAM policy that grants decrypt references the key ARN, so that policy depends on the key. The edges touch different resources: role, then key, then policy. There is no loop, even though at module level it looks circular.\n\nThe design reason is that a key policy must name the principal, and the principal's identity policy names the key, so both directions of information are needed.\n\nThe thing I watch for is recreation. If the role were replaced, its ARN changes if the name changes, and the key policy must update. IAM stores the principal's unique ID internally, so a recreated role with the same name still has a new ID. Terraform handles it because the policy references the role attribute. If pushed, I would confirm with terraform graph rather than assert it.",
          keyPoints: [
            'Graph is per resource, so role then key then policy is acyclic',
            'Both sides need the other ARN: key policy names principal, IAM policy names key',
            'Recreating the role forces a key policy update',
            'Verify with terraform graph',
          ],
        },
      ],
      takeaway: 'Key policy first, IAM second; ViaService pins decrypts to SSM; the module cycle is only apparent.',
    },
    {
      id: 'aws-rolling',
      title: 'Rolling deploys and the circuit breaker',
      level: 'core',
      setup: 'The service uses 100 percent minimum healthy and 200 percent maximum. The interviewer wants the arithmetic and the limits of the safety net.',
      steps: [
        {
          id: 'aws-rolling-1',
          kind: 'open',
          interviewer: 'With desired count 2, minimum healthy 100 and maximum 200, walk me through a deployment and what it costs.',
          modelAnswer:
            "Minimum healthy 100 percent of two is two tasks that must stay healthy, rounded up. Maximum 200 percent is four tasks allowed in running, pending or stopping state, rounded down. So ECS starts two new tasks next to the two old ones, waits until they count as healthy, and only then stops the old two. Healthy means passing both the container health check and the ALB target group check when both exist.\n\nThere is no capacity dip, but I need headroom: free IPs in the subnets, Fargate vCPU quota for four tasks at once, and roughly double compute cost for the few minutes of the roll.\n\nThe circuit breaker is on with rollback. If new tasks fail to start or fail health checks past a threshold, the deployment is marked failed and ECS rolls back to the last completed deployment. It does not catch bugs that still pass the health check, so I would also add a post-deploy smoke test.",
          keyPoints: [
            'Min healthy rounds up, max percent rounds down: 2 and 4 tasks',
            'Old tasks stop only after new ones are healthy',
            'Needs IP and quota headroom, temporary cost doubling',
            'Circuit breaker does not catch semantic regressions',
          ],
        },
        {
          id: 'aws-rolling-2',
          kind: 'oneword',
          bridge: 'Give me the number.',
          interviewer: 'With the default BOUNDED_PERCENT setting of 50 percent, what is the minimum failure threshold the ECS circuit breaker uses (so desired count 2 gives 50 percent of 2 = 1, which is raised to this)?',
          accepted: ['3', 'three'],
          explanation:
            'AWS documents that the default threshold is value/100 times desired count, clamped to a minimum of 3 and a maximum of 200. With desired count 2 the calculated 1 is raised to 3, so three failed launches or failed health checks mark the deployment failed.',
        },
        {
          id: 'aws-rolling-3',
          kind: 'mcq',
          bridge: 'Which of these does the breaker NOT protect you from?',
          interviewer: 'A new release starts, passes /health and the ALB check, but returns wrong data from a key endpoint. What does the circuit breaker do?',
          options: [
            { text: 'Rolls back automatically because the response bodies differ', why: 'The breaker looks at task launch and health check results, not response correctness.' },
            { text: 'Nothing; the deployment completes. You need smoke tests, alarms or manual rollback', why: 'Correct. Only start failures and failed health checks count toward the threshold.' },
            { text: 'Pauses the deployment at 50 percent for manual approval', why: 'The rolling controller has no approval gate.' },
            { text: 'Rolls back because CloudWatch alarms are in ALARM', why: 'Alarm-based rollback is an option for blue/green deployments, not configured here.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-rolling-4',
          kind: 'open',
          bridge: 'So how would you add blue/green or canary?',
          interviewer: 'How would you move to blue/green or canary, and is it worth it at this scale?',
          modelAnswer:
            "Two ways. The classic one is CodeDeploy as the deployment controller: two target groups, a CodeDeploy application and deployment group, a test listener, lifecycle hooks, and optional canary or linear traffic shifting with automatic rollback on CloudWatch alarms. Newer ECS documentation also describes blue/green, linear and canary strategies under the ECS controller itself, so I would read the current docs before choosing, because that may remove the CodeDeploy dependency.\n\nTrade-offs: double capacity during cutover, a task definition revision per deploy, which I want anyway, and the migrations problem does not go away. Both colours share one database, so schema changes must still be backward compatible, using expand and contract.\n\nFor two small tasks I think rolling plus a circuit breaker is proportionate. The better investment is a smoke test after deploy and alarms on error rate and p95 latency, because canary without a metric to judge it adds mechanism without signal.",
          keyPoints: [
            'CodeDeploy: two target groups, test listener, hooks, alarm rollback',
            'ECS controller now documents blue/green, linear and canary: verify current docs',
            'Shared database means migrations stay expand-and-contract',
            'At this scale smoke tests and alarms come first',
          ],
        },
      ],
      takeaway: 'Do the min and max arithmetic out loud and say what the breaker does not cover.',
    },
    {
      id: 'aws-ignore-changes',
      title: 'Debug: the secret that Terraform will not add',
      level: 'deep',
      setup: 'A teammate adds a new secret to the container definition in Terraform. The plan says "No changes". They are confused.',
      steps: [
        {
          id: 'aws-ignore-changes-1',
          kind: 'open',
          interviewer: 'Debug this: a new entry in the secrets list of the task definition, terraform plan shows no changes, and the app still lacks the variable. What do you check first?',
          modelAnswer:
            "First I confirm the edit really is in the code path that builds container_definitions, then I check the task definition resource for a lifecycle block. In our module there is ignore_changes on container_definitions. That is deliberate: CI registers task definition revisions pinned to commit SHAs, and without the ignore, the next apply would re-register a revision pointing at latest and silently undo a rollback.\n\nThe side effect is that ignore_changes covers the entire JSON blob, so edits to secrets, environment, health check or ulimits are invisible to Terraform. Only CPU, memory, roles and family propagate.\n\nTo make the change I would temporarily remove the ignore, or replace the resource with terraform apply -replace on the task definition, then redeploy the service. Longer term I would stop fighting: split what Terraform owns from what CI owns, for example CI changes only the image in a fresh revision based on Terraform's own.",
          keyPoints: [
            'Look for lifecycle.ignore_changes on container_definitions',
            'Reason it exists: CI owns the running image, rollback must not be undone',
            'Side effect: all container config edits are ignored, not just the image',
            'Workarounds: replace the resource or drop the ignore temporarily, then redeploy',
          ],
        },
        {
          id: 'aws-ignore-changes-2',
          kind: 'code-bug',
          bridge: 'Here is the relevant block. Point at it.',
          interviewer: 'Which line is responsible, and what does the comment get wrong?',
          code: {
            lang: 'hcl',
            caption: 'infra/modules/ecs/main.tf (shape of the lifecycle block).',
            source: `# CI owns the image. Terraform still owns secrets, env,
# health check and ulimits.
lifecycle {
  ignore_changes = [container_definitions]
}`,
          },
          bugLines: [4],
          explanation:
            'ignore_changes on the whole container_definitions attribute means Terraform ignores every nested field, so the comment is false: secrets, environment, health check and ulimits are also ignored. The attribute is one JSON string, so you cannot ignore only the image inside it.',
          fixedSource: `# Terraform manages the full definition; CI registers revisions from it.
# Alternative: keep ignore_changes and document that config edits need
# terraform apply -replace=aws_ecs_task_definition.backend`,
        },
        {
          id: 'aws-ignore-changes-3',
          kind: 'mcq',
          bridge: 'What would you change structurally?',
          interviewer: 'Which design gives Terraform ownership of config and CI ownership of the image?',
          options: [
            { text: 'Keep ignore_changes and edit the JSON by hand in the console', why: 'That reintroduces unreviewed manual drift.' },
            { text: 'Have Terraform own a base task definition; CI downloads the latest revision, swaps only the image with jq to a SHA or digest, registers a new revision and updates the service with it', why: 'Correct. Config changes flow through Terraform and image changes through CI, and the service references an explicit revision.' },
            { text: 'Use a mutable latest tag so no revision is ever needed', why: 'That removes the audit trail and makes autoscaled tasks pull whatever latest is at that moment.' },
            { text: 'Disable the circuit breaker', why: 'Unrelated to ownership of the task definition.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-ignore-changes-4',
          kind: 'open',
          bridge: 'You keep complaining about latest. Why?',
          interviewer: 'Why is a mutable latest tag a problem here, and what do you replace it with?',
          modelAnswer:
            "Fargate pulls the image whenever any task starts, including autoscaling mid-deploy and replacement of a crashed task. With latest, those tasks run whatever latest points to at that moment, not what the last successful deploy shipped. The pipeline mitigates by moving latest only after the scan passes, but it moves before the migration step, so if migrations fail, a replacement task could run new code against the old schema.\n\nI would capture the pushed image digest, register a task definition revision whose image is repo at sha256 digest, run the migration task from that revision, and only then point the service at it. That also makes rollback honest: roll back by pointing at the previous revision, no rebuild needed.\n\nThe cost is that Terraform no longer owns the image field, which the ignore_changes setup already accepts, and ECR lifecycle must keep enough revisions' images to roll back to.",
          keyPoints: [
            'Any task start pulls the tag, including autoscaling and crash replacement',
            'latest moves before migrations, so mid-failure replacement tasks may run new code on old schema',
            'Digest-pinned revision per deploy, migrate from that revision, then update service',
            'Retention must cover rollback targets',
          ],
        },
      ],
      takeaway: 'ignore_changes on a JSON blob ignores everything inside it; ownership split needs a design, not a comment.',
    },
    {
      id: 'aws-autoscaling',
      title: 'Autoscaling and the redundancy floor',
      level: 'core',
      setup: 'The tfvars say desired count 2, and the interviewer has read min capacity 1.',
      steps: [
        {
          id: 'aws-autoscaling-1',
          kind: 'open',
          interviewer: 'Your service has desired_count 2 across two AZs. Is it redundant?',
          modelAnswer:
            "Not reliably. desired_count is 2 but the autoscaling target has min_capacity 1, and the service has ignore_changes on desired_count so the autoscaler owns the count after creation. In an idle dev environment CPU is far below the 70 percent target, so target tracking will scale in to one task. One task is one AZ, so losing that AZ means an outage until ECS starts a replacement in the other.\n\nSo the two-tasks-across-two-AZs claim is only the initial state. The fix is a one-line change: set min capacity to 2. That costs about one more small Fargate task, roughly 18 dollars a month at list price, which I would call cheap insurance.\n\nI would also say the replacement path has a dependency: starting a task in AZ b needs egress for the image pull, and our single NAT is in AZ a, so the NAT is the next thing to fix.",
          keyPoints: [
            'min_capacity 1 lets the autoscaler trim to one task',
            'ignore_changes on desired_count hands ownership to the autoscaler',
            'Fix: min_capacity = 2, about one extra small task',
            'Replacement in AZ b still needs egress via the NAT in AZ a',
          ],
        },
        {
          id: 'aws-autoscaling-2',
          kind: 'mcq',
          bridge: 'You have a CPU policy and a memory policy.',
          interviewer: 'With two target tracking policies on different metrics, when does Application Auto Scaling scale in?',
          options: [
            { text: 'When either policy is ready to scale in', why: 'That would favour cost over availability. The rule is the opposite.' },
            { text: 'Only when all target tracking policies are ready to scale in; it scales out if any is ready to scale out', why: 'Correct, as documented. It prefers availability and uses the policy giving the largest capacity.' },
            { text: 'Never; scale-in needs a step policy', why: 'Target tracking supports scale-in by default.' },
            { text: 'Only after the scale-out cooldown of 60 s expires', why: 'Scale-in is gated by the scale-in cooldown (300 s here), and by the policy rule above.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-autoscaling-3',
          kind: 'code-fill',
          bridge: 'Show me the policy.',
          interviewer: 'Complete the CPU target tracking policy.',
          lang: 'hcl',
          template: `resource "aws_appautoscaling_policy" "scale_up_cpu" {
  name               = "astrix-dev-scale-up-cpu"
  policy_type        = "___"
  resource_id        = aws_appautoscaling_target.ecs.resource_id
  scalable_dimension = aws_appautoscaling_target.ecs.scalable_dimension
  service_namespace  = aws_appautoscaling_target.ecs.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "___"
    }
    target_value = 70
  }
}`,
          blanks: [['TargetTrackingScaling'], ['ECSServiceAverageCPUUtilization']],
          explanation:
            'Target tracking uses policy_type TargetTrackingScaling and a predefined metric such as ECSServiceAverageCPUUtilization. Application Auto Scaling creates and owns the CloudWatch alarms behind it, which you should not edit.',
        },
        {
          id: 'aws-autoscaling-4',
          kind: 'open',
          bridge: 'Now imagine a traffic spike.',
          interviewer: 'Traffic jumps 20 times in a minute. What does your scaling do, and what would you change?',
          modelAnswer:
            "It reacts slowly. The policy is CPU and memory based with a maximum of four tasks, a 60 second scale-out cooldown, and metrics at one-minute granularity, so it takes a few minutes for alarms to fire and for new Fargate tasks to pull an image, start, and pass health checks with a 60 second start period. A 20 times spike would saturate the existing tasks long before that.\n\nChanges: raise max capacity, but size it against the real bottleneck, which is Postgres and Redis connection limits because each task holds its own pools. Scale on request count per target, the ALBRequestCountPerTarget metric, which leads CPU. Keep warm capacity with a higher minimum, and use scheduled scaling for known events.\n\nI would measure p95 latency, 5xx and target response time before choosing numbers. I will not quote a traffic figure for AstriX because I have no production load data.",
          keyPoints: [
            'Slow: one-minute metrics, cooldown, image pull plus start period',
            'Max 4 and CPU-based metric are limits',
            'Request count per target scales earlier than CPU',
            'Database connection limits cap useful task count',
            'No production load data exists to cite',
          ],
        },
      ],
      takeaway: 'desired_count is only the initial value; min_capacity is the real floor, and the scale-in rule is all-policies-agree.',
    },
    {
      id: 'aws-health-cascade',
      title: 'Debug: a Redis blip becomes a full outage',
      level: 'deep',
      setup: 'The health endpoint runs SELECT 1 on Postgres and PING on Redis and returns 503 if either fails. Redis hiccups for two minutes.',
      steps: [
        {
          id: 'aws-health-cascade-1',
          kind: 'open',
          interviewer: 'Debug this: Redis is unreachable for two minutes. Walk me through what ECS and the ALB do.',
          modelAnswer:
            "Every task's /health starts returning 503. The ALB sees all targets failing, and after three failures marks them unhealthy. When every target is unhealthy the ALB fails open and routes to all of them anyway, so users get application errors, not a clean ALB error.\n\nThe bigger problem is the container-level health check. It calls the same endpoint with three retries, so after roughly 90 seconds ECS marks the essential container unhealthy and stops the task. Replacements start, pull images through the NAT, fail the same check once their start period ends, and the service churns. If it coincides with a deploy, the circuit breaker may roll back a perfectly good release.\n\nSo a dependency blip turns a partial degradation into a restart loop. The unhealthy-hosts alarm fires, but email is the only signal. The fix is to separate liveness from readiness.",
          keyPoints: [
            'ALB marks unhealthy then fails open, users see app 503s',
            'Container health check uses the same deep endpoint, so ECS kills healthy tasks',
            'Replacement churn through NAT; deploys may be rolled back wrongly',
            'Fix: liveness versus readiness',
          ],
        },
        {
          id: 'aws-health-cascade-2',
          kind: 'code-bug',
          bridge: 'Here is the container health check. What is the design error?',
          interviewer: 'Which line couples task survival to external dependencies?',
          code: {
            lang: 'hcl',
            caption: 'Container health check in the task definition (shape).',
            source: `healthCheck = {
  command     = ["CMD-SHELL", "wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1"]
  interval    = 30
  timeout     = 5
  retries     = 3
  startPeriod = 60
}`,
          },
          bugLines: [2],
          explanation:
            'The container check polls the deep /health endpoint, which depends on Postgres and Redis. A container health check should be liveness only (is the process responding), for example /livez. Dependency checks belong on a readiness endpoint used by the ALB and alarms, not by the agent that kills tasks.',
          fixedSource: `healthCheck = {
  command     = ["CMD-SHELL", "wget --no-verbose --tries=1 --spider http://localhost:3000/livez || exit 1"]
  interval    = 30
  timeout     = 5
  retries     = 3
  startPeriod = 60
}`,
        },
        {
          id: 'aws-health-cascade-3',
          kind: 'mcq',
          bridge: 'But the ALB still needs a dependency check, no?',
          interviewer: 'After the split, which health checks should use which endpoint?',
          options: [
            { text: 'Container check: readiness. ALB: liveness', why: 'Reversed. A readiness failure would kill tasks.' },
            { text: 'Container check: liveness. ALB target group: readiness, so traffic stops going to a task that cannot reach its dependencies, without killing it', why: 'Correct. ALB decides routing; the container check decides replacement.' },
            { text: 'Both: liveness only', why: 'Then the ALB would send traffic to tasks that cannot reach Postgres.' },
            { text: 'Both: readiness, with retries raised', why: 'Higher retries only delay the same cascade.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-health-cascade-4',
          kind: 'open',
          bridge: 'There is a catch with the ALB readiness check too.',
          interviewer: 'If all tasks fail readiness because the database is down, the ALB fails open anyway. What is the point, and how should the app behave?',
          modelAnswer:
            "Readiness on the ALB still helps in the partial case: one task with a broken connection pool stops getting traffic while healthy tasks serve. In the total-outage case the ALB fails open, so it is only a safety net, and what users see depends on the app.\n\nSo the app should degrade explicitly: return clear 503s with a retry hint on routes that need the database, keep serving what does not, such as static config or cached reads, and recover its pools when the dependency returns. Redis may be optional for some paths, and a stricter readiness can treat optional dependencies as warnings.\n\nI would also add a deployment-time angle: the circuit breaker counts load balancer and container health, so a readiness check that includes an external dependency can fail a deploy for reasons unrelated to the code. A grace period or retries inside the health handler soften that. I would test it by killing Redis in staging, which we do not have yet.",
          keyPoints: [
            'Readiness helps for partial failure, ALB fails open for total failure',
            'App degrades explicitly with clear 503s and keeps independent routes up',
            'Optional dependencies should not fail readiness',
            'Deploy-time effect on circuit breaker; test via fault injection',
          ],
        },
      ],
      takeaway: 'Liveness is for the thing that kills tasks; readiness is for the thing that routes traffic. Never feed a dependency check to the killer.',
    },
    {
      id: 'aws-oidc',
      title: 'GitHub Actions OIDC trust',
      level: 'core',
      setup: 'CI deploys with no AWS access keys. The interviewer wants the mechanism and the security boundary.',
      steps: [
        {
          id: 'aws-oidc-1',
          kind: 'open',
          interviewer: 'How does a GitHub Actions job authenticate to AWS in your setup, and what actually stops another repo from assuming your role?',
          modelAnswer:
            "The workflow has permissions id-token: write, so the job can request a short-lived signed JWT from GitHub's issuer. The configure-aws-credentials action presents it to STS with AssumeRoleWithWebIdentity for the deployment role. Terraform created an IAM OIDC provider for token.actions.githubusercontent.com and a role whose trust policy checks the aud claim equals sts.amazonaws.com and the sub claim matches my repository.\n\nThe sub condition is the whole security boundary. aud only says the token was minted for AWS, and any workflow in any repo can get such a token. Without a sub condition, anyone's repo could assume my role. Mine pins sub to repo, org, repo name and ref refs/heads/main.\n\nThe permissions are scoped by prefix: ECR repos, one ECS cluster, PassRole limited to two role ARNs, buckets, SSM path. The risk that remains is that anyone who can edit a workflow on an allowed ref can use the role, so branch protection and CODEOWNERS matter.",
          keyPoints: [
            'id-token: write, JWT exchanged via AssumeRoleWithWebIdentity for temporary credentials',
            'Trust policy conditions on aud and sub; sub is the boundary',
            'Permissions scoped by prefix and PassRole to two roles',
            'Residual risk: workflow edit rights, so need branch protection [confirm: current protection settings]',
          ],
        },
        {
          id: 'aws-oidc-2',
          kind: 'mcq',
          bridge: 'Precision on the claim.',
          interviewer: 'Using GitHub defaults, what is the sub claim for a job in repo ORG/REPO that declares environment: production?',
          options: [
            { text: 'repo:ORG/REPO:ref:refs/heads/main', why: 'That form applies only when the job does not reference an environment.' },
            { text: 'repo:ORG/REPO:environment:production', why: 'Correct, per GitHub documentation: when a job references an environment, the subject uses the environment name.' },
            { text: 'repo:ORG/REPO:pull_request', why: 'That is the default for pull_request events without an environment.' },
            { text: 'repo:ORG/REPO:production', why: 'Not a GitHub format.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-oidc-3',
          kind: 'code-bug',
          bridge: 'A hypothetical review. This trust policy looks tidy.',
          interviewer: 'What is dangerously missing from this trust policy?',
          code: {
            lang: 'hcl',
            caption: 'Hypothetical trust policy for the deployment role.',
            source: `assume_role_policy = jsonencode({
  Version = "2012-10-17"
  Statement = [{
    Effect    = "Allow"
    Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
    Action    = "sts:AssumeRoleWithWebIdentity"
    Condition = {
      StringEquals = {
        "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
      }
    }
  }]
})`,
          },
          bugLines: [7, 8, 9, 10, 11],
          explanation:
            'There is no condition on the sub claim. The aud check only proves the token was minted for AWS, so any GitHub repository could assume this role. Add a StringLike condition on token.actions.githubusercontent.com:sub pinned to the org, repo and either the branch ref or the environment.',
          fixedSource: `Condition = {
  StringEquals = {
    "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
  }
  StringLike = {
    "token.actions.githubusercontent.com:sub" = ["repo:ORG/REPO:environment:production"]
  }
}`,
        },
        {
          id: 'aws-oidc-4',
          kind: 'open',
          bridge: 'Your provider resource has a thumbprint. Do you need it?',
          interviewer: 'The provider has thumbprint_list set. Is that doing security work?',
          modelAnswer:
            "Not much. According to AWS's IAM documentation, AWS verifies the identity provider's JWKS endpoint certificate using its library of trusted root certificate authorities, and only falls back to thumbprints if the certificate is not signed by one of those CAs or it cannot retrieve the certificate. GitHub's endpoint chains to a trusted CA, so the thumbprint is effectively legacy. The provider API still requires at least one for the resource, so I keep the documented value.\n\nI would not describe it as a protection. The actual protections are the aud and sub conditions in the role trust, the permission scoping, and branch rules. If someone asked me about the thumbprint in a security review I would say it is harmless to keep and not something I rely on.\n\nI should add that I am describing AWS documentation behaviour, and that provider argument requirements can change between AWS provider versions, so I would check the current resource docs when upgrading.",
          keyPoints: [
            'AWS validates JWKS with trusted CAs; thumbprint is a fallback',
            'Keep the value, do not claim it as a control',
            'Real controls: aud, sub, scoped permissions, branch protection',
            'Hedges on provider argument requirements by version',
          ],
        },
      ],
      takeaway: 'aud is not security; sub is. Know the three default sub formats.',
    },
    {
      id: 'aws-oidc-debug',
      title: 'Debug: the plan job that cannot assume the role',
      level: 'deep',
      setup: 'The infra workflow has a plan job on pull_request that assumes the same role. The run fails at the credentials step.',
      steps: [
        {
          id: 'aws-oidc-debug-1',
          kind: 'open',
          interviewer: 'Debug: "Not authorized to perform sts:AssumeRoleWithWebIdentity" on a pull_request run. Where do you look?',
          modelAnswer:
            "I compare the token's sub claim with the trust policy. For a pull_request event without an environment, GitHub's default sub is repo:ORG/REPO:pull_request. Our trust policy only allows repo:ORG/REPO:ref:refs/heads/main. They do not match, so STS denies the assume. The same would apply to a job that declares an environment, because its subject becomes repo:ORG/REPO:environment:NAME, which is why I check each workflow's trigger and environment.\n\nI would print the actual claims. A small debug step can decode the OIDC token payload with a clearly non-secret subset, or I can read CloudTrail for the AssumeRoleWithWebIdentity event and its error.\n\nThen a second problem is hiding behind the first: even if assumption worked, the deployment role has no permission for the Terraform state bucket, the lock table, or the many read APIs plan needs. So the plan job needs its own role.",
          keyPoints: [
            'Compare sub claim to trust policy condition',
            'pull_request default sub differs from the branch ref form; environments change it too',
            'Inspect via CloudTrail or by decoding non-secret claims',
            'Second blocker: role lacks state bucket and read permissions',
            '[confirm: whether deploy runs ever succeeded or the account-side provider exists]',
          ],
        },
        {
          id: 'aws-oidc-debug-2',
          kind: 'oneword',
          bridge: 'Say the claim.',
          interviewer: 'Fill in the final segment of the default sub claim for a pull_request run without an environment: repo:ORG/REPO:___',
          accepted: ['pull_request', 'pull request', 'pullrequest'],
          explanation:
            'GitHub documents the default subject for pull_request events as repo:ORG-NAME/REPO-NAME:pull_request when the job does not reference an environment.',
        },
        {
          id: 'aws-oidc-debug-3',
          kind: 'code-fill',
          bridge: 'Repair the trust for the deploy job.',
          interviewer: 'The deploy job declares environment: production. Fix the trust policy sub condition.',
          lang: 'hcl',
          template: `___ = {
  "token.actions.githubusercontent.com:sub" = [
    "repo:ORG/REPO:___"
  ]
}`,
          blanks: [['StringLike', 'StringEquals'], ['environment:production']],
          explanation:
            'The subject for a job in the production environment is repo:ORG/REPO:environment:production. Use StringEquals for exact values, or StringLike when you use wildcards. Environment-scoped subjects also make the environment protection rules part of the boundary.',
        },
        {
          id: 'aws-oidc-debug-4',
          kind: 'open',
          bridge: 'Someone suggests repo:ORG/REPO:*. React.',
          interviewer: 'A colleague proposes a wildcard sub, repo:ORG/REPO:*, to fix everything at once. What do you say, and what do you build instead?',
          modelAnswer:
            "I say no. A wildcard accepts pull_request tokens and tokens from any branch, so anyone who can push a branch or open a PR could get deploy permissions by editing a workflow. It throws away the one control that matters.\n\nI would split roles. A read-only plan role, trusted for the pull_request subject, with only the permissions terraform plan needs: read access to state, the lock, and describe calls. And a deploy role trusted only for the environment subjects of the production and infra-apply environments, with required reviewers configured in the repository settings and a deployment branch rule restricted to main.\n\nPlan on pull requests from forks is another risk: a malicious PR could add a data source or provider to run code in plan, so I would only run it for same-repo branches. The environment rules live in GitHub settings, not YAML, so I would check them by hand.",
          keyPoints: [
            'Wildcard admits PRs and arbitrary branches',
            'Separate read-only plan role (pull_request) from deploy role (environment subjects)',
            'Environment protection rules are settings, not code',
            'Fork PRs and plan-time code execution risk',
          ],
        },
      ],
      takeaway: 'Decode the sub, compare to trust, then fix permissions separately; split plan and apply roles instead of widening trust.',
    },
    {
      id: 'aws-cf-oac',
      title: 'CloudFront, origin access control and the private bucket',
      level: 'core',
      setup: 'The bucket has all public access blocked, yet the site is public. The interviewer asks how.',
      steps: [
        {
          id: 'aws-cf-oac-1',
          kind: 'open',
          interviewer: 'The S3 bucket blocks all public access. How does CloudFront still read it, and why OAC rather than the older mechanism?',
          modelAnswer:
            "CloudFront signs its requests to S3 using an origin access control with SigV4, signing behaviour always. The bucket policy allows the service principal cloudfront.amazonaws.com to do s3:GetObject, but only when the AWS:SourceArn condition equals this distribution's ARN. That condition stops the confused-deputy problem: another account's distribution cannot read my bucket just because CloudFront is the caller.\n\nThe older mechanism, origin access identity, does not support all regions, SSE-KMS or write methods; AWS recommends OAC. If the bucket used SSE-KMS I would also need a key policy statement for the distribution.\n\nThe bucket also has all four public-access-block flags on and versioning. The policy only grants GetObject, not ListBucket, which shapes how missing files behave. A misconfigured bucket policy with a wildcard principal would defeat the block flags only if public policies were allowed, which they are not.",
          keyPoints: [
            'OAC signs origin requests with SigV4',
            'Bucket policy: service principal + AWS:SourceArn equals the distribution',
            'OAC supports SSE-KMS, all regions, more methods than OAI',
            'Public access block is defence in depth',
          ],
        },
        {
          id: 'aws-cf-oac-2',
          kind: 'mcq',
          bridge: 'A deep link like /workspace/123 hits CloudFront.',
          interviewer: 'A user requests a key that does not exist in the bucket. The policy grants GetObject only. What does S3 return, and how does the distribution handle it?',
          options: [
            { text: '404 NoSuchKey; handled by a 404 rule only', why: 'S3 returns 404 only if the caller has s3:ListBucket.' },
            { text: '403 Access Denied, because the caller lacks s3:ListBucket; the distribution maps both 403 and 404 to /index.html with status 200', why: 'Correct, as documented for GetObject. That is why SPA error mappings include 403.' },
            { text: '200 with an empty body', why: 'S3 never returns an empty success for a missing key.' },
            { text: '301 redirect to the bucket website endpoint', why: 'A private REST origin has no website redirect.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-cf-oac-3',
          kind: 'code-fill',
          bridge: 'Write the policy condition.',
          interviewer: 'Complete the bucket policy statement for OAC.',
          lang: 'hcl',
          template: `Principal = { Service = "___" }
Action    = "s3:GetObject"
Resource  = "\${aws_s3_bucket.frontend.arn}/*"
Condition = {
  StringEquals = {
    "___" = aws_cloudfront_distribution.frontend.arn
  }
}`,
          blanks: [['cloudfront.amazonaws.com'], ['AWS:SourceArn']],
          explanation:
            'The principal is the CloudFront service and the condition AWS:SourceArn restricts it to one distribution. Without the condition any distribution in any account could be a confused deputy for your bucket.',
        },
        {
          id: 'aws-cf-oac-4',
          kind: 'open',
          bridge: 'You map 403 and 404 to a 200 index page. Any downside?',
          interviewer: 'What is the downside of mapping errors to 200 index.html, and what else protects the frontend at the edge?',
          modelAnswer:
            "The downside is masking. A broken deploy, a missing asset or a typo URL all return a 200 HTML page. A browser asking for a missing JavaScript chunk gets HTML and fails to parse it, which looks like a mysterious syntax error rather than a 404. I set error_caching_min_ttl to zero so errors do not stick, and I avoid deleting old hashed assets during a forward deploy for that reason.\n\nAt the edge, a response headers policy adds frame options DENY, nosniff, a referrer policy, and HSTS only with a custom domain, because preload on a shared cloudfront.net host would be wrong. CSP is only added if supplied, and currently it is null, which I would call a gap. X-XSS-Protection is deprecated.\n\nThe default cloudfront.net certificate also allows older TLS versions regardless of the minimum protocol setting, so a custom domain with TLSv1.2_2021 is the proper fix.",
          keyPoints: [
            '200 for all errors masks missing chunks and broken deploys',
            'error_caching_min_ttl 0 and keep old hashed assets',
            'Headers policy: frame options, nosniff, referrer; HSTS only with custom domain; CSP unset (gap)',
            'Default cloudfront.net cert has a weak TLS floor; custom domain with TLSv1.2_2021',
          ],
        },
      ],
      takeaway: 'OAC plus SourceArn, and remember S3 answers 403 for missing keys when ListBucket is not granted.',
    },
    {
      id: 'aws-cf-cache',
      title: 'Caching, deploy order and the SPA function',
      level: 'core',
      setup: 'A frontend engineer on the panel asks how a deploy avoids white screens.',
      steps: [
        {
          id: 'aws-cf-cache-1',
          kind: 'open',
          interviewer: 'Describe your frontend cache headers and the order of the S3 sync commands. Why does the order matter?',
          modelAnswer:
            "Vite content-hashes filenames under assets, so those get public, max-age one year, immutable. Other non-HTML files get a one hour cache. HTML gets no-cache so browsers always revalidate the shell.\n\nThe sync order is hashed assets first, other files second, HTML last. When the new index.html becomes visible, every chunk it references already exists. And I do not use --delete on a forward deploy, because someone with the old page open lazy-loads route chunks by old names. If those were deleted, the SPA fallback would return index.html with a 200 and the browser would try to parse HTML as JavaScript.\n\nFinally I invalidate with a single path, slash star, which counts as one path against the monthly free allowance. The workflow does not wait for it to finish. The leftover problem is that the bucket never shrinks, so I would add a lifecycle expiry for old assets after a generous window.",
          keyPoints: [
            'Hashed assets immutable for a year; HTML no-cache',
            'Order: assets, other files, HTML last',
            'No --delete on forward deploys, to keep old chunks for open tabs',
            'One /* invalidation; old assets need a lifecycle rule',
          ],
          code: {
            lang: 'bash',
            caption: 'Shape of the three-tier sync (see infra/scripts/deploy-frontend.sh).',
            source: `aws s3 sync dist/assets s3://astrix-dev-frontend/assets \\
  --cache-control "public, max-age=31536000, immutable"
aws s3 sync dist s3://astrix-dev-frontend --exclude "*.html" --exclude "assets/*" \\
  --cache-control "public, max-age=3600"
aws s3 sync dist s3://astrix-dev-frontend --exclude "*" --include "*.html" \\
  --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*"`,
          },
        },
        {
          id: 'aws-cf-cache-2',
          kind: 'code-bug',
          bridge: 'Now the edge function.',
          interviewer: 'This viewer-request function rewrites SPA routes. Which line makes /invite/john.doe fail to route?',
          code: {
            lang: 'typescript',
            caption: 'CloudFront Function (cloudfront-js-2.0) as deployed, simplified.',
            source: `function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.includes('.')) {
    return request;
  }
  request.uri = '/index.html';
  return request;
}`,
          },
          bugLines: [4],
          explanation:
            'Treating any dot as a file extension means a SPA route such as /invite/john.doe passes through to S3, which returns 403 and falls back to the 403 error mapping. It still works through the error response, but slower and by accident. Test the last path segment against a file extension pattern instead.',
          fixedSource: `function handler(event) {
  var request = event.request;
  var last = request.uri.split('/').pop();
  if (/\\.[A-Za-z0-9]+$/.test(last) && last.length < 10) {
    return request;
  }
  request.uri = '/index.html';
  return request;
}`,
        },
        {
          id: 'aws-cf-cache-3',
          kind: 'mcq',
          bridge: 'Deployment edge case.',
          interviewer: 'Someone runs s3 sync --delete in a forward deploy. A user with the old page open navigates to a lazy route. What happens?',
          options: [
            { text: 'The old chunk URL is missing; the SPA fallback returns index.html with status 200 and the browser fails parsing it as JavaScript', why: 'Correct. This is the classic chunk load error, and it is why forward deploys keep old assets for a while.' },
            { text: 'CloudFront serves the chunk from cache forever', why: 'Only until its TTL expires; immutable assets in a stale edge cache are not guaranteed.' },
            { text: 'S3 versioning restores the deleted file automatically', why: 'Versioning keeps a delete marker; it does not serve the old version at the same key.' },
            { text: 'Nothing, hashed filenames never change', why: 'The names do not change, but old ones are removed by --delete.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'aws-cf-cache-4',
          kind: 'open',
          bridge: 'Cost and tuning of invalidations?',
          interviewer: 'Why invalidate everything if hashed files never change, and what is the precise alternative?',
          modelAnswer:
            "Because index.html and any unhashed files do change, and I want users to get the new shell quickly. With the managed caching optimized policy CloudFront honours the origin Cache-Control within its minimum, default and maximum TTLs, so no-cache on HTML should already revalidate, but I do not want to depend on subtleties. A single slash star path is simple and counts as one path against the free monthly allowance.\n\nThe precise alternative is invalidating only /index.html and the specific unhashed paths. That is cleaner for a large site, and I would switch when invalidations get frequent enough to matter for cost, or when I serve other paths that I do not want purged.\n\nWhat I will not do is cache index.html for a year. Users would keep loading an old shell pointing at old chunks, and anything deleted would 404. I would also verify with response headers and cache hit headers, not assume.",
          keyPoints: [
            'index.html and unhashed files change; invalidate them',
            '/* is one path and simple; precise paths are the refinement',
            'Never long-cache index.html',
            'Verify headers rather than assume policy behaviour',
          ],
        },
      ],
      takeaway: 'Immutable hashed assets, revalidated shell, assets before HTML, no delete on forward deploys.',
    },
    {
      id: 'aws-ecr-rollback',
      title: 'Debug: the rollback that rolls nothing back',
      level: 'deep',
      setup: 'A manual rollback workflow registers a new task definition revision pinned to an old commit SHA and then updates the service. The run is green, the bug is still live.',
      steps: [
        {
          id: 'aws-ecr-rollback-1',
          kind: 'open',
          interviewer: 'Debug: the rollback workflow succeeds but production still runs the bad image. What do you suspect?',
          modelAnswer:
            "The rollback registers a new task definition revision with the old SHA image, but registering a revision does not change what the service runs. If the update-service call does not pass the new revision as the task definition, ECS just redeploys the service's current revision, which still points at latest. So the job is green and nothing rolled back.\n\nTo confirm I would describe the service and compare its task definition ARN to the revision the workflow registered, and describe the running tasks to see the image digest.\n\nThe fix is small: capture the ARN returned by register-task-definition and pass it to update-service. Then the deploy workflow has to learn about pinned revisions too, otherwise the next deploy redeploys whatever revision the service has, including migrations from that old revision. The clean answer is that every deploy registers its own SHA-pinned revision, which removes latest altogether.",
          keyPoints: [
            'Registering a revision does not update the service',
            'update-service without --task-definition redeploys the current revision',
            'Verify via describe-services and running image digest',
            'Fix: pass the new ARN; deploys should also register pinned revisions',
          ],
        },
        {
          id: 'aws-ecr-rollback-2',
          kind: 'code-bug',
          bridge: 'Find it in the script.',
          interviewer: 'Which command is missing an argument?',
          code: {
            lang: 'bash',
            caption: 'Shape of the backend rollback steps in .github/workflows/rollback.yml.',
            source: `NEW_TASK_DEF=$(echo "$TASK_DEF" | jq --arg IMG "$IMAGE" '.containerDefinitions[0].image = $IMG | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy)')
aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service --cluster astrix-dev-cluster --service astrix-dev-backend-service --force-new-deployment
aws ecs wait services-stable --cluster astrix-dev-cluster --services astrix-dev-backend-service`,
          },
          bugLines: [3],
          explanation:
            'update-service has no --task-definition argument, so the service keeps its current revision. Capture the new revision ARN from the register-task-definition output (--query taskDefinition.taskDefinitionArn --output text) and pass --task-definition "$NEW_ARN".',
          fixedSource: `NEW_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service --cluster astrix-dev-cluster --service astrix-dev-backend-service --task-definition "$NEW_ARN"`,
        },
        {
          id: 'aws-ecr-rollback-3',
          kind: 'mcq',
          bridge: 'ECR lifecycle also matters for rollbacks.',
          interviewer: 'The lifecycle policy has four rules, and rule 4 (tagStatus any, keep last N) does the real work because images are tagged with commit SHAs and latest. Why does rule 4 need the highest priority number?',
          options: [
            { text: 'It is evaluated first and would otherwise be skipped', why: 'Reversed. A lower number means higher priority and is applied first.' },
            { text: 'Rules are applied by priority and an image matched by a higher-priority rule cannot be taken by a lower one, so the catch-all goes last and does not swallow images that specific rules should handle', why: 'Correct, based on the documented evaluation rules. A tagStatus any rule matches everything, so it must not outrank specific rules.' },
            { text: 'ECR sorts alphabetically by description', why: 'Priority is numeric.' },
            { text: 'Because untagged images are deleted last', why: 'Unrelated to the catch-all rule.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-ecr-rollback-4',
          kind: 'open',
          bridge: 'What is your rollback window, then?',
          interviewer: 'Given image_retention_count, how far back can you roll back, and how would you make it dependable?',
          modelAnswer:
            "Only as far back as the retention count of images still in ECR. Module default is two, the root default is ten, and the example tfvars says five. Rule 4 keeps the newest N images of any tag, expired by push time, within about 24 hours of qualifying. Older SHAs are gone. The rollback workflow checks describe-images first and rebuilds from source if the tag is missing, which is a fallback that depends on the old commit still building.\n\nTo make it dependable I would raise retention to something like 20 so a week or two of deploys are covered, tag each deploy's task definition revision and keep revisions, and rehearse a rollback to a known-good older SHA on a schedule, confirming with a version endpoint that the running image changed.\n\nIn production I would also make tags immutable, which means abandoning latest, and reference digests. I would say the code anticipates this but the flow does not yet reconcile it.",
          keyPoints: [
            'Window equals retention N (2, 10 or 5 depending on which value applies)',
            'Rebuild fallback depends on old source still building',
            'Raise retention, keep revisions, rehearse rollback',
            'Immutable tags and digests in prod, which conflicts with latest today',
          ],
        },
      ],
      takeaway: 'A green rollback proves nothing; verify the service revision and the running digest.',
    },
    {
      id: 'aws-tf-state',
      title: 'Terraform state, locking and the lock file',
      level: 'core',
      setup: 'A platform interviewer asks how the state is stored and what could go wrong.',
      steps: [
        {
          id: 'aws-tf-state-1',
          kind: 'open',
          interviewer: 'Where does your Terraform state live, how is it locked, and who created that bucket?',
          modelAnswer:
            "State is in an S3 bucket with the key dev/infrastructure/terraform.tfstate, with encryption enabled. Locking is a DynamoDB table named terraform-locks, which gives a conditional write so a second apply fails fast and shows the lock holder. Newer Terraform versions can lock using a lock file in the bucket with use_lockfile, and the HashiCorp docs mark the DynamoDB approach deprecated, so I would migrate.\n\nThe bucket and table were created by hand, since Terraform cannot store its state in a bucket it has not created yet. That means versioning and public-access-block are prerequisites documented in prose, not proven by code, and HashiCorp recommends bucket versioning for recovery.\n\nAlso, the state holds every sensitive input in plaintext, including the TLS private key and Terraform-managed SSM values, and encryption uses the bucket default rather than a CMK because the kms_key_id line is commented out. I would call that a weak spot.",
          keyPoints: [
            'S3 backend with encrypt; DynamoDB lock table, now deprecated in favour of use_lockfile',
            'Bucket and table bootstrapped by hand; versioning is assumed',
            'State contains secrets in plaintext, no CMK configured',
            'Backend blocks cannot use variables: partial configuration',
          ],
        },
        {
          id: 'aws-tf-state-2',
          kind: 'code-fill',
          bridge: 'Show me the modern shape.',
          interviewer: 'Complete the S3 backend using the lock file mechanism.',
          lang: 'hcl',
          template: `terraform {
  backend "s3" {
    bucket       = "my-terraform-state"
    key          = "dev/infrastructure/terraform.tfstate"
    region       = "us-east-1"
    ___          = true
    ___ = true
  }
}`,
          blanks: [['encrypt'], ['use_lockfile']],
          explanation:
            'encrypt turns on server-side encryption of state and lock files, and use_lockfile uses an S3 lock file instead of DynamoDB. The two can be configured together during migration. Check which Terraform CLI version introduced use_lockfile before relying on it.',
        },
        {
          id: 'aws-tf-state-3',
          kind: 'mcq',
          bridge: 'Another repo detail.',
          interviewer: '.terraform.lock.hcl is gitignored in this repo. What is the practical consequence?',
          options: [
            { text: 'None, the file is just a cache', why: 'It pins provider versions and checksums for reproducible init.' },
            { text: 'CI terraform init resolves the newest allowed provider (any 5.x), so CI and laptop plans can differ', why: 'Correct. HashiCorp recommends committing the lock file.' },
            { text: 'State becomes unlocked', why: 'State locking is separate from the dependency lock file.' },
            { text: 'Modules stop resolving', why: 'Local modules are unaffected.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-tf-state-4',
          kind: 'open',
          bridge: 'Your CI plan never uploads the plan file. Explain.',
          interviewer: 'Why does the apply job run plan and apply in the same job and never upload the plan as an artifact?',
          modelAnswer:
            "A saved plan file is binary but it embeds every resolved value, including sensitive ones, so uploading it as a workflow artifact would hand secrets to anyone with read access to the repository, and in a public repo that is everyone. So the job runs plan -out and apply of that exact file on the same runner.\n\nApplying a saved plan means exactly what was planned is what runs, with no replanning in between. -auto-approve on a saved plan is therefore less alarming than it looks.\n\nThe weakness is the approval gate. The environment approval happens before the job starts, so the reviewer approves before seeing the plan; the PR comment is the only place to read it, and that plan can leak non-sensitive-marked values. A better flow is plan job, approval, apply job consuming an encrypted plan, which moves a secret-bearing file across a boundary, so I accepted the single-job trade. Also, the environment needs required reviewers configured in settings.",
          keyPoints: [
            'Plan files embed sensitive values; artifacts are widely readable',
            'Saved plan guarantees apply equals reviewed plan',
            'Approval comes before the plan in a single job: weakness',
            'Reviewers are a repository setting [confirm: whether configured]',
          ],
        },
      ],
      takeaway: 'State is the most sensitive artefact in the repo; versioning, lock, CMK and committed lock file are the checklist.',
    },
    {
      id: 'aws-tf-modules',
      title: 'Module structure, cycles and count versus for_each',
      level: 'deep',
      setup: 'The interviewer has read your root module and noticed the HTTPS listener lives outside the alb module.',
      steps: [
        {
          id: 'aws-tf-modules-1',
          kind: 'open',
          interviewer: 'Why is the HTTPS listener in the root module rather than inside the alb module?',
          modelAnswer:
            "To break a real dependency cycle. With no custom domain, the self-signed certificate's common name needs the ALB's DNS name, so the acm module depends on the alb module. If the alb module also created the HTTPS listener, it would need the certificate ARN from acm, and alb would depend on acm, a loop. Putting the listener in the root lets it consume both outputs.\n\nThe general pattern is that modules take inputs and expose outputs and the root wires them, so the graph stays explicit. I also used validation blocks, preconditions, dynamic blocks for optional features, and count toggles.\n\nMy critique is that modules are cut per AWS service, so the root is mostly passthrough variables, there is no module versioning because they are local paths, and several optional features, such as Lambda and database security groups, are scaffolding for things that do not exist. I would trim those.",
          keyPoints: [
            'acm needs alb DNS, listener needs acm cert: placing it in alb would loop',
            'Root wires module outputs; modules take inputs only',
            'Uses validation, preconditions, dynamic blocks',
            'Self-critique: per-service modules, no versioning, unused scaffolding',
          ],
        },
        {
          id: 'aws-tf-modules-2',
          kind: 'code-bug',
          bridge: 'A refactor question. This compiles in one place and not another.',
          interviewer: 'The route table got a count. What reference breaks?',
          code: {
            lang: 'hcl',
            caption: 'Private route table after adding count.',
            source: `resource "aws_route_table" "private" {
  count  = local.private_route_table_count
  vpc_id = aws_vpc.main.id
}

resource "aws_route" "private_nat" {
  route_table_id         = aws_route_table.private.id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.main[0].id
}`,
          },
          bugLines: [7],
          explanation:
            'A resource with count must be referenced with an index, such as aws_route_table.private[0].id, or with a splat. Also adding count changes the address from aws_route_table.private to aws_route_table.private[0], so in an already-applied environment Terraform plans to destroy and recreate the table, severing egress, unless you add a moved block or move the state address.',
          fixedSource: `moved {
  from = aws_route_table.private
  to   = aws_route_table.private[0]
}

resource "aws_route" "private_nat" {
  route_table_id         = aws_route_table.private[0].id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.main[0].id
}`,
        },
        {
          id: 'aws-tf-modules-3',
          kind: 'mcq',
          bridge: 'When do you choose which?',
          interviewer: 'When is for_each a better choice than count?',
          options: [
            { text: 'For on/off toggles, always', why: 'count = condition ? 1 : 0 is the simplest on/off toggle.' },
            { text: 'For collections where each item has identity, because count addresses are positional and removing an item shifts the others', why: 'Correct. for_each keys resources by value, so changes do not renumber siblings.' },
            { text: 'for_each is faster at apply time', why: 'They differ in addressing, not speed.' },
            { text: 'count cannot be used with modules', why: 'Modules support both since Terraform 0.13.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-tf-modules-4',
          kind: 'open',
          bridge: 'You use depends_on on whole modules. Comment.',
          interviewer: 'Several of your module calls have module-level depends_on. What is the downside, and how would you add a prod environment?',
          modelAnswer:
            "A module-level depends_on makes every resource inside wait for everything in the dependency. That hides the true edge, can defer data source reads to apply time, produce larger plans and cause unknown-after-apply noise. Some of mine are redundant with reference edges and act as documentation. I would prefer a reference to a specific attribute, or depends_on on the one resource that needs it, such as the target group being attached to a listener before the ECS service registers.\n\nFor prod, I would copy environments/dev to environments/prod with its own state key, and ideally a separate AWS account for blast radius and billing. The modules already branch on environment: ALB deletion protection, immutable ECR tags, indexable robots header. I would set per-AZ NAT, minimum two tasks, a real domain and certificate, WAF, access logs, longer log retention and prevent_destroy on key resources.\n\nThe GitHub OIDC provider is unique per account, so I would make it a shared singleton rather than recreating it.",
          keyPoints: [
            'Module depends_on widens dependencies and defers data reads',
            'Prefer attribute references or resource-level depends_on',
            'Prod: own state, separate account, per-AZ NAT, min 2 tasks, domain, WAF, logs',
            'OIDC provider is account-unique so make it a singleton',
          ],
        },
      ],
      takeaway: 'Modules wire through inputs and outputs; cycles are broken by moving the joining resource up; count is positional, for_each is keyed.',
    },
    {
      id: 'aws-bootstrap-debug',
      title: 'Debug: local-exec fights Terraform over cookie domains',
      level: 'deep',
      setup: 'After each terraform apply the cookie behaviour flips: logins work for a while, then cookies are rejected, then work again.',
      steps: [
        {
          id: 'aws-bootstrap-debug-1',
          kind: 'open',
          interviewer: 'Debug: COOKIE_DOMAIN in SSM keeps changing between the ALB hostname and the CloudFront hostname. How do you find out why?',
          modelAnswer:
            "I look for who writes that parameter. In our case two writers exist. The parameter-store module sets it from a Terraform local that is the ALB DNS name and has no ignore_changes on that parameter. Separately, bootstrap.tf has a null_resource with local-exec that overwrites the same parameter with the CloudFront domain using aws ssm put-parameter, and update-urls.sh also writes the CloudFront value while setup-https.sh writes the ALB value.\n\nSo the stored value depends on who ran last. A later terraform apply sees drift and writes the ALB value back, while the null_resource only reruns when its triggers change. Tasks resolve secrets at start, so the visible behaviour also depends on when the service last redeployed.\n\nTo prove it I would read the parameter history with get-parameter-history, which shows versions and last modified times, and correlate with applies. The fix is single ownership: Terraform is the only writer, and I remove the provisioner.",
          keyPoints: [
            'Find all writers: Terraform param, null_resource local-exec, two scripts',
            'No ignore_changes on URL parameters so Terraform reverts script writes',
            'Tasks read at start, so behaviour depends on last redeploy',
            'Evidence: parameter history and timestamps; fix by single ownership',
          ],
        },
        {
          id: 'aws-bootstrap-debug-2',
          kind: 'mcq',
          bridge: 'Why does the wrong value matter to a browser?',
          interviewer: 'The API at the ALB hostname sets a cookie with Domain=<cloudfront hostname>. What does the browser do?',
          options: [
            { text: 'Stores it and sends it to CloudFront only', why: 'The browser rejects it first; it never stores it.' },
            { text: 'Rejects the Set-Cookie because the Domain attribute does not domain-match the host that sent the response', why: 'Correct. A response from host A cannot set a cookie for an unrelated domain B.' },
            { text: 'Stores it as a host-only cookie for the ALB', why: 'Invalid Domain attributes cause rejection rather than falling back to host-only.' },
            { text: 'Sends it to every subdomain of amazonaws.com', why: 'Public suffix rules and domain matching forbid that.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-bootstrap-debug-3',
          kind: 'code-bug',
          bridge: 'Here are the two writers side by side.',
          interviewer: 'Which line in the provisioner conflicts with the Terraform-managed parameter?',
          code: {
            lang: 'hcl',
            caption: 'Two sources of truth for one parameter (shape of main.tf and bootstrap.tf).',
            source: `resource "aws_ssm_parameter" "cookie_domain" {
  name  = "/astrix/dev/COOKIE_DOMAIN"
  type  = "String"
  value = module.alb.alb_dns_name
}

resource "null_resource" "update_urls" {
  provisioner "local-exec" {
    command = "aws ssm put-parameter --name /astrix/dev/COOKIE_DOMAIN --value \${module.cloudfront_s3.distribution_domain_name} --type String --overwrite"
  }
}`,
          },
          bugLines: [9],
          explanation:
            'The provisioner overwrites a parameter that Terraform also owns, with a different value (CloudFront instead of ALB). The next apply sees drift and reverts it. Remove the provisioner write, or have exactly one writer and mark the parameter ignore_changes if scripts must own it. Note provisioners run outside the plan and only rerun when triggers change.',
          fixedSource: `resource "aws_ssm_parameter" "cookie_domain" {
  name  = "/astrix/dev/COOKIE_DOMAIN"
  type  = "String"
  value = module.alb.alb_dns_name
}
# No local-exec writes: Terraform is the only writer.`,
        },
        {
          id: 'aws-bootstrap-debug-4',
          kind: 'open',
          bridge: 'And what replaces the bootstrap docker push?',
          interviewer: 'bootstrap.tf also builds and pushes an image from a laptop. What do you replace the whole file with?',
          modelAnswer:
            "The file solves a chicken-and-egg: the ECS service needs an image in ECR, but ECR is created by the same apply, and some URL parameters depend on resources created later. local-exec solves it, but badly. Provisioners are outside the plan, are not idempotent by design, need Docker and a named AWS profile on the machine, and the image is built from whatever is in the laptop's working tree and tagged latest, so it is not tied to a commit. The README claims they were removed, but they are still there with defaults true, so CI would fail.\n\nI would do a two-phase apply: phase one creates the network, ECR and IAM, CI pushes the first image, phase two creates the service. Or create the service with desired_count zero until an image exists. URLs become purely Terraform outputs. A forced redeploy after config changes is a CI step after apply, not a provisioner.\n\nAnd I would fix the README in the same PR, because docs that contradict code erode trust more than a cost shortcut.",
          keyPoints: [
            'Chicken-and-egg: service needs an image, ECR is created in same apply',
            'Provisioners: not in plan, need Docker/profile, untraceable image, default on',
            'Replace with two-phase apply or desired_count 0, CI pushes images',
            'Fix stale README claim in the same change',
          ],
        },
      ],
      takeaway: 'One writer per parameter. Provisioners hide state from the plan and fail on any machine that is not the original laptop.',
    },
    {
      id: 'aws-cost',
      title: 'Cost: where the money goes',
      level: 'core',
      setup: 'A hiring manager who owns a cloud bill asks you to price the dev environment on the spot.',
      steps: [
        {
          id: 'aws-cost-1',
          kind: 'open',
          interviewer: 'Roughly what does this environment cost per month, and which line surprises people?',
          modelAnswer:
            "This is my own arithmetic from public us-east-1 list prices, which I would re-check on the pricing pages before quoting. One 0.5 vCPU, 1 GB Fargate task is about 0.5 times 0.04048 plus 1 times 0.004445 per hour, so roughly 0.0247 dollars an hour, about 18 dollars over 730 hours. One to two tasks is 18 to 36.\n\nThe fixed floor is bigger than compute: an ALB around 16 dollars, a NAT gateway around 33 plus per-GB processing, and public IPv4 addresses for the ALB nodes and the NAT elastic IP at about half a cent an hour each, roughly 11. With the KMS key and a few dollars of CloudWatch, the baseline is about 80 to 100 dollars. CloudFront, S3 and ECR are near zero at this scale.\n\nSo the network pieces cost more than compute, which is what surprises people. I have no billing data from the account, so these are estimates, not observed costs.",
          keyPoints: [
            'Task math: 0.5 x 0.04048 + 1 x 0.004445 ≈ 0.0247 per hour, ~18 per month',
            'ALB, NAT and public IPv4 form the fixed floor',
            'Baseline roughly 80-100 per month by estimate',
            'Labels it as list-price arithmetic, not observed billing [confirm: real bill]',
          ],
        },
        {
          id: 'aws-cost-2',
          kind: 'mcq',
          bridge: 'Which lever first?',
          interviewer: 'Which is the best first cost lever for this environment without weakening security?',
          options: [
            { text: 'Move tasks to public subnets with public IPs to drop the NAT', why: 'It saves money but makes tasks internet-addressable, protected only by security groups.' },
            { text: 'Scale to zero out of hours and destroy or stop paying for idle network pieces; consider Spot for non-critical tasks', why: 'Correct as a low-risk lever for a dev environment. Interface endpoints are billed per AZ and hour and rarely pay back for one small task.' },
            { text: 'Switch the ALB to a larger size', why: 'That raises cost.' },
            { text: 'Turn off the KMS key', why: 'It costs about a dollar and protects secrets; deleting it would lose every SecureString.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-cost-3',
          kind: 'oneword',
          bridge: 'Parameter Store tier.',
          interviewer: 'What is the price of a standard-tier SSM Parameter Store parameter: free, or billed per parameter per month?',
          accepted: ['free', 'no cost', 'nothing', 'zero'],
          explanation:
            'Standard-tier parameters have no additional charge, which is the main reason this project uses Parameter Store instead of Secrets Manager. Secrets Manager charges per secret per month and adds rotation. Advanced-tier parameters are billed.',
        },
        {
          id: 'aws-cost-4',
          kind: 'open',
          bridge: 'You set a budget alert. Is it right?',
          interviewer: 'The AWS Budget defaults to 50 dollars with a forecast alert at 80 percent. Good or bad?',
          modelAnswer:
            "By my estimate it is too low for this baseline: if the real monthly spend is 80 to 100 dollars, the forecast alert will fire almost immediately and then be ignored as noise. An alert that always fires is worse than none because people learn to filter it. I could not read the real tfvars, so the live value may be different. [confirm: the actual budget limit]\n\nI would set the limit to the expected baseline with headroom, keep the forecast alert at around 80 percent and an actual alert at 100 percent, and add a second tier at about 120 percent that goes somewhere louder than email. I would also consider cost anomaly detection and cost allocation tags, which we already have through default_tags.\n\nThe things that could surprise the bill are NAT data processing, CloudWatch log ingest and Container Insights, none of which the autoscaling cap controls. Max four tasks caps compute at roughly 72 dollars.",
          keyPoints: [
            'Default limit of 50 is below the estimated baseline: noisy alert',
            'Set limit to baseline plus headroom, add a louder second tier',
            'Surprise sources: NAT data, log ingest, Container Insights',
            'Max 4 tasks bounds compute only',
          ],
        },
      ],
      takeaway: 'Do the task arithmetic out loud, say the network floor dominates, and label every number as an estimate.',
    },
    {
      id: 'aws-ha-dr',
      title: 'High availability and disaster recovery',
      level: 'deep',
      setup: 'The interviewer drops a failure scenario on you and wants a step-by-step answer.',
      steps: [
        {
          id: 'aws-ha-dr-1',
          kind: 'open',
          interviewer: 'AZ a fails. What happens to AstriX, step by step?',
          modelAnswer:
            "The NAT gateway is in the public subnet in AZ a, and it is the only one. The ALB has nodes in both AZs, so it keeps serving through AZ b. Tasks in AZ b keep running and keep serving requests, but every private subnet routes through that one NAT. So new outbound connections to Neon, Redis, Google and Resend fail, and any task that restarts cannot pull its image or fetch secrets.\n\nIf the autoscaler had trimmed the service to one task and it was in AZ a, there is nothing in AZ b, ECS must start a replacement there, and it needs egress to pull the image, so it fails. If two tasks existed, one in each AZ, the AZ b task survives until it needs a new connection to the database.\n\nSo an AZ failure can become a full outage even though AZ b is healthy. The fixes are per-AZ NAT, min capacity of two, and testing it. I have not tested this; it is reasoning from the topology.",
          keyPoints: [
            'ALB survives; single NAT in AZ a does not',
            'Tasks in AZ b lose egress to external data and cannot restart',
            'min capacity 1 may leave no task in AZ b',
            'Fixes: per-AZ NAT, min 2; admits it is untested',
          ],
        },
        {
          id: 'aws-ha-dr-2',
          kind: 'mcq',
          bridge: 'Which single component is the weakest link?',
          interviewer: 'Of these, which is the true single point of failure for outbound traffic?',
          options: [
            { text: 'The ALB', why: 'It has nodes in two AZs with cross-zone enabled.' },
            { text: 'The single NAT gateway in one AZ', why: 'Correct. Both private subnets route through it.' },
            { text: 'CloudFront', why: 'It is a global service with many edge locations.' },
            { text: 'The ECR repository', why: 'ECR is regional and highly available; an issue would be regional.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-ha-dr-3',
          kind: 'code-fill',
          bridge: 'Show me the two changes.',
          interviewer: 'Fill in the two tfvars that remove the NAT SPOF and the redundancy hole.',
          lang: 'hcl',
          template: `single_nat_gateway = ___
ecs_min_capacity   = ___`,
          blanks: [['false'], ['2']],
          explanation:
            'single_nat_gateway = false builds a NAT and EIP per AZ with one private route table per AZ, and ecs_min_capacity = 2 stops the autoscaler from trimming to a single task. Cost: roughly one more NAT (~33 dollars) and one more small task (~18 dollars) at list price.',
        },
        {
          id: 'aws-ha-dr-4',
          kind: 'open',
          bridge: 'Now the account or region is gone.',
          interviewer: 'The account or us-east-1 is lost. What is your recovery story?',
          modelAnswer:
            "Compute and edge are reproducible from code: given state, or a fresh state, and the secrets, apply recreates the VPC, ALB, ECS, ECR, CloudFront and SSM in tens of minutes. Then I push an image, set the out-of-band secrets, update the Google OAuth redirect URIs and confirm the SNS subscription. Those manual steps are a real part of the recovery time.\n\nData is not in AWS. Postgres and Redis are external, so recovery point and time depend on the provider's backups. There is no AWS Backup or cross-region copy in this repo, and the README's DR section still names MongoDB, so even the written plan is stale. A single region means a regional outage is a full outage, with no Route 53 failover because there is no domain.\n\nSo the honest summary: stateless parts are rebuildable, the data part is unverified. My first drill would be restoring a database backup into a scratch instance and running the migrations, then applying the stack into a scratch account.",
          keyPoints: [
            'Rebuild from code plus manual steps: image push, OOB secrets, OAuth URIs, SNS confirm',
            'Data tier external: RPO is the provider\'s, no AWS Backup',
            'Single region, no domain, no DNS failover',
            'Stale DR doc; first drill is restore plus migrate',
          ],
        },
      ],
      takeaway: 'Trace the failure through the topology, name the NAT and min-1 holes, and be clear that the data tier is outside this repo.',
    },
    {
      id: 'aws-weak-spots',
      title: 'Curveballs: weakest part, 100x traffic, security review',
      level: 'deep',
      setup: 'The final round. The interviewer stops asking about details and asks for your judgement.',
      steps: [
        {
          id: 'aws-weak-spots-1',
          kind: 'open',
          interviewer: 'What is the weakest part of this infrastructure, and in what order would you fix things?',
          modelAnswer:
            "Not one item but a combination: a self-signed API certificate that browsers do not trust, a single NAT in one AZ, an autoscaling minimum of one, and a deep health check that ties task survival to Neon and Redis. Individually each is a cost or time shortcut. Together, a dependency blip makes health checks fail, the container check kills tasks, replacements cannot start if egress is broken, and the only signal is an email alarm.\n\nI would fix in order of user impact. First a real domain and ACM certificate, since it makes the API usable by browsers without manual cert acceptance. Second, split liveness from readiness. Third, minimum two tasks. Fourth, per-AZ NAT. Then the ownership cleanup: remove local-exec provisioners and the two writers of SSM parameters, shrink the task role, fix the CI roles, commit the provider lock file.\n\nWhat is genuinely good: SG-to-SG rules, OAC with SourceArn, KMS ViaService, PassRole scoping, OIDC sub pinning, the circuit breaker, and the out-of-band secrets pattern.",
          keyPoints: [
            'Names the compounding combination, not a single item',
            'Prioritises by user impact: domain and cert, health split, min 2, per-AZ NAT',
            'Then ownership cleanup and IAM tightening',
            'Also names real strengths',
          ],
        },
        {
          id: 'aws-weak-spots-2',
          kind: 'open',
          bridge: 'Scale it.',
          interviewer: 'Traffic grows 100 times. What breaks first?',
          modelAnswer:
            "In order: first the tasks. Max capacity is four small tasks with CPU-based scaling and one-minute metrics, so a sudden jump overwhelms before scaling reacts. I would scale on request count per target and keep warm capacity.\n\nSecond, and more likely the real wall, the data tier. Each task opens its own Postgres and Redis pools, so Neon's connection limits become the bottleneck before Fargate does. I would cap pool sizes per task and size maximum tasks against provider limits, possibly with a pooler.\n\nThird, the NAT: all database and Redis traffic goes through one gateway, which scales but bills per GB and sits in one AZ. Fourth, the ALB scales automatically but not instantly, and the deep health check adds a database round trip per target per interval. Fifth, there is no WAF or edge rate limiting, so abusive traffic reaches the app, which has its own limiter. The frontend scales essentially for free on CloudFront.\n\nI have no load test data, so this is reasoning, and the first step would be a load test.",
          keyPoints: [
            'Tasks: max 4, CPU-based, slow reaction',
            'Database connection limits per task pool are the likely true limit',
            'NAT bills per GB and is a single-AZ dependency',
            'No WAF; frontend scales via CloudFront; needs a load test first',
          ],
        },
        {
          id: 'aws-weak-spots-3',
          kind: 'mcq',
          bridge: 'Someone always asks this.',
          interviewer: 'Why ECS Fargate rather than Kubernetes or Lambda for this app?',
          options: [
            { text: 'Fargate is cheaper than every alternative at any scale', why: 'Fargate has a higher unit price than EC2, and no claim of universal cheapness holds.' },
            { text: 'It is the smallest operational surface for one long-lived container service with pooled DB connections, private networking, ALB integration and one-off migration tasks; EKS adds a control plane and complexity, Lambda fits bursty stateless work', why: 'Correct. The trade-offs are higher unit price, slower start from image pulls, and no host access.' },
            { text: 'Lambda cannot talk to Postgres', why: 'It can, but connection exhaustion and VPC networking considerations make it a worse fit here.' },
            { text: 'Kubernetes cannot run Node.js', why: 'It runs any container.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'aws-weak-spots-4',
          kind: 'open',
          bridge: 'Last one: you are the pentester.',
          interviewer: 'If an auditor reviewed this infrastructure, what would they flag, highest first?',
          modelAnswer:
            "High: the untrusted, SAN-less self-signed API certificate; the API exposed directly on a shared AWS hostname with no WAF; secrets in plaintext tfvars and state; state not CMK-encrypted.\n\nMedium: a task role granting unused SNS, SQS, S3 and DynamoDB access with prefix wildcards, one of which matches the frontend bucket; unrestricted egress on the tasks and the ALB; no flow logs, ALB access logs or CloudFront logs; no CSP header; iam:PassRole without a PassedToService condition; Terraform run as an administrator session; mutable ECR tags and latest.\n\nLow: the legacy OIDC thumbprint, a deprecated X-XSS-Protection header, the default CloudFront certificate's TLS floor, a Lambda role and security group with no Lambda.\n\nStrengths: private compute, SG-to-SG, OAC with SourceArn, public access block on the bucket, OIDC sub pin, CMK with ViaService, tfsec in CI, the image scan gate, the circuit breaker. My first fix would be shrinking the task role to nothing and repairing the CI roles, since it is cheap and removes real privilege.",
          keyPoints: [
            'High: cert, direct API exposure with no WAF, secrets in state',
            'Medium: over-broad task role, open egress, missing logs, no CSP, PassRole condition',
            'Low: thumbprint, deprecated header, TLS floor, unused Lambda scaffolding',
            'Lists strengths and picks a cheap first fix',
          ],
        },
      ],
      takeaway: 'Prioritise by user impact, name compounding failures, and balance the critique with the controls that are genuinely good.',
    },
  ],
}
