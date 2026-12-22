import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "terraform",
  "intro": "This guide teaches Terraform the way you meet it in a team: state, plans, modules, drift and the pipeline around them. You will learn what state really is and why it is a sensitive shared database, how providers and the lock file pin what runs, how addresses decide whether a change is a move or a destroy, how to adopt, rename and forget resources safely, how modules and environments limit blast radius, how a gated pipeline applies exactly the plan that was reviewed, and how to detect drift and enforce policy. Every concept is paired with a command you can run on a laptop using only the random, local and built-in terraform_data providers, with real output where the command could be run safely. It does not cover cloud-specific resource design, Terragrunt, or HCP Terraform in depth.",
  "readingMinutes": 80,
  "sections": [
    {
      "id": "mental-model",
      "title": "What Terraform is: a desired-state engine with a memory",
      "blocks": [
        {
          "type": "p",
          "text": "Terraform reads text files that describe the infrastructure you want, compares them with what it believes exists, and calls provider APIs to close the gap. That sentence hides three separate things, and most Terraform confusion comes from blurring them. The **configuration** is the files you write (HCL). The **state** is Terraform's own record of which real object each block in your configuration corresponds to. The **plan** is the diff Terraform computes between configuration, state and the real world at one moment. You write the first, Terraform owns the second, and you review the third."
        },
        {
          "type": "p",
          "text": "The reason state exists at all is that a resource block has a name in your code, `aws_s3_bucket.logs`, and a different identity in the cloud, the bucket called `acme-logs`. State is that mapping, plus a cache of the attributes Terraform saw last time and the dependency order. Lose it and Terraform believes nothing exists and plans to create everything again. Corrupt it and Terraform may plan to destroy things it should not touch."
        },
        {
          "type": "p",
          "text": "Terraform does not know how to talk to any cloud. **Providers** do that: plugin programs downloaded by `terraform init`, each exposing resource types (`aws_s3_bucket`, `random_pet`, `local_file`) and data sources. Core handles the language, the graph and state; the provider handles create, read, update and delete. That split is why this guide can teach nearly everything with the `random`, `local` and built-in `terraform_data` providers and no cloud account."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Configuration",
              "meaning": "The .tf files in a directory (the root module) plus any modules they call. Declarative: it states the end result, not the steps."
            },
            {
              "term": "State",
              "meaning": "A JSON document mapping each resource address to a real object ID and its last-known attributes. Stored locally by default, or in a remote backend."
            },
            {
              "term": "Plan",
              "meaning": "The set of create, update, replace and destroy actions Terraform computes by comparing configuration, state and refreshed real attributes. Can be saved with -out and applied later."
            },
            {
              "term": "Provider",
              "meaning": "A plugin that implements resource types and data sources for one API. Versioned independently of Terraform and pinned in a lock file."
            },
            {
              "term": "Resource address",
              "meaning": "The path that names an object in configuration and state, for example module.net.aws_subnet.private[\"eu-west-1a\"]. Terraform matches by address, never by guessing."
            },
            {
              "term": "Backend",
              "meaning": "Where state lives and how it is locked: local file, S3, a Terraform Cloud workspace, and so on."
            },
            {
              "term": "Drift",
              "meaning": "A difference between state and the real world caused by something other than Terraform, such as a console edit."
            }
          ]
        },
        {
          "type": "p",
          "text": "The working loop is four commands. `init` downloads providers and configures the backend. `validate` checks syntax and internal references with no network calls. `plan` refreshes real attributes, computes the diff and prints it. `apply` executes it. Everything else in this guide is about doing those four things safely when more than one person, pipeline and environment is involved. Output pasted as real in this guide comes from `init`, `validate`, `plan`, `show`, `test` and `console`. Steps that change state are marked \"not run\" in the labs, with the expected result described rather than pasted."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A complete root module using two local-only providers. random_pet generates a name, local_file writes it to disk. The reference random_pet.name.id inside local_file is what creates the dependency: Terraform will create the pet first.",
          "source": "terraform {\n  required_version = \">= 1.9\"\n  required_providers {\n    random = { source = \"hashicorp/random\", version = \"~> 3.6\" }\n    local  = { source = \"hashicorp/local\",  version = \"~> 2.5\" }\n  }\n}\n\nresource \"random_pet\" \"name\" {\n  length = 2\n}\n\nresource \"local_file\" \"greeting\" {\n  filename = \"${path.module}/out/greeting.txt\"\n  content  = \"hello ${random_pet.name.id}\\n\"\n}\n\noutput \"pet\" {\n  value = random_pet.name.id\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The first three commands on that configuration. Run in an empty directory with main.tf saved as above.",
          "source": "terraform init -input=false\nterraform validate\nterraform plan -input=false -out=tfplan"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from Terraform v1.14.3 (darwin_arm64), trimmed to the lines that matter. Provider patch versions will differ on your machine. Look at three things: the providers are resolved and installed, the plan creates two objects, and the output is unknown until apply.",
          "source": "- Installing hashicorp/random v3.9.1...\n- Installed hashicorp/random v3.9.1 (signed by HashiCorp)\n- Installing hashicorp/local v2.9.1...\nTerraform has created a lock file .terraform.lock.hcl to record the provider\nselections it made above.\nSuccess! The configuration is valid.\n\n  # local_file.greeting will be created\n      + file_permission      = \"0777\"\n      + filename             = \"./out/greeting.txt\"\n      + id                   = (known after apply)\n  # random_pet.name will be created\n      + length    = 2\n      + separator = \"-\"\n\nPlan: 2 to add, 0 to change, 0 to destroy.\n\nChanges to Outputs:\n  + pet = (known after apply)"
        },
        {
          "type": "p",
          "text": "Notice `file_permission = \"0777\"`. That is the local provider's default for the files it writes, and nobody chose it. Defaults chosen by a provider, not by you, are exactly what a plan review exists to catch, and we will turn this one into an automated policy check in the drift and policy section."
        }
      ]
    },
    {
      "id": "state-backends",
      "title": "State and backends: the database you did not mean to run",
      "blocks": [
        {
          "type": "p",
          "text": "State is a JSON file with a `version`, a `serial` that increments on every write, a `lineage` UUID that identifies the state's history, a list of `outputs`, and a list of `resources`. Each resource entry records its `mode` (managed or data), `type`, `name`, `provider`, and an `instances` array with one element per count index or for_each key. Each instance carries `attributes`: every attribute the provider returned, in plain text. The serial and lineage let Terraform refuse to overwrite a newer state with an older one, which is a seatbelt, not a lock."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "Shape of a state file, abbreviated and written for illustration rather than captured. Notice that attributes holds the full object including anything the provider returned. A real file has more fields per instance.",
          "source": "{\n  \"version\": 4,\n  \"terraform_version\": \"1.14.3\",\n  \"serial\": 7,\n  \"lineage\": \"4b1c0b7e-0f0b-4f7c-9e53-6d1b6a2a9d11\",\n  \"outputs\": { \"pet\": { \"value\": \"wise-heron\", \"type\": \"string\" } },\n  \"resources\": [\n    {\n      \"mode\": \"managed\",\n      \"type\": \"random_pet\",\n      \"name\": \"name\",\n      \"provider\": \"provider[\\\"registry.terraform.io/hashicorp/random\\\"]\",\n      \"instances\": [\n        { \"schema_version\": 0, \"attributes\": { \"id\": \"wise-heron\", \"length\": 2, \"separator\": \"-\" } }\n      ]\n    }\n  ]\n}"
        },
        {
          "type": "p",
          "text": "Two consequences follow from the format. First, state contains secrets: the password you generate for a database, the private key from a TLS resource, a token returned by an API. Marking a variable or output `sensitive = true` only redacts it in CLI output. The Terraform documentation on sensitive data says this directly: Terraform stores values marked sensitive in both state and plan files, and anyone who can access those files can read them. The fix is access control and encryption at the storage layer, or ephemeral values, which Terraform keeps out of state and plan files altogether. Second, state is shared mutable data, so two concurrent writers can corrupt it. A local file in git has no locking, no access control and a permanent history of every secret it ever held."
        },
        {
          "type": "p",
          "text": "A **backend** fixes that. The S3 backend stores the state object in a bucket and can lock it. I'd turn on bucket versioning (so a corrupted state can be rolled back), server-side encryption, a bucket policy limited to pipeline roles and a small group of humans, and public access blocks. For locking, the S3 backend documents `use_lockfile`: when `true` it writes a lock object next to the state, with a `.tflock` suffix, and needs `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on it. The DynamoDB table lock is marked deprecated in the current docs, which say it will be removed in a future minor version. The page does not say which release introduced `use_lockfile`, so check your version."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A production-style S3 backend (not run: it needs a real bucket). Note what is absent: no bucket variable, because backend blocks cannot reference variables. The bucket name arrives at init time.",
          "source": "terraform {\n  backend \"s3\" {\n    key          = \"prod/network.tfstate\"\n    region       = \"eu-west-1\"\n    encrypt      = true\n    use_lockfile = true\n  }\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Partial configuration: the same code is initialised against a different bucket per environment by passing the missing value on the command line or in a file.",
          "source": "terraform init -backend-config=\"bucket=acme-tf-state-prod\"\n# or keep per-environment values in a file next to the root module\nterraform init -backend-config=prod.s3.tfbackend"
        },
        {
          "type": "p",
          "text": "The reason a backend cannot use variables is ordering: Terraform has to open the state before it can evaluate anything that depends on state, and variables, locals and providers are all evaluated after. The error is blunt, and it is the first thing a new team hits when they try to share one module across accounts."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A backend block that tries to use a variable, saved with a variable declaration above it.",
          "source": "variable \"state_bucket\" { type = string }\n\nterraform {\n  backend \"s3\" {\n    bucket = var.state_bucket\n    key    = \"network/terraform.tfstate\"\n    region = \"eu-west-1\"\n  }\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform init on that file. The error arrives before any network call, at parse time, and points at the exact line.",
          "source": "Initializing the backend...\n\nError: Variables not allowed\n\n  on main.tf line 5, in terraform:\n   5:     bucket = var.state_bucket\n\nVariables may not be used here."
        },
        {
          "type": "p",
          "text": "**Workspaces** give you a named extra state under the same backend and configuration, selected with `terraform workspace select`. The trap is that the target is invisible: code, credentials and directory are identical, so a prod apply and a preview apply differ only in which workspace was last selected. I use them for short-lived copies, such as a preview environment per pull request, not to separate dev from prod."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform workspace new staging and terraform workspace list in a local directory. With a local backend, each workspace is a directory under terraform.tfstate.d. Nothing in the prompt, code or credentials changes when you switch, which is the point of the warning above.",
          "source": "Created and switched to workspace \"staging\"!\n\nYou're now on a new, empty workspace. Workspaces isolate their state,\n  default\n* staging"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the documentation and large teams converge on",
          "text": "The S3 backend page documents encryption and lock-aware storage and now documents the lockfile approach, and the sensitive-data page recommends remote storage, encryption at rest, access controls and audit logs for state that contains secrets. A common production layout is one state per stack per environment, in a bucket in a dedicated account, so that reading prod state is an IAM decision you can audit. That layout is the subject of the environments section."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Deleting the file does not un-leak the secret",
          "text": "If a state file was ever committed to git, treat every secret in it as compromised and rotate it. Removing the file in a later commit leaves it in history, and anyone who cloned the repository still has it."
        }
      ]
    },
    {
      "id": "providers-lock",
      "title": "Providers, version constraints and the lock file",
      "blocks": [
        {
          "type": "p",
          "text": "Terraform itself and every provider are versioned separately. `required_version` constrains the Terraform binary; `required_providers` constrains each provider. Both use the same constraint syntax: `=` for an exact version, `>=` for a minimum, and `~>` the pessimistic operator, which allows the rightmost specified component to increase. `~> 3.6` accepts 3.6, 3.7 and any 3.x up to but not including 4.0. `~> 3.6.0` accepts only 3.6.x patch releases. People misread this constantly, and the difference between those two spellings is a minor-version upgrade arriving without a review."
        },
        {
          "type": "table",
          "caption": "Constraint cheat sheet (documented Terraform syntax).",
          "head": [
            "Constraint",
            "Accepts",
            "Rejects"
          ],
          "rows": [
            [
              "= 1.4.0 or 1.4.0",
              "exactly 1.4.0",
              "everything else"
            ],
            [
              ">= 1.4",
              "1.4 and anything newer, including 2.x",
              "below 1.4"
            ],
            [
              "~> 1.4",
              "1.4 up to but not including 2.0",
              "2.0 and above"
            ],
            [
              "~> 1.4.2",
              "1.4.2 up to but not including 1.5.0",
              "1.5.0 and above"
            ]
          ]
        },
        {
          "type": "p",
          "text": "A constraint is a range, and ranges move. The **dependency lock file**, `.terraform.lock.hcl`, pins the choice: for each provider it records the exact `version`, the `constraints` in force (informational) and `hashes`, checksums of the provider packages. A plain `terraform init` re-selects whatever the lock records; only `terraform init -upgrade` ignores it and picks the newest version the constraints allow. Commit the lock file. That one habit closes most \"nothing changed but the plan did\" incidents."
        },
        {
          "type": "p",
          "text": "The hashes are the part people trip on. The `zh:` entries checksum the signed zip archives and the `h1:` entries hash the package contents, and each platform has its own package. A lock file generated on an Apple Silicon laptop does not contain the linux_amd64 checksum CI needs. `terraform providers lock` pre-populates checksums for the platforms you list, so one commit covers everyone."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Generate checksums for the platforms the team and CI use, then list the h1 entries. Run in the directory from the previous section.",
          "source": "terraform providers lock -platform=linux_amd64 -platform=darwin_arm64\ngrep 'h1:' .terraform.lock.hcl"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Each provider's entry gained h1 lines in addition to its zh lines. Exact hashes differ per provider version.",
          "source": "Success! Terraform has updated the lock file.\n\nReview the changes in .terraform.lock.hcl and then commit to your\nversion control system to retain the new checksums.\n\n    \"h1:OZGJN0LSSat5QIxZPxDXtVr4XpHb2oG7cVKJhSqBFIE=\",\n    \"h1:qGLHCuYSus+uHNnoEL4SuJqOs5yrNOcB7gnuHoVqizo=\",\n    \"h1:PlW+UZ4EElQF3NQwf41KQwavFujab3Czc51zu9dyVM8=\","
        },
        {
          "type": "p",
          "text": "Now the failure mode that the lock file prevents. Tighten a constraint so the locked version no longer satisfies it. Plain `init` refuses to silently move; it tells you that the lock and the constraint disagree and that you must choose `-upgrade` on purpose."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The constraint was changed from ~> 3.6 to ~> 3.5.0 while the lock file held random 3.9.1. Plain init errors; init -upgrade installs 3.5.1 and rewrites the lock file.",
          "source": "$ terraform init -input=false\nError: Failed to query available provider packages\n\nCould not retrieve the list of available versions for provider\nhashicorp/random: locked provider registry.terraform.io/hashicorp/random\n3.9.1 does not match configured version constraint ~> 3.5.0; must use\nterraform init -upgrade to allow selection of new versions\n\n$ terraform init -upgrade -input=false\n- Finding hashicorp/random versions matching \"~> 3.5.0\"...\n- Installing hashicorp/random v3.5.1...\n- Installed hashicorp/random v3.5.1 (signed by HashiCorp)"
        },
        {
          "type": "p",
          "text": "The Terraform binary has the same guard. `required_version` makes a configuration refuse to run under a binary it was not written for, which protects state, since a newer Terraform may write a format an older one cannot read. Pin a pessimistic range such as `~> 1.9`, and pin the exact binary in CI."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform validate on a file whose required_version is >= 99.0, run under Terraform 1.14.3.",
          "source": "Error: Unsupported Terraform Core version\n\n  on main.tf line 2, in terraform:\n   2:   required_version = \">= 99.0\"\n\nThis configuration does not support Terraform version 1.14.3. To proceed,\neither choose another supported Terraform version or update this version"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": ".gitignore for a Terraform repository. The lock file is deliberately not ignored; the working directory, state and saved plans are, because state and plans can contain secrets.",
          "source": ".terraform/\n*.tfstate\n*.tfstate.*\n*.tfplan\ntfplan\ncrash.log\n# keep .terraform.lock.hcl in version control"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why Monday's plan differs from Friday's",
          "text": "A team has `version = \">= 5.0\"` for the AWS provider and no committed lock file. Friday's CI run resolved 5.40; a new runner on Monday finds no lock and resolves a newer release, say 5.62, and the plan shows 34 changes in resources nobody edited. Diagnosis: `git log -- .terraform.lock.hcl` is empty, so nothing pinned it; `terraform providers` in both CI logs shows two versions; `terraform plan -refresh-only` separates drift from provider behaviour. Fix: tighten to `~> 5.40`, run `init`, run `providers lock` for every platform, commit. Versions and the count of 34 are illustrative."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What HashiCorp documents",
          "text": "The dependency-lock documentation says to include the lock file in version control so every run uses the same provider selections, and describes `init -upgrade` as the deliberate way to move. Bots such as Renovate and Dependabot can then open one provider bump per pull request, with the plan attached, which keeps upgrades attributable."
        }
      ]
    },
    {
      "id": "graph-lifecycle-data",
      "title": "The graph, depends_on, data sources, dynamic blocks and lifecycle rules",
      "blocks": [
        {
          "type": "p",
          "text": "Terraform builds a directed graph of every resource, data source, variable, local and output, with an edge wherever one expression references another. `apply` walks the graph in dependency order and runs independent branches in parallel, ten at a time by default. Creation goes dependency-first, destruction goes dependents-first. You almost never write ordering by hand, because a reference is the dependency: if a subnet uses `aws_vpc.main.id`, the VPC comes first."
        },
        {
          "type": "p",
          "text": "`depends_on` exists for the dependency the graph cannot see, such as an IAM policy attachment that must exist before an application starts although nothing references it. The cost is that Terraform treats everything about the dependency as unknown until apply, so plans get more conservative. I use it as a last resort, with a comment naming the hidden dependency."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A two-module root plus a hidden dependency, using the built-in terraform_data resource so it needs no provider. The service gets the VPC id from the network module (an implicit edge) and the app lists the attachment explicitly.",
          "source": "module \"network\" {\n  source = \"./modules/network\"\n  name   = \"prod\"\n}\n\nmodule \"service\" {\n  source   = \"./modules/service\"\n  vpc_id   = module.network.vpc_id\n  replicas = 3\n}\n\nresource \"terraform_data\" \"iam_attachment\" {\n  input = \"policy\"\n}\n\nresource \"terraform_data\" \"app\" {\n  input      = \"app\"\n  depends_on = [terraform_data.iam_attachment]\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Plan it, then print only the edges of the graph. terraform graph emits Graphviz DOT; the arrow points from the dependent to the thing it needs.",
          "source": "terraform plan -input=false | grep -E '^\\s+# |Plan:'\nterraform graph | grep -- '->' "
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (Terraform v1.14.3). Six objects, three of them for_each instances inside the service module. The two edges are exactly the two dependencies written above, one from a reference and one from depends_on.",
          "source": "  # terraform_data.app will be created\n  # terraform_data.iam_attachment will be created\n  # module.network.terraform_data.vpc will be created\n  # module.service.terraform_data.svc[\"r0\"] will be created\n  # module.service.terraform_data.svc[\"r1\"] will be created\n  # module.service.terraform_data.svc[\"r2\"] will be created\nPlan: 6 to add, 0 to change, 0 to destroy.\n  \"terraform_data.app\" -> \"terraform_data.iam_attachment\";\n  \"module.service.terraform_data.svc\" -> \"module.network.terraform_data.vpc\";"
        },
        {
          "type": "p",
          "text": "A **data source** reads something Terraform does not own: the VPC another team created, the latest AMI, the current account ID. It runs during plan, produces attributes you can reference, and never creates or destroys anything. Use one instead of hardcoding an ID. One caution: a data source whose answer changes, such as the newest image matching a name, lets a plan change with no code change, the same family of surprise as an unpinned provider."
        },
        {
          "type": "p",
          "text": "A **dynamic block** generates repeated nested blocks from a collection. Use it when the number of nested blocks really varies by input, such as ingress rules supplied by a caller, not for two or three static blocks. Inside `dynamic \"ingress\"` the iterator is named after the block label, so you write `ingress.value`, not `each.value`. For security groups, standalone rule resources with `for_each` give every rule an identity and avoid the inline-versus-standalone fight over the rule set."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A dynamic block with an input validation so a bad shape fails early with a clear message (not run: it needs the AWS provider and a VPC). Note the iterator name matches the block label.",
          "source": "variable \"ingress_ports\" {\n  type = list(number)\n  validation {\n    condition     = alltrue([for p in var.ingress_ports : p > 0 && p < 65536])\n    error_message = \"ports must be between 1 and 65535.\"\n  }\n}\n\nresource \"aws_security_group\" \"app\" {\n  name_prefix = \"app-\"\n  vpc_id      = var.vpc_id\n\n  dynamic \"ingress\" {\n    for_each = var.ingress_ports\n    content {\n      from_port   = ingress.value\n      to_port     = ingress.value\n      protocol    = \"tcp\"\n      cidr_blocks = var.allowed_cidrs\n    }\n  }\n}"
        },
        {
          "type": "p",
          "text": "**Lifecycle rules** are guardrails attached with a `lifecycle` block. `prevent_destroy = true` makes Terraform reject any plan that would destroy the object, with a caveat the docs state plainly: it does not stop destruction if you remove the resource's configuration, because the rule goes with the block. `create_before_destroy = true` builds the replacement first so there is no gap; it is opt-in because many remote objects need unique names, and Terraform propagates it to dependencies. `ignore_changes` lists attributes Terraform should not diff, for fields another system owns such as an autoscaler's `desired_count`; the `all` keyword stops every update, so I list attributes by name. `replace_triggered_by` forces replacement when a referenced resource changes."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Four lifecycle patterns in one file (not run: they target AWS resources). name_prefix instead of name is what makes create_before_destroy workable, because old and new groups coexist for a moment.",
          "source": "resource \"aws_db_instance\" \"main\" {\n  # ...\n  deletion_protection = true # the cloud-side guard; prevent_destroy alone is not enough\n  lifecycle {\n    prevent_destroy = true\n  }\n}\n\nresource \"aws_security_group\" \"web\" {\n  name_prefix = \"web-sg-\"\n  vpc_id      = aws_vpc.main.id\n  lifecycle {\n    create_before_destroy = true\n  }\n}\n\nresource \"aws_ecs_service\" \"api\" {\n  # ...\n  desired_count = 2\n  lifecycle {\n    ignore_changes = [desired_count] # owned by the autoscaler\n  }\n}"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "prevent_destroy is a seatbelt on one road",
          "text": "Deleting the whole resource block, and its lifecycle setting with it, produces a plan that destroys the object, exactly as the lifecycle documentation warns. Pair prevent_destroy with the service's own protection (deletion_protection on a database, versioning and object lock on a bucket) and with IAM that stops the pipeline role deleting the thing."
        }
      ]
    },
    {
      "id": "count-foreach-moved",
      "title": "count, for_each, and moved blocks: addresses are identities",
      "blocks": [
        {
          "type": "p",
          "text": "Terraform matches configuration to state **by address, and only by address**. It does not compare attributes to guess that two objects are the same one renamed. This single fact explains `count` versus `for_each`, why renaming a resource plans a destroy and create, and what `moved` blocks are for."
        },
        {
          "type": "p",
          "text": "With `count`, instances are addressed by integer position: `aws_subnet.private[0]`, `[1]`, `[2]`. Remove the middle element from the list driving it, and the item that was at index 2 is now at index 1 with different arguments. Terraform sees index 1 changing and index 2 vanishing, and plans an update or replacement of a subnet you did not touch plus a destroy of the last one. With `for_each` over a map or a set of strings, instances are addressed by key, `aws_subnet.private[\"eu-west-1b\"]`. Removing a key removes exactly that one. Use `count` for an on-off switch (one instance when a boolean is true, none when false) and `for_each` for anything whose elements have identity."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Subnet-style numbers keyed by zone. Each key keeps its own netnum, so its CIDR does not move when a neighbour is removed. random_integer stands in for a real subnet so the lab runs without a cloud.",
          "source": "variable \"zones\" {\n  type    = map(number)\n  default = { a = 0, b = 1, c = 2 }\n}\n\nresource \"random_integer\" \"subnet\" {\n  for_each = var.zones\n  min      = each.value * 10\n  max      = each.value * 10 + 9\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real plan output. The addresses are keys, so deleting c from the map later affects only random_integer.subnet[\"c\"]. Trimmed to the address lines and the summary.",
          "source": "  # random_integer.subnet[\"a\"] will be created\n      + max    = 9\n      + min    = 0\n  # random_integer.subnet[\"b\"] will be created\n      + max    = 19\n      + min    = 10\n  # random_integer.subnet[\"c\"] will be created\n      + max    = 29\n      + min    = 20\nPlan: 3 to add, 0 to change, 0 to destroy."
        },
        {
          "type": "p",
          "text": "`for_each` has one hard rule: the **keys must be known at plan time**. Terraform has to know how many instances exist to build the graph, so you cannot feed it values that only exist after apply. The classic mistake is `for_each = toset(some_resource[*].id)`. The fix is to key the collection by something you control in configuration and put the computed value on the right-hand side."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "The mistake: the keys come from random_pet ids, which are unknown until apply.",
          "source": "resource \"random_pet\" \"web\" {\n  count  = 2\n  length = 2\n}\n\nresource \"random_id\" \"per_pet\" {\n  for_each    = toset(random_pet.web[*].id)\n  byte_length = 4\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform plan on that file. Terraform plans the first resource, then refuses the second, and its own message recommends keys defined statically in configuration.",
          "source": "Error: Invalid for_each argument\n\n  on main.tf line 9, in resource \"random_id\" \"per_pet\":\n   9:   for_each    = toset(random_pet.web[*].id)\n    ├────────────────\n    │ random_pet.web is tuple with 2 elements\n\nThe \"for_each\" set includes values derived from resource attributes that\ncannot be determined until apply, and so Terraform cannot determine the full\nset of keys that will identify the instances of this resource.\n\nWhen working with unknown values in for_each, it's better to use a map value\nwhere the keys are defined statically in your configuration and where only\nthe values contain apply-time results."
        },
        {
          "type": "p",
          "text": "Now renames. If you rename `aws_s3_bucket.logs` to `aws_s3_bucket.audit_logs` in code, state still holds the old address, so the plan is destroy one and create one. A `moved` block declares the rename. The refactoring documentation describes it: Terraform checks state for an object at the `from` address and records it at the `to` address, and the change shows in the next plan as a move, not a replacement. `moved` blocks need Terraform 1.1 or later for module addresses, per that page. The same mechanism converts `count` to `for_each`: map each old index to its new key, one block per instance."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Two moved blocks that migrate a count-based resource to for_each without destroying anything, plus a plain rename. Commit them with the code change.",
          "source": "moved {\n  from = random_pet.subnet[0]\n  to   = random_pet.subnet[\"a\"]\n}\n\nmoved {\n  from = random_pet.subnet[1]\n  to   = random_pet.subnet[\"b\"]\n}\n\nmoved {\n  from = random_pet.old_name\n  to   = random_pet.new_name\n}"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Keep old moved blocks in shared modules",
          "text": "The refactoring documentation says removing a moved block is a breaking change for anyone still on the old address, and that you should retain historical moved blocks to preserve the upgrade path, except possibly in private modules where you know everyone has applied. It also says to chain multiple renames as separate blocks, a to b and then b to c, so users on any earlier version still reach the final address."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what removing the middle zone costs with count",
          "text": "Three zones, `count = length(var.azs)` and `cidrsubnet(vpc, 8, count.index)`. Zone b is index 1 and gets 10.20.1.0/24; zone c is index 2 and gets 10.20.2.0/24. Remove b: the list is now [a, c], so c is index 1 and its computed CIDR becomes 10.20.1.0/24. Terraform plans to change c's availability zone and CIDR, which for a subnet means replacement, and to destroy index 2. Instances and route tables attached to c's subnet go with it. With the keyed map in the code above, removing \"b\" plans exactly one destroy and leaves a and c, with CIDRs 10.20.0.0/24 and 10.20.2.0/24, untouched. The numbers follow from cidrsubnet(10.20.0.0/16, 8, n) = 10.20.n.0/24, which the testing section checks with a real test."
        }
      ]
    },
    {
      "id": "state-surgery",
      "title": "State surgery and recovery: import, removed, state mv, locks",
      "blocks": [
        {
          "type": "p",
          "text": "Sometimes the mapping in state must change without touching the real infrastructure: adopting a hand-made resource, splitting a configuration, handing a resource to another team. The rule is the same each time. Back up first (`terraform state pull > backup.tfstate`, with bucket versioning on). Prefer declarative blocks that go through plan review over imperative `state` commands. Require an empty plan after every step."
        },
        {
          "type": "p",
          "text": "An **import block** adopts an existing object. You write the resource block, add `import { to = ..., id = ... }`, and the next plan shows `will be imported`. The `id` format is defined per resource type in the provider docs. For an S3 bucket it is the bucket name, not the ARN; some types use ARNs, some names, some composite IDs, and the wrong shape is the most common import failure. A plan that imports and shows no other changes means your configuration matches reality."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "An import block adopting a random_integer, whose import id is documented as result,min,max. A real cloud resource would use its own documented id format.",
          "source": "import {\n  to = random_integer.port\n  id = \"8080,8000,8999\"\n}\n\nresource \"random_integer\" \"port\" {\n  min = 8000\n  max = 8999\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform plan on that file. Nothing is created: the object is adopted into state with its attributes, and the resource block matches so there are no other changes. The plan also exits 2 under -detailed-exitcode, because an import is a change to state.",
          "source": "random_integer.port: Preparing import... [id=8080,8000,8999]\nrandom_integer.port: Refreshing state... [id=8080]\nTerraform will perform the following actions:\n\n  # random_integer.port will be imported\n    resource \"random_integer\" \"port\" {\n        id     = \"8080\"\n        max    = 8999\n        min    = 8000\n        result = 8080\n    }\n\nPlan: 1 to import, 0 to change, 0 to destroy."
        },
        {
          "type": "p",
          "text": "Not every resource type supports import. The same block pointed at `random_pet` fails at plan time with `Resource Import Not Implemented`. That is a provider limitation, not a Terraform bug, and it is why you check the provider's Import section before promising a migration."
        },
        {
          "type": "p",
          "text": "To stop managing an object without destroying it, the documented tool is the **removed block** with `lifecycle { destroy = false }`. The Terraform docs describe it as removing the resource from state without destroying the real object, and suggest it for handing management to another tool or team. Without the block, deleting a resource from configuration plans a destroy. The imperative equivalents are `terraform state rm ADDRESS` and `terraform state mv OLD NEW`; `state rm` leaves the real object running, and if the resource block stays in configuration the next plan wants to create a second copy."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Hand a bucket to another configuration: delete the resource block, add this, and apply. Terraform forgets it and leaves the bucket alone. The documentation page does not state a minimum Terraform version, so check yours.",
          "source": "removed {\n  from = aws_s3_bucket.events\n\n  lifecycle {\n    destroy = false\n  }\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The imperative version of splitting one configuration into two. The order matters: adopt in the new state first and check for an empty plan, then forget in the old state. Never the other way round.",
          "source": "terraform state pull > backup.tfstate\n\n# in the new configuration: add the resource block and an import block, then\nterraform plan          # must show only the import\n\n# in the old configuration: add a removed block (or run state rm), then\nterraform plan          # must show no destroy"
        },
        {
          "type": "p",
          "text": "**Locks and broken state.** When a run is killed, the lock may stay behind, and every later plan fails with `Error acquiring the state lock`, naming the lock ID, who took it, when, and for which operation. Read that first and confirm the holder is gone. Only then use `terraform force-unlock LOCK_ID`, which does not check whether the holder is alive; unlocking under a live apply is how state gets corrupted. Then run `plan` and read it, because a cancelled apply can leave objects created in the cloud but missing from state. If a local `errored.tfstate` exists, push it back; otherwise import the stragglers one at a time and re-plan. Fix the cause too: no hard-cancelling apply jobs, and an alert on stale locks."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: twelve resources, seven already exist",
          "text": "An apply creating 12 resources is cancelled. After force-unlock the plan wants to create all 12, but the console shows 7 exist. Triage with three commands. `ls errored.tfstate` on the runner or the laptop: present means `terraform state push errored.tfstate` can recover the writes. If absent, `terraform state list` shows what state believes (say 5 entries). Then for each of the 7 missing entries add an import block with the id format from the provider docs, run `terraform plan`, and read it: it should say 7 to import and 5 to add. Arithmetic check: 7 imported plus 5 created equals the 12 declared. Apply that plan. Blind re-apply instead would try to create the 7 again, which collides on unique names or, for resources without unique names, silently duplicates them."
        }
      ]
    },
    {
      "id": "modules-environments",
      "title": "Modules, environments and blast radius",
      "blocks": [
        {
          "type": "p",
          "text": "A **module** is a directory of Terraform files you call from another configuration with a `module` block. Inputs are variables, outputs are the module's public interface, and everything else is private. The design question is where the boundaries go. My rule: split by lifecycle and ownership. A network changes rarely and belongs to one team. A database has data-safety rules. A service changes on every release. Putting all three in one module with sixty variables means every variable is a leaked implementation detail and every change has the blast radius of all three. Small modules with a handful of inputs, composed in the root configuration by passing one module's outputs to another's inputs, keep the dependency graph visible in one file."
        },
        {
          "type": "p",
          "text": "Interfaces should reject bad input early. A `validation` block on a variable runs during plan, before any resource is considered, and points the caller at the exact rule that failed."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "The service module from the earlier graph example, with a validated input. The caller sets replicas = 30.",
          "source": "variable \"replicas\" {\n  type    = number\n  default = 2\n  validation {\n    condition     = var.replicas >= 1 && var.replicas <= 10\n    error_message = \"replicas must be between 1 and 10.\"\n  }\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform plan with the caller passing replicas = 30. The error names the caller's line, the offending value, the message and the rule's location inside the module.",
          "source": "Error: Invalid value for variable\n\n  on main.tf line 9, in module \"service\":\n   9:   replicas = 30\n    ├────────────────\n    │ var.replicas is 30\n\nreplicas must be between 1 and 10.\n\nThis was checked by the validation rule at modules/service/main.tf:8,3-13."
        },
        {
          "type": "p",
          "text": "**Versioning modules.** A module call from git or a registry is a dependency like a provider and needs a pin. A `ref=main` suffix means whatever is on the branch the next time someone runs init, so a change reaches production with no version bump and no reviewed plan. Pin to an immutable tag or commit (`ref=v1.4.0`) or, for registry modules, a constraint such as `~> 1.4`. Breaking is wider for Terraform modules than for most libraries: renaming a variable or an output, but also any change that makes a consumer's plan show a destroy or replace. Ship a major version for those, and ship `moved` blocks inside the module so the upgrade is a no-op plan. Let a bot open the upgrade pull requests so each bump arrives with its plan."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Unpinned versus pinned git module sources. Only the second makes an upgrade an explicit, reviewable change.",
          "source": "# floats with the branch\nmodule \"vpc\" {\n  source = \"git::https://github.com/acme/terraform-modules.git//vpc?ref=main\"\n}\n\n# immutable\nmodule \"vpc\" {\n  source = \"git::https://github.com/acme/terraform-modules.git//vpc?ref=v1.4.0\"\n}"
        },
        {
          "type": "p",
          "text": "**Environments.** There are three layouts. Workspaces: one configuration, many states, target chosen by a command you can forget. A directory per environment: each with its own backend key, calling the same pinned modules, so the target is in the path and the pull request diff. Separate state, cloud account and pipeline role per environment: a mistake or compromise in dev cannot touch prod. I'd use a thin root directory per environment over shared modules, with a separate account and state each."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A directory-per-environment layout. Each root directory has its own backend key and pins the same modules at its own version, so a pull request path says which environment is changing and prod can lag dev.",
          "source": "infra/\n  modules/\n    network/        # versioned, tagged releases\n    service/\n  envs/\n    dev/\n      main.tf       # module \"network\" { source = \".../network?ref=v1.5.0\" }\n      backend.tfbackend\n    staging/\n      main.tf       # ref=v1.5.0\n      backend.tfbackend\n    prod/\n      main.tf       # ref=v1.4.0, upgraded by its own pull request\n      backend.tfbackend"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A plan-based contract check for a module release: plan a fixture configuration with the old and the new tag and diff the plans. Any destroy or replace in the diff means the release is breaking. Fixture directories are yours to supply (not run).",
          "source": "for tag in v1.4.0 v1.5.0; do\n  git -C modules checkout --quiet \"$tag\"\n  terraform -chdir=fixtures/basic init -input=false -upgrade=false > /dev/null\n  terraform -chdir=fixtures/basic plan -input=false -no-color > \"plan-$tag.txt\"\ndone\ndiff plan-v1.4.0.txt plan-v1.5.0.txt && echo \"no plan difference: not breaking\""
        },
        {
          "type": "p",
          "text": "Inside one environment, split state by lifecycle too: network, data, application. There is no hard resource limit per state; the reason is that a bad apply or a held lock on the app stack should not risk or block the network and database, and teams own their stacks. Stacks then need to share values. `terraform_remote_state` reads another stack's root outputs, but the reader needs access to the whole state object, secrets included. Data sources that look things up by identity need only describe permissions, and a parameter store entry gives an explicit contract. Use remote state only inside one trust boundary."
        },
        {
          "type": "table",
          "caption": "Ways to share a value between two stacks.",
          "head": [
            "Method",
            "Reader needs",
            "Couples to",
            "Good for"
          ],
          "rows": [
            [
              "terraform_remote_state",
              "read access to the whole state object",
              "producer's backend and output names",
              "one team, one trust boundary"
            ],
            [
              "data source by tag or name",
              "describe permission on that resource type",
              "tag or naming convention",
              "cross-team, loose coupling"
            ],
            [
              "parameter store entry",
              "read on one parameter",
              "parameter name and format",
              "explicit versioned contract"
            ]
          ]
        }
      ]
    },
    {
      "id": "pipeline-credentials",
      "title": "The delivery pipeline and its credentials",
      "blocks": [
        {
          "type": "p",
          "text": "The pipeline is where Terraform becomes either safe or the biggest risk in the company, because whoever can change the pipeline files effectively holds the apply role. The shape I'd build has two stages joined by one artifact: the saved plan."
        },
        {
          "type": "list",
          "items": [
            "**On every pull request:** `terraform fmt -check`, `init`, `validate`, a static scanner, then `plan -out=tfplan` using a read-only role. Post the rendered plan as a comment, so reviewers read the actual diff and not only the code diff.",
            "**On merge to main:** an apply job in a protected environment with required reviewers for production. It applies the saved plan from the pull request, or re-plans and compares. It never runs a fresh `apply -auto-approve`, because then what runs is not what was reviewed.",
            "**Serialise applies** per stack with a concurrency group, and keep state locking as the backstop.",
            "**Protect the pipeline files** with CODEOWNERS and branch protection."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The plan job of a GitHub Actions pipeline (not run). id-token: write is what allows OIDC; contents: read and pull-requests: write are the minimum for checkout and the comment.",
          "source": "on:\n  pull_request:\n    paths: [\"infra/**\"]\n\npermissions:\n  id-token: write\n  contents: read\n  pull-requests: write\n\njobs:\n  plan:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: hashicorp/setup-terraform@v3\n      - run: terraform fmt -check -recursive\n      - run: terraform init -input=false\n      - run: terraform validate\n      - run: terraform plan -input=false -out=tfplan"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The apply job. It downloads the plan artifact produced on the pull request and applies exactly that file. Terraform refuses to apply a saved plan if state has changed since it was made.",
          "source": "jobs:\n  apply:\n    runs-on: ubuntu-latest\n    environment: production\n    permissions:\n      id-token: write\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/download-artifact@v4\n        with:\n          name: tfplan\n      - run: terraform init -input=false\n      - run: terraform apply -input=false tfplan"
        },
        {
          "type": "p",
          "text": "**Credentials.** No long-lived access keys in CI secrets. Use OIDC federation: the CI provider issues a short-lived signed token, and the cloud exchanges it for temporary credentials by assuming a role whose trust policy checks the token's claims, above all `sub`, pinned to the exact repository and environment or branch. Use two roles per environment. The plan role is read-only plus access to state and the lock, and can be assumed from pull request runs. The apply role can write and is assumable only from main through the protected environment. Scope it to the services that stack manages and add a permission boundary so Terraform cannot mint a role more powerful than itself."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "The shape of an AWS trust policy for the apply role (illustrative, not run). The StringEquals condition on the sub claim is the control. The exact claim format is defined by the CI provider's OIDC documentation; check it before copying.",
          "source": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [{\n    \"Effect\": \"Allow\",\n    \"Principal\": { \"Federated\": \"arn:aws:iam::111122223333:oidc-provider/token.actions.githubusercontent.com\" },\n    \"Action\": \"sts:AssumeRoleWithWebIdentity\",\n    \"Condition\": {\n      \"StringEquals\": {\n        \"token.actions.githubusercontent.com:aud\": \"sts.amazonaws.com\",\n        \"token.actions.githubusercontent.com:sub\": \"repo:acme/infra:environment:production\"\n      }\n    }\n  }]\n}"
        },
        {
          "type": "p",
          "text": "Treat the configuration as untrusted code when it comes from a pull request. `plan` evaluates data sources and can run external programs, so a fork's plan job must not see secrets or cloud credentials beyond a read-only role, and ideally fork pull requests run without any. `terraform validate` checks syntax and types, not intent; it would not stop a data source from running a script."
        },
        {
          "type": "p",
          "text": "One more everyday control: `-target`. The plan documentation says to use it only in exceptional circumstances and that routine use is not recommended, because it can leave configuration drift undetected. Terraform prints a warning when you use it."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed) of terraform plan -target=terraform_data.app on the earlier graph example. The plan covers the target and its dependency only; everything else is not evaluated, which is the risk the warning is about.",
          "source": "  # terraform_data.app will be created\n  # terraform_data.iam_attachment will be created\nPlan: 2 to add, 0 to change, 0 to destroy.\nWarning: Resource targeting is in effect\nYou are creating a plan with the -target option, which means that the result\nThe -target option is not for routine use, and is provided only for"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What this mirrors",
          "text": "The plan documentation describes saving a plan with -out and applying that file, which is the mechanism the gated apply relies on. The trust policy above is a sketch: confirm the claim names and values against your CI provider's OIDC documentation before using it."
        }
      ]
    },
    {
      "id": "drift-policy",
      "title": "Drift detection and policy as code",
      "blocks": [
        {
          "type": "p",
          "text": "**Drift** is the cloud no longer matching your code, usually because someone fixed something in the console during an incident. Terraform finds it for free during `plan`, because plan refreshes real attributes before diffing. Two flags make that a scheduled job. The plan documentation defines `-detailed-exitcode`: exit 0 means the run succeeded with no changes, 1 means it failed, and 2 means it succeeded and found changes. And `-refresh-only` (available from Terraform 0.15.4, per the same page) updates state and outputs to match reality without proposing changes to remote objects, which gives a clean view of drift alone."
        },
        {
          "type": "p",
          "text": "A nightly job per stack runs `plan -detailed-exitcode` with a read-only role. On 2, open or update an issue containing the plan. On 1, page the platform team, since a broken drift job reports nothing. Then decide per finding: codify a legitimate emergency fix in a pull request, or apply to revert a mistake. Longer term, restrict console writes to a break-glass role, and use `ignore_changes` for fields the cloud mutates itself, so people do not learn to ignore the alerts."
        },
        {
          "type": "p",
          "text": "The script is where most drift jobs are quietly broken. Under `set -e`, a command that exits non-zero ends the script on that line. `plan -detailed-exitcode` exits 2 on drift, which is the signal you want to act on, so the script dies before it can act."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The broken version: the line after plan is never reached when plan exits 2, because set -e stops the script on the plan line.",
          "source": "#!/usr/bin/env bash\nset -euo pipefail\nterraform plan -detailed-exitcode -input=false -no-color > /dev/null\nrc=$?\necho \"reached the check, rc=$rc\""
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The fixed version: capture the status in a variable with ||, so the command never trips errexit, then branch on it.",
          "source": "#!/usr/bin/env bash\nset -euo pipefail\nrc=0\nterraform plan -detailed-exitcode -input=false -no-color > /dev/null || rc=$?\ncase \"$rc\" in\n  0) echo \"clean\" ;;\n  2) echo \"drift: would open an issue\" ;;\n  *) echo \"plan failed ($rc)\"; exit \"$rc\" ;;\nesac"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, run against a directory with three pending creates (so plan exits 2). The broken script exits 2 and never prints its line; the fixed one reaches the branch. Output of both scripts and their exit statuses, in order.",
          "source": "bad.sh exit=2\ndrift: would open an issue\ngood.sh exit=0"
        },
        {
          "type": "p",
          "text": "**Policy as code** stops bad changes before apply, in two layers. Static scanners such as Checkov, Trivy and tflint read the HCL or the plan and flag known bad patterns: public buckets, unencrypted volumes, security groups open to the world. They ship with large rule sets and belong on every pull request. For your organisation's own rules, evaluate the plan with a policy engine: `terraform show -json tfplan` emits the planned changes, and OPA with Conftest, or Sentinel on HCP Terraform, can enforce required tags, allowed regions or instance sizes. Plan-level checks see resolved values, which source-level checks cannot. Run them as a blocking pull request check with a documented exception path and a message that says how to fix it, start with a few high-severity rules, and count suppressions."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Turn the plan from the first section into JSON and list the planned changes with a few lines of Python. This is the same data a policy engine reads.",
          "source": "terraform show -json tfplan > tfplan.json\npython3 - <<'EOF'\nimport json\nd = json.load(open('tfplan.json'))\nprint(d['terraform_version'], d['format_version'])\nfor c in d['resource_changes']:\n    print(c['address'], c['change']['actions'])\nEOF"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. format_version is the plan JSON schema version, which policy tools depend on.",
          "source": "1.14.3 1.2\nlocal_file.greeting ['create']\nrandom_pet.name ['create']"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A minimal policy: deny any planned local_file with permission 0777. This is what a Rego rule does, written in Python so it runs with nothing installed.",
          "source": "import json, sys\n\nplan = json.load(open(sys.argv[1]))\ndenied = []\nfor change in plan[\"resource_changes\"]:\n    after = change[\"change\"][\"after\"] or {}\n    if change[\"type\"] == \"local_file\" and after.get(\"file_permission\") == \"0777\":\n        denied.append(f'{change[\"address\"]}: file_permission is 0777')\n\nfor message in denied:\n    print(\"DENY\", message)\nsys.exit(1 if denied else 0)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output against the plan above. The provider default from the first section is caught before anything is written.",
          "source": "DENY local_file.greeting: file_permission is 0777"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The same rule in Rego for Conftest (not run). Conftest evaluates the rules in the main package against the JSON file; any deny message fails the check.",
          "source": "package main\n\ndeny contains msg if {\n\tsome rc in input.resource_changes\n\trc.type == \"local_file\"\n\trc.change.after.file_permission == \"0777\"\n\tmsg := sprintf(\"%s: file_permission 0777 is world-writable\", [rc.address])\n}\n\n# run with: conftest test tfplan.json --policy policy/"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What exists and what this guide verified",
          "text": "The plan documentation defines the exit codes and refresh-only mode used above, and the pattern of scheduled plans plus issue creation is how Terraform drift is commonly detected without extra tooling. The Rego rule is not run; the Python rule applies the same logic to real plan JSON, and you can run the Rego version with Conftest in Lab 3."
        }
      ]
    },
    {
      "id": "testing-alternatives",
      "title": "Testing modules, and when to pick something other than Terraform",
      "blocks": [
        {
          "type": "p",
          "text": "Testing a module is a pyramid. At the bottom are free checks on every commit: `terraform fmt -check`, `validate`, a linter, a scanner. Validate checks syntax, references and types, and never calls a cloud API, so it cannot see permission errors, quotas or name collisions; those only appear at plan or apply. Next come plan-level tests with the built-in `terraform test` command: files ending `.tftest.hcl` containing `run` blocks. The docs say each run defaults to `command = apply`, and that `command = plan` does not create infrastructure, so plan-only runs are free and credential-free when the module's providers allow it. Terraform 1.7 added mock data for providers during tests, per the same page, which extends that to providers you cannot reach. At the top are real applies in a sandbox account, with the built-in framework or Terratest in Go, run on a schedule or before release because they are slow, cost money and can leak resources."
        },
        {
          "type": "p",
          "text": "Most module bugs are logic bugs: a wrong default, a conditional inverted, a CIDR computed off by one, a validation that does not fire. Those are caught in the middle layer. A good assertion encodes a contract. The example below guards the exact failure from the count section: dropping one zone must not move another zone's subnet."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "A module with a validated CIDR and keyed subnets. cidrsubnet(prefix, 8, n) appends 8 bits and numbers the subnet n. can() turns an evaluation error into false, which makes it a compact validity check.",
          "source": "variable \"vpc_cidr\" {\n  type = string\n  validation {\n    condition     = can(cidrnetmask(var.vpc_cidr))\n    error_message = \"vpc_cidr must be a valid CIDR block.\"\n  }\n}\n\nvariable \"azs\" {\n  type = map(number)\n}\n\nlocals {\n  subnets = { for az, n in var.azs : az => cidrsubnet(var.vpc_cidr, 8, n) }\n}\n\noutput \"subnet_cidrs\" {\n  value = local.subnets\n}"
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "tests/module.tftest.hcl. Three plan-only runs: stable subnet addresses, stability when a zone is removed, and rejection of a malformed CIDR through expect_failures.",
          "source": "variables {\n  vpc_cidr = \"10.20.0.0/16\"\n  azs      = { \"eu-west-1a\" = 0, \"eu-west-1b\" = 1 }\n}\n\nrun \"computes_stable_subnets\" {\n  command = plan\n\n  assert {\n    condition     = output.subnet_cidrs[\"eu-west-1b\"] == \"10.20.1.0/24\"\n    error_message = \"eu-west-1b must keep netnum 1\"\n  }\n}\n\nrun \"dropping_an_az_keeps_the_others\" {\n  command = plan\n\n  variables {\n    azs = { \"eu-west-1b\" = 1 }\n  }\n\n  assert {\n    condition     = output.subnet_cidrs[\"eu-west-1b\"] == \"10.20.1.0/24\"\n    error_message = \"removing eu-west-1a moved eu-west-1b\"\n  }\n}\n\nrun \"rejects_invalid_cidr\" {\n  command = plan\n\n  variables {\n    vpc_cidr = \"10.0.0.0/33\"\n  }\n\n  expect_failures = [var.vpc_cidr]\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of terraform test. The module also contains a random_pet resource, so the run needed the random provider from init, and nothing was created.",
          "source": "tests/module.tftest.hcl... in progress\n  run \"computes_stable_subnets\"... pass\n  run \"dropping_an_az_keeps_the_others\"... pass\n  run \"rejects_invalid_cidr\"... pass\ntests/module.tftest.hcl... tearing down\ntests/module.tftest.hcl... pass\n\nSuccess! 3 passed, 0 failed."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Evaluate the same functions interactively. terraform console is the fastest way to learn what a function returns.",
          "source": "echo 'cidrsubnet(\"10.20.0.0/16\", 8, 2)'  | terraform console\necho 'can(cidrnetmask(\"10.0.0.0/33\"))'     | terraform console\necho 'can(cidrnetmask(\"10.0.0.0/16\"))'     | terraform console"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, one line per command, confirming the arithmetic used in the count section: n = 2 gives 10.20.2.0/24.",
          "source": "\"10.20.2.0/24\"\nfalse\ntrue"
        },
        {
          "type": "p",
          "text": "**Terratest versus the native framework.** Terratest is a Go library that runs a real apply in a temporary directory, lets you write ordinary Go to check the outcome (an HTTP call through a load balancer, an SDK query), and destroys it. Reach for it for behaviour HCL assertions cannot express, or when the team already has Go tooling. The native framework needs no extra language, keeps tests next to the module and supports plan-only runs and mocks, so it is my default, with a handful of end-to-end tests per module in a sandbox account that has tagging and a cleanup job for leaks."
        },
        {
          "type": "p",
          "text": "**Alternatives, briefly.** OpenTofu is a Linux Foundation fork created after HashiCorp moved Terraform to the Business Source License. It reads the same HCL and uses the same provider model, and adds features such as encryption of state and plan files at rest, with passphrase-derived keys and the major cloud key services as key providers; its docs say this protects against a stolen file, not against data loss or the person running the tool. Pulumi uses general-purpose languages, helpful when infrastructure needs real abstractions and unit tests. AWS CDK also uses real languages but synthesises CloudFormation, so it is AWS-only. Crossplane continuously reconciles cloud resources as Kubernetes custom resources, which suits a platform team exposing self-service APIs. My default is to stay on Terraform or OpenTofu unless a concrete pain justifies the migration cost. A move is a staged change: read compatibility notes, pin the binary, back up state, start with a low-risk stack and require an empty plan, then go by blast radius."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the capstone module, as a checklist",
          "text": "A reusable VPC plus EKS offering for ten teams. Two modules, not one, because the network changes rarely and the cluster upgrades often. VPC inputs: a validated CIDR, a map of zone to netnum, a boolean for one NAT gateway versus one per zone; outputs: VPC id, subnet ids by tier, route table ids. EKS inputs: VPC and subnet ids, the Kubernetes version, a map of node groups; outputs: cluster name, endpoint, OIDC provider ARN, node role. Subnets keyed by zone, moved blocks shipped for any rename, plan tests for validation, one sandbox apply per release, a semver tag cut by the pipeline. Consumers pin the tag, plan under a read-only role, apply the saved plan under a gated role, and a nightly job runs plan -detailed-exitcode per stack. The success metric is how many teams must fork or override, which measures whether the interface is right."
        }
      ]
    },
    {
      "id": "lab-1-first-config",
      "title": "Lab 1: Your first configuration, the lock file and the plan JSON",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "25 minutes. Terraform 1.9 or newer on your PATH and internet access to download two providers from the public registry. No cloud account. Everything happens in a throwaway directory."
        },
        {
          "type": "p",
          "text": "Goal: write the two-provider configuration from the first section, see init create a lock file, read a plan as JSON, and then apply it and inspect the state it produces. The plan, validate and lock steps below were run and their output is real. The apply and state inspection steps are marked not run; for those, the expected result is described."
        },
        {
          "type": "list",
          "items": [
            "Create a throwaway directory and save the first-section `main.tf` in it.",
            "Run `terraform init`. Open `.terraform.lock.hcl` and find the `version`, `constraints` and `hashes` lines for each provider.",
            "Run `terraform validate`, then `terraform plan -out=tfplan`. Find the line `file_permission = \"0777\"`.",
            "Run `terraform show -json tfplan` and list each resource address with its planned actions.",
            "Run `terraform providers lock -platform=linux_amd64 -platform=darwin_arm64` and compare the number of `h1:` lines before and after.",
            "Apply the saved plan (not run): `terraform apply tfplan`. Then run `terraform state list`, `terraform state show random_pet.name` and `cat out/greeting.txt`.",
            "Run `terraform plan` again. A clean configuration prints `No changes`."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 1 to 5 as one script. Copy main.tf from the first section into the directory first.",
          "source": "mkdir -p tf-lab1 && cd tf-lab1\n# save main.tf here, then:\nterraform init -input=false\nterraform validate\nterraform plan -input=false -out=tfplan\nterraform show -json tfplan | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d[\"terraform_version\"], d[\"format_version\"]); [print(c[\"address\"], c[\"change\"][\"actions\"]) for c in d[\"resource_changes\"]]'\nterraform providers lock -platform=linux_amd64 -platform=darwin_arm64"
        },
        {
          "type": "p",
          "text": "Expected observation, step 4: two lines, `local_file.greeting ['create']` and `random_pet.name ['create']`, after a first line with your Terraform version and the plan format version (`1.14.3 1.2` in the run above). That JSON is what scanners and policy engines read."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 6 and 7 (not run). Apply writes the state file and the output file.",
          "source": "terraform apply tfplan\nterraform state list\nterraform state show random_pet.name\ncat out/greeting.txt\nterraform plan"
        },
        {
          "type": "p",
          "text": "You should see something like: `state list` printing `local_file.greeting` and `random_pet.name`; `state show` printing the pet's `id` such as `wise-heron`, `length` and `separator`; `greeting.txt` containing `hello` and the same name; and the final plan ending in `No changes. Your infrastructure matches the configuration.` Open `terraform.tfstate` and find your pet's name in plain text: that is the state-contains-everything point from earlier, made concrete."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Edit `main.tf` and change the random provider constraint from `~> 3.6` to `~> 3.5.0`, then run `terraform init` again. Symptom: `Failed to query available provider packages` and a message saying the locked version does not match the constraint, ending in a hint to use `init -upgrade`. Cause: the lock file pins 3.9.1 (or whatever you got), and plain init honours the lock before the constraint. Fix by deciding on purpose: either restore the constraint, or run `terraform init -upgrade` and review the new lock file in a commit. Notice that Terraform never moved the version silently; that is the lock file doing its job."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "What the plan JSON looks like under the hood: the top-level keys a policy engine reads. resource_changes is the list used by the policy checks later. Real top-level keys of the plan produced above (Terraform 1.14.3); values elided.",
          "source": "format_version, terraform_version, planned_values, resource_changes,\noutput_changes, configuration, relevant_attributes, timestamp,\napplyable, complete, errored"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. destroy would only remove the local file and state entries of this lab; since it is not run here, simply delete the directory when you are done.",
          "source": "cd .. && rm -r tf-lab1"
        }
      ]
    },
    {
      "id": "lab-2-count-to-for-each",
      "title": "Lab 2: count versus for_each, and a migration with moved blocks",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "30 minutes. Terraform 1.9 or newer, internet access for the random provider. No cloud account. Plan outputs for the for_each configuration are real; the state-changing steps are not run."
        },
        {
          "type": "p",
          "text": "Goal: see the index-shifting problem with your own eyes, then migrate to for_each with `moved` blocks and watch the plan show moves, not destroys. You will use `random_pet` with a zone prefix as a stand-in for subnets."
        },
        {
          "type": "list",
          "items": [
            "Create a directory with the `count` version below. Run `terraform init` and `terraform apply` (not run). Note the three pet names.",
            "Remove `\"b\"` from the `zones` list in the file. Run `terraform plan` (not run). Read which addresses change and which are destroyed.",
            "Restore the list. Replace the resource with the `for_each` version, with no moved blocks, and run `terraform plan`. Read the summary line.",
            "Add the three `moved` blocks. Run `terraform plan` again. The summary should now show moves and no destroys.",
            "Apply (not run). Then remove `\"b\"` from the map and plan: exactly one destroy, and `a` and `c` untouched."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Step 1: the count version. Each pet is addressed by position, so its identity is its place in the list.",
          "source": "terraform {\n  required_providers {\n    random = { source = \"hashicorp/random\", version = \"~> 3.6\" }\n  }\n}\n\nvariable \"zones\" {\n  type    = list(string)\n  default = [\"a\", \"b\", \"c\"]\n}\n\nresource \"random_pet\" \"subnet\" {\n  count  = length(var.zones)\n  length = 1\n  prefix = var.zones[count.index]\n}"
        },
        {
          "type": "p",
          "text": "Expected observation, step 2 (not run, described from how count addressing works): with `b` removed, index 1 now has prefix `c`, which differs from the stored prefix `b`, so the plan replaces `random_pet.subnet[1]` and destroys `random_pet.subnet[2]`. Two of the three pets change although you only removed one zone."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Steps 3 and 4: the for_each version, with the migration blocks. Delete the count resource from the file when you add this.",
          "source": "variable \"zones\" {\n  type    = map(string)\n  default = { a = \"a\", b = \"b\", c = \"c\" }\n}\n\nresource \"random_pet\" \"subnet\" {\n  for_each = var.zones\n  length   = 1\n  prefix   = each.value\n}\n\nmoved {\n  from = random_pet.subnet[0]\n  to   = random_pet.subnet[\"a\"]\n}\nmoved {\n  from = random_pet.subnet[1]\n  to   = random_pet.subnet[\"b\"]\n}\nmoved {\n  from = random_pet.subnet[2]\n  to   = random_pet.subnet[\"c\"]\n}"
        },
        {
          "type": "p",
          "text": "Expected observation: without the moved blocks, step 3 prints a plan with three to add and three to destroy, because Terraform matches by address and the old addresses are gone. With the moved blocks, step 4 reports each instance as `has moved to` its new key and shows `Plan: 0 to add, 0 to change, 0 to destroy.` (You should see something like that; not run.) For reference, a real plan of a fresh for_each over a three-key map, run in a different configuration, lists addresses such as `random_integer.subnet[\"a\"]`."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Leave out the `moved` block for index 1 and plan. Symptom: the plan shows one instance created (`[\"b\"]`) and one destroyed (`[1]`), while the other two are moved. Cause: only addresses with a declared move are carried across. Fix: add the missing block. In a shared module this is the case that bites consumers, because a forgotten moved block means every consumer's upgrade plan destroys that object."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "You should see something like this after step 4 (not run): each old index is reported as moved to its key, and the summary shows no creates or destroys.",
          "source": "  # random_pet.subnet[0] has moved to random_pet.subnet[\"a\"]\n  # random_pet.subnet[1] has moved to random_pet.subnet[\"b\"]\n  # random_pet.subnet[2] has moved to random_pet.subnet[\"c\"]\n\nPlan: 0 to add, 0 to change, 0 to destroy."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "You should see something like this in step 2 (not run). Two instances change although one zone was removed: the instance that held b becomes c, and the last index is destroyed.",
          "source": "  # random_pet.subnet[1] must be replaced\n  -/+ prefix = \"b\" -> \"c\" # forces replacement\n  # random_pet.subnet[2] will be destroyed\n\nPlan: 1 to add, 0 to change, 2 to destroy."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup (not run): the apply in this lab created only state entries, so removing the directory removes everything.",
          "source": "cd .. && rm -r tf-lab2"
        }
      ]
    },
    {
      "id": "lab-3-tests-policy-drift",
      "title": "Lab 3: Tests, a plan policy and a drift job that works",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "35 minutes. Terraform 1.9 or newer, Python 3, internet access for the random provider. Every command below was run, and the outputs shown are real. Conftest is optional and not run."
        },
        {
          "type": "p",
          "text": "Goal: prove a module's contract with plan-only tests, break a test deliberately to see a failure, turn a plan into a policy decision, and show that a naive drift script hides drift while the fixed one reports it."
        },
        {
          "type": "list",
          "items": [
            "Create a directory containing the module from the testing section (`main.tf`, with the `random_pet` resource and the `subnet_cidrs` output) and `tests/module.tftest.hcl`. Run `terraform init`.",
            "Run `terraform test`. All three runs should pass.",
            "Copy the test file to `tests/broken.tftest.hcl`, change `\"10.20.1.0/24\"` to `\"10.20.9.0/24\"` in the copy, and run `terraform test -filter=tests/broken.tftest.hcl`.",
            "Delete the broken file. Run `terraform plan -out=tfplan` and then `terraform show -json tfplan > tfplan.json`.",
            "Save the Python policy from the policy section as `policy.py` and run `python3 policy.py tfplan.json` against the Lab 1 plan. Check the exit status in your shell.",
            "Save `bad.sh` and `good.sh` from the drift section next to a configuration that has pending changes, and run both, printing each exit code."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 2 and 3.",
          "source": "terraform test\nsed 's#\"10.20.1.0/24\"#\"10.20.9.0/24\"#' tests/module.tftest.hcl > tests/broken.tftest.hcl\nterraform test -filter=tests/broken.tftest.hcl\nrm tests/broken.tftest.hcl"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of the broken run, trimmed to the first failing run. Read the Diff block: actual first, expected second. The error_message from the assertion is printed under the failure.",
          "source": "tests/broken.tftest.hcl... in progress\n  run \"computes_stable_subnets\"... fail\n\nError: Test assertion failed\n\n  on tests/broken.tftest.hcl line 10, in run \"computes_stable_subnets\":\n  10:     condition     = output.subnet_cidrs[\"eu-west-1b\"] == \"10.20.9.0/24\"\n    ├────────────────\n    │ Diff:\n    │ --- actual\n    │ +++ expected\n    │ - \"10.20.1.0/24\"\n    │ + \"10.20.9.0/24\"\n\neu-west-1b must keep netnum 1"
        },
        {
          "type": "p",
          "text": "**Break it on purpose, and read the result.** The failure above is the one you want to see in a pull request: it names the test, the file, the line, the actual value and the expected value, and repeats your own message. Now break the module instead of the test: change `cidrsubnet(var.vpc_cidr, 8, n)` to `cidrsubnet(var.vpc_cidr, 8, n + 1)` and rerun the original test file. Symptom: the first two runs fail with actual `10.20.2.0/24` against expected `10.20.1.0/24`. Cause: every subnet shifted by one, which is exactly the class of bug the test encodes. Fix: revert the module edit. This is why contract tests are worth writing before the refactor, not after."
        },
        {
          "type": "p",
          "text": "Expected observation, steps 4 and 5: the policy script prints `DENY local_file.greeting: file_permission is 0777` and the exit status is `1`. Fix the configuration by adding `file_permission = \"0644\"` to the `local_file`, replan, regenerate the JSON, and rerun: no output and exit code `0`. (The DENY line is real output from the earlier run; the passing rerun is described, not pasted.)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 6, from a directory whose configuration has pending creates, so plan exits 2.",
          "source": "bash bad.sh;  echo \"bad.sh exit=$?\"\nbash good.sh; echo \"good.sh exit=$?\""
        },
        {
          "type": "p",
          "text": "Expected observation: `bad.sh exit=2` with no line from the script, because errexit ended it at the plan line; then `drift: would open an issue` and `good.sh exit=0` for the fixed script. In a real pipeline, the first behaviour is a job that goes red with no explanation or, worse, one whose failure everybody has learnt to ignore."
        },
        {
          "type": "p",
          "text": "Optional (not run): save the Rego rule from the policy section as `policy/files.rego` and run `docker run --rm -v \"$PWD\":/project -w /project openpolicyagent/conftest test tfplan.json --policy policy`. You should see a failure naming `local_file.greeting`, matching the Python result."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "policy.py, step 5, complete and copy-pasteable. It reads the plan JSON given as the first argument and exits 1 when any rule denies.",
          "source": "import json, sys\n\nplan = json.load(open(sys.argv[1]))\ndenied = []\nfor change in plan[\"resource_changes\"]:\n    after = change[\"change\"][\"after\"] or {}\n    if change[\"type\"] == \"local_file\" and after.get(\"file_permission\") == \"0777\":\n        denied.append(f'{change[\"address\"]}: file_permission is 0777')\n\nfor message in denied:\n    print(\"DENY\", message)\nsys.exit(1 if denied else 0)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "bad.sh and good.sh, step 6, written out by one command so you can paste it into a terminal in the directory with pending changes.",
          "source": "cat > bad.sh <<'EOF'\n#!/usr/bin/env bash\nset -euo pipefail\nterraform plan -detailed-exitcode -input=false -no-color > /dev/null\nrc=$?\necho \"reached the check, rc=$rc\"\nEOF\ncat > good.sh <<'EOF'\n#!/usr/bin/env bash\nset -euo pipefail\nrc=0\nterraform plan -detailed-exitcode -input=false -no-color > /dev/null || rc=$?\ncase \"$rc\" in\n  0) echo \"clean\" ;;\n  2) echo \"drift: would open an issue\" ;;\n  *) echo \"plan failed ($rc)\"; exit \"$rc\" ;;\nesac\nEOF"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A one-line gate you can put in CI after the module is ready: formatting, validation, then the plan-only tests. All four run without credentials.",
          "source": "terraform fmt -check -recursive && terraform init -input=false && terraform validate && terraform test"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. Everything in this lab is local files.",
          "source": "cd .. && rm -r tf-lab3"
        }
      ]
    },
    {
      "id": "lab-4-state-surgery",
      "title": "Lab 4: State surgery with import, removed, state mv and a stuck lock",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "40 minutes. Terraform 1.9 or newer, internet access for the random provider. The import plan was run and is real. Every step that changes state is not run here; each lists what you should see. Work in a directory you can delete."
        },
        {
          "type": "p",
          "text": "Goal: practise the operations that go wrong in production, on harmless random resources. You will adopt an object with an import block, rename it with a moved block, forget it with a removed block, do the same with the imperative state commands, and rehearse recovery from a held lock."
        },
        {
          "type": "list",
          "items": [
            "Create a configuration containing only the `import` block and `random_integer.port` resource from the surgery section. Run `terraform init` and `terraform plan`. Confirm `1 to import`.",
            "Apply (not run). Run `terraform state list` and `terraform state pull > backup.tfstate`. Open the backup and find the integer 8080 in plain text.",
            "Rename the resource to `random_integer.http_port` in the file and add a `moved` block. Plan (not run). The summary should show the move and no destroy.",
            "Remove the resource block and add a `removed` block with `destroy = false` (not run). Plan and apply. Run `terraform state list`: it should be empty, and nothing was destroyed because random_integer has no real-world object.",
            "Run the imperative path on a fresh copy: re-import, then `terraform state mv random_integer.port random_integer.http_port` (not run), then `terraform state rm random_integer.http_port`. After the last command, with the resource block still in the file, plan.",
            "Rehearse a lock: start `terraform apply` in one terminal and leave it at the confirmation prompt, then run `terraform plan` in a second terminal (not run)."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 1 and 2.",
          "source": "terraform init -input=false\nterraform plan -input=false\nterraform apply -input=false\nterraform state list\nterraform state pull > backup.tfstate\ngrep -n '8080' backup.tfstate"
        },
        {
          "type": "p",
          "text": "Expected observation, step 1 (real): `random_integer.port will be imported`, `Plan: 1 to import, 0 to change, 0 to destroy.` For step 5 you should see the plan want to create `random_integer.http_port` again, because `state rm` deleted the record while the block remained: the cheap way to learn that removal from state is not removal from configuration. For step 6 you should see `Error acquiring the state lock` in the second terminal, with a lock ID, the operation, who and when."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 6, recovery once you have proved the holder is gone. Use the lock ID printed in the error message. On a local backend the lock is held by the running process, so for the rehearsal simply quit the first terminal and confirm the second plan works; force-unlock is for a backend whose holder died.",
          "source": "terraform force-unlock LOCK_ID\nterraform plan -out=recover.tfplan\nterraform show recover.tfplan"
        },
        {
          "type": "p",
          "text": "**Debug this.** Change the import id in step 1 to something in the wrong shape, for example `8080` instead of `8080,8000,8999`, and plan. You should see an import error, not a bad plan: the provider rejects an id it cannot parse. Walk it from symptom to cause to fix. Symptom: plan fails on the import. Cause: each resource type defines its own import id format, and this one needs result, minimum and maximum. Fix: read the Import section of the provider documentation for the type, and correct the id. With cloud resources the same mistake looks like using an ARN where a name is expected."
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Stage 2 of the lab (not run): rename with a moved block. After apply, delete the moved block only once every state that uses this configuration has applied it.",
          "source": "import {\n  to = random_integer.http_port\n  id = \"8080,8000,8999\"\n}\n\nmoved {\n  from = random_integer.port\n  to   = random_integer.http_port\n}\n\nresource \"random_integer\" \"http_port\" {\n  min = 8000\n  max = 8999\n}"
        },
        {
          "type": "code",
          "lang": "hcl",
          "caption": "Stage 3 of the lab (not run): forget the resource without destroying anything. The resource block is deleted; the removed block replaces it.",
          "source": "removed {\n  from = random_integer.http_port\n\n  lifecycle {\n    destroy = false\n  }\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 5, the imperative route on a copy of the state (not run). Read each plan before the next command; the last plan is the instructive one.",
          "source": "cp -r . ../tf-lab4-copy && cd ../tf-lab4-copy\nterraform state list\nterraform state mv random_integer.port random_integer.http_port\nterraform state rm random_integer.http_port\nterraform plan"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup (not run for state-changing steps; this just removes the working directory and backup).",
          "source": "cd .. && rm -r tf-lab4"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting",
      "blocks": [
        {
          "type": "p",
          "text": "Four failures that show up in real teams, each with the first three commands, what the output tells you, root cause, fix and prevention. The scenarios are composites written for teaching, not reports of specific incidents."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "1. A clean plan on Friday shows dozens of changes on Monday",
          "text": "Commands: `git log --oneline -- .terraform.lock.hcl` (empty or missing means providers were never pinned), `terraform version` and `terraform providers` compared between the Friday and Monday CI logs (two provider versions means the lock file is the cause), and `terraform plan -refresh-only` (changes here are real drift, not provider behaviour). Root cause: an unconstrained provider and no committed lock file. Fix: add a pessimistic constraint, run `init` and `providers lock` for every platform in use, commit the lock file. Prevention: use plain `init` in CI and never `init -upgrade`; let a bot open one provider bump per pull request."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "2. Every plan fails with Error acquiring the state lock",
          "text": "Commands: read the error text for the lock ID, operation and time; check the CI system for a running or cancelled job and ask the team channel whether anyone is applying locally; then `terraform force-unlock LOCK_ID` only if the holder is certainly dead. Next run `terraform plan -out=recover.tfplan` and `terraform show recover.tfplan`, and read it before any apply. Root cause: a runner killed mid-apply left the lock. Fix: unlock, then reconcile any created-but-unrecorded resources with import blocks, looking first for a local errored.tfstate. Prevention: do not hard-cancel apply jobs, keep state bucket versioning on, alert on locks older than your longest normal apply."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "3. Removing one subnet plans to replace two others",
          "text": "Commands: `terraform plan | grep -E '^\\s+# '` to list addresses, `grep -n 'count' *.tf` to find the index-addressed resource, and `terraform state list` to confirm the instances are indexed `[0]`, `[1]`, `[2]`. Root cause: count addresses by position, so removing the middle item shifts the rest. Fix: switch to for_each over a map keyed by a stable value and add one moved block per old index; confirm the plan shows moves only. Prevention: reserve count for on-off toggles, and add a plan-only test that asserts removing one key leaves the others' values unchanged."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "4. The nightly drift job is green and drift exists",
          "text": "Commands: `bash -x scripts/drift.sh` (look for the plan line being the last one executed), the exit status right after a manual `terraform plan -detailed-exitcode`, and `grep -n 'set -e' scripts/drift.sh`. Root cause: errexit ends the script when plan exits 2, so the issue-creating branch is unreachable; or the job swallows exit 1 so a broken plan looks like no drift. Fix: capture the exit code in a variable with `||` and branch on 0, 2 and anything else, as in Lab 3. Prevention: test the script against a directory with a known pending change, as in Lab 3, and page on exit 1."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 1, the three commands, in order.",
          "source": "git log --oneline -- .terraform.lock.hcl\nterraform version && terraform providers\nterraform plan -refresh-only -input=false"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 2, the three commands. Read the lock error first, and unlock only when the holder is proven dead.",
          "source": "terraform plan -input=false          # read Lock Info: ID, Operation, Who, Created\nterraform force-unlock LOCK_ID         # only after confirming the holder is gone\nterraform plan -out=recover.tfplan && terraform show recover.tfplan"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenarios 3 and 4, the commands. In scenario 3 the grep filters the plan to its resource lines; in scenario 4 the -x trace shows the last line the script reached.",
          "source": "terraform plan -no-color | grep -E '^\\s+# '\nterraform state list\nbash -x scripts/drift.sh 2>&1 | tail -5"
        },
        {
          "type": "table",
          "caption": "Quick reference for the first command to reach for.",
          "head": [
            "Symptom",
            "First command",
            "What it separates"
          ],
          "rows": [
            [
              "Unexpected changes with no code change",
              "terraform plan -refresh-only",
              "drift from provider or config behaviour"
            ],
            [
              "Provider version suspected",
              "terraform providers",
              "which versions each run used"
            ],
            [
              "Lock error",
              "read the lock info in the error text",
              "a live holder from a dead one"
            ],
            [
              "Plan wants to create what exists",
              "terraform state list",
              "state missing the object from the cloud missing it"
            ]
          ]
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Terraform: S3 backend",
      "url": "https://developer.hashicorp.com/terraform/language/backend/s3",
      "note": "Opened. Source for use_lockfile, the .tflock suffix, required S3 permissions and the deprecation of DynamoDB locking."
    },
    {
      "title": "Terraform: Manage sensitive data in state",
      "url": "https://developer.hashicorp.com/terraform/language/state/sensitive-data",
      "note": "Opened. Source for sensitive values being stored in state and plan files and the recommended mitigations."
    },
    {
      "title": "Terraform: removed block",
      "url": "https://developer.hashicorp.com/terraform/language/block/removed",
      "note": "Opened. Source for removing a resource from state with destroy = false; the page states no minimum version."
    },
    {
      "title": "Terraform: plan command",
      "url": "https://developer.hashicorp.com/terraform/cli/commands/plan",
      "note": "Opened. Source for -detailed-exitcode, -refresh-only (0.15.4 and later) and the -target guidance."
    },
    {
      "title": "Terraform: Refactoring (moved blocks)",
      "url": "https://developer.hashicorp.com/terraform/language/modules/develop/refactoring",
      "note": "Opened. Source for moved blocks, count to for_each migration, the 1.1 requirement and keeping historical moved blocks."
    },
    {
      "title": "Terraform: Dependency lock file",
      "url": "https://developer.hashicorp.com/terraform/language/files/dependency-lock",
      "note": "Opened. Source for version, constraints and hashes, init -upgrade and terraform providers lock."
    },
    {
      "title": "Terraform: Tests",
      "url": "https://developer.hashicorp.com/terraform/language/tests",
      "note": "Opened. Source for .tftest.hcl, the apply default, command = plan, expect_failures and mocking from 1.7.0."
    },
    {
      "title": "Terraform: The lifecycle meta-argument",
      "url": "https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle",
      "note": "Opened. Source for prevent_destroy and its caveat, create_before_destroy, ignore_changes and replace_triggered_by."
    },
    {
      "title": "OpenTofu: State and plan encryption",
      "url": "https://opentofu.org/docs/language/state/encryption/",
      "note": "Opened. Source for OpenTofu encrypting state and plan files and the key providers; no introducing version is stated. All command output was produced with Terraform v1.14.3 on darwin_arm64 with random 3.9.1, local 2.9.1 and the built-in terraform_data; apply, import, state mv and state rm were not run."
    }
  ]
}
