import type { Guide } from '../guide-schema'

export const guide: Guide = {
  slug: 'astrix-infra-aws',
  intro:
    "This chapter explains how AstriX, a Jira-style project manager, is deployed on AWS with Terraform, and why each piece is the way it is. It is written for a new graduate who has built web apps but never stood up a VPC. We start from what a network, a load balancer and a container service actually are, then walk through the real Terraform in the repo: the VPC and NAT, security groups, the ALB and its certificate, ECS Fargate, IAM roles, secrets in SSM and KMS, the GitHub OIDC trust, CloudFront in front of a private S3 bucket, and the Terraform state itself. Along the way we use the repo's own gaps as teaching material, because the places where code and intent disagree are where you learn the most: a single NAT gateway, an autoscaler that can trim you to one task, an ignore_changes that hides edits, and a health check that can turn a Redis blip into an outage. Everything cloud-specific was checked against AWS, HashiCorp and GitHub documentation, and prices are labelled as estimates.",
  readingMinutes: 40,
  sections: [
    {
      id: 'orientation',
      title: '1. What is deployed, and what is not',
      blocks: [
        {
          type: 'p',
          text: "AstriX runs in one AWS environment called dev, in us-east-1. The infrastructure is defined in `infra/environments/dev/` and built from nine local Terraform modules in `infra/modules/`: networking, security, iam, ecr, alb, acm, parameter-store, ecs and cloudfront_s3. The shape is simple. A React single-page app is built by Vite, stored in a private S3 bucket and served by CloudFront. An Express API runs as containers on ECS Fargate in private subnets behind an internet-facing Application Load Balancer.",
        },
        {
          type: 'p',
          text: "Just as important is what is not there. There is no RDS and no ElastiCache. PostgreSQL and Redis are external managed services, and the backend receives their URLs from SSM Parameter Store. There is no WAF, no Route 53 zone, no VPC endpoint, no network ACL, no Secrets Manager, no CodeDeploy and only one environment. The source guide verified this with a search over every `.tf` file. When you explain a project in an interview, saying what is absent is as credible as listing what exists.",
        },
        {
          type: 'terms',
          items: [
            { term: 'VPC', meaning: 'Virtual Private Cloud: your own isolated network inside one AWS region, defined by an IP range such as 10.0.0.0/16.' },
            { term: 'Subnet', meaning: 'A slice of the VPC range that lives in exactly one Availability Zone (AZ), which is one physical data-centre group in a region.' },
            { term: 'Internet gateway (IGW)', meaning: 'The VPC component that connects it to the public internet. A subnet is called public when its route table sends 0.0.0.0/0 to the IGW.' },
            { term: 'NAT gateway', meaning: 'A managed device that lets resources without public IPs start outbound connections to the internet, while refusing connections started from outside.' },
            { term: 'Security group (SG)', meaning: 'A stateful allow-only firewall attached to a network interface. Rules can name another security group as the source.' },
            { term: 'ALB', meaning: 'Application Load Balancer: a layer-7 balancer that terminates TLS, understands HTTP and forwards requests to healthy targets.' },
            { term: 'ECS / Fargate', meaning: 'ECS is AWS\'s container scheduler. Fargate is the mode where AWS runs the compute, so you pay per vCPU and GB of the task and manage no servers.' },
            { term: 'Task definition / task / service', meaning: 'A task definition is the versioned blueprint for containers. A task is one running copy. A service keeps the desired number of tasks alive and wires them to a load balancer.' },
            { term: 'IAM role', meaning: 'An identity with permissions and a trust policy saying who may assume it. Assuming it returns short-lived credentials.' },
            { term: 'OIDC', meaning: 'OpenID Connect: a signed-token protocol. GitHub issues a signed JWT to a workflow run, and AWS accepts it in exchange for temporary credentials.' },
            { term: 'KMS key policy', meaning: 'The resource policy on an encryption key. For customer-managed keys it is the primary authority over who may use the key.' },
            { term: 'Terraform state', meaning: 'Terraform\'s record mapping each resource block to the real object it created, plus the attributes it last saw.' },
          ],
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The two request paths. The API does not go through CloudFront; that was a deliberate decision with costs we cover later.',
          source: `Path A  static SPA
  Browser --HTTPS--> CloudFront --OAC (SigV4)--> S3 bucket (private)

Path B  API
  Browser --HTTPS--> ALB (public subnets, :443)
        --HTTP :3000--> Fargate task (private subnets)

Path C  what the task itself calls
  Task --> NAT gateway --> Internet: Neon Postgres, Redis, Google OAuth, Resend`,
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Drift between docs and code',
          text: "The source guide records that `infra/README.md` still says the backend uses MongoDB Atlas, links to an `infra/PLAN.md` that does not exist, and claims the `local-exec` provisioners were removed when `bootstrap.tf` still contains them. Line references in this chapter were re-checked against the repo and some had shifted by a few lines, so treat them as approximate. When docs and code disagree, trust the code and say so.",
        },
      ],
    },
    {
      id: 'networking',
      title: '2. Networking: VPC, subnets and the NAT decision',
      blocks: [
        {
          type: 'p',
          text: "A VPC is defined by a primary CIDR block. AstriX uses 10.0.0.0/16, which is 65,536 addresses. Inside it are four /24 subnets: two public (10.0.1.0/24 and 10.0.2.0/24) and two private (10.0.10.0/24 and 10.0.20.0/24), one of each per AZ. AWS reserves the first four addresses and the last one in every subnet, so a /24 gives 251 usable addresses, not 256. You cannot resize a subnet later, and overlapping CIDRs block peering, so leaving gaps such as 10.0.30.0/24 for future database subnets is a cheap habit.",
        },
        {
          type: 'p',
          text: "The words public and private are not a property you set on a subnet. A subnet is public because its route table has a default route to an internet gateway. It is private because its default route points at a NAT gateway instead. Traffic between resources inside the VPC matches the implicit local route, which wins by longest-prefix match, so an ALB talking to a task never touches the NAT or the internet gateway.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/networking/main.tf (about lines 158-215): one NAT or one per AZ, chosen by a variable, with a precondition that guards the per-AZ shape.',
          source: `locals {
  nat_gateway_count = var.enable_nat_gateway ? (var.single_nat_gateway ? 1 : length(var.public_subnet_cidrs)) : 0
  private_route_table_count = var.enable_nat_gateway && !var.single_nat_gateway ? length(var.private_subnet_cidrs) : 1
}

resource "aws_nat_gateway" "main" {
  count         = local.nat_gateway_count
  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = aws_subnet.public[count.index].id
  depends_on    = [aws_internet_gateway.main]

  lifecycle {
    precondition {
      condition     = var.single_nat_gateway || length(var.private_subnet_cidrs) <= length(var.public_subnet_cidrs)
      error_message = "Per-AZ NAT needs at least as many public subnets as private subnets."
    }
  }
}`,
        },
        {
          type: 'p',
          text: "Read the code for what it teaches. The `count` expression picks one NAT or one per public subnet. The `depends_on` on the internet gateway is a hidden dependency: nothing in the NAT block references the IGW's attributes, so Terraform could not infer that the gateway must exist first. The `precondition` is a custom condition (Terraform 1.2 and later) that fails the plan with a readable message instead of creating a broken network. Because subnets index into the AZ list with `count.index`, public subnet 0 and private subnet 0 are in the same AZ, and that alignment is what makes per-AZ NAT routing correct.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what the single NAT costs when an AZ fails',
          text: "Dev uses `single_nat_gateway = true`, so one NAT sits in public subnet 0 in AZ a. Suppose AZ a fails. The ALB has nodes in both AZs, so it keeps answering. A task in AZ b is still running. But its route table sends 0.0.0.0/0 to a NAT that no longer exists, so any new connection to Neon, Redis or Google fails, and a restarted task cannot pull its image from ECR or fetch secrets from SSM. If the autoscaler had trimmed the service to a single task that happened to be in AZ a, there is nothing left in AZ b, and ECS needs egress it does not have to start a replacement. One cheap component in one AZ undoes the two-AZ design. Switching to `single_nat_gateway = false` builds one NAT and one private route table per AZ at roughly the cost of one more NAT (about 33 dollars a month at list price, which you should re-check).",
        },
        {
          type: 'p',
          text: "There is a second networking cost. The repo has no VPC endpoints, so every image-layer pull, SSM fetch and log write from Fargate goes through the NAT and is billed per GB processed. Gateway endpoints for S3 are free. Interface endpoints for ECR, SSM and CloudWatch Logs cost per endpoint per AZ per hour, so for one or two small tasks they rarely pay back. The right answer depends on measured NAT data volume, not on principle.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: reserved addresses and NAT placement are documented behaviour',
          text: "The AWS VPC user guide lists the five reserved addresses in each IPv4 subnet (network address, VPC router, DNS, one for future use, and broadcast), which is where the 251 figure comes from. A NAT gateway must live in a public subnet because it needs a route to the internet gateway itself. This repo's own comment above the NAT block spells out both shapes and their cost, which is a good habit: write the trade-off next to the switch.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'A migration trap in the same file',
          text: "Adding `count` to `aws_route_table.private` changes its address from `aws_route_table.private` to `aws_route_table.private[0]`. On an environment that is already applied, Terraform would plan to destroy and recreate the table, which severs egress. The repo documents a manual state move. Today you would write a `moved` block (Terraform 1.1 and later) so the rename is reviewable in the plan.",
        },
      ],
    },
    {
      id: 'sg-alb',
      title: '3. Security groups, the load balancer and health checks',
      blocks: [
        {
          type: 'p',
          text: "Two security groups matter at runtime. The ALB group allows inbound 80 and 443 from anywhere. The ECS tasks group allows inbound on the app port only from the ALB group. That is the tiered security group pattern: the rule refers to a group, not an IP range, so it follows the ALB's network interfaces as they scale, and no other resource in the VPC, even in the same subnet, can reach the container.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/security/main.tf (about lines 91-127): the key boundary is the source security group, not a CIDR.',
          source: `resource "aws_security_group" "ecs_tasks" {
  name   = "\${var.project_name}-\${var.environment}-ecs-tasks-sg"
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

  lifecycle {
    create_before_destroy = true
  }
}`,
        },
        {
          type: 'p',
          text: "Security groups are stateful: if a request is allowed in, the reply is allowed out automatically. Network ACLs, by contrast, are stateless, attach to subnets, support deny rules and match only on CIDR. This repo uses only security groups and the default allow-all network ACL. The egress is wide open on both groups. For the task that is pragmatic, because Neon, Redis, Google and Resend live on arbitrary internet addresses and there is no egress proxy, but it means a compromised container can reach anywhere. The ALB's egress could be tightened to the tasks group on port 3000 at no cost.",
        },
        {
          type: 'p',
          text: "The `create_before_destroy` lifecycle rule exists because a security group in use by a network interface cannot be deleted, and names must be unique within a VPC. If a change forces replacement, Terraform's default order, delete then create, would fail or leave a gap. With the rule it creates the new group first, repoints dependents, then deletes the old one. Fixed names can collide with that order, which is why name_prefix is the usual companion. Check which your module uses before relying on it.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/alb/main.tf (about lines 47-83): target type ip is required for Fargate; the numbers below drive the arithmetic in the next example.',
          source: `resource "aws_lb_target_group" "backend" {
  name        = "\${var.project_name}-\${var.environment}-tg"
  port        = var.backend_port
  protocol    = "HTTP"
  vpc_id      = var.vpc_id
  target_type = "ip"

  health_check {
    enabled             = true
    healthy_threshold   = 2
    unhealthy_threshold = 3
    timeout             = 5
    interval            = 30
    path                = var.health_check_path
    matcher             = "200-299"
  }

  deregistration_delay = 30
}`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: health-check timing in seconds',
          text: "Interval 30 s, unhealthy threshold 3, healthy threshold 2. A target that starts failing is marked unhealthy after three consecutive failures, so about 3 x 30 = 90 seconds of exposure (the interval is approximate, so call it roughly 90). A new target must pass two consecutive checks: about 2 x 30 = 60 seconds before the ALB counts it healthy. The ECS service adds `health_check_grace_period_seconds = 60`, during which ECS ignores unhealthy load balancer and container health results, so a slow Node start is not killed early. The AWS defaults for an ALB target group are different (healthy 5, unhealthy 2, interval 30, timeout 5), so these values were chosen on purpose and are worth defending.",
        },
        {
          type: 'p',
          text: "Two more behaviours to know. First, the deregistration delay. AWS defaults it to 300 seconds, during which a deregistering target is `draining` and may finish in-flight requests. This repo sets 30 seconds so rolling deploys are quick. The trade-off is that a request longer than the delay is cut, so the app must handle SIGTERM and finish quickly. Second, fail-open. If a target group contains only unhealthy targets, AWS documents that the load balancer routes to all of them anyway. You avoid a hard blackout, but you now send users to broken backends.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: the ALB listener split and conditional redirect',
          text: "The repo keeps the port 443 listener in the root module, not inside the alb module, to break a real dependency loop: with no custom domain the certificate's common name needs the ALB DNS name, so acm depends on alb, and if alb also created the HTTPS listener it would need acm's certificate. The port 80 listener uses two mutually exclusive `dynamic` blocks so exactly one default action exists, forward or a permanent 301 redirect to 443. Two small patterns worth copying: conditional blocks via `dynamic`, and resolving cycles by moving the joining resource up one level.",
        },
      ],
    },
    {
      id: 'tls',
      title: '4. TLS: the self-signed certificate and the real fix',
      blocks: [
        {
          type: 'p',
          text: "TLS is the encryption layer under HTTPS. A certificate proves that the server is allowed to speak for a hostname, and browsers trust it only if it chains to a certificate authority they know. AWS Certificate Manager (ACM) issues free public certificates and renews them automatically, but only after you prove you control the domain. You cannot prove that for `*.elb.amazonaws.com`, because AWS owns it.",
        },
        {
          type: 'p',
          text: "With no custom domain, the acm module therefore generates a self-signed RSA-4096 certificate with the Terraform tls provider and imports it into ACM so the HTTPS listener can attach it. That has four consequences, all visible in the code. Browsers do not trust it, so a `fetch` from the CloudFront-served app to the API fails unless the user manually accepted the certificate for that origin. The certificate has only a Common Name and no subject alternative name, and modern browsers validate hostnames against SANs. Imported certificates do not auto-renew and this one lasts 365 days. And the private key is stored in Terraform state, in plaintext.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/acm/main.tf (about lines 110-164): the dormant real-domain path. DNS validation records come from a for_each over the validation options.',
          source: `resource "aws_acm_certificate" "custom_domain" {
  domain_name       = var.custom_domain_name
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "cert_validation" {
  for_each = {
    for dvo in aws_acm_certificate.custom_domain.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      record = dvo.resource_record_value
      type   = dvo.resource_record_type
    }
  }

  allow_overwrite = true
  zone_id         = var.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  records         = [each.value.record]
  ttl             = 60
}

resource "aws_acm_certificate_validation" "custom_domain" {
  certificate_arn         = aws_acm_certificate.custom_domain.arn
  validation_record_fqdns = [for r in aws_route53_record.cert_validation : r.fqdn]
}`,
        },
        {
          type: 'p',
          text: "This is the standard recipe. The certificate resource requests the cert, the Route 53 records prove ownership by publishing the CNAME that ACM asks for, and the validation resource blocks until ACM sees the records and issues the cert. `for_each` is keyed by domain name so that adding a name does not renumber the others. The repo's version has one subtle bug: its `certificate_arn` output returns the raw certificate ARN rather than the validation resource's ARN, so a listener could attach before issuance. Consume `aws_acm_certificate_validation.custom_domain.certificate_arn` instead.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'Region rules',
          text: "CloudFront reads viewer certificates only from ACM in us-east-1. An ALB certificate must be in the same region as the ALB, which is also us-east-1 here, so this project happens to satisfy both. Move the ALB to another region and you need two certificates. The default `*.cloudfront.net` certificate also allows older TLS versions regardless of the minimum protocol setting, so a custom domain with the TLSv1.2_2021 security policy is the real fix (the CloudFront docs list which protocols each policy allows).",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: the honest label',
          text: "The strongest way to present this part in an interview is the repo's own situation: HTTPS on the ALB is fine for `curl -k` smoke tests and not for real users. The module has a complete DNS-validated path that has never been enabled, because it needs a domain and a Route 53 zone that the repo does not create. Say that the first step of hardening is buying a domain and serving the API on its own subdomain, which also fixes cross-site cookie problems.",
        },
      ],
    },
    {
      id: 'ecs',
      title: '5. ECS Fargate: tasks, services, deployments and scaling',
      blocks: [
        {
          type: 'p',
          text: "ECS has four nouns. A cluster is a logical grouping. A task definition is an immutable, versioned blueprint holding the image, CPU and memory, roles, environment, secrets, logging and health check. A task is one running instance. A service is the scheduler that keeps a desired number of tasks running, replaces failures, registers tasks with the ALB and performs deployments. On Fargate you pay for the CPU and memory size you request, and each task gets its own network interface in your subnet because it uses the `awsvpc` network mode. AstriX uses 0.5 vCPU and 1 GB per task.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/ecs/main.tf (about lines 236-289): rolling update, circuit breaker with rollback, and the count owned by the autoscaler.',
          source: `resource "aws_ecs_service" "backend" {
  name            = "\${var.project_name}-\${var.environment}-backend-service"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.backend.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [var.ecs_security_group_id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = var.target_group_arn
    container_name   = "backend"
    container_port   = var.container_port
  }

  health_check_grace_period_seconds = var.health_check_grace_period

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  lifecycle {
    ignore_changes = [desired_count]
  }
}`,
        },
        {
          type: 'p',
          text: "Several lines carry hidden lessons. `launch_type = \"FARGATE\"` means the service ignores the cluster's default capacity provider strategy: AWS documents that a service uses either a launch type or a capacity provider strategy, never both. So the `FARGATE_SPOT` weights defined on the cluster are decorative today. `assign_public_ip = false` plus private subnets means image pulls and secret fetches depend on the NAT. `ignore_changes = [desired_count]` hands the count to the autoscaler after creation, which matters in section 9 below.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: a rolling deployment with desired count 2',
          text: "Minimum healthy 100 percent of 2 is 2 tasks, rounded up. Maximum 200 percent of 2 is 4 tasks, rounded down. ECS starts 2 new tasks beside the 2 old ones (4 total), waits until the new ones count as healthy (container health check and ALB check both pass), then stops the old 2. Capacity never drops below 2, but you need headroom for 4: free subnet addresses (4 of 251, trivial), enough Fargate vCPU quota, and roughly double compute cost for the minutes the deploy lasts. The circuit breaker adds a safety net. By AWS's documentation the default threshold is 50 percent of the desired count, clamped to a minimum of 3 and a maximum of 200. For desired count 2 that is 0.5 x 2 = 1, raised to 3, so three failed launches or failed health checks mark the deployment FAILED and ECS rolls back to the last completed deployment.",
        },
        {
          type: 'p',
          text: "The circuit breaker is only supported for services using the ECS rolling controller, and it counts two kinds of failure: tasks that never reach RUNNING, and tasks replaced because the load balancer, Cloud Map or container health checks failed. It does not know whether your business logic is correct. A release that starts, passes `/health` and returns wrong data completes happily. That is why the post-deploy smoke test and the error-rate alarm matter more than another deployment mechanism.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/ecs/main.tf (about lines 296-338): two target tracking policies, CPU 70 percent and memory 80 percent, from min 1 to max 4.',
          source: `resource "aws_appautoscaling_target" "ecs" {
  max_capacity       = 4
  min_capacity       = 1
  resource_id        = "service/\${aws_ecs_cluster.main.name}/\${aws_ecs_service.backend.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  service_namespace  = "ecs"
}

resource "aws_appautoscaling_policy" "scale_up_cpu" {
  name               = "astrix-dev-scale-up-cpu"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.ecs.resource_id
  scalable_dimension = aws_appautoscaling_target.ecs.scalable_dimension
  service_namespace  = aws_appautoscaling_target.ecs.service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
    target_value       = 70
    scale_in_cooldown  = 300
    scale_out_cooldown = 60
  }
}`,
        },
        {
          type: 'p',
          text: "Target tracking creates and manages its own CloudWatch alarms, and you should not edit them. The AWS documentation states the rule for several policies: it scales out when any policy is ready to scale out, and scales in only when all are ready, using the policy that yields the largest capacity. That favours availability. It also says scale-in is deliberately more conservative than scale-out.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The redundancy hole',
          text: "The tfvars say `desired_count = 2`, but `min_capacity = 1` and the service ignores later changes to desired count. In an idle dev environment CPU sits far below 70 percent, so target tracking scales in to one task, which means one AZ and no redundancy. The two-tasks-across-two-AZs claim is only the initial state. Set `ecs_min_capacity = 2` (about one more small task, roughly 18 dollars a month by the estimate in section 10) and the claim becomes true.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: what AWS documents about the circuit breaker and Spot',
          text: "The ECS developer guide describes the circuit breaker's two stages (tasks reaching RUNNING, then health checks) and its configurable failure counting and threshold (`resetOnHealthyTask`, BOUNDED_PERCENT, COUNT). The same guide's service definition page says a capacity provider strategy and a launch type are mutually exclusive on a service, and that its ECS deployment controller now documents rolling, blue/green, linear and canary strategies. So the source guide's statement that blue/green needs CodeDeploy is out of date in part: check the current docs before choosing a path.",
        },
      ],
    },
    {
      id: 'iam-secrets',
      title: '6. IAM roles, secrets and the KMS key policy',
      blocks: [
        {
          type: 'p',
          text: "ECS tasks use two different roles and people confuse them constantly. The task execution role belongs to the ECS and Fargate agent. It pulls the image from ECR, ships logs through the `awslogs` driver, and fetches secrets from SSM or Secrets Manager before your code starts. The AWS guide says explicitly that these permissions are not directly accessible by the containers. The task role is what your application code gets, through the container credentials endpoint, when it calls the AWS SDK. Both are assumed by the service `ecs-tasks.amazonaws.com`, but they hold different permissions.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/iam/main.tf (about lines 74-113): the execution role reads one SSM path and decrypts through SSM only.',
          source: `resource "aws_iam_role_policy" "ecs_task_execution_secrets" {
  role = aws_iam_role.ecs_task_execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "GetSecrets"
        Effect   = "Allow"
        Action   = ["ssm:GetParameters"]
        Resource = ["arn:aws:ssm:\${var.aws_region}:\${var.aws_account_id}:parameter/\${var.project_name}/\${var.environment}/*"]
      },
      {
        Sid      = "DecryptSecrets"
        Effect   = "Allow"
        Action   = ["kms:Decrypt"]
        Resource = [var.kms_key_arn]
        Condition = {
          StringEquals = { "kms:ViaService" = "ssm.\${var.aws_region}.amazonaws.com" }
        }
      }
    ]
  })
}`,
        },
        {
          type: 'p',
          text: "The shape is least privilege done well: a path-scoped resource, one key, and a `kms:ViaService` condition so the role can decrypt only when the call is made through SSM. The repo's version also lists `GetParameter` and `GetParametersByPath`, which the ECS secrets feature does not need; AWS documents `ssm:GetParameters` as the required action. The task role is the weak side. It carries an inline policy for SNS, SQS, S3, DynamoDB, CloudWatch metrics and X-Ray, but the Express backend uses none of them. Worse, its S3 statement uses the pattern `astrix-dev-*`, which matches the frontend bucket `astrix-dev-frontend`, so a compromised container could overwrite the single-page app that CloudFront serves to every user. The correct task role for this app is empty.",
        },
        {
          type: 'p',
          text: "How do secrets actually arrive? The task definition's `secrets` block maps an environment variable name to a parameter ARN with `valueFrom`. When a task starts, the agent uses the execution role to call `ssm:GetParameters`, KMS decrypts through SSM, and the value is injected as an ordinary environment variable. AWS documents the consequence: the value is injected when the container starts, and a later update is not delivered to running containers. You must launch a new task, or update the service with force new deployment.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/parameter-store/main.tf (about lines 108-124): create once, never overwrite, so an operator can rotate out of band.',
          source: `resource "aws_ssm_parameter" "database_url" {
  name        = "/\${var.project_name}/\${var.environment}/DATABASE_URL"
  description = "PostgreSQL connection URL"
  type        = "SecureString"
  value       = var.database_url
  key_id      = local.parameter_kms_key_id

  lifecycle {
    ignore_changes = [value]
  }
}`,
        },
        {
          type: 'p',
          text: "Two patterns coexist. For most secrets, Terraform creates the parameter from a sensitive variable and then ignores later changes to the value. That allows out-of-band rotation, but the value still passes through `terraform.tfvars` and into state, because `sensitive = true` only hides it from CLI output. For the Resend API key and the metrics token, Terraform creates the parameter with the literal `CHANGE_ME`, and an operator sets the real value by hand, so the secret never enters tfvars or state. The backend refuses to boot in production while either is still a placeholder, so forgetting fails loudly. That second pattern is the one to copy.",
        },
        {
          type: 'p',
          text: "Why Parameter Store and not Secrets Manager? Standard-tier parameters have no additional charge. Secrets Manager charges per secret per month and adds automatic rotation and cross-account sharing, which AstriX does not use. ECS can inject from both. The decision is a cost-versus-rotation trade, and you would move a single secret, such as a database credential, to Secrets Manager the day you want rotation.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/parameter-store/main.tf (about lines 34-84): the key policy names the account root and, separately, the execution role.',
          source: `resource "aws_kms_key" "parameter_store" {
  description             = "KMS key for Parameter Store encryption"
  deletion_window_in_days = 7
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "EnableIAMUserPermissions"
        Effect    = "Allow"
        Principal = { AWS = "arn:aws:iam::\${data.aws_caller_identity.current.account_id}:root" }
        Action    = "kms:*"
        Resource  = "*"
      },
      {
        Sid       = "AllowECSExecutionRoleDecrypt"
        Effect    = "Allow"
        Principal = { AWS = var.ecs_task_execution_role_arn }
        Action    = ["kms:Decrypt", "kms:DescribeKey"]
        Resource  = "*"
        Condition = {
          StringEquals = { "kms:ViaService" = "ssm.us-east-1.amazonaws.com" }
        }
      }
    ]
  })
}`,
        },
        {
          type: 'p',
          text: "KMS is unusual: for a customer-managed key, the key policy is the primary authority. IAM identity policies only count if the key policy delegates to IAM, which the first statement does by naming the account root. That does not hand access to the root user's password; it lets IAM policies in the account govern the key. Without it, an administrator's IAM policy would be useless for that key. The second statement lets the execution role decrypt, and the identity-side policy in the previous listing repeats the permission. Both sides must allow it. Automatic rotation replaces the backing material yearly and keeps old versions so existing ciphertext still decrypts. Deleting the key, by contrast, makes every SecureString unrecoverable once the deletion window ends, which is why `prevent_destroy` would be a sensible addition.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why the iam and parameter-store modules are not a cycle',
          text: "At module level the picture looks circular: iam needs the KMS key ARN, and parameter-store needs the execution role ARN. Terraform builds its graph per resource. The role `aws_iam_role.ecs_task_execution` depends on nothing. The key `aws_kms_key.parameter_store` has a policy that references the role's ARN, so key depends on role. The inline policy `aws_iam_role_policy.ecs_task_execution_secrets` references the key ARN, so policy depends on key. The chain is role, then key, then policy. Three nodes, two edges, no loop. If you ever doubt it, `terraform graph` prints the real edges.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: AWS documents exactly this permission set',
          text: "The ECS task execution role page lists `ssm:GetParameters`, `secretsmanager:GetSecretValue` and `kms:Decrypt` (only for customer-managed keys) as the permissions a task needs to pass sensitive data, and states that the AmazonECSTaskExecutionRolePolicy managed policy covers ECR pulls and log writes. The repo's design, managed policy plus a path-scoped inline policy, matches that guidance. What the docs cannot tell you is when your task role has grown past what the app needs. Periodically compare the policy to actual API usage, for example with IAM Access Analyzer's unused access findings.",
        },
      ],
    },
    {
      id: 'oidc',
      title: '7. GitHub Actions OIDC: deploys with no stored keys',
      blocks: [
        {
          type: 'p',
          text: "The old way to let CI deploy is to create an IAM user, generate an access key, and paste it into GitHub secrets. Keys leak, never expire and are rarely rotated. OIDC replaces that. Each workflow run can request a short-lived signed JSON Web Token from GitHub's issuer, `token.actions.githubusercontent.com`. The workflow presents it to AWS Security Token Service through `AssumeRoleWithWebIdentity`, AWS verifies the signature using the provider's published keys, evaluates the role's trust policy against the token's claims, and returns temporary credentials. The job needs `permissions: id-token: write` to request the token.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/iam/main.tf (about lines 376-436): provider and role trust. The sub condition is the boundary.',
          source: `resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

resource "aws_iam_role" "github_actions" {
  name = "astrix-dev-github-actions-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = { "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com" }
        StringLike   = { "token.actions.githubusercontent.com:sub" = ["repo:\${var.github_org}/\${var.github_repo}:ref:refs/heads/main"] }
      }
    }]
  })
}`,
        },
        {
          type: 'p',
          text: "Two claims matter. `aud` (audience) says who the token is for. It only proves the token was minted for AWS, and any workflow in any repository can get such a token, so `aud` alone protects nothing. `sub` (subject) says which repository and which context the run belongs to, and it is the real boundary. Without a `sub` condition, anyone's repository could assume your role. The thumbprint line is a legacy detail: the AWS IAM documentation says AWS verifies the identity provider's JWKS endpoint against its library of trusted root certificate authorities and falls back to thumbprints only when that fails, so keep the value but do not call it a control.",
        },
        {
          type: 'table',
          caption: 'Default sub claim formats, from the GitHub Actions OIDC documentation.',
          head: ['Job context', 'Default sub claim'],
          rows: [
            ['Push or dispatch on a branch, no environment', 'repo:ORG/REPO:ref:refs/heads/BRANCH'],
            ['pull_request event, no environment', 'repo:ORG/REPO:pull_request'],
            ['Job that declares an environment', 'repo:ORG/REPO:environment:ENVIRONMENT-NAME'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: why the plan job and the deploy jobs cannot assume this role',
          text: "The trust policy allows exactly one subject: `repo:ORG/REPO:ref:refs/heads/main`. Now check each workflow. The infra plan-on-pull-request job sends `repo:ORG/REPO:pull_request`: no match, denied. The deploy-backend, deploy-frontend and rollback jobs declare `environment: production`, so their subject is `repo:ORG/REPO:environment:production`: no match, denied. The apply job declares `environment: infra-apply`: denied. Only a job with no environment on a push to main would match, and none of the workflows is that shape. The source guide's recorded run history shows deploy runs failing at the credentials step, and notes that earlier failures may predate the environment lines, so the cause then may have been account-side. The repo's own comment on the trust policy claims every workflow triggers on push to main or manual dispatch, which is true of triggers but not of the subject once an environment is declared. Even if the assume succeeded, the role has no permission on the state bucket, the lock table, or the read APIs terraform plan needs.",
        },
        {
          type: 'p',
          text: "The fix is not a wildcard such as `repo:ORG/REPO:*`. A wildcard also admits pull request tokens and tokens from any branch, so anyone who can push a branch could change a workflow and gain deploy permissions. Split the roles instead: a read-only plan role trusted for the `pull_request` subject, and a deploy role trusted only for the `environment:production` and `environment:infra-apply` subjects, with required reviewers and a deployment branch rule set in the repository settings. Those environment rules are not in the YAML, so you have to check them by hand.",
        },
        {
          type: 'p',
          text: "The permission policy has good habits worth copying. `ecr:GetAuthorizationToken` has `Resource = \"*\"` with a comment explaining that this action does not support resource-level permissions. `ecs:ListTasks` is confined with an `ecs:cluster` condition. `iam:PassRole` is limited to exactly the two task roles, which closes the classic privilege-escalation path where a CI token registers a task definition running as a powerful role. It could be tightened further with an `iam:PassedToService` condition. The deployment role has SSM read but no `kms:Decrypt` on the key, so CI can read String parameters such as `VITE_API_BASE_URL` but not the SecureStrings.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: bound the blast radius of any OIDC role',
          text: "GitHub's own documentation shows the `sub` condition as the way to scope AWS access, and the three formats in the table are the ones to memorise. Teams commonly add CODEOWNERS on `.github/workflows/`, branch protection on main, and SHA-pinned third-party actions, because anyone who can edit a workflow on an allowed ref can mint tokens at will and a malicious action runs inside the job with the role's credentials. The repo has a CODEOWNERS file, but when the source guide checked, main had no branch protection or ruleset, so it was advisory only.",
        },
      ],
    },
    {
      id: 'cloudfront-s3',
      title: '8. CloudFront and a private S3 bucket',
      blocks: [
        {
          type: 'p',
          text: "The frontend is a folder of static files. It lives in an S3 bucket with all four public-access-block flags on and versioning enabled, so nothing is directly reachable from the internet. CloudFront, the content delivery network, serves it from edge locations. For CloudFront to read a private bucket it uses an origin access control (OAC): CloudFront signs each request to S3 with SigV4, and the bucket policy trusts CloudFront only for that request.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/modules/cloudfront_s3/main.tf (about lines 138-173): OAC plus a bucket policy that names the service principal and pins the distribution.',
          source: `resource "aws_cloudfront_origin_access_control" "frontend" {
  name                              = "astrix-dev-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_s3_bucket_policy" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "AllowCloudFrontServicePrincipal"
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "\${aws_s3_bucket.frontend.arn}/*"
      Condition = {
        StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.frontend.arn }
      }
    }]
  })
}`,
        },
        {
          type: 'p',
          text: "The `AWS:SourceArn` condition is what prevents the confused-deputy problem. Without it, any CloudFront distribution in any account could ask CloudFront, a trusted service, to fetch objects from your bucket. With it, only this distribution may. OAC replaced the older origin access identity because OAI does not support all regions, SSE-KMS or write methods; AWS recommends OAC. If you switch the bucket to SSE-KMS you must also add a key policy statement for the distribution.",
        },
        {
          type: 'p',
          text: "The policy grants `s3:GetObject` but not `s3:ListBucket`. That affects how errors look. The S3 GetObject documentation says that for a missing key S3 returns 404 if the caller has `s3:ListBucket`, and 403 otherwise. CloudFront is the caller here, so a missing key returns 403, and a single-page app needs both 403 and 404 mapped to `/index.html` with status 200. The repo does that with two `custom_error_response` blocks and `error_caching_min_ttl = 0` so errors are not cached. There is a cost: any missing asset also returns a 200 HTML page, so a missing JavaScript chunk shows up as a confusing parse error.",
        },
        {
          type: 'code',
          lang: 'typescript',
          caption: 'The viewer-request CloudFront Function (cloudfront-js-2.0), simplified from main.tf (about lines 403-434). It rewrites SPA routes before the cache lookup.',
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
        {
          type: 'p',
          text: "Because it runs at viewer-request, before the cache, every SPA route shares one cache key, `/index.html`, which maximises hit ratio. The simplification `uri.includes('.')` has a gotcha: a route such as `/invite/john.doe` is treated as a file and goes to S3, which returns 403 and falls through to the error mapping. It still works, slowly and by accident. Testing the last path segment against an extension pattern is safer.",
        },
        {
          type: 'p',
          text: "Deploy order and cache headers complete the picture. Vite content-hashes filenames under `assets/`, so those get `public, max-age=31536000, immutable`. Other static files get one hour. HTML gets `no-cache`. The deploy syncs hashed assets first, other files second and HTML last, so when the new `index.html` becomes visible every chunk it references already exists. A forward deploy never passes `--delete`, because someone with the old page open will lazy-load route chunks by their old names, and a deleted chunk becomes an HTML page served as JavaScript. Finally a single `/*` invalidation refreshes the edge. Invalidation paths are billed after a monthly free allowance, and `/*` counts as one path.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Shape of infra/scripts/deploy-frontend.sh (lines 197-211 in the repo carry the three cache-control values). The order is the point.',
          source: `# 1. Hashed, immutable files first
aws s3 sync dist/assets "s3://$BUCKET/assets" \\
  --cache-control "public, max-age=31536000, immutable"

# 2. Unhashed non-HTML files
aws s3 sync dist "s3://$BUCKET" --exclude "*.html" --exclude "assets/*" \\
  --cache-control "public, max-age=3600"

# 3. HTML last, always revalidated. No --delete on a forward deploy.
aws s3 sync dist "s3://$BUCKET" --exclude "*" --include "*.html" \\
  --cache-control "no-cache"

aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*"`,
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: what a white screen looks like, and why order prevents it',
          text: "Release A has `assets/app-1a2b.js` and `index.html` pointing at it. Release B has `assets/app-9z8y.js` and a new `index.html`. If you upload `index.html` first, a visitor can load B's shell in the second before `app-9z8y.js` exists: S3 returns 403, the error mapping returns `index.html` with status 200, and the browser tries to run HTML as JavaScript. Uploading assets first means that when the new `index.html` becomes visible, `app-9z8y.js` is already there. The old `app-1a2b.js` stays, so a tab still on release A can lazy-load its route chunks. The remaining problem is that the bucket grows forever, which a lifecycle rule that expires old assets after a generous window would handle.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: OAC details straight from the CloudFront docs',
          text: "The CloudFront developer guide says to use a bucket policy that allows the service principal `cloudfront.amazonaws.com` with a `StringEquals` condition on `AWS:SourceArn`, to choose the signing behaviour \"always\", and notes that an S3 website-endpoint origin cannot use OAC. The repo's security headers policy sets frame options DENY, nosniff and a referrer policy, adds HSTS only when a custom domain exists (preload on a shared cloudfront.net hostname would be wrong), and sends no Content-Security-Policy because none is configured, which is a gap rather than a decision.",
        },
      ],
    },
    {
      id: 'terraform-craft',
      title: '9. Terraform craft: state, modules and ownership',
      blocks: [
        {
          type: 'p',
          text: "Terraform's state file maps each resource address in your code, such as `aws_ecs_service.backend`, to the real object it created, plus the attributes it last saw. A plan is a diff between your configuration, the state and a refreshed view of the real world. State must be shared, locked and protected, because it contains every sensitive input in plaintext. AstriX keeps it in an S3 bucket with a DynamoDB table for locking.",
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'infra/environments/dev/backend.tf: S3 backend with DynamoDB locking. The KMS line is commented out, so state uses the bucket default encryption.',
          source: `terraform {
  backend "s3" {
    bucket         = "prod-terraform-state-<ACCOUNT_ID>"
    key            = "dev/infrastructure/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "terraform-locks"
    encrypt        = true
    # kms_key_id   = "arn:aws:kms:us-east-1:<ACCOUNT_ID>:key/<key-id>"
  }
}`,
        },
        {
          type: 'p',
          text: "The DynamoDB lock is a conditional write, so a second apply fails with an error showing who holds the lock. HashiCorp's S3 backend documentation now lists `use_lockfile`, which stores a lock file in the bucket, and marks DynamoDB locking as deprecated and due for removal in a future minor version; the page does not state which Terraform version introduced `use_lockfile`, so check your CLI version before migrating. The same page says to enable bucket versioning for recovery, and that setting `kms_key_id` requires Encrypt, Decrypt and GenerateDataKey permissions on that key. In this repo the bucket and lock table were created by hand, since Terraform cannot store state in a bucket it has not made yet, so their versioning is a prerequisite documented in prose rather than proven by code.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'The lock file is gitignored',
          text: "`.terraform.lock.hcl` pins provider versions and checksums so that `terraform init` is reproducible. Here it is listed in `.gitignore`. The provider constraint is `~> 5.0`, which allows any 5.x, so CI and a laptop can resolve different provider versions and produce different plans. The source guide's checkout had AWS provider 5.100.0 locally. HashiCorp's guidance is to commit the lock file.",
        },
        {
          type: 'p',
          text: "Ownership is the deepest Terraform lesson in this repo. Terraform wants to own everything it creates. Real systems have other writers: the autoscaler changes the service desired count, CI registers new task definition revisions, and operators overwrite secret values. `lifecycle { ignore_changes = [...] }` tells Terraform to stop diffing a field. The repo uses it three ways, and each has a different risk profile.",
        },
        {
          type: 'table',
          caption: 'The three ignore_changes in the repo.',
          head: ['Resource and field', 'Who owns it instead', 'Risk'],
          rows: [
            ['aws_ecs_service.desired_count', 'The autoscaler', 'The tfvars value is only the initial count; min capacity is the real floor'],
            ['aws_ssm_parameter.value (secrets)', 'Operators, out of band', 'Terraform no longer reflects the real value; drift is accepted'],
            ['aws_ecs_task_definition.container_definitions', 'CI (SHA-pinned revisions)', 'The whole JSON is ignored, so edits to secrets, env, health check and ulimits never apply'],
          ],
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: adding a secret that Terraform will not apply',
          text: "A teammate adds a 17th entry to the `secrets` list in the container definition and runs a plan. It says no changes. The reason is the lifecycle block on the task definition: `container_definitions` is one JSON string, `ignore_changes` covers all of it, so the comment saying Terraform still owns secrets and the health check is false. To apply the change you either replace the resource (`terraform apply -replace=aws_ecs_task_definition.backend`, then redeploy the service) or temporarily remove the ignore. A better structure keeps Terraform's task definition as the base, and has CI download the latest revision, swap only the image to a digest with `jq`, register a new revision, and call `update-service --task-definition` with that revision's ARN. Then config flows through Terraform and images flow through CI, and each deploy is an explicit revision.",
        },
        {
          type: 'p',
          text: "A related trap is the image tag. The task definition runs `:latest`. Fargate pulls the image whenever any task starts, including autoscaling in the middle of a deploy and replacement of a crashed task, so those tasks run whatever `latest` points at right then. The pipeline moves `latest` only after the ECR scan passes, but it moves before the migration step, so a failed migration can leave replacement tasks running new code against the old schema. Digest-pinned revisions fix both problems and make rollback an update to a previous revision with no rebuild.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The rollback bug the source guide found: registering a revision does not change what the service runs. The fixed version captures the new ARN and passes it.',
          source: `# Buggy shape: the service still runs its current revision
aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF"
aws ecs update-service --cluster astrix-dev-cluster \\
  --service astrix-dev-backend-service --force-new-deployment

# Fixed shape
NEW_ARN=$(aws ecs register-task-definition --cli-input-json "$NEW_TASK_DEF" \\
  --query 'taskDefinition.taskDefinitionArn' --output text)
aws ecs update-service --cluster astrix-dev-cluster \\
  --service astrix-dev-backend-service --task-definition "$NEW_ARN"
aws ecs wait services-stable --cluster astrix-dev-cluster \\
  --services astrix-dev-backend-service`,
        },
        {
          type: 'p',
          text: "ECR lifecycle policies decide how far back a rollback can go. The repo has four prioritised rules. Real tags are commit SHAs and `latest`, which the first three prefix-based rules do not match, so rule 4 (`tagStatus = any`, keep the newest N images) does the real work. The ECR documentation says rules are evaluated together and then applied by priority, where a lower number means higher priority, and an image matched by a higher-priority rule cannot be taken by a lower one. So the catch-all must have the highest number. The count differs by where you look (module default 2, root default 10, example 5), so the rollback window is whichever value actually applies. Images expire within about 24 hours of qualifying.",
        },
        {
          type: 'p',
          text: "On modules: counts versus keys. `count` addresses resources by position, so removing an item shifts the rest, and adding `count` to an existing resource renames its address. `for_each` addresses by key. Use `count = cond ? 1 : 0` for on/off toggles and `for_each` for collections with identity, like the ACM validation records. Module-level `depends_on` (the repo has several) makes every resource in the module wait, hides the real edge and can defer data source reads. Prefer a reference to a specific attribute or a resource-level dependency.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: provisioners and saved plans',
          text: "HashiCorp describes provisioners as a last resort, and the repo shows why: `bootstrap.tf` still holds three `null_resource` blocks with `local-exec` that build and push a Docker image and overwrite SSM parameters, both toggles default to true, and they need Docker and a named AWS profile that CI does not have. The CI workflow does one thing right: it runs `plan -out` and applies that exact file in the same job and never uploads it as an artifact, because a plan file embeds resolved sensitive values and artifacts are readable by anyone with repository read access.",
        },
      ],
    },
    {
      id: 'failure-cost',
      title: '10. How it fails, what it costs, and the checklist',
      blocks: [
        {
          type: 'p',
          text: "Now put the pieces together as failure stories. Each is something a reviewer could find in this repo without running anything, which is the best kind of evidence.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Debug walk-through: Redis blips for two minutes',
          text: "Evidence: `/health` runs `SELECT 1` on Postgres and `PING` on Redis and returns 503 if either fails (`backend/src/app.ts` in the source guide). The ALB target group and the container health check both call it. At T+0 Redis stops answering. Within about 90 seconds (3 failures x 30 s) the ALB marks every target unhealthy and fails open, so users reach the app and see errors. The container health check has `retries = 3`, `interval = 30`, so around 90 seconds later ECS marks the essential container unhealthy and stops the task. Replacement tasks start, pull the image through the NAT, and fail the same check after their 60-second start period. The circuit breaker counts failed health checks, so if this coincides with a deploy it can roll back a good release. The signal is one email alarm. Fix: split liveness (the process responds, used by the container check) from readiness (dependencies reachable, used by the ALB and dashboards). Never feed a dependency check to the thing that kills tasks.",
        },
        {
          type: 'callout',
          tone: 'example',
          title: 'Worked example: the monthly estimate with arithmetic',
          text: "These are estimates from public us-east-1 list prices that you should re-check before quoting, for a 730-hour month. One task: 0.5 vCPU x 0.04048 = 0.02024 dollars per hour, plus 1 GB x 0.004445 = 0.004445, total 0.024685 per hour, times 730 is about 18.0. So one task is about 18, two about 36, four about 72. Fixed network floor: ALB roughly 0.0225 x 730 = 16.4, NAT about 0.045 x 730 = 32.9 plus per-GB processing, and public IPv4 addresses at about 0.005 per hour each (two ALB nodes plus one NAT address) = 3 x 0.005 x 730 = 10.95. Add roughly 1 for the KMS key and a few for CloudWatch. Baseline with one to two tasks: about 80 to 100 dollars. The AWS Budget limit defaults to 50, so by this estimate the forecast alert would fire almost at once and then be ignored. The real tfvars was not read, so confirm the limit.",
        },
        {
          type: 'table',
          caption: 'Failure scenarios and what the topology does.',
          head: ['Failure', 'What happens', 'Fix'],
          rows: [
            ['AZ a lost', 'ALB survives. The only NAT is gone, so tasks in AZ b lose egress and cannot restart', 'single_nat_gateway = false, min capacity 2'],
            ['Redis or Postgres blip', 'Deep /health fails, ALB fails open, container check replaces tasks', 'Liveness versus readiness split'],
            ['Bad image passes /health', 'Circuit breaker does not trigger', 'Smoke test and 5xx and latency alarms'],
            ['Secret rotated', 'Running tasks keep old value', 'update-service --force-new-deployment'],
            ['Plan job on a pull request', 'AssumeRoleWithWebIdentity denied (sub mismatch)', 'Separate read-only plan role'],
            ['Region lost', 'Full outage; stateless parts rebuild from code, data is external', 'Provider backups, a restore drill, second region only if justified'],
          ],
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'In practice: alarms the repo has and does not have',
          text: "Five CloudWatch alarms notify one SNS topic by email: ECS CPU and memory above 80 percent, no running tasks (missing data treated as breaching, and dependent on Container Insights being on), target 5xx above 10 per minute, and unhealthy hosts above zero. It has no latency alarm, no alarm on load-balancer-generated 5xx (`HTTPCode_ELB_5XX_Count`), no dashboard and no paging. An email subscription also stays pending until the recipient confirms it. A sensible first dashboard shows request rate, target and ELB 5xx, p95 target response time, healthy host count, ECS CPU and memory, running task count and NAT bytes.",
        },
        {
          type: 'list',
          ordered: true,
          items: [
            'Draw both request paths and name what is not in AWS: the data tier, WAF, Route 53, endpoints.',
            'Convert every health-check and deployment number into seconds and task counts out loud.',
            'Separate the execution role (platform) from the task role (your code), and say the task role should be empty here.',
            'Say that the sub claim, not aud, is the OIDC boundary, and recite the three default formats.',
            'Name the compounding weaknesses first: self-signed certificate, single NAT, min capacity 1, deep health check, ownership fights between Terraform and scripts.',
          ],
        },
        {
          type: 'p',
          text: "If you only remember five things, remember the list above. Before an interview, rehearse by taking one number from the repo, for example `deployment_maximum_percent = 200`, and explaining out loud what it costs and what it protects. And label every cost or quality claim: the estimates here come from list prices, not from a bill, and no production traffic, uptime or user count for AstriX appears in the source.",
        },
      ],
    },
  ],
  sources: [
    {
      title: 'ELB: Health checks for Application Load Balancer target groups',
      url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html',
      note: 'Opened: fail-open behaviour, default thresholds, interval and matcher.',
    },
    {
      title: 'ELB: Edit target group attributes (deregistration delay, stickiness, cross-zone)',
      url: 'https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html',
      note: 'Opened: 300 s default deregistration delay and how draining works.',
    },
    {
      title: 'CloudFront: Restrict access to an Amazon S3 origin (OAC)',
      url: 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html',
      note: 'Opened: OAC bucket policy with service principal and AWS:SourceArn, OAC versus OAI.',
    },
    {
      title: 'CloudFront: Supported protocols and ciphers between viewers and CloudFront',
      url: 'https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/secure-connections-supported-viewer-protocols-ciphers.html',
      note: 'Opened: security policy names and which TLS versions each allows, including TLSv1.2_2021.',
    },
    {
      title: 'Amazon S3 API reference: GetObject',
      url: 'https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html',
      note: 'Opened: missing key returns 404 with s3:ListBucket and 403 without it.',
    },
    {
      title: 'ECS: Task execution IAM role',
      url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html',
      note: 'Opened: what the execution role does and the SSM and KMS permissions for secrets.',
    },
    {
      title: 'ECS: Pass Systems Manager parameters through environment variables',
      url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/secrets-envvar-ssm-paramstore.html',
      note: 'Opened: secrets injected at container start, updates need a new task or forced deployment.',
    },
    {
      title: 'ECS: Deployment circuit breaker',
      url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html',
      note: 'Opened: two-stage failure detection and the BOUNDED_PERCENT threshold (50 percent, min 3, max 200).',
    },
    {
      title: 'ECS: Service definition parameters',
      url: 'https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service_definition_parameters.html',
      note: 'Opened: launchType versus capacityProviderStrategy, min and max percent rounding, grace period, deployment controllers.',
    },
    {
      title: 'Application Auto Scaling: Target tracking scaling policies',
      url: 'https://docs.aws.amazon.com/autoscaling/application/userguide/target-tracking-scaling-policy-overview.html',
      note: 'Opened: scale out if any policy, scale in only if all policies agree; cooldown behaviour.',
    },
    {
      title: 'Amazon VPC: Subnet CIDR blocks',
      url: 'https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html',
      note: 'Opened: the five reserved IPv4 addresses per subnet.',
    },
    {
      title: 'Amazon ECR: Lifecycle policies',
      url: 'https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html',
      note: 'Opened: rule priority evaluation, imageCountMoreThan and the 24 hour expiry window.',
    },
    {
      title: 'IAM: Create an OpenID Connect identity provider',
      url: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html',
      note: 'Opened: AWS verifies the JWKS endpoint with trusted CAs and uses thumbprints only as a fallback.',
    },
    {
      title: 'GitHub Docs: OpenID Connect reference (sub claim formats)',
      url: 'https://docs.github.com/en/actions/reference/security/oidc',
      note: 'Opened: default sub for branch, pull_request and environment jobs.',
    },
    {
      title: 'Terraform: S3 backend',
      url: 'https://developer.hashicorp.com/terraform/language/backend/s3',
      note: 'Opened: use_lockfile, DynamoDB deprecation, encrypt, kms_key_id and the versioning recommendation.',
    },
    {
      title: 'AstriX source guide: 06-infra-terraform-aws.md',
      note: 'The author\'s code-grounded guide this chapter expands. Repo facts were spot-checked against /Users/madhur/Desktop/astrix/infra; some line numbers had drifted.',
    },
  ],
}
