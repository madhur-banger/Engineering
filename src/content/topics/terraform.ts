import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'terraform',
  number: 13,
  title: 'Terraform at depth',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '🏗️',
  blurb: 'State, modules, for_each, drift, policy.',
  chains: [
    {
      id: 'tf-state-basics',
      title: 'What state is and where it lives',
      level: 'warmup',
      setup: "You're interviewing for a platform role. The interviewer starts with a team that keeps terraform.tfstate in git.",
      steps: [
        {
          id: 'tf-state-basics-1',
          kind: 'open',
          interviewer:
            "A team commits terraform.tfstate to the repo and two people applied last week and clobbered each other. Explain what state is for, and what you'd move them to.",
          modelAnswer:
            "State is Terraform's record of which real object each resource block maps to, plus the attributes it last saw. Without it, Terraform can't tell that `aws_s3_bucket.logs` is bucket acme-logs, so it can't compute a diff or know what to destroy. It also caches attributes and tracks dependencies so plan is fast.\n\nGit is the wrong home for it. There's no locking, so two concurrent applies race and one overwrites the other. And state contains every attribute of every resource in plain text, including database passwords and generated keys, even when the variables are marked sensitive. Anyone with repo read access gets them.\n\nI would move to a remote backend: an S3 bucket with versioning, encryption and a locked-down bucket policy, plus locking. Classically that's a DynamoDB table; current Terraform can lock with a lock file in S3 itself (`use_lockfile`), and the DynamoDB option is deprecated, so I'd use that on new setups and check the version I'm on. Then access to state becomes an IAM question, and I can audit it. I'd also remove the old file from git history if it held secrets, and rotate those secrets, because deleting the file doesn't un-leak them.",
          keyPoints: [
            'State maps config addresses to real resource IDs and caches attributes',
            'Git has no locking, so concurrent applies race',
            'State holds secrets in plain text regardless of sensitive = true',
            'Remote backend: S3 with versioning, encryption and locking',
            'Rotate any secrets that were already committed',
          ],
          code: {
            lang: 'hcl',
            caption: 'Remote state with encryption and native S3 locking (older setups use dynamodb_table instead).',
            source:
              'terraform {\n  backend "s3" {\n    bucket       = "acme-tf-state"\n    key          = "prod/network.tfstate"\n    region       = "eu-west-1"\n    encrypt      = true\n    use_lockfile = true\n  }\n}',
          },
        },
        {
          id: 'tf-state-basics-2',
          kind: 'mcq',
          bridge: 'Good. You mentioned secrets, so let me check how well you understand that part.',
          interviewer:
            'A teammate marks a database password variable as sensitive = true and says the state file is now safe to share. What is actually true?',
          options: [
            {
              text: 'sensitive = true encrypts the value inside the state file.',
              why: 'Sensitive only redacts the value in CLI output and plan diffs. The state file stores it as plain JSON text.',
            },
            {
              text: 'The value is still written to state in plain text, so state needs access control and encryption at rest.',
              why: 'Correct. Sensitive is a display setting, not a storage protection. Protect the backend itself.',
            },
            {
              text: 'The value is omitted from state and re-read from the variable on every plan.',
              why: 'Terraform must store resource attributes to diff against, so the password attribute of the resource is recorded.',
            },
            {
              text: 'Only values from data sources end up in state, not from variables.',
              why: 'Variables flow into resource attributes, and those attributes are stored. Data source results are stored too.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tf-state-basics-3',
          kind: 'code-bug',
          bridge: 'Right. Now a backend config a colleague wrote to share one module across accounts. It fails on init.',
          interviewer: 'Click the line that makes terraform init reject this backend block, and say why.',
          code: {
            lang: 'hcl',
            source:
              'terraform {\n  backend "s3" {\n    bucket         = var.state_bucket\n    key            = "network/terraform.tfstate"\n    region         = "eu-west-1"\n    dynamodb_table = "tf-locks"\n    encrypt        = true\n  }\n}',
          },
          bugLines: [3],
          explanation:
            'Backend blocks are evaluated before variables and providers exist, so they cannot reference variables, locals or resources. Pass the value at init time instead, with a partial configuration: terraform init -backend-config="bucket=acme-tf-state" or a -backend-config file per environment.',
          fixedSource:
            'terraform {\n  backend "s3" {\n    key            = "network/terraform.tfstate"\n    region         = "eu-west-1"\n    dynamodb_table = "tf-locks"\n    encrypt        = true\n  }\n}\n\n# terraform init -backend-config="bucket=acme-tf-state"',
        },
        {
          id: 'tf-state-basics-4',
          kind: 'oneword',
          bridge: 'Exactly. Last one on the bucket itself.',
          interviewer:
            'Which S3 bucket feature should always be on for the state bucket, so you can roll back to an earlier version of a corrupted state file?',
          accepted: ['versioning', 'bucket versioning', 's3 versioning', 'object versioning'],
          explanation:
            'Versioning keeps every prior version of terraform.tfstate. If a bad apply or manual edit corrupts the file, you restore the previous object version and run a plan to check it.',
        },
      ],
      takeaway:
        'State is a sensitive, shared, mutable database. Treat it like one: remote, locked, encrypted, versioned, and access-controlled.',
    },
    {
      id: 'tf-state-surgery',
      title: 'State surgery: import, mv, rm',
      level: 'core',
      setup: 'The interviewer describes a refactor week where resources are being renamed, adopted and handed to other teams.',
      steps: [
        {
          id: 'tf-state-surgery-1',
          kind: 'open',
          interviewer:
            "You're splitting a monolith config in two. A bucket, a queue and an IAM role must move to the new config without being destroyed. Walk me through how you'd do it safely.",
          modelAnswer:
            "The goal is to change which state owns the objects without touching the real infrastructure. First I'd take a backup with `terraform state pull`. Then the resources get adopted by the new config: write the resource blocks there, and import each one, either with `terraform import` or, better, with `import` blocks so the adoption is reviewed in a plan. Then I remove them from the old state with `terraform state rm`, or with a `removed` block containing `lifecycle { destroy = false }`, so Terraform forgets them without deleting them.\n\nOrder matters. I'd import into the new state first, confirm the new plan is empty, and only then remove from the old one. If I removed first and the import failed, I'd have unmanaged resources and a dangerous window where somebody could re-create them.\n\nInside one state, renames are handled with `moved` blocks, which are declarative, reviewable and work for module consumers too, instead of manual `state mv`. I'd run a plan after each step and require it to show no changes. I'd also do it with a lock held and announce a freeze on both configs.",
          keyPoints: [
            'Backup first with state pull; state versioning as the safety net',
            'Import into the new state before removing from the old',
            'Use import blocks or removed blocks so changes go through plan review',
            'Plan must be empty after each step',
            'moved blocks for renames within one state, instead of state mv',
          ],
          code: {
            lang: 'bash',
            caption: 'The imperative version of the same move.',
            source:
              'terraform state pull > backup.tfstate\n\n# new config\nterraform import aws_s3_bucket.events acme-events\nterraform plan   # must be empty\n\n# old config\nterraform state rm aws_s3_bucket.events\nterraform plan   # must be empty',
          },
        },
        {
          id: 'tf-state-surgery-2',
          kind: 'code-fill',
          bridge: 'Good. Within a single config, you renamed a resource. How do you stop Terraform from planning a destroy and create?',
          interviewer: 'Fill in the block that records the rename.',
          lang: 'hcl',
          template: 'moved {\n  ___ = aws_s3_bucket.logs\n  ___ = aws_s3_bucket.audit_logs\n}',
          blanks: [['from'], ['to']],
          explanation:
            'A moved block tells Terraform the object at the old address is now at the new one, so the plan shows a move rather than destroy and create. It is committed with the rename, so every workspace and every consumer of a module picks it up on its next apply.',
        },
        {
          id: 'tf-state-surgery-3',
          kind: 'code-bug',
          bridge: 'Now an import block somebody wrote to adopt a manually created bucket. The plan errors with an import failure.',
          interviewer: 'Which line is wrong?',
          code: {
            lang: 'hcl',
            source:
              'import {\n  to = aws_s3_bucket.logs\n  id = "arn:aws:s3:::acme-prod-logs"\n}\n\nresource "aws_s3_bucket" "logs" {\n  bucket = "acme-prod-logs"\n}',
          },
          bugLines: [3],
          explanation:
            'The import ID format is defined per resource type, and for aws_s3_bucket it is the bucket name, not the ARN. Always check the Import section of the resource docs, because some types use ARNs, some names, some composite IDs.',
          fixedSource:
            'import {\n  to = aws_s3_bucket.logs\n  id = "acme-prod-logs"\n}\n\nresource "aws_s3_bucket" "logs" {\n  bucket = "acme-prod-logs"\n}',
        },
        {
          id: 'tf-state-surgery-4',
          kind: 'mcq',
          bridge: 'Fine. A final check on the consequences of removal.',
          interviewer: 'You run terraform state rm on an RDS instance and leave its resource block in the config. What does the next plan show?',
          options: [
            {
              text: 'Nothing, because state rm marks the resource as ignored.',
              why: 'There is no ignored marker. state rm deletes the record, so Terraform no longer knows the object.',
            },
            {
              text: 'A destroy of the RDS instance, because it is missing from state.',
              why: 'Terraform destroys things that are in state but not in config, not the reverse.',
            },
            {
              text: 'A create of a new RDS instance, which may collide with the existing one or duplicate it.',
              why: 'Correct. The config says it should exist, state says it does not, so Terraform plans to create it. The old instance is orphaned and keeps running.',
            },
            {
              text: 'An error, because Terraform refuses a plan when state and config disagree.',
              why: 'Plan happily computes a create. The disagreement is the normal trigger for a diff.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Never edit state by hand. Back it up, prefer declarative moved, import and removed blocks, and require an empty plan after each step.',
    },
    {
      id: 'tf-state-recovery',
      title: 'Locked and broken state',
      level: 'deep',
      setup: 'Interviewer plays an on-call engineer paging you because nobody can run Terraform on prod.',
      steps: [
        {
          id: 'tf-state-recovery-1',
          kind: 'open',
          interviewer:
            'Every plan on the prod network stack now fails with "Error acquiring the state lock". The pipeline run that held it was cancelled forty minutes ago. What do you do?',
          modelAnswer:
            "First I'd stop and read the lock error, because it names the lock ID, who took it, when, and from which operation. Forty minutes of nothing is suspicious, but I'd confirm the holder really is dead: check the CI run is cancelled, and ask in the team channel whether anyone is running locally. Force-unlocking while an apply is still running is how you get corrupted state.\n\nIf the holder is confirmed gone, I'd run `terraform force-unlock` with that exact lock ID. With a DynamoDB backend the lock is an item I could delete by hand, but the command is the supported way. Then I'd run a plan, not an apply, and read it. A cancelled apply can leave resources created in the cloud but missing from state, so the plan may want to create something that exists.\n\nIf state really is broken, I restore the previous S3 object version and plan again, or use import for the stragglers. Afterwards I'd fix the cause: cancelling a runner mid-apply should be disabled or made graceful, and I'd alert on locks older than some threshold.",
          keyPoints: [
            'Read the lock info and confirm the holder is truly dead before unlocking',
            'force-unlock needs the lock ID',
            'Plan first and inspect: a cancelled apply may leave orphaned resources',
            'Restore a prior S3 version or re-import if state is damaged',
            'Prevent recurrence: no hard-cancelling applies, alert on stale locks',
          ],
          code: {
            lang: 'bash',
            source:
              'terraform force-unlock 3f5a1c2e-9b7d-4c1e-8a62-0d4e5f6a7b8c\nterraform plan -out=recover.tfplan\nterraform show recover.tfplan',
          },
        },
        {
          id: 'tf-state-recovery-2',
          kind: 'oneword',
          bridge: 'Good instincts. Name the command so we are precise.',
          interviewer: 'What is the Terraform subcommand that manually releases a stuck state lock?',
          accepted: ['force-unlock', 'terraform force-unlock', 'force unlock', 'forceunlock'],
          explanation:
            'terraform force-unlock LOCK_ID removes the lock record in the backend. It does not check whether the holder is alive, which is why you confirm that yourself first.',
        },
        {
          id: 'tf-state-recovery-3',
          kind: 'open',
          bridge: 'Now the harder variant. The lock is released, but the plan looks wrong.',
          interviewer:
            "The cancelled apply was creating 12 resources. The plan now wants to create all 12 again, but you can see 7 of them already exist in AWS. How do you reconcile, and why did this happen?",
          modelAnswer:
            "It happened because Terraform writes state only at certain points during an apply. If the process was killed after AWS created the resources but before the state was persisted, they exist in the cloud and not in state. Terraform normally writes state progressively, but a hard kill can lose the last updates, and if the backend write itself failed, a local errored.tfstate may exist.\n\nI'd first check for that local file, because pushing it can recover the lost updates. If there's nothing, I'd reconcile by hand: for each of the 7 existing objects, add an `import` block or run `terraform import` with the right ID, then plan again until it only wants to create the 5 that are really missing. Creating them blindly would either fail on a name collision or, worse, create duplicates for resources without unique names.\n\nI'd go one at a time and read each plan. To prevent it, I'd stop runners from being killed mid-apply, keep S3 versioning on, and run applies from a saved plan so the intent is reviewable afterwards.",
          keyPoints: [
            'State is persisted during apply, so a hard kill can lose writes',
            'Look for errored.tfstate left locally',
            'Import the existing resources, then re-plan until only the missing ones remain',
            'Blind re-apply risks collisions or duplicates',
            'Prevention: graceful cancellation and versioned state',
          ],
        },
        {
          id: 'tf-state-recovery-4',
          kind: 'code-fill',
          bridge: 'Good. To close, tighten the backend so this class of problem is easier to survive.',
          interviewer: 'Fill in the S3 backend so state is encrypted and locked with a lock file in the bucket itself, no DynamoDB table.',
          lang: 'hcl',
          template:
            'terraform {\n  backend "s3" {\n    bucket = "acme-tf-state"\n    key    = "prod/network.tfstate"\n    region = "eu-west-1"\n    encrypt = ___\n    ___ = true\n  }\n}',
          blanks: [['true'], ['use_lockfile']],
          explanation:
            'encrypt = true turns on server-side encryption for the state object, and use_lockfile = true makes Terraform write a lock object next to the state in S3, which removes the DynamoDB table. It needs a recent Terraform version, so check yours; older setups use dynamodb_table and it is deprecated in current releases.',
        },
      ],
      takeaway:
        'Unlock only after proving the holder is dead, then plan and read before you apply. Versioned state plus import is your recovery path.',
    },
    {
      id: 'tf-count-foreach',
      title: 'count vs for_each',
      level: 'core',
      setup: 'The interviewer shows a plan where removing one subnet from a list wants to recreate two others.',
      steps: [
        {
          id: 'tf-count-foreach-1',
          kind: 'open',
          interviewer:
            'You remove the middle availability zone from a list that drives a count, and the plan wants to destroy and recreate a subnet you did not touch. Why, and what do you use instead?',
          modelAnswer:
            "With `count`, each instance's address is its integer index, like `aws_subnet.private[1]`. Remove the middle item from the list and every item after it shifts down one index. Terraform sees the object at index 2 as now being at index 1 with different arguments, so it plans an update or replacement for it, and destroys the last index. Subnets with route tables and instances attached turn that into an outage.\n\nThe fix is `for_each` over a map or a set of strings. Addresses are then keyed by a stable value, like `aws_subnet.private[\"eu-west-1b\"]`, so removing one key only affects that one instance. If I'm migrating an existing count to for_each, I'd add `moved` blocks from each index to its key so nothing gets destroyed.\n\nI still use count for a simple on or off toggle, `count = var.enabled ? 1 : 0`. For anything where the elements have identity, I use for_each, and I make sure the keys are known at plan time.",
          keyPoints: [
            'count addresses are indexes, so removing an item shifts the rest',
            'for_each keys instances by stable strings',
            'Migrate with moved blocks, not destroy and recreate',
            'count is acceptable for boolean toggles',
            'for_each keys must be known at plan time',
          ],
        },
        {
          id: 'tf-count-foreach-2',
          kind: 'code-bug',
          bridge: 'Here is the code that caused the incident. Where is the design problem?',
          interviewer: 'Click the line that makes this config fragile when the list changes.',
          code: {
            lang: 'hcl',
            source:
              'variable "azs" {\n  type    = list(string)\n  default = ["eu-west-1a", "eu-west-1b", "eu-west-1c"]\n}\n\nresource "aws_subnet" "private" {\n  count             = length(var.azs)\n  vpc_id            = aws_vpc.main.id\n  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index)\n  availability_zone = var.azs[count.index]\n}',
          },
          bugLines: [7],
          explanation:
            'count ties each subnet to a list position, so reordering or removing an AZ shifts every later subnet and its CIDR. Use for_each over a map keyed by AZ with an explicit netnum, so each subnet keeps both its address and its CIDR.',
          fixedSource:
            'variable "azs" {\n  type    = map(number)\n  default = { "eu-west-1a" = 0, "eu-west-1b" = 1, "eu-west-1c" = 2 }\n}\n\nresource "aws_subnet" "private" {\n  for_each          = var.azs\n  vpc_id            = aws_vpc.main.id\n  cidr_block        = cidrsubnet(aws_vpc.main.cidr_block, 8, each.value)\n  availability_zone = each.key\n}',
        },
        {
          id: 'tf-count-foreach-3',
          kind: 'mcq',
          bridge: 'Good. Now a limit of for_each that bites people.',
          interviewer: 'This config fails at plan time: for_each = toset(aws_instance.web[*].id). Why?',
          options: [
            {
              text: 'toset cannot accept a list of strings.',
              why: 'toset converts lists of strings to sets without any problem. The issue is where the values come from.',
            },
            {
              text: 'The instance IDs are only known after apply, but for_each needs its keys at plan time to build the graph.',
              why: 'Correct. Terraform must know the full set of instances during plan. Use keys known from config, like names, and put the computed IDs in the values.',
            },
            {
              text: 'for_each cannot be used on resources that depend on other resources.',
              why: 'Dependencies are fine. Only the keys of the collection must be resolvable at plan time.',
            },
            {
              text: 'Splat expressions are not allowed inside for_each.',
              why: 'Splats work as long as the result is known. The result here is not known yet.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tf-count-foreach-4',
          kind: 'code-fill',
          bridge: 'Right. Last, write the standard pattern for a list of names.',
          interviewer: 'Fill in the blanks to create one IAM user per developer name.',
          lang: 'hcl',
          template: 'resource "aws_iam_user" "dev" {\n  for_each = ___(var.developers)\n  name     = each.___\n}',
          blanks: [['toset'], ['value', 'key']],
          explanation:
            'for_each accepts a map or a set of strings, not a list, so a list of names is wrapped with toset. In a set, each.key and each.value are the same string.',
        },
      ],
      takeaway:
        'Use for_each with stable keys for anything with identity, and reserve count for on/off toggles. Keys must be known at plan time.',
    },
    {
      id: 'tf-lifecycle',
      title: 'Lifecycle rules',
      level: 'core',
      setup: 'The interviewer asks about guardrails you put on risky resources.',
      steps: [
        {
          id: 'tf-lifecycle-1',
          kind: 'open',
          interviewer:
            'Walk me through prevent_destroy, create_before_destroy and ignore_changes. For each, give me a case where you would use it and a case where it bites.',
          modelAnswer:
            "`prevent_destroy` makes any plan that would destroy the resource fail. I use it on production databases and state buckets. The catch is it only guards against plans that run with the block present: if someone deletes the whole resource block, the protection goes with it. So I pair it with deletion protection on the resource itself and IAM limits.\n\n`create_before_destroy` flips replacement order so the new one exists before the old one is removed. I use it for things like launch templates, certificates and load balancer target groups where there must be no gap. It bites when names or other unique attributes collide, since both objects exist at once, so I use `name_prefix`. It also propagates to dependencies.\n\n`ignore_changes` makes Terraform ignore drift on named attributes. I use it for fields owned by something else, like an autoscaler's `desired_count` or tags set by a platform. The risk is hiding real changes, so I list specific attributes and never use `all`, and I leave a comment on who owns the field.",
          keyPoints: [
            'prevent_destroy fails plans that destroy, but vanishes if the block is deleted',
            'create_before_destroy avoids downtime but needs non-colliding names',
            'ignore_changes is for attributes owned by another system',
            'List specific attributes, avoid ignore_changes = all',
            'Combine with native protections such as deletion protection',
          ],
          code: {
            lang: 'hcl',
            source:
              'resource "aws_ecs_service" "api" {\n  name          = "api"\n  cluster       = aws_ecs_cluster.main.id\n  desired_count = 2\n\n  lifecycle {\n    ignore_changes = [desired_count]\n  }\n}',
          },
        },
        {
          id: 'tf-lifecycle-2',
          kind: 'mcq',
          bridge: 'Good. Now test your understanding of the protection claim.',
          interviewer: 'A prod RDS resource has prevent_destroy = true. Which of these still destroys the database?',
          options: [
            {
              text: 'Running terraform apply after changing the instance class.',
              why: 'An in-place modify does not destroy anything. If the change forces replacement, the plan errors instead.',
            },
            {
              text: 'Running terraform destroy on the whole config.',
              why: 'destroy also fails with an error while the block is present, so the instance is protected.',
            },
            {
              text: 'Deleting the resource block and its lifecycle setting from the config, then applying.',
              why: 'Correct. With the block gone, Terraform no longer sees the setting and plans a destroy of the object in state.',
            },
            {
              text: 'Renaming the resource with a moved block.',
              why: 'A moved block only changes the address in state. The database is untouched.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'tf-lifecycle-3',
          kind: 'code-bug',
          bridge: 'Now a replacement that fails halfway in the pipeline.',
          interviewer: 'This security group is replaced with create_before_destroy, and the apply fails with a duplicate name error. Click the line.',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_security_group" "web" {\n  name   = "web-sg"\n  vpc_id = aws_vpc.main.id\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}',
          },
          bugLines: [2],
          explanation:
            'Security group names must be unique within a VPC. With create_before_destroy the replacement is created while the old group still exists, so a fixed name collides. Use name_prefix so each generation gets a unique suffix.',
          fixedSource:
            'resource "aws_security_group" "web" {\n  name_prefix = "web-sg-"\n  vpc_id      = aws_vpc.main.id\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}',
        },
        {
          id: 'tf-lifecycle-4',
          kind: 'oneword',
          bridge: 'Yes. Finally, vocabulary.',
          interviewer:
            'An autoscaler changes desired_count at runtime and every plan tries to reset it. Which lifecycle argument stops that?',
          accepted: ['ignore_changes', 'ignore changes', 'lifecycle ignore_changes'],
          explanation:
            'ignore_changes lists attributes Terraform should not diff after creation. Naming just desired_count keeps the rest of the service managed.',
        },
      ],
      takeaway:
        'Lifecycle rules are scoped guardrails. Be specific, know their limits, and back them with protections in the cloud service itself.',
    },
    {
      id: 'tf-deps-data',
      title: 'Dependencies, data sources, dynamic blocks',
      level: 'warmup',
      setup: 'A warm-up on the mechanics of how Terraform orders work and reads existing infrastructure.',
      steps: [
        {
          id: 'tf-deps-data-1',
          kind: 'open',
          interviewer:
            'How does Terraform decide the order in which resources are created, and when do you reach for depends_on?',
          modelAnswer:
            "Terraform builds a dependency graph from references. If a subnet uses `aws_vpc.main.id`, that's an implicit dependency, so the VPC is created first, and destroyed last. Resources with no path between them run in parallel, up to the parallelism limit, which is why most configs never need explicit ordering.\n\nI use `depends_on` only when the dependency is real but invisible in the config. The classic case is an IAM policy attachment: an application resource needs the permission to exist before it starts, but nothing in its arguments references the attachment. Another is a module that must wait for something else.\n\nThe cost of depends_on is that it makes the plan more conservative: values from the dependency are treated as unknown during planning, which can turn small diffs into bigger ones, especially on modules or data sources. So I treat it as a last resort and put a comment explaining the hidden dependency. I look at `terraform graph` when ordering seems wrong.",
          keyPoints: [
            'Implicit dependencies come from references',
            'Unrelated resources run in parallel',
            'depends_on is for hidden dependencies such as IAM permissions',
            'depends_on can make plans more conservative',
            'terraform graph helps debug ordering',
          ],
        },
        {
          id: 'tf-deps-data-2',
          kind: 'mcq',
          bridge: 'Good. Next, reading things Terraform does not own.',
          interviewer: 'You need the ID of a VPC created by another team. What is the right tool?',
          options: [
            {
              text: 'A data source such as data.aws_vpc, which reads it without managing it.',
              why: 'Correct. Data sources are read-only lookups, so you can use the VPC without Terraform trying to create or delete it.',
            },
            {
              text: 'A resource block with the same name, so Terraform adopts it.',
              why: 'A resource block is managed. It would plan to create a second VPC, or fight the other team over the real one.',
            },
            {
              text: 'A local value hardcoded with the ID.',
              why: 'It works until the ID changes or the config is reused in another account, and it hides the dependency.',
            },
            {
              text: 'A provisioner that calls the AWS CLI.',
              why: 'Provisioners run only at create time and are a last resort. They are not for reading values.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'tf-deps-data-3',
          kind: 'code-fill',
          bridge: 'Right. Now generate repeated nested blocks from a variable.',
          interviewer: 'Fill in the iterator reference inside this dynamic block.',
          lang: 'hcl',
          template:
            'resource "aws_security_group" "app" {\n  name_prefix = "app-"\n  vpc_id      = var.vpc_id\n\n  dynamic "ingress" {\n    for_each = var.ingress_ports\n    content {\n      from_port   = ___.value\n      to_port     = ingress.value\n      protocol    = "tcp"\n      cidr_blocks = var.allowed_cidrs\n    }\n  }\n}',
          blanks: [['ingress']],
          explanation:
            'Inside a dynamic block, the iterator variable is named after the block label, here ingress. each.value is only for resource-level for_each, not for dynamic blocks.',
        },
        {
          id: 'tf-deps-data-4',
          kind: 'open',
          bridge: 'Fine. Dynamic blocks are easy to overuse, so give me your judgment.',
          interviewer: 'When do you use dynamic blocks, and when do you avoid them?',
          modelAnswer:
            "I use a dynamic block when a nested block's count genuinely varies by input, like ingress rules coming from a variable, or optional settings that should be absent unless enabled. In a reusable module that's often the only way to expose a flexible interface without forcing callers to fork it.\n\nI avoid it when the blocks are static or only two or three, because writing them out is far more readable. Dynamic blocks hide the shape of the resource: a reviewer has to read the variable definition and the content block to know what will be created. Nested dynamic blocks get hard to reason about quickly.\n\nFor security groups specifically, I prefer separate `aws_vpc_security_group_ingress_rule` resources with `for_each` instead of inline rules. Inline rules and standalone rules fight over the same set, and the standalone resources give each rule an identity, which avoids the churn we discussed with count. My rule of thumb is that I choose the plainest construct that stays correct, and I add a validation block on the input variable so a bad shape fails early with a clear message.",
          keyPoints: [
            'Use when the number of nested blocks varies by input',
            'Avoid for small static sets, since readability suffers',
            'Dynamic blocks hide the resulting shape from reviewers',
            'Prefer standalone rule resources with for_each where available',
            'Validate input variable shapes',
          ],
        },
      ],
      takeaway:
        'Let references define order, use depends_on sparingly for hidden dependencies, read foreign infrastructure through data sources, and keep dynamic blocks for truly variable shapes.',
    },
    {
      id: 'tf-module-design',
      title: 'Module boundaries and versioning',
      level: 'core',
      setup: "You are reviewing the platform team's shared modules repo with the interviewer.",
      steps: [
        {
          id: 'tf-module-design-1',
          kind: 'open',
          interviewer:
            "The platform team has a single module called 'application' that creates a VPC, a database, an ECS service and DNS, with 60 input variables. Teams complain it's hard to change. How would you redesign it?",
          modelAnswer:
            "That's a deep, do-everything module. The symptoms are the 60 variables, since each one is a leaked implementation detail, and the fact that any change to it affects every consumer's blast radius.\n\nI'd split it along lifecycle and ownership. The VPC changes rarely and belongs to the network team. The database has a different lifecycle and data-safety rules. The service changes on every release. Each becomes a small module with a narrow interface: a handful of inputs, and outputs for what others need, like subnet IDs or a security group ID.\n\nThen I prefer composition: the root config wires modules together by passing outputs of one as inputs to another, instead of modules calling other modules several layers deep. That keeps the dependency graph visible in one place.\n\nI'd keep opinionated defaults inside, expose only what callers really vary, and put validation on inputs. For migration I'd use `moved` blocks so existing consumers don't see destroys. And I'd measure success by how many variables are left and how often consumers need to fork.",
          keyPoints: [
            'Too many variables signals a leaky, over-broad module',
            'Split by lifecycle and ownership',
            'Narrow interfaces: few inputs, explicit outputs',
            'Compose at the root rather than nesting deeply',
            'Use moved blocks to migrate without destroys',
          ],
        },
        {
          id: 'tf-module-design-2',
          kind: 'code-bug',
          bridge: 'Good. Now the versioning side. This call caused a surprise outage on a Monday.',
          interviewer: 'Click the line that lets a module change reach production without anyone reviewing a version bump.',
          code: {
            lang: 'hcl',
            source:
              'module "vpc" {\n  source = "git::https://github.com/acme/terraform-modules.git//vpc?ref=main"\n\n  name = "prod"\n  cidr = "10.20.0.0/16"\n}',
          },
          bugLines: [2],
          explanation:
            'Pointing at a branch means whatever is on main when someone next runs init -upgrade or a fresh init is what gets planned. Pin to an immutable tag or commit, such as ref=v1.4.0, so upgrades are explicit pull requests with a plan attached.',
          fixedSource:
            'module "vpc" {\n  source = "git::https://github.com/acme/terraform-modules.git//vpc?ref=v1.4.0"\n\n  name = "prod"\n  cidr = "10.20.0.0/16"\n}',
        },
        {
          id: 'tf-module-design-3',
          kind: 'open',
          bridge: 'Right. How do you version and release these modules so consumers can trust them?',
          interviewer: 'Describe your release process for a shared module, including how you handle breaking changes.',
          modelAnswer:
            "I use semantic versioning with git tags, or a private registry if there's one. Each release is cut from main by the pipeline, so the tag always matches tested code. A changelog entry is part of the PR.\n\nWhat counts as breaking is wider than in most libraries: renaming a variable, removing an output, or any change that makes a consumer's plan show a destroy or replace. Adding an optional input with a default that doesn't change the plan is minor. I'd write the CI check that runs a plan against a fixture config before and after, because that is the real contract.\n\nConsumers pin exact versions, or a pessimistic constraint like `~> 1.4` if the module comes from a registry, and Renovate or Dependabot opens upgrade PRs, so each bump shows its plan. For a breaking change I'd ship a major version with a migration note, and where possible `moved` blocks so the upgrade is a no-op plan. I'd keep the previous major supported for a defined window, and I'd watch adoption so I know when I can retire it.",
          keyPoints: [
            'Semver tags cut by the pipeline from tested code',
            "Breaking includes anything that makes consumers' plans destroy or replace",
            'Plan-based contract tests against fixtures',
            'Consumers pin and upgrade through bot PRs showing the plan',
            'Major versions with moved blocks and a support window',
          ],
        },
        {
          id: 'tf-module-design-4',
          kind: 'mcq',
          bridge: 'One more on the constraint syntax.',
          interviewer: 'For a registry module, what does version = "~> 1.4" allow?',
          options: [
            {
              text: 'Exactly 1.4.0 and nothing else.',
              why: 'An exact pin would be version = "1.4.0" or "= 1.4.0". The tilde-arrow operator allows a range.',
            },
            {
              text: 'Any version greater than or equal to 1.4, including 2.x.',
              why: 'That would be ">= 1.4". The pessimistic operator will not cross a major boundary when you give minor precision.',
            },
            {
              text: '1.4 up to, but not including, 2.0, so minor and patch updates are allowed.',
              why: 'Correct. The rightmost component is allowed to increase. With ~> 1.4.2 only patch versions would float.',
            },
            {
              text: 'Only patch releases of 1.4, such as 1.4.1.',
              why: 'That is what ~> 1.4.0 means. With only major.minor given, minor can also increase.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Good modules have narrow interfaces, compose at the root, and ship as immutable, versioned releases whose upgrade is a reviewed plan.',
    },
    {
      id: 'tf-env-strategy',
      title: 'Environments, blast radius, splitting state',
      level: 'core',
      setup: 'The interviewer asks how you would lay out repos and state for dev, staging and prod across three AWS accounts.',
      steps: [
        {
          id: 'tf-env-strategy-1',
          kind: 'open',
          interviewer:
            'Compare Terraform workspaces, a directory per environment, and fully separate state and pipelines. Which would you choose for dev, staging and prod, and why?',
          modelAnswer:
            "Workspaces give you multiple state files from one backend and one config, selected by `terraform.workspace`. They're cheap, but the environment is invisible: the same directory and credentials apply to all of them, so applying to prod from the wrong workspace is one forgotten `select` away. They also push you toward ternaries on workspace name inside the code. I use them for ephemeral copies, like preview environments, not for prod versus dev.\n\nA directory per environment, each with its own backend key, calling the same versioned modules, makes the target explicit in the path and in the PR diff. Each can have its own credentials and its own approvals, and prod can lag on module versions.\n\nFor real isolation I go further: separate state, separate AWS account, separate pipeline role per environment. Then a compromise or a mistake in dev can't touch prod.\n\nMy recommendation is directory per environment with thin root configs over shared modules, backed by a separate account and state per environment. The cost is some duplication of root files, which I accept for the clarity and the smaller blast radius.",
          keyPoints: [
            'Workspaces share code and credentials, and the target is implicit',
            'Good fit for ephemeral or preview copies',
            'Directory per environment makes the target explicit and reviewable',
            'Separate accounts, roles and state for blast radius',
            'Shared versioned modules limit duplication',
          ],
        },
        {
          id: 'tf-env-strategy-2',
          kind: 'mcq',
          bridge: 'Fine. Now how you slice state inside one environment.',
          interviewer: "Which is the best reason to split one environment's state into network, data and app stacks?",
          options: [
            {
              text: 'Terraform cannot manage more than 100 resources per state.',
              why: 'There is no such hard limit. Large states only get slow, which is a secondary reason.',
            },
            {
              text: 'Different lifecycles and owners: a bad apply or lock on the app stack should not risk or block the network and database.',
              why: 'Correct. Splitting reduces blast radius, plan time and lock contention, and lets teams own their own stacks.',
            },
            {
              text: 'Splitting removes the need for outputs and data sources.',
              why: 'The opposite. Split stacks need outputs or lookups to share values like subnet IDs.',
            },
            {
              text: 'Separate states are required to use modules.',
              why: 'Modules work fine inside a single state. Modules are code structure, state is about ownership and risk.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tf-env-strategy-3',
          kind: 'open',
          bridge: 'Once split, the stacks need to talk to each other. How?',
          interviewer: 'The app stack needs the VPC and subnet IDs from the network stack. Compare terraform_remote_state with the alternatives.',
          modelAnswer:
            "`terraform_remote_state` reads another state's root outputs. It's simple and it keeps one source of truth, but it has two real costs. The consumer needs read access to the whole state object, which contains secrets for everything in that stack, so it breaks least privilege. And it couples the consumer to the producer's backend layout and output names.\n\nThe alternative I prefer is to look things up by their real identity with data sources: `data.aws_vpc` filtered by a tag, or `data.aws_subnets`. That needs only describe permissions, and it works regardless of how the producer is built. A second option is for the producer to publish values to SSM Parameter Store or a similar registry, and the consumers read from there, which gives an explicit, versionable contract.\n\nThe trade-off is that data sources reach the real API at plan time, which can be slower, and tags become an interface you have to protect. I'd use remote_state only inside one trust boundary, and SSM or tag-based data sources across team boundaries. I'd also document the outputs as a published API.",
          keyPoints: [
            'terraform_remote_state needs read access to the entire state',
            'It couples consumers to the producer layout',
            'Data sources look things up by identity with least privilege',
            'SSM parameters give an explicit contract',
            'Choose by trust boundary',
          ],
        },
        {
          id: 'tf-env-strategy-4',
          kind: 'oneword',
          bridge: 'Good. Name the idea behind all this splitting.',
          interviewer: 'What term describes the maximum damage a single bad apply or compromised credential can do, which state splitting aims to shrink?',
          accepted: ['blast radius', 'blast-radius', 'blastradius'],
          explanation:
            'Blast radius is the scope of what can break from one change or one compromised identity. Smaller states, separate accounts and scoped roles all reduce it.',
        },
      ],
      takeaway:
        'Make the target environment explicit, isolate by account and state, split by lifecycle, and share values through narrow, least-privilege interfaces.',
    },
    {
      id: 'tf-pipeline',
      title: 'PR pipeline, apply gates and credentials',
      level: 'core',
      setup: 'The interviewer wants to see how you would run Terraform from CI without it becoming the biggest risk in the company.',
      steps: [
        {
          id: 'tf-pipeline-1',
          kind: 'open',
          interviewer:
            'Describe the CI/CD flow you would build for a Terraform repo, from opening a pull request to a change landing in production.',
          modelAnswer:
            "On every pull request I run `fmt -check`, `init`, `validate`, a static scanner like Checkov or tflint, and then `plan -out=tfplan`, with the plan rendered as a PR comment so reviewers read the actual diff, not just the code diff. The plan uses a read-only role.\n\nOn merge to main, an apply job runs in a GitHub environment with required reviewers for prod. Critically, it applies the saved plan from the PR or re-plans and compares, rather than running a fresh `apply -auto-approve`. Otherwise the thing that runs isn't the thing that was reviewed. Applies are serialized per stack with a concurrency group, and state locking is a backstop.\n\nCredentials come from OIDC federation, no long-lived keys in CI. The plan role is read-only, the apply role is separate and only assumable from the main branch and that environment.\n\nI'd measure plan-to-apply time, how often a plan changes between review and apply, and drift findings. And I'd keep the pipeline itself in a separate repo path with CODEOWNERS, because whoever can edit it can effectively become admin.",
          keyPoints: [
            'PR: fmt, validate, scanners, plan posted as a comment',
            'Apply is gated by an environment approval',
            'Apply the reviewed plan, not a fresh auto-approve',
            'OIDC credentials, with separate plan and apply roles',
            'Serialize applies and protect the pipeline files',
          ],
          code: {
            lang: 'yaml',
            source:
              'on:\n  pull_request:\n    paths: ["infra/**"]\n\npermissions:\n  id-token: write\n  contents: read\n  pull-requests: write\n\njobs:\n  plan:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: hashicorp/setup-terraform@v3\n      - run: terraform fmt -check -recursive\n      - run: terraform init -input=false\n      - run: terraform validate\n      - run: terraform plan -input=false -out=tfplan',
          },
        },
        {
          id: 'tf-pipeline-2',
          kind: 'code-bug',
          bridge: 'Good. Here is an apply job a teammate wrote. Find the problem.',
          interviewer: 'Which line breaks the guarantee that what was reviewed is what gets applied?',
          code: {
            lang: 'yaml',
            source:
              'jobs:\n  apply:\n    runs-on: ubuntu-latest\n    environment: production\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n      - run: terraform init -input=false\n      - run: terraform apply -auto-approve -input=false',
          },
          bugLines: [11],
          explanation:
            'This computes a brand new plan at apply time, which can differ from the one reviewed in the PR if anything changed in between, including drift or a newer provider. Save the plan as an artifact on the PR, then run terraform apply with that plan file, which also fails if state has moved on.',
          fixedSource:
            'jobs:\n  apply:\n    runs-on: ubuntu-latest\n    environment: production\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/download-artifact@v4\n        with:\n          name: tfplan\n      - run: terraform init -input=false\n      - run: terraform apply -input=false tfplan',
        },
        {
          id: 'tf-pipeline-3',
          kind: 'open',
          bridge: 'Right. Now the credentials, which is where I see most real incidents.',
          interviewer: 'How do you give the pipeline AWS access with least privilege? Be specific about plan versus apply.',
          modelAnswer:
            "No static access keys in CI secrets. I use OIDC: the CI provider issues a short-lived token, and AWS exchanges it for temporary credentials by assuming a role whose trust policy checks the token's claims. The important part is the `sub` condition, pinned to the exact repo and branch or environment, so a fork or another repo can't assume it.\n\nI use two roles per environment. The plan role is read-only on everything Terraform manages, plus read and lock access on the state backend, and it can be assumed from pull request runs. The apply role has the write permissions and can only be assumed from the main branch through the protected environment. That means a malicious PR can run code, but only with read access.\n\nI'd scope apply permissions to the services that stack actually manages instead of AdministratorAccess, and use permission boundaries so Terraform can't create roles more powerful than itself. In practice, I start broad in dev, then tighten using CloudTrail and IAM Access Analyzer's policy generation. I'd also watch for unexpected AssumeRole calls.",
          keyPoints: [
            'OIDC federation instead of long-lived keys',
            'Trust policy conditions on sub claim: repo, branch or environment',
            'Separate read-only plan role and gated apply role',
            'Scope permissions per stack, with permission boundaries',
            'Tighten using CloudTrail and Access Analyzer',
          ],
        },
        {
          id: 'tf-pipeline-4',
          kind: 'mcq',
          bridge: 'Last one on the trust boundary.',
          interviewer: 'Your plan job runs on pull requests, including ones from forks. What is the most important control?',
          options: [
            {
              text: 'Give fork PRs the apply role so they can test their changes.',
              why: 'That would let any outside contributor run arbitrary code with write access to your cloud.',
            },
            {
              text: 'Make the plan role read-only and do not expose secrets or cloud credentials to untrusted fork code.',
              why: 'Correct. Plan runs the config, and a config can execute code through providers, external data sources and modules. Limit what it can reach.',
            },
            {
              text: 'Rely on terraform validate to catch malicious code.',
              why: 'validate checks syntax and types, not intent. It does not stop a data source from running a script.',
            },
            {
              text: 'Plan is read-only by design, so no controls are needed.',
              why: 'Plan can execute external programs and send data out. Treat the config as untrusted code.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Review the plan, apply that exact plan behind an approval, and give each stage short-lived credentials with the minimum permissions.',
    },
    {
      id: 'tf-drift-policy',
      title: 'Drift detection and policy as code',
      level: 'deep',
      setup: 'The interviewer asks how you find out when the cloud no longer matches your code, and how you stop bad changes up front.',
      steps: [
        {
          id: 'tf-drift-policy-1',
          kind: 'open',
          interviewer:
            "Someone changed a security group in the console during an incident and never told anyone. How would you have found out, and what do you do when you do?",
          modelAnswer:
            "I'd run a scheduled drift job, nightly or more often for sensitive stacks. It runs `terraform plan -detailed-exitcode` on each stack with a read-only role. The exit code is 0 for no changes, 1 for an error, and 2 when the plan is non-empty. On 2, the job opens or updates an issue with the plan output, and I'd page for the stacks that matter, like IAM and network.\n\nI'd also use `plan -refresh-only` for a clear view of just drift without proposed config changes.\n\nWhat to do depends on the cause. If the console change was a legitimate emergency fix, I update the code to match, review it in a PR, and apply, so the code stays the source of truth. If it was a mistake or unauthorized, I apply the config to revert it. Either way I want to know who and why, from CloudTrail.\n\nLonger term, drift is a symptom. I'd reduce console write access, use SCPs or IAM to restrict it to a break-glass role, and track time-to-resolve for drift issues. Constant noisy drift, like fields mutated by AWS, I'd handle with ignore_changes so people don't learn to ignore the alerts.",
          keyPoints: [
            'Scheduled plan with -detailed-exitcode, where 2 means changes',
            'Read-only credentials for the drift job',
            'Open an issue or alert with the plan output',
            'Decide whether to codify the change or revert it',
            'Restrict console writes and tune out noisy attributes',
          ],
        },
        {
          id: 'tf-drift-policy-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the script behind a nightly job. It never opens issues even when drift exists.',
          interviewer: 'Which line is the problem?',
          code: {
            lang: 'bash',
            source:
              '#!/usr/bin/env bash\nset -euo pipefail\nterraform init -input=false\nterraform plan -detailed-exitcode -lock=false -input=false -out=drift.tfplan\nrc=$?\nif [ "$rc" -eq 2 ]; then\n  gh issue create --title "Terraform drift detected" --body "Non-empty plan, see run $GITHUB_RUN_ID"\nfi',
          },
          bugLines: [4],
          explanation:
            'With set -e, the shell exits as soon as plan returns 2, so the lines after it never run and the job just fails without an issue. Capture the status without tripping errexit, for example rc=0 then plan ... || rc=$?, and treat 1 as a real failure and 2 as drift.',
          fixedSource:
            '#!/usr/bin/env bash\nset -euo pipefail\nterraform init -input=false\nrc=0\nterraform plan -detailed-exitcode -lock=false -input=false -out=drift.tfplan || rc=$?\nif [ "$rc" -eq 2 ]; then\n  gh issue create --title "Terraform drift detected" --body "Non-empty plan, see run $GITHUB_RUN_ID"\nelif [ "$rc" -ne 0 ]; then\n  exit "$rc"\nfi',
        },
        {
          id: 'tf-drift-policy-3',
          kind: 'open',
          bridge: 'Good. Drift is after the fact. How do you prevent bad changes before they are applied?',
          interviewer: 'Explain policy as code for Terraform. What tools exist, what do they check, and where in the pipeline do they run?',
          modelAnswer:
            "There are two layers. Static scanners like Checkov, Trivy (which absorbed tfsec) and tflint read the HCL, or the plan JSON, and flag known bad patterns: public S3 buckets, unencrypted volumes, security groups open to the world. Those are quick, come with large built-in rule sets, and I run them on every PR.\n\nFor organization-specific rules I use a policy engine evaluating the plan itself. `terraform show -json tfplan` gives the planned resource changes, and OPA with Conftest, or Sentinel if the team is on HCP Terraform or Terraform Enterprise, can enforce things like required tags, allowed regions, instance size limits, or no IAM wildcard. Evaluating the plan matters because it sees resolved values, not just expressions.\n\nI'd run them in the PR as a blocking check, with a documented exception path, and make failures say how to fix it. The trade-off is that rules need owners and maintenance, and too many false positives will lead people to suppress everything. I'd start with a small set of high-severity rules, track the suppression count, and treat the policies as code with their own tests. Policy is a guardrail, not a replacement for review.",
          keyPoints: [
            'Static scanners such as Checkov and tflint check HCL or plan JSON',
            'Policy engines such as OPA/Conftest or Sentinel evaluate the plan JSON',
            'Plan-level checks see resolved values',
            'Run as blocking PR checks with an exception process',
            'Start small and watch suppression and false-positive rates',
          ],
          code: {
            lang: 'bash',
            source:
              'terraform plan -out=tfplan\nterraform show -json tfplan > tfplan.json\ncheckov -f tfplan.json --framework terraform_plan\nconftest test tfplan.json --policy policy/',
          },
        },
        {
          id: 'tf-drift-policy-4',
          kind: 'mcq',
          bridge: 'Choose the right tool for a specific requirement.',
          interviewer: 'You must enforce that every resource has a cost-center tag and that changes in production regions need a named approver. Which fits best?',
          options: [
            {
              text: 'terraform validate, since it checks required attributes.',
              why: 'validate checks syntax and internal consistency, not organizational rules about tags or approvals.',
            },
            {
              text: 'A custom policy in OPA/Conftest or Sentinel run against the plan JSON.',
              why: 'Correct. Custom, organization-specific rules over planned changes are exactly what policy engines are for. Approvals come from the pipeline environment.',
            },
            {
              text: 'ignore_changes on the tags attribute.',
              why: 'That tells Terraform to ignore tag changes, the opposite of enforcing them.',
            },
            {
              text: 'Rely on terraform fmt in the pipeline.',
              why: 'fmt only normalizes formatting. It knows nothing about tags.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Shift left with scanners and plan-level policy, and shift right with scheduled drift plans whose exit code drives an issue or an alert.',
    },
    {
      id: 'tf-testing',
      title: 'Testing Terraform',
      level: 'core',
      setup: 'The interviewer asks how you gain confidence in a module before it is released to twenty teams.',
      steps: [
        {
          id: 'tf-testing-1',
          kind: 'open',
          interviewer:
            'What does your testing pyramid look like for a Terraform module? Cover the cheap checks through the expensive ones.',
          modelAnswer:
            "At the bottom are the free checks on every commit: `terraform fmt -check`, `terraform validate` for syntax and type correctness, tflint, and a security scanner. They run in seconds and need no credentials.\n\nNext are plan-based tests. The native `terraform test` command with `.tftest.hcl` files can run with `command = plan` and assert on planned values, like tags being set or a variable validation rejecting a bad input, without creating anything. Newer versions also support mock providers, so these can run with no cloud account at all. This layer catches most logic bugs.\n\nAt the top are integration tests that really apply: `terraform test` with `command = apply`, or Terratest in Go, which deploys the module into a sandbox account, checks real behavior, like an HTTP response or a connection, and destroys it. They're slow, cost money, and can leak resources if cleanup fails, so I run them on a schedule or before release instead of on every PR, in a dedicated account with a nuke job.\n\nMost of my tests live in the middle layer, and I add integration tests where plan can't tell the truth, like IAM behavior.",
          keyPoints: [
            'fmt, validate, tflint and scanners run on every commit',
            'terraform test with command = plan asserts on planned values',
            'Mock providers allow credential-free tests in newer versions',
            'Apply-based tests via terraform test or Terratest run in a sandbox account',
            'Slow integration tests run on a schedule or release',
          ],
        },
        {
          id: 'tf-testing-2',
          kind: 'mcq',
          bridge: 'Good. Let me probe what validate can and cannot tell you.',
          interviewer: 'A module passes terraform validate but fails at apply with an AccessDenied error. Why did validate not catch it?',
          options: [
            {
              text: 'validate only runs against a real account when credentials are present.',
              why: 'validate never calls cloud APIs. It works entirely on the configuration.',
            },
            {
              text: 'validate checks syntax, references and types statically, not whether the provider API will accept the request or permissions allow it.',
              why: 'Correct. Anything that depends on the real world, such as permissions, quotas, or name collisions, only shows up at plan or apply time.',
            },
            {
              text: 'AccessDenied is a Terraform bug that validate is expected to ignore.',
              why: 'It is an AWS authorization response, not a Terraform defect.',
            },
            {
              text: 'validate is deprecated in favor of terraform test.',
              why: 'Both are current and serve different purposes. validate is a fast static check.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tf-testing-3',
          kind: 'code-fill',
          bridge: 'Show me a plan-level test for an input validation rule.',
          interviewer: 'The module has a validation block on var.vpc_cidr. Fill in the test that proves a bad CIDR is rejected without creating anything.',
          lang: 'hcl',
          template:
            'run "rejects_invalid_cidr" {\n  command = ___\n\n  variables {\n    vpc_cidr = "10.0.0.0/33"\n  }\n\n  expect_failures = [\n    ___,\n  ]\n}',
          blanks: [['plan'], ['var.vpc_cidr']],
          explanation:
            'command = plan evaluates the config without creating anything. expect_failures lists the checkable objects, such as a variable with a validation block, that are expected to fail, so the run passes only when var.vpc_cidr rejects the value.',
        },
        {
          id: 'tf-testing-4',
          kind: 'open',
          bridge: 'Fine. When would you choose Terratest over the native test framework?',
          interviewer: 'Make the case for and against Terratest. When do you reach for it?',
          modelAnswer:
            "Terratest is a Go library that runs `terraform apply` in a temporary directory, lets you write ordinary Go code to check the outcome, then destroys it. Its strength is flexibility: you can call the deployed service, SSH into a host, query AWS APIs with the SDK, retry with backoff, and test multi-module compositions along with non-Terraform tooling like Helm.\n\nThe native `terraform test` has been catching up and has real advantages: no extra language or toolchain, tests live next to the module in HCL, plan-only runs and mocks are first-class, and the team can read them. For anything assertion-shaped on plan or on apply outputs, I use native tests.\n\nI reach for Terratest when I need behavioral checks that HCL assertions can't express, like making a real HTTP call through a load balancer, or when the team already has Go skills and a harness. The trade-off is another language and slow, costly tests that can leak resources.\n\nMy approach is native tests by default, Terratest for a small number of end-to-end smoke tests per module, and always a sandbox account with automatic cleanup and tags so leaks are found.",
          keyPoints: [
            'Terratest runs real applies with Go code and arbitrary checks',
            'Native terraform test has no extra toolchain and supports plan runs and mocks',
            'Terratest for behavior that HCL asserts cannot express',
            'Sandbox account, tagging and cleanup for leaked resources',
            'Default to native tests, few end-to-end tests',
          ],
        },
      ],
      takeaway:
        'Most module bugs are caught by plan-level tests. Reserve slow, real-apply tests for behavior that only exists in the cloud.',
    },
    {
      id: 'tf-alternatives',
      title: 'OpenTofu, Pulumi, CDK, Crossplane',
      level: 'deep',
      setup: 'The interviewer wants to know whether you pick tools by fashion or by fit.',
      steps: [
        {
          id: 'tf-alternatives-1',
          kind: 'open',
          interviewer:
            'Your CTO asks whether we should move from Terraform to OpenTofu, Pulumi, AWS CDK or Crossplane. How do you frame the decision?',
          modelAnswer:
            "I'd start with what problem we're actually trying to solve, because these aren't interchangeable.\n\nOpenTofu is a community fork of Terraform, hosted by the Linux Foundation, created after HashiCorp moved Terraform to the Business Source License. It's largely a drop-in replacement for the same HCL, providers and state, and it has added features of its own, such as state encryption. I'd consider it when the license or governance matters, or I want those features. The cost is tracking compatibility as the two diverge.\n\nPulumi uses general-purpose languages like TypeScript or Python, which helps when the infra needs real loops, abstractions and unit tests, and the team is mostly software engineers. The cost is a different ecosystem and more power to write over-clever code.\n\nAWS CDK also uses real languages but synthesizes CloudFormation, so it's AWS-only and inherits CloudFormation's behavior and rollbacks.\n\nCrossplane runs inside Kubernetes and continuously reconciles cloud resources as custom resources. It suits a platform team that wants to expose self-service APIs through Kubernetes, but it's a larger system to operate.\n\nMy default is to stay on Terraform or OpenTofu unless a clear pain justifies the migration cost: existing modules, state and team skills are significant assets.",
          keyPoints: [
            'OpenTofu is a license-driven fork with mostly the same HCL and providers',
            'Pulumi: general-purpose languages and testing, a different ecosystem',
            'CDK synthesizes CloudFormation, so it is AWS-only',
            'Crossplane reconciles continuously inside Kubernetes',
            'Switching costs are real, so require a concrete pain point',
          ],
        },
        {
          id: 'tf-alternatives-2',
          kind: 'mcq',
          bridge: 'Good. A scenario now.',
          interviewer: 'A platform team wants product teams to request a database by applying a Kubernetes manifest and have it continuously reconciled, with drift corrected automatically. Which tool is the natural fit?',
          options: [
            {
              text: 'Crossplane, which models cloud resources as Kubernetes custom resources and runs controllers that reconcile them continuously.',
              why: 'Correct. Continuous reconciliation and a Kubernetes-native API are what it was designed for.',
            },
            {
              text: 'Terraform run manually from laptops.',
              why: 'Terraform only corrects drift when someone runs apply. It does not continuously reconcile on its own.',
            },
            {
              text: 'AWS CDK, since it uses real programming languages.',
              why: 'CDK generates CloudFormation stacks at deploy time. It has no always-on controller reconciling a manifest.',
            },
            {
              text: 'terraform fmt on a schedule.',
              why: 'fmt only reformats files. It does not provision or reconcile anything.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'tf-alternatives-3',
          kind: 'oneword',
          bridge: 'Right. Vocabulary check.',
          interviewer: 'What is the name of the Linux Foundation-hosted open source fork of Terraform?',
          accepted: ['opentofu', 'open tofu', 'tofu'],
          explanation:
            'OpenTofu was forked from Terraform after the license change to the Business Source License and is governed in the open under the Linux Foundation.',
        },
        {
          id: 'tf-alternatives-4',
          kind: 'open',
          bridge: 'Fine. Suppose the answer is yes, migrate. What does that look like?',
          interviewer: 'Say you decide to move 40 Terraform stacks to OpenTofu. How do you de-risk it?',
          modelAnswer:
            "I'd treat it like any large change to critical infrastructure: small, reversible steps with evidence at each one.\n\nFirst I'd read the compatibility notes for our Terraform version and providers, and check which features we use, because divergence is the main risk. I'd pin the exact tool version in the repo and CI, and use a version manager so everyone runs the same binary.\n\nThen I'd pick one low-risk stack, like a dev sandbox, run `init` and `plan` with the new binary, and require an empty plan before any apply. After a first apply, the state may be written by the new tool, which can make it awkward to go back, so I'd take state backups first, and keep S3 versioning on, and check the rollback story before I start.\n\nI'd roll out by blast radius: dev, then staging, then prod stacks, a few at a time, with plan comparisons in CI running both binaries side by side until confidence is high. I'd check provider lockfiles and registry sources, since provider and module sources resolve through a different registry.\n\nSuccess means empty plans, no incidents, and pipeline times equal or better. I'd write the decision down in an ADR.",
          keyPoints: [
            'Check compatibility with current version and providers first',
            'Pin the binary version in repo and CI',
            'Pilot on a low-risk stack with an empty-plan requirement',
            'Back up state, since a new binary may write it',
            'Roll out by blast radius and record the decision',
          ],
        },
      ],
      takeaway:
        'Choose the tool for the problem, such as language, runtime model and governance, and weigh migration cost against a concrete pain, not novelty.',
    },
    {
      id: 'tf-vpc-eks-capstone',
      title: 'Capstone: a reusable VPC + EKS module with a full pipeline',
      level: 'deep',
      setup: 'The interviewer closes with a practical design exercise that pulls the whole topic together.',
      steps: [
        {
          id: 'tf-vpc-eks-capstone-1',
          kind: 'open',
          interviewer:
            'Design a reusable VPC and EKS module that ten teams will consume. What is the interface, how is it structured, and what do you decide not to expose?',
          modelAnswer:
            "I'd make two modules instead of one: a VPC module and an EKS module, composed in each environment's root config. They have different lifecycles, since the network rarely changes and the cluster upgrades regularly, and splitting keeps blast radius and plan time down.\n\nThe VPC module takes a CIDR, a map of AZ to subnet index, and a few booleans, like single NAT versus one per AZ for cost versus resilience. It outputs VPC ID, subnet IDs by tier and route table IDs. The EKS module takes the VPC and subnet IDs, the Kubernetes version, and a map of node groups, and outputs the cluster name, endpoint, OIDC provider ARN and node role.\n\nSubnets use `for_each` keyed by AZ so removing one doesn't shift the rest. Inputs have validation blocks, like a CIDR check and a supported-version check. I hide implementation details, such as subnet tag conventions, and I default to secure choices: private endpoint where possible, encryption with KMS, control-plane logging on.\n\nI'd write plan-based tests for validation and tags, and one apply test in a sandbox. I'd measure how many teams need to fork or override, since that tells me the interface is wrong.",
          keyPoints: [
            'Separate VPC and EKS modules composed at the root',
            'Narrow typed inputs with validation',
            'Outputs include subnet IDs, OIDC provider ARN and node role',
            'for_each keyed by AZ and secure defaults',
            'Plan tests plus a sandbox apply test',
          ],
        },
        {
          id: 'tf-vpc-eks-capstone-2',
          kind: 'code-fill',
          bridge: 'Good. Show me one of those validation blocks.',
          interviewer: 'Fill in a validation that rejects a malformed vpc_cidr.',
          lang: 'hcl',
          template:
            'variable "vpc_cidr" {\n  type = string\n\n  validation {\n    condition     = ___(___(var.vpc_cidr))\n    error_message = "vpc_cidr must be a valid CIDR block."\n  }\n}',
          blanks: [['can'], ['cidrnetmask']],
          explanation:
            'can returns false instead of raising an error when its argument fails to evaluate. cidrnetmask errors on a malformed IPv4 CIDR, so can(cidrnetmask(...)) is a compact validity check.',
        },
        {
          id: 'tf-vpc-eks-capstone-3',
          kind: 'mcq',
          bridge: 'Now a release question.',
          interviewer: 'In v1.3 of the VPC module you rename the subnet resource from aws_subnet.private to aws_subnet.app with for_each. What do you ship to keep the upgrade from destroying subnets?',
          options: [
            {
              text: 'A major version note telling teams to run terraform state rm and re-import.',
              why: 'Manual state surgery on every consumer is error-prone and does not scale to ten teams.',
            },
            {
              text: 'moved blocks mapping the old addresses to the new ones, so the upgrade plan is a move rather than a destroy and create.',
              why: 'Correct. Shipped inside the module, moved blocks apply for every consumer automatically. Count-to-for_each moves map each index to its key.',
            },
            {
              text: 'lifecycle prevent_destroy on the subnets.',
              why: 'That would make the upgrade plan fail with an error. It does not map old addresses to new ones.',
            },
            {
              text: 'Nothing, because Terraform detects renames by matching attributes.',
              why: 'Terraform matches by address only. It does not guess renames, so it plans a destroy and a create.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'tf-vpc-eks-capstone-4',
          kind: 'open',
          bridge: 'Good. Finally, put the whole pipeline around it.',
          interviewer: 'Describe the full delivery setup for this module and for the stacks that consume it, including drift.',
          modelAnswer:
            "There are two pipelines. For the module repo: on each PR I run fmt, validate, tflint, Checkov, and the `terraform test` suite. A merge to main cuts a semver tag through a release job, with a changelog, and the integration test applies to a sandbox account on a schedule and on release.\n\nFor the consuming stacks, each environment has a directory with its own state key, calling the module at a pinned version. On a PR, the pipeline assumes a read-only role through OIDC, runs init, validate and Checkov, creates `tfplan`, and posts a summarized plan as a PR comment. Renovate opens version-bump PRs so each module upgrade shows its plan.\n\nOn merge, an apply job runs in a GitHub environment with required reviewers for prod, uses a separate apply role that can only be assumed from main, and applies the saved plan. Concurrency groups serialize applies per stack.\n\nA nightly job runs `plan -detailed-exitcode` for every stack, and on exit code 2 opens or updates an issue with the plan, labeled by owner. Exit code 1 pages the platform team, since it means the job is broken, not that drift occurred. I'd track drift count, time to resolve, and the share of applies with a plan unchanged since review.",
          keyPoints: [
            'Module pipeline: static checks, tests, semver release, scheduled integration test',
            'Consumer PR: read-only OIDC role, scanner, plan comment',
            'Apply from main, gated by environment approval, using the saved plan',
            'Nightly detailed-exitcode drift job opens an issue on 2',
            'Metrics: drift count, time to resolve, plan stability',
          ],
          code: {
            lang: 'yaml',
            source:
              'name: drift\non:\n  schedule:\n    - cron: "0 3 * * *"\n\njobs:\n  drift:\n    runs-on: ubuntu-latest\n    permissions:\n      id-token: write\n      contents: read\n      issues: write\n    steps:\n      - uses: actions/checkout@v4\n      - uses: hashicorp/setup-terraform@v3\n      - run: ./scripts/drift.sh',
          },
        },
      ],
      takeaway:
        'The deliverable is the whole system: small modules with narrow interfaces, versioned releases, a reviewed and gated pipeline, and a scheduled check that tells you when reality diverges.',
    },
    {
      id: 'tf-provider-pinning',
      title: 'Provider pinning, the lock file and -target',
      level: 'core',
      setup: 'A pipeline that passed yesterday now shows unexpected changes, and nobody touched the code. The interviewer asks what you check.',
      steps: [
        {
          id: 'tf-provider-pinning-1',
          kind: 'open',
          interviewer:
            'A plan that was clean on Friday shows dozens of changes on Monday and nobody merged anything. What are your suspects, and how do you make that class of surprise impossible?',
          modelAnswer:
            "First suspect is the **provider version**. If `required_providers` has no constraint, or a loose one like `>= 5.0`, a fresh `init` on a new runner pulls the latest provider, and a new major or minor can change defaults, split a resource, or start reading attributes differently. Second is drift, which I can separate by running `plan -refresh-only`. Third is a module pinned to a branch, and fourth is a data source whose result changed, like an AMI lookup returning a newer image.\n\nTo make provider surprises impossible, I constrain versions in `required_providers` with a pessimistic range like `~> 5.40`, and I **commit `.terraform.lock.hcl`**, which records the exact provider version and checksums. `init` then installs exactly those, and upgrades happen only on purpose with `init -upgrade` in a PR that shows the plan. Because the lock file only has checksums for the platform where it was generated, I run `terraform providers lock` for the platforms the team and CI use, typically linux_amd64 and darwin_arm64, so CI doesn't fail verification or silently skip it.\n\nI'd have Renovate bump providers one at a time so a diff can be attributed. For AMI lookups I pin the image ID or only update it deliberately.",
          keyPoints: [
            'Suspects: unpinned provider, drift, branch-pinned module, data source results',
            'Constrain providers in required_providers and commit .terraform.lock.hcl',
            'init -upgrade only on purpose, in a PR with a plan',
            'terraform providers lock for every platform you run on',
            'Bot PRs one provider at a time',
          ],
          code: {
            lang: 'hcl',
            source:
              'terraform {\n  required_version = "~> 1.9"\n\n  required_providers {\n    aws = {\n      source  = "hashicorp/aws"\n      version = "~> 5.40"\n    }\n  }\n}\n\n# terraform providers lock -platform=linux_amd64 -platform=darwin_arm64',
          },
        },
        {
          id: 'tf-provider-pinning-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the CI script for the plan job. It is part of why Monday looked different.',
          interviewer: 'Which line lets the provider version move without anyone reviewing it?',
          code: {
            lang: 'bash',
            source:
              'set -euo pipefail\nterraform init -upgrade -input=false\nterraform plan -input=false -out=tfplan',
          },
          bugLines: [2],
          explanation:
            'init -upgrade ignores the versions recorded in the lock file and installs the newest provider allowed by the constraints, so every CI run can use a different provider than the one reviewed. Use plain init in CI so the committed lock file decides, and run init -upgrade deliberately in a dedicated PR.',
          fixedSource:
            'set -euo pipefail\nterraform init -input=false\nterraform plan -input=false -out=tfplan',
        },
        {
          id: 'tf-provider-pinning-3',
          kind: 'mcq',
          bridge: 'Right. Now the shortcut people reach for when a big apply is scary.',
          interviewer: 'A teammate wants to run terraform apply -target=aws_instance.web in the pipeline to ship just one fix. What is the right reaction?',
          options: [
            {
              text: 'Fine, -target is the supported way to deploy a subset of resources.',
              why: 'Terraform documents -target as an exception for recovery or special cases. Routine use leaves the rest of the config unapplied and state out of step with the code.',
            },
            {
              text: 'Avoid it for routine delivery, because it skips the rest of the graph and can leave dependent resources and outputs stale. Use it only for incident recovery, then follow with a full plan.',
              why: 'Correct. Terraform even prints a warning that the result may be incomplete. Split stacks by lifecycle so you do not need it.',
            },
            {
              text: '-target is faster because it skips the state lock.',
              why: 'Locking still applies. -target limits which resources are planned, not how state is locked.',
            },
            {
              text: '-target also protects every other resource from being changed in any way.',
              why: 'It only narrows the plan to the target and its dependencies. Other resources are simply not evaluated, which is exactly the risk.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Pin providers, commit the lock file, upgrade on purpose, and keep -target for emergencies, so a Monday plan matches the Friday one.',
    },
  ],
}
