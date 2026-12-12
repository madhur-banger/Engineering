import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'runtime-security',
  number: 18,
  title: 'Runtime & policy security',
  tier: 'Tier 3 · Security',
  emoji: '🚨',
  blurb: 'Pod security, policy as code, Falco, cloud posture.',
  chains: [
    // ───────────────────────── A. Pod Security Standards ─────────────────────────
    {
      id: 'rt-psa',
      title: 'Pod Security Standards and the restricted profile',
      level: 'warmup',
      setup:
        "You're interviewing for a platform security role. The interviewer starts with a shared cluster where nobody has ever restricted what a pod may do.",
      steps: [
        {
          id: 'rt-psa-1',
          kind: 'open',
          interviewer:
            "Your shared cluster has forty namespaces, and teams routinely ship privileged or root containers. You want the restricted Pod Security Standard everywhere without a day of broken deploys. How do you roll it out?",
          modelAnswer:
            "I would use the built-in Pod Security Admission controller, which is configured with namespace labels. There are three levels, privileged, baseline and restricted, and three modes: enforce rejects, audit writes an annotation to the audit log, and warn sends a warning back to the client.\n\nI would never start with enforce. First I label every namespace with `audit` and `warn` set to restricted, so I learn what would break without breaking anything. I can also run a server-side dry-run of the enforce label, and the API server lists which existing pods would violate it. Then I triage by team: most violations are missing seccomp, no `runAsNonRoot`, or capabilities not dropped, which are cheap fixes.\n\nOnce a namespace is clean, I flip `enforce` to restricted, and pin the version label so a Kubernetes upgrade doesn't silently change the rules. System namespaces that really need privilege, such as CNI or node agents, get baseline or privileged explicitly, and I document that as an exception.\n\nOne caveat: enforce only applies to pods, so a Deployment is accepted and then its pods fail. That is why audit and warn matter, and why I'd add policy-as-code on top for rules PSA can't express. I'd measure the share of namespaces at enforce and the number of warnings per week.",
          keyPoints: [
            'Namespace labels with enforce, audit and warn modes',
            'Roll out audit and warn first, enforce last',
            'Server-side dry-run lists existing violators',
            'Pins the version label and documents exceptions for system namespaces',
            'Enforce acts on pods, so controllers are only warned',
          ],
          code: {
            lang: 'yaml',
            caption: 'Phase one: observe only. Switch enforce on when the warnings stop.',
            source:
              'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: payments\n  labels:\n    pod-security.kubernetes.io/audit: restricted\n    pod-security.kubernetes.io/warn: restricted\n    pod-security.kubernetes.io/enforce: baseline\n    pod-security.kubernetes.io/enforce-version: latest',
          },
        },
        {
          id: 'rt-psa-2',
          kind: 'mcq',
          bridge: "That's a sensible rollout. Let me check you know what the restricted profile actually demands.",
          interviewer: 'Which of these pod specs passes the restricted profile?',
          options: [
            {
              text: 'runAsNonRoot: true and allowPrivilegeEscalation: false, but no seccompProfile set',
              why: 'Restricted also requires a seccomp profile of RuntimeDefault or Localhost, so a pod without one is rejected.',
            },
            {
              text: 'runAsNonRoot: true, allowPrivilegeEscalation: false, seccompProfile RuntimeDefault, capabilities drop ALL, with NET_BIND_SERVICE added back',
              why: 'Correct. Restricted requires dropping ALL capabilities and permits only NET_BIND_SERVICE to be added back.',
            },
            {
              text: 'Same as above but with capabilities add: [NET_ADMIN] for a sidecar that tunes interfaces',
              why: 'NET_ADMIN is not in the allowed list for restricted. Only NET_BIND_SERVICE may be added.',
            },
            {
              text: 'privileged: false and hostPath volume mounted read-only at /var/log',
              why: 'Restricted limits volume types to a safe list (configMap, secret, emptyDir, projected, PVC, and a few others). hostPath is not allowed, even read-only.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-psa-3',
          kind: 'code-fill',
          bridge: 'Good. Now the practical part: before you flip the label, how do you see which pods would be rejected?',
          interviewer: 'Fill in the blanks to preview the enforce label on a namespace without applying it.',
          lang: 'bash',
          template:
            'kubectl label --overwrite ns payments pod-security.kubernetes.io/___=restricted --dry-run=___',
          blanks: [['enforce'], ['server']],
          explanation:
            'A server-side dry-run sends the label change through the API server, which evaluates the existing pods in the namespace against the new level and returns warnings for violators. A client-side dry-run would not contact the server, so it can tell you nothing about the pods.',
        },
        {
          id: 'rt-psa-4',
          kind: 'code-bug',
          bridge: 'Last one. A team asks why their Deployment keeps getting rejected after you enabled enforce.',
          interviewer: 'This container is in a restricted namespace. Click the line that makes the pod fail admission.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 2\n  selector:\n    matchLabels: {app: web}\n  template:\n    metadata:\n      labels: {app: web}\n    spec:\n      containers:\n        - name: web\n          image: registry.example.com/web:1.4.2\n          securityContext:\n            runAsNonRoot: true\n            allowPrivilegeEscalation: true\n            capabilities:\n              drop: ["ALL"]\n            seccompProfile:\n              type: RuntimeDefault',
          },
          bugLines: [18],
          explanation:
            'Restricted requires allowPrivilegeEscalation to be false. With true, the pod is rejected at admission, and the Deployment shows it as a ReplicaSet that cannot create pods, which is why the symptom looks like a stuck rollout rather than a failed apply.',
          fixedSource:
            'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 2\n  selector:\n    matchLabels: {app: web}\n  template:\n    metadata:\n      labels: {app: web}\n    spec:\n      containers:\n        - name: web\n          image: registry.example.com/web:1.4.2\n          securityContext:\n            runAsNonRoot: true\n            allowPrivilegeEscalation: false\n            capabilities:\n              drop: ["ALL"]\n            seccompProfile:\n              type: RuntimeDefault',
        },
      ],
      takeaway:
        'Roll out Pod Security Admission through audit and warn first, then enforce with a pinned version. Restricted means non-root, no privilege escalation, drop ALL capabilities, seccomp, and safe volumes only.',
    },

    // ───────────────────────── B. securityContext hardening ─────────────────────────
    {
      id: 'rt-secctx',
      title: 'securityContext hardening and what it still leaves open',
      level: 'core',
      setup:
        'The interviewer moves from cluster-wide policy to the individual workload and asks what a hardened container looks like.',
      steps: [
        {
          id: 'rt-secctx-1',
          kind: 'open',
          interviewer:
            'A developer asks you to review the securityContext on their API service before it goes to production. Which settings do you insist on, and what does each one stop an attacker from doing?',
          modelAnswer:
            "I would insist on a short list. `runAsNonRoot: true` with an explicit `runAsUser`, so a compromised process is not uid 0 inside the container. `allowPrivilegeEscalation: false`, which sets no_new_privs and blocks setuid binaries from gaining rights. `capabilities: drop: [ALL]`, adding back only what is needed, usually nothing. A `seccompProfile` of `RuntimeDefault`, which cuts off a large set of rarely needed syscalls. And `readOnlyRootFilesystem: true`, so an attacker can't drop tools or modify binaries. Anything the app must write goes on an `emptyDir` volume.\n\nAbove the container, I'd set `automountServiceAccountToken: false` unless the app calls the API, no `hostNetwork`, `hostPID` or `hostPath`, and CPU and memory limits so a cryptominer can't eat the node.\n\nThe honest caveat is that this all shares the host kernel. A kernel exploit still escapes, so for hostile multi-tenant workloads I'd consider a sandboxed runtime such as gVisor or Kata. I would verify with `kubectl` and a scanner like kube-bench or Kubescape, and check how many workloads pass in CI.",
          keyPoints: [
            'runAsNonRoot, allowPrivilegeEscalation false, drop ALL capabilities',
            'seccomp RuntimeDefault and readOnlyRootFilesystem with emptyDir for writes',
            'No host namespaces or hostPath, no automounted token unless needed',
            'Resource limits as a blast-radius control',
            'Shared kernel remains a risk, so sandboxed runtimes for hostile tenants',
          ],
          code: {
            lang: 'yaml',
            source:
              'spec:\n  automountServiceAccountToken: false\n  securityContext:\n    runAsNonRoot: true\n    runAsUser: 10001\n    seccompProfile:\n      type: RuntimeDefault\n  containers:\n    - name: api\n      image: registry.example.com/api:2.3.0\n      securityContext:\n        allowPrivilegeEscalation: false\n        readOnlyRootFilesystem: true\n        capabilities:\n          drop: ["ALL"]\n      volumeMounts:\n        - name: tmp\n          mountPath: /tmp\n  volumes:\n    - name: tmp\n      emptyDir: {}',
          },
        },
        {
          id: 'rt-secctx-2',
          kind: 'oneword',
          bridge: 'Good list. Let me check the exact field names.',
          interviewer: 'Which container securityContext field mounts the root filesystem read-only?',
          accepted: ['readOnlyRootFilesystem', 'read only root filesystem'],
          explanation:
            'readOnlyRootFilesystem: true makes the container root filesystem read-only. Paths that must be writable, such as /tmp, are mounted as emptyDir volumes. It blocks many post-exploitation steps, such as downloading and writing a payload.',
        },
        {
          id: 'rt-secctx-3',
          kind: 'code-fill',
          bridge: 'Right. Now write the core of it from memory.',
          interviewer: 'Fill in the container-level securityContext for a hardened workload.',
          lang: 'yaml',
          template:
            'securityContext:\n  runAsNonRoot: ___\n  allowPrivilegeEscalation: ___\n  readOnlyRootFilesystem: true\n  capabilities:\n    drop: ["___"]',
          blanks: [['true'], ['false'], ['ALL', 'all']],
          explanation:
            'Run as non-root, forbid privilege escalation through setuid binaries, and drop every Linux capability. Dropping ALL is better than dropping a named list, because a new default capability can never sneak in.',
        },
        {
          id: 'rt-secctx-4',
          kind: 'open',
          bridge: "Fair. But the team says 'we did all that, so we're safe'. Push back.",
          interviewer:
            'A container is fully hardened by those settings and an attacker still gets remote code execution in the app. What can they do next, and what controls limit it?',
          modelAnswer:
            "Hardening raises the cost of the next step, it does not remove the foothold. With code execution as a non-root user on a read-only filesystem, the attacker can still use whatever the app itself can reach: its network, its credentials and its memory.\n\nSo I would ask what is reachable. First the network: can this pod call other services, the database, the internet, or the cloud metadata endpoint? Default-deny NetworkPolicies and egress control limit that. Second identity: does the pod have a service account token or a cloud role, and what can it do? Least-privilege RBAC and a tightly scoped IAM role via IRSA or workload identity limit the damage. Third secrets in environment variables or mounted files: those are readable by the process, so I'd keep them short-lived and narrow.\n\nThen detection, because prevention fails. Falco or an eBPF tool would flag an unexpected shell, a new outbound connection, or a read of the token path. And I would confirm the kernel boundary: for sensitive tenants, a sandboxed runtime. I would measure how many of these layers I can show are in place per workload, and run an attack simulation to prove it.",
          keyPoints: [
            'Hardening limits post-exploitation but the app credentials and network remain',
            'Default-deny network and egress control limit lateral movement',
            'Least-privilege RBAC and IAM limit what stolen identity can do',
            'Detection with runtime tooling because prevention can fail',
            'Kernel is shared, so sandboxed runtimes for high-risk tenants',
          ],
        },
      ],
      takeaway:
        'A hardened securityContext constrains the process, not what the app is allowed to reach. Pair it with network, identity and detection controls, and treat the shared kernel as the remaining boundary.',
    },

    // ───────────────────────── C. NetworkPolicy ─────────────────────────
    {
      id: 'rt-netpol',
      title: 'Default-deny NetworkPolicies with explicit allows',
      level: 'core',
      setup:
        'Every pod in your cluster can currently talk to every other pod. The interviewer wants to see how you segment it.',
      steps: [
        {
          id: 'rt-netpol-1',
          kind: 'open',
          interviewer:
            'Flat pod networking worries you after a recent incident. How do you move a live namespace to default-deny without taking down production, and what is the first thing that breaks?',
          modelAnswer:
            "First I check that the CNI actually enforces NetworkPolicy, for example Calico or Cilium. On a CNI that doesn't, the objects are accepted and silently do nothing, which is worse than nothing.\n\nThen the pattern: a default-deny policy with an empty `podSelector` that selects every pod in the namespace, with `policyTypes` of Ingress and Egress. After that I add explicit allows, since policies are purely additive. Ingress from the ingress controller to the web tier, web to API, API to database, and Prometheus scraping.\n\nThe first thing that breaks is DNS. With egress denied, pods can't reach CoreDNS, so I add an allow for UDP and TCP 53 to the kube-dns pods in kube-system on day one.\n\nTo do it safely I map real traffic first, using flow logs from Cilium Hubble or Calico, or a temporary allow-all plus observation, then write policies per service. I roll out namespace by namespace, starting with non-critical ones, and watch connection errors and DNS failures. I'd track the share of namespaces with default-deny, and test the policies in CI with a connectivity check.",
          keyPoints: [
            'CNI must enforce NetworkPolicy',
            'Empty podSelector with Ingress and Egress policy types for default deny',
            'Policies are additive allow lists',
            'DNS egress to kube-dns is the first breakage',
            'Observe real flows before writing allows, roll out gradually',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: default-deny-all\n  namespace: shop\nspec:\n  podSelector: {}\n  policyTypes: [Ingress, Egress]\n---\napiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-dns\n  namespace: shop\nspec:\n  podSelector: {}\n  policyTypes: [Egress]\n  egress:\n    - to:\n        - namespaceSelector:\n            matchLabels:\n              kubernetes.io/metadata.name: kube-system\n          podSelector:\n            matchLabels:\n              k8s-app: kube-dns\n      ports:\n        - {protocol: UDP, port: 53}\n        - {protocol: TCP, port: 53}',
          },
        },
        {
          id: 'rt-netpol-2',
          kind: 'mcq',
          bridge: 'Yes, DNS is the classic one. A related surprise:',
          interviewer:
            'You have a default-deny ingress policy on the db namespace, plus two other policies that each allow a different source to port 5432. What is the effective result?',
          options: [
            {
              text: 'The most restrictive policy wins, so only the sources allowed by both are permitted',
              why: 'NetworkPolicies do not intersect. There are no deny rules to take precedence over allows.',
            },
            {
              text: 'The union of all allows applies, so both sources can reach port 5432 and everything else is denied',
              why: 'Correct. Policies are additive. A pod selected by any policy is denied by default for that direction, and the traffic permitted is the union of every rule.',
            },
            {
              text: 'The alphabetically first policy is applied and the others are ignored',
              why: 'Kubernetes does not order or prioritise NetworkPolicies. All matching policies are evaluated together.',
            },
            {
              text: 'The newest policy overrides the older ones',
              why: 'There is no override or timestamp precedence. Adding a policy can only widen what is allowed.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-netpol-3',
          kind: 'code-bug',
          bridge: 'Right. Now a subtle one from a code review. The author meant to allow only the API pods.',
          interviewer:
            'This policy should allow only pods labelled app=api in the api namespace to reach postgres. Click the line that makes it broader than intended.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-api-to-db\n  namespace: db\nspec:\n  podSelector:\n    matchLabels:\n      app: postgres\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector:\n            matchLabels:\n              kubernetes.io/metadata.name: api\n        - podSelector:\n            matchLabels:\n              app: api\n      ports:\n        - {protocol: TCP, port: 5432}',
          },
          bugLines: [16],
          explanation:
            'Two list items under from are ORed. This allows any pod in the api namespace, OR any pod labelled app=api in the db namespace itself. To require both, namespaceSelector and podSelector must sit in the same list item, so the dash on line 16 should not be there.',
          fixedSource:
            'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-api-to-db\n  namespace: db\nspec:\n  podSelector:\n    matchLabels:\n      app: postgres\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector:\n            matchLabels:\n              kubernetes.io/metadata.name: api\n          podSelector:\n            matchLabels:\n              app: api\n      ports:\n        - {protocol: TCP, port: 5432}',
        },
        {
          id: 'rt-netpol-4',
          kind: 'open',
          bridge: 'Good catch. Now egress to the outside world.',
          interviewer:
            'Pods need to call a few SaaS APIs, but you also want to stop a compromised pod from reaching the node metadata endpoint or exfiltrating to arbitrary hosts. What can standard NetworkPolicy do, and where do you need more?',
          modelAnswer:
            "Standard NetworkPolicy works on IPs, ports, namespaces and pod labels. For egress I can allow an `ipBlock` CIDR, and I can use `except` to carve out ranges. So to block the cloud metadata endpoint at 169.254.169.254, I allow `0.0.0.0/0` with that address excepted, in addition to separate allows for in-cluster traffic.\n\nWhat it can't do is match on DNS names. SaaS providers sit behind changing IPs, so an allow list of CIDRs rots quickly. For that I'd use the CNI's extensions, such as Cilium's FQDN policies or Calico's DNS-based rules, or send egress through a proxy or NAT gateway with a domain allow list. Those also add layer 7 rules, which plain Kubernetes policy lacks.\n\nFor the metadata service specifically, I'd also layer the cloud-side fix: IMDSv2 with a hop limit of 1 so pods can't reach it, and workload identity instead of node roles.\n\nI'd verify by exec-ing into a test pod and curling the metadata address and an unlisted domain, and keep that as a CI check. The recommendation: standard policy for east-west, CNI-level FQDN policy or an egress gateway for internet egress.",
          keyPoints: [
            'ipBlock with except can exclude the metadata address',
            'Standard policy cannot match DNS names or layer 7',
            'CNI extensions such as FQDN policies or an egress proxy fill the gap',
            'IMDSv2 hop limit and workload identity as the cloud-side layer',
            'Verify by testing from a pod',
          ],
          code: {
            lang: 'yaml',
            source:
              'egress:\n  - to:\n      - ipBlock:\n          cidr: 0.0.0.0/0\n          except:\n            - 169.254.169.254/32\n    ports:\n      - {protocol: TCP, port: 443}',
          },
        },
      ],
      takeaway:
        'Default deny both directions, add DNS first, then explicit allows. Policies are a union, selectors in one list item are ANDed, and plain NetworkPolicy needs CNI extensions for FQDN egress.',
    },

    // ───────────────────────── D. RBAC ─────────────────────────
    {
      id: 'rt-rbac',
      title: 'RBAC least privilege and service account tokens',
      level: 'core',
      setup:
        'After a pen test found a pod token with wide permissions, the interviewer asks how you keep Kubernetes RBAC tight.',
      steps: [
        {
          id: 'rt-rbac-1',
          kind: 'open',
          interviewer:
            'The pen test found that a compromised application pod could read secrets across the cluster. Walk me through how that happens and how you fix the RBAC model.',
          modelAnswer:
            "Typically someone bound a ClusterRole, often `cluster-admin` or a role with wildcards, to the namespace default service account to get something working. Every pod in that namespace that doesn't set a service account uses it, and Kubernetes mounts its token into every pod by default. So code execution in any pod gives the attacker a bearer token with those rights.\n\nThe fix has layers. Give each workload its own ServiceAccount and a namespaced Role with explicit resources and verbs, instead of ClusterRoles and wildcards. Bind with RoleBinding rather than ClusterRoleBinding. Set `automountServiceAccountToken: false` on the ServiceAccount or pod unless the app talks to the API. Where a token is needed, the projected tokens used today are short-lived and audience-bound, not the old long-lived secrets.\n\nTo find the problem, I'd run `kubectl auth can-i --list --as=system:serviceaccount:ns:name` and tools like rbac-tool or Kubescape across the cluster, and review audit logs for what each identity really uses. I'd also put a policy in CI blocking bindings to cluster-admin.\n\nI'd track the count of subjects with cluster-wide privileges and aim for near zero outside platform components.",
          keyPoints: [
            'Over-broad binding to the default service account plus automounted tokens',
            'Per-workload ServiceAccount with namespaced Role and explicit verbs',
            'automountServiceAccountToken false unless the API is needed',
            'Audit with can-i --list and RBAC scanners, use audit logs for actual usage',
            'Policy to block cluster-admin bindings',
          ],
          code: {
            lang: 'bash',
            caption: 'See what a pod identity can actually do.',
            source:
              'kubectl auth can-i --list --as=system:serviceaccount:shop:web -n shop\nkubectl auth can-i list secrets --all-namespaces --as=system:serviceaccount:shop:web',
          },
        },
        {
          id: 'rt-rbac-2',
          kind: 'mcq',
          bridge: 'That makes sense. Now a trick question about verbs.',
          interviewer:
            'A service account needs to find out which secret names exist in its namespace, and only that. Which RBAC rule is the least surprising way to grant it?',
          options: [
            {
              text: 'Grant list on secrets, since list only returns names',
              why: 'A secrets list call returns the full objects, including their data fields, so list is effectively read access to every secret value. This is a very common misunderstanding.',
            },
            {
              text: 'Grant get on secrets with no resourceNames',
              why: 'get on all secrets allows reading every secret value by name, which is far more than needed.',
            },
            {
              text: 'Give it no secrets access and have the owning team publish the secret names through a ConfigMap or an API',
              why: 'Correct. RBAC has no verb that returns only names for secrets, so a metadata-only need is better solved without granting secrets access at all.',
            },
            {
              text: 'Grant watch on secrets, since watch only sends change notifications',
              why: 'Watch streams the full object on every event, so it exposes values just as list does.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rt-rbac-3',
          kind: 'oneword',
          bridge: 'Exactly. One more privilege-escalation detail.',
          interviewer:
            'To stop users with permission to create Roles from granting themselves more than they hold, Kubernetes checks escalation. Name the RBAC verb that lets someone bypass that check.',
          accepted: ['escalate'],
          explanation:
            'The escalate verb on roles or clusterroles lets a subject write rules they do not themselves have. The related bind verb allows creating bindings to roles the subject does not hold. Both should be treated as admin-equivalent and kept out of normal roles.',
        },
        {
          id: 'rt-rbac-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, make the safe default the real default.',
          interviewer: 'Fill in the ServiceAccount so pods that use it do not get an API token mounted.',
          lang: 'yaml',
          template:
            'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: web\n  namespace: shop\n___: ___',
          blanks: [['automountServiceAccountToken'], ['false']],
          explanation:
            'Setting automountServiceAccountToken to false on the ServiceAccount stops the token from being mounted into its pods. A pod spec can override it, so a policy check should flag workloads that re-enable it without needing the API.',
        },
      ],
      takeaway:
        'Per-workload ServiceAccounts, namespaced Roles with explicit verbs, and no automounted token unless needed. List and watch on secrets reveal values, and escalate or bind are admin-level verbs.',
    },

    // ───────────────────────── E. Admission policy ─────────────────────────
    {
      id: 'rt-admission',
      title: 'Admission policy with Kyverno and Gatekeeper',
      level: 'core',
      setup:
        'The interviewer wants guardrails that apply to every team: approved registries, no privileged pods, required labels.',
      steps: [
        {
          id: 'rt-admission-1',
          kind: 'open',
          interviewer:
            'You need cluster-wide guardrails: images only from the approved registry, no privileged pods and every workload labelled with an owner. Would you pick Kyverno or OPA Gatekeeper, and how do they work?',
          modelAnswer:
            "Both are validating admission webhooks. The API server sends each create or update to them, and they accept or reject it against policy.\n\nKyverno policies are Kubernetes YAML: match on kinds, then validate, mutate, generate or verify image signatures with patterns. Gatekeeper uses OPA: you write a ConstraintTemplate in Rego and then Constraints that parameterise it, and it has strong audit of existing objects.\n\nFor a platform team that mostly writes Kubernetes people, I'd pick Kyverno. Policies are readable by every developer, and mutation, such as adding default labels or securityContext, and generation, such as a default NetworkPolicy per namespace, come built in. I'd choose Gatekeeper if we already use Rego elsewhere, such as Conftest in CI or OPA in services, and want one language and one policy library.\n\nEither way I'd start in audit mode, report violations to a dashboard, fix or except them, then move to enforce. I'd also watch the webhook's availability and latency, since it sits in the request path. The recommendation is Kyverno unless Rego is already a standard here, and I'd check how many violations are blocked versus audited each week.",
          keyPoints: [
            'Both are admission webhooks evaluated on create and update',
            'Kyverno is YAML-native with mutate, generate and image verification',
            'Gatekeeper uses Rego with ConstraintTemplates and Constraints',
            'Choice depends on team language and reuse of Rego',
            'Audit first, then enforce, and monitor webhook health',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: kyverno.io/v1\nkind: ClusterPolicy\nmetadata:\n  name: restrict-image-registries\nspec:\n  validationFailureAction: Enforce\n  background: true\n  rules:\n    - name: approved-registry\n      match:\n        any:\n          - resources:\n              kinds: [Pod]\n      validate:\n        message: "Images must come from registry.example.com."\n        pattern:\n          spec:\n            containers:\n              - image: "registry.example.com/*"',
          },
        },
        {
          id: 'rt-admission-2',
          kind: 'mcq',
          bridge: 'Reasonable. Now the operational risk of putting policy in the request path.',
          interviewer:
            'Your admission webhook has failurePolicy: Fail and its pods run on the same cluster. A node pool upgrade evicts them and now nothing can be created, including the webhook pods themselves. What is the best structural fix?',
          options: [
            {
              text: 'Switch the failurePolicy to Ignore for every policy',
              why: 'This avoids the deadlock but fails open for everything, so a webhook outage silently disables all guardrails. It is a trade-off to make deliberately, not a blanket answer.',
            },
            {
              text: 'Run multiple replicas with a PodDisruptionBudget, exclude system namespaces and the webhook own namespace from matching, and set sensible timeouts',
              why: 'Correct. High availability plus exclusions of kube-system and the policy engine namespace removes the circular dependency while keeping fail-closed for workload namespaces.',
            },
            {
              text: 'Move all policy into CI and remove admission control',
              why: 'CI checks are valuable, but they do not stop kubectl applies, controllers or manifests that bypass the pipeline. Admission is the last gate.',
            },
            {
              text: 'Increase the webhook timeout to 30 seconds',
              why: 'A longer timeout does nothing when the webhook has no running pods, and it slows every API write when the webhook is merely slow.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-admission-3',
          kind: 'code-bug',
          bridge: 'Good. A teammate ships this policy and says it is live, but privileged pods still get through.',
          interviewer: 'The goal is to block privileged containers. Click the line that explains why nothing is blocked.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: kyverno.io/v1\nkind: ClusterPolicy\nmetadata:\n  name: disallow-privileged\nspec:\n  validationFailureAction: Audit\n  rules:\n    - name: no-privileged\n      match:\n        any:\n          - resources:\n              kinds: [Pod]\n      validate:\n        message: "Privileged containers are not allowed."\n        pattern:\n          spec:\n            containers:\n              - =(securityContext):\n                  =(privileged): "false"',
          },
          bugLines: [6],
          explanation:
            'With validationFailureAction set to Audit, Kyverno only records violations in policy reports and lets the request through. It must be Enforce to reject pods. Newer Kyverno releases (around 1.13 onward, check your version) move this setting to a per-rule failureAction and deprecate the spec-level field, but the Audit versus Enforce semantics are the same. Audit is the right first step, but then the team must remember to switch it, and a dashboard should flag long-lived Audit policies.',
          fixedSource:
            'apiVersion: kyverno.io/v1\nkind: ClusterPolicy\nmetadata:\n  name: disallow-privileged\nspec:\n  validationFailureAction: Enforce\n  rules:\n    - name: no-privileged\n      match:\n        any:\n          - resources:\n              kinds: [Pod]\n      validate:\n        message: "Privileged containers are not allowed."\n        pattern:\n          spec:\n            containers:\n              - =(securityContext):\n                  =(privileged): "false"',
        },
        {
          id: 'rt-admission-4',
          kind: 'open',
          bridge: 'Yes. Teams will push back on a new blocker, though.',
          interviewer:
            'You have forty policies in audit mode and three hundred violations. How do you get to enforce without being the team everyone hates?',
          modelAnswer:
            "I treat it as a migration with an owner for each step, not a switch.\n\nFirst, triage. I group violations by policy and by team using the policy reports, and rank by risk. Privileged pods and host mounts are an urgent security risk. A missing label is a hygiene issue. I enforce the high-risk policies first, because they have the highest payoff.\n\nSecond, make compliance cheap. Where a fix is mechanical, such as adding `seccompProfile` or default labels, I use mutation policies so teams get the compliant default for free, and publish a golden-path template that already passes. Every violation links to a doc with the exact fix.\n\nThird, exceptions. Some workloads legitimately break a rule, like a node agent that needs host access. I give a time-boxed, reviewed exception object, scoped to that workload and not to a whole namespace, so exceptions are visible and expire.\n\nFourth, rollout by namespace with a published date, warn first so developers see messages at kubectl apply time, then enforce. I'd track violations over time, the number of active exceptions, and deploy failures caused by policy, and aim for the last number being small and mostly caught in CI.",
          keyPoints: [
            'Triage violations by risk and enforce high-risk policies first',
            'Mutation and golden paths make compliance the default',
            'Scoped, time-boxed exceptions that are visible and expire',
            'Warn messages at apply time before enforcing, with published dates',
            'Measure violations, exceptions and policy-caused deploy failures',
          ],
        },
      ],
      takeaway:
        'Admission policy is the last gate, so run it highly available, exclude system namespaces, start in audit, and make compliance easy with mutation and templates before you enforce.',
    },

    // ───────────────────────── F. Policy in CI ─────────────────────────
    {
      id: 'rt-policy-ci',
      title: 'Policy in CI with Conftest and Checkov',
      level: 'core',
      setup:
        'The interviewer asks why you would check manifests and Terraform before they ever reach the cluster or the cloud account.',
      steps: [
        {
          id: 'rt-policy-ci-1',
          kind: 'open',
          interviewer:
            'You already run Kyverno at admission. Why also run Conftest and Checkov in CI, and where does each fit?',
          modelAnswer:
            "They catch the same class of mistakes at different times, and the cost of a fix is much lower earlier. A failed CI check shows a developer the problem in the pull request, with context, in minutes. A rejected admission request shows up at deploy time, often during an incident or a rollout.\n\nConftest runs Rego policies against structured config: Kubernetes manifests, rendered Helm output, Terraform plan JSON, Dockerfiles. Checkov is a scanner with a large built-in rule library for Terraform, CloudFormation, Kubernetes and Dockerfiles, so I get coverage like public S3 buckets or open security groups without writing rules. I use Checkov for broad baseline coverage and Conftest for custom organisation rules, such as required tags or approved base images.\n\nAdmission still matters because CI can be bypassed: someone applies by hand, a controller generates objects, or a pipeline is misconfigured. So CI gives fast feedback and admission is the guarantee. Ideally both read the same policy intent.\n\nI'd make CI checks blocking for high-severity findings, with documented suppressions that need a reason, and I'd track the pass rate, the number of suppressions and time to fix.",
          keyPoints: [
            'Earlier feedback is cheaper, in the pull request not at deploy',
            'Conftest runs custom Rego against structured config',
            'Checkov provides a large built-in rule library for IaC',
            'Admission is still needed because CI can be bypassed',
            'Blocking on high severity, with reasoned suppressions',
          ],
          code: {
            lang: 'bash',
            source:
              'terraform plan -out=tfplan\nterraform show -json tfplan > plan.json\ncheckov -f plan.json --framework terraform_plan\nconftest test --policy policy/ rendered/deployment.yaml',
          },
        },
        {
          id: 'rt-policy-ci-2',
          kind: 'mcq',
          bridge: 'Fine. Let me test where the scan input matters.',
          interviewer:
            'A module builds a security group from variables, so some values are only known at plan time. Which input gives Checkov the most accurate view of the resulting resources?',
          options: [
            {
              text: 'Scanning the raw .tf files only',
              why: 'Static scanning of source can miss values that depend on variables, modules and data sources. Checkov does attempt to evaluate some of these, but it is less complete than a plan.',
            },
            {
              text: 'Scanning the JSON output of terraform show for a plan',
              why: 'Correct. The plan JSON contains resolved values for what will be created, so computed ports and CIDRs are visible. The trade-off is that you need credentials and a plan step in the pipeline.',
            },
            {
              text: 'Scanning the state file in the remote backend',
              why: 'State describes what already exists, not what the pull request will change. It also contains sensitive values and should not be fed to scanners casually.',
            },
            {
              text: 'Scanning the cloud account after apply',
              why: 'That is posture monitoring, a good later layer, but it is after the risky resource exists.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-policy-ci-3',
          kind: 'code-fill',
          bridge: 'Good. Now write a small custom rule for your own standards.',
          interviewer: 'Fill in the Rego so Conftest rejects a Deployment that uses a container image tagged latest.',
          lang: 'text',
          template:
            'package main\nimport rego.v1\n\ndeny ___ msg ___ {\n  input.kind == "Deployment"\n  some c in input.spec.template.spec.containers\n  endswith(c.image, ":latest")\n  msg := sprintf("container %s uses the latest tag", [c.name])\n}',
          blanks: [['contains'], ['if']],
          explanation:
            'In current Rego, a multi-value rule is written as deny contains msg if { ... }. Conftest treats any deny result as a failure. Note this rule only catches an explicit :latest, so a second rule should reject images with no tag or digest.',
        },
        {
          id: 'rt-policy-ci-4',
          kind: 'code-bug',
          bridge: 'Good. Last, a pipeline someone proudly says is gated on security.',
          interviewer: 'The team claims this job blocks insecure Terraform. Click the line that stops it from ever failing the build.',
          code: {
            lang: 'yaml',
            source:
              'name: iac-scan\non: [pull_request]\njobs:\n  checkov:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: pip install checkov\n      - run: checkov -d infra/ --framework terraform --soft-fail\n      - run: echo "scan complete"',
          },
          bugLines: [9],
          explanation:
            '--soft-fail makes Checkov exit with code 0 even when checks fail, so the job always passes. The findings print in the log and nobody reads them. Remove it to gate the pull request, or use it deliberately for a short, tracked rollout period.',
          fixedSource:
            'name: iac-scan\non: [pull_request]\njobs:\n  checkov:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: pip install checkov\n      - run: checkov -d infra/ --framework terraform\n      - run: echo "scan complete"',
        },
      ],
      takeaway:
        'Use CI policy for fast feedback and admission for the guarantee. Scan plan output for accuracy, gate on exit codes, and never leave soft-fail on by accident.',
    },

    // ───────────────────────── G. Runtime detection ─────────────────────────
    {
      id: 'rt-falco',
      title: 'Runtime detection with Falco and eBPF',
      level: 'deep',
      setup:
        "Prevention controls are in place. The interviewer asks what you do when something gets past them.",
      steps: [
        {
          id: 'rt-falco-1',
          kind: 'open',
          interviewer:
            'Admission policy and NetworkPolicies are all in place. Why do you still need runtime detection, and how does Falco see what happens inside containers?',
          modelAnswer:
            "Prevention controls judge intent at deploy time. They can't see an attacker who exploits a legitimate app, or a supply-chain dependency that behaves badly after startup. Runtime detection watches behaviour on the node while workloads run.\n\nFalco hooks into the kernel with a driver, which today is usually the modern eBPF probe (the legacy kernel module and older eBPF probe exist, but check what your Falco version supports), and streams system calls such as process execs, file opens and network connects. It enriches them with container and Kubernetes metadata, like pod, namespace and image, then evaluates them against rules written as conditions on those events. Out of the box it flags things like a shell spawned in a container, a write below `/etc`, or a read of sensitive files.\n\nThe things I'd alert on for a normal web service: an interactive shell, a package manager running in a live container, an outbound connection to an address the service never uses, a read of the service account token path, and a process executed from a writable directory. Each is rare in healthy workloads, so signal is high.\n\nI'd ship alerts through Falcosidekick to Slack, a SIEM or an incident tool. One honest limit is that Falco detects and doesn't block, so response is a separate step. I'd measure the false-positive rate per rule and mean time from alert to containment.",
          keyPoints: [
            'Detects behaviour that deploy-time controls cannot see',
            'Kernel driver, module or eBPF, streams syscalls with Kubernetes metadata',
            'High-signal rules: shells, package managers, unexpected outbound, token reads',
            'Alerts routed through a forwarder to the SIEM or chat',
            'Detects rather than blocks, so response must be designed',
          ],
          code: {
            lang: 'bash',
            source:
              'helm repo add falcosecurity https://falcosecurity.github.io/charts\nhelm install falco falcosecurity/falco -n falco --create-namespace\nkubectl logs -n falco -l app.kubernetes.io/name=falco -f',
          },
        },
        {
          id: 'rt-falco-2',
          kind: 'code-fill',
          bridge: 'Good. Now write a rule yourself.',
          interviewer: 'Fill in the Falco rule so it alerts on an interactive shell started inside a container.',
          lang: 'yaml',
          template:
            '- rule: Shell spawned in workload container\n  desc: An interactive shell started in a running container\n  condition: spawned_process and container and proc.name in (bash, sh) and ___\n  output: "Shell in container (user=%user.name pod=%k8s.pod.name ns=%k8s.ns.name cmd=%proc.cmdline)"\n  priority: ___',
          blanks: [['proc.tty != 0', 'proc.tty!=0', 'proc.tty > 0'], ['WARNING', 'NOTICE', 'ERROR', 'CRITICAL']],
          explanation:
            'A shell attached to a terminal (proc.tty != 0) is what kubectl exec -it produces, which separates it from scripts that call sh in the normal course of business. Priority is a severity level that downstream routing uses. WARNING or higher is reasonable for an unexpected interactive shell in production.',
        },
        {
          id: 'rt-falco-3',
          kind: 'mcq',
          bridge: 'Yes. Now a mistake teams make a month after deploying it.',
          interviewer:
            'Falco is emitting thousands of alerts a day and the on-call has started muting the channel. What is the best response?',
          options: [
            {
              text: 'Disable the noisiest rules entirely',
              why: 'This removes the coverage the rule was meant to provide. Tuning should narrow a rule, not delete it.',
            },
            {
              text: 'Tune with exceptions scoped to known-good workloads, route by priority, and keep a small set of high-signal rules paging',
              why: 'Correct. Scoped exceptions keep the detection for everything else, and priority-based routing keeps pager noise low while lower-severity events remain searchable.',
            },
            {
              text: 'Lower the Falco log level so fewer events are printed',
              why: 'Log level controls Falco diagnostics, not which detections fire, and hiding output also hides true positives.',
            },
            {
              text: 'Only run Falco on a sample of nodes',
              why: 'An attacker lands wherever they land. Sampling means unmonitored nodes and unknown coverage.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-falco-4',
          kind: 'open',
          bridge: 'Good. Finally, let us close the loop from alert to action.',
          interviewer:
            'Falco fires "shell in container" and "unexpected outbound connection" for the same pod within a minute. What should happen next, automatically and by a human?',
          modelAnswer:
            "Two correlated alerts from one pod in a minute is a strong signal, so I would raise the severity and page, not just post to chat.\n\nAutomatically, in the first minute, I'd collect context into the ticket: pod, namespace, image digest, node, the service account, the process tree and the destination address. And I'd do a reversible containment step: apply a quarantine label so a pre-built deny-all NetworkPolicy cuts the pod off, without deleting it, since I need the evidence. I'd be careful with auto-containment on production workloads, so I'd start with it on a clear high-confidence rule and have a human approve the rest.\n\nBy a human: confirm if it's an engineer debugging or an attacker, check the audit log for who ran `kubectl exec`, review what the pod's identity could access, and decide whether to rotate credentials. If it is real, follow the incident runbook: preserve evidence, snapshot the node's disk, rotate secrets, then rebuild from a clean image.\n\nI'd measure time to detect, time to contain and the percentage of alerts with enough context to decide without digging. The recommendation is automate enrichment and reversible isolation, and keep destructive actions manual.",
          keyPoints: [
            'Correlate alerts and raise severity',
            'Auto-enrich the alert with pod, image, identity and process context',
            'Reversible containment such as a quarantine NetworkPolicy, not deletion',
            'Human verifies against audit logs who ran exec and what the identity could reach',
            'Preserve evidence, rotate credentials, rebuild from a clean image',
          ],
        },
      ],
      takeaway:
        'Falco watches behaviour the deploy-time controls cannot. Keep the rules high-signal, tune with scoped exceptions, and connect alerts to reversible containment and a human runbook.',
    },

    // ───────────────────────── H. Cloud posture ─────────────────────────
    {
      id: 'rt-posture',
      title: 'Cloud posture: GuardDuty, Security Hub and Config',
      level: 'warmup',
      setup:
        'The interviewer opens the AWS side: what watches the account itself, and how do the pieces differ?',
      steps: [
        {
          id: 'rt-posture-1',
          kind: 'open',
          interviewer:
            'Your company has thirty AWS accounts and no central view of security. How would you use GuardDuty, Security Hub and AWS Config together?',
          modelAnswer:
            "They answer different questions, so I would layer them under AWS Organizations.\n\nAWS Config records resource configuration and evaluates it against rules, such as whether an S3 bucket is encrypted or a security group allows 0.0.0.0/0 on SSH. That's posture: is it configured safely? GuardDuty is threat detection: it analyses CloudTrail events, VPC flow logs and DNS logs, and optionally EKS audit logs, for behaviour like credential exfiltration, crypto mining or calls from known-bad IPs. That's about what is happening. Security Hub is the aggregator: it collects findings from GuardDuty, Config, Inspector and others in a standard format, runs benchmark checks such as CIS or the AWS foundational standard, and gives one place to look.\n\nFor thirty accounts I'd delegate an administrator account for each service, auto-enable them for all current and new member accounts, and aggregate across regions. Then findings flow through EventBridge to a ticketing or paging tool, with severity thresholds.\n\nThe common failure is enabling everything and ignoring it. So I'd measure the number of open high-severity findings, the median age, and the percentage of accounts covered in every region.",
          keyPoints: [
            'Config for configuration compliance, GuardDuty for threat detection',
            'Security Hub aggregates findings and runs benchmark standards',
            'Delegated admin and auto-enable across the organization and regions',
            'Route findings through EventBridge with severity thresholds',
            'Measure open findings, age and coverage, not just enablement',
          ],
        },
        {
          id: 'rt-posture-2',
          kind: 'mcq',
          bridge: 'Good split. Now match a scenario to the right tool.',
          interviewer:
            'An EC2 instance starts making DNS lookups for a known cryptocurrency mining pool. Which service is most likely to raise a finding on its own, with no custom rules written?',
          options: [
            {
              text: 'AWS Config managed rules',
              why: 'Config evaluates resource configuration, such as encryption or open ports. It does not observe DNS queries or behaviour.',
            },
            {
              text: 'Amazon GuardDuty',
              why: 'Correct. GuardDuty analyses DNS logs, flow logs and CloudTrail with threat intelligence and anomaly detection, and has finding types for crypto-mining activity out of the box.',
            },
            {
              text: 'AWS CloudTrail',
              why: 'CloudTrail records API calls. It is an input to detection, and an instance DNS lookup is not an API call.',
            },
            {
              text: 'AWS KMS',
              why: 'KMS manages encryption keys and has no view of network behaviour.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-posture-3',
          kind: 'oneword',
          bridge: 'Right. Integration detail.',
          interviewer:
            'Security Hub normalises findings from different services into one JSON schema. What is the name of that format, an acronym ending in "Format"?',
          accepted: ['ASFF', 'AWS Security Finding Format'],
          explanation:
            'The AWS Security Finding Format (ASFF) is the common schema Security Hub uses, so findings from GuardDuty, Config, Inspector and partners can be filtered, routed and automated the same way.',
        },
        {
          id: 'rt-posture-4',
          kind: 'code-fill',
          bridge: 'Good. Finish by codifying one posture check.',
          interviewer: 'Fill in the Terraform for a managed Config rule that checks S3 buckets have server-side encryption.',
          lang: 'hcl',
          template:
            'resource "aws_config_config_rule" "s3_encrypted" {\n  name = "s3-bucket-sse-enabled"\n\n  source {\n    owner             = "___"\n    source_identifier = "S3_BUCKET_SERVER_SIDE_ENCRYPTION_ENABLED"\n  }\n\n  depends_on = [aws_config_configuration_recorder.main]\n}',
          blanks: [['AWS']],
          explanation:
            'Managed rules use owner AWS and a named source identifier. The rule needs a running configuration recorder, which is why the depends_on is there. Custom rules use owner CUSTOM_LAMBDA or CUSTOM_POLICY instead.',
        },
      ],
      takeaway:
        'Config checks how things are configured, GuardDuty watches for threats, and Security Hub aggregates both. Centralise with Organizations and measure what gets fixed, not what gets enabled.',
    },

    // ───────────────────────── I. KMS and encryption ─────────────────────────
    {
      id: 'rt-kms',
      title: 'Encryption at rest and in transit with KMS',
      level: 'core',
      setup:
        'The interviewer asks how you would encrypt customer data and what KMS does and does not protect you from.',
      steps: [
        {
          id: 'rt-kms-1',
          kind: 'open',
          interviewer:
            'You need to encrypt large customer documents with AWS KMS. How does envelope encryption work, and why not just call Encrypt on the document?',
          modelAnswer:
            "KMS keys never leave KMS, and the direct Encrypt API only accepts a small payload, up to 4 KB. So for real data I use envelope encryption. I call `GenerateDataKey`, and KMS returns a plaintext data key and a copy of it encrypted under the KMS key. I encrypt the document locally with the plaintext key using AES-GCM, store the ciphertext along with the encrypted data key, and discard the plaintext key from memory. To read, I call `Decrypt` on the encrypted key, then decrypt locally.\n\nThis is better for three reasons. Large data isn't sent over the network to KMS. A leaked data key exposes one object, not everything. And I get KMS access control and CloudTrail logging on every unwrap, so I know who decrypted what.\n\nI'd also set an encryption context, a key-value pair like the tenant ID, which is bound into the ciphertext as authenticated data and appears in CloudTrail. Decrypt fails if it doesn't match, which helps stop ciphertext being replayed across tenants.\n\nOperationally: enable automatic key rotation, scope the key policy tightly, and watch KMS request quotas, since a hot path calling KMS per object can get throttled. For S3, SSE-KMS with a bucket key reduces KMS calls. I'd measure KMS throttle errors and latency.",
          keyPoints: [
            'Encrypt API limited to small payloads, so use GenerateDataKey',
            'Encrypt locally with the data key, store the wrapped key alongside',
            'Per-object blast radius and a CloudTrail record on each decrypt',
            'Encryption context binds ciphertext to a tenant or purpose',
            'Rotation, key policy and quota or throttling awareness',
          ],
          code: {
            lang: 'python',
            source:
              'import boto3\nfrom cryptography.hazmat.primitives.ciphers.aead import AESGCM\nimport os\n\nkms = boto3.client("kms")\n\ndef encrypt_blob(plaintext: bytes, tenant_id: str):\n    dk = kms.generate_data_key(KeyId=KEY_ID, KeySpec="AES_256", EncryptionContext={"tenant": tenant_id})\n    nonce = os.urandom(12)\n    ciphertext = AESGCM(dk["Plaintext"]).encrypt(nonce, plaintext, tenant_id.encode())\n    return {"ct": ciphertext, "nonce": nonce, "edk": dk["CiphertextBlob"]}',
          },
        },
        {
          id: 'rt-kms-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate wrote their own version and it fails in production on larger files.',
          interviewer: 'Click the line that will break for documents of a few megabytes, and say what you would change.',
          code: {
            lang: 'python',
            source:
              'import boto3\n\nkms = boto3.client("kms")\n\ndef encrypt_blob(plaintext: bytes, tenant_id: str) -> bytes:\n    resp = kms.encrypt(KeyId=KEY_ID, Plaintext=plaintext, EncryptionContext={"tenant": tenant_id})\n    return resp["CiphertextBlob"]',
          },
          bugLines: [6],
          explanation:
            'The KMS Encrypt API accepts at most 4096 bytes of plaintext, so larger documents raise an error. Use envelope encryption: GenerateDataKey, encrypt locally with the data key, and store the encrypted data key with the ciphertext.',
          fixedSource:
            'import boto3\nfrom cryptography.hazmat.primitives.ciphers.aead import AESGCM\nimport os\n\nkms = boto3.client("kms")\n\ndef encrypt_blob(plaintext: bytes, tenant_id: str) -> dict:\n    dk = kms.generate_data_key(KeyId=KEY_ID, KeySpec="AES_256", EncryptionContext={"tenant": tenant_id})\n    nonce = os.urandom(12)\n    ct = AESGCM(dk["Plaintext"]).encrypt(nonce, plaintext, tenant_id.encode())\n    return {"ct": ct, "nonce": nonce, "edk": dk["CiphertextBlob"]}',
        },
        {
          id: 'rt-kms-3',
          kind: 'mcq',
          bridge: 'Good. Now access control, which is where KMS surprises people.',
          interviewer:
            'A role has an IAM policy allowing kms:Decrypt on a customer managed key, but the call is denied. What is the most likely cause?',
          options: [
            {
              text: 'The key policy does not allow the account or role, because KMS requires the key policy to permit access, directly or by delegating to IAM',
              why: 'Correct. For a customer managed key, the key policy is the root of authorization. If it does not enable IAM policies for the account or name the principal, an IAM allow alone is insufficient. Cross-account use needs both sides.',
            },
            {
              text: 'IAM policies cannot be used with KMS at all',
              why: 'IAM policies work with KMS, but only when the key policy allows access to be controlled through IAM.',
            },
            {
              text: 'Decrypt requires the key to be in the same region as the caller IP',
              why: 'Keys are regional resources, but the check is on the key region, not the caller IP, and this would not explain a denied authorization.',
            },
            {
              text: 'The data key has expired',
              why: 'Data keys do not expire. Wrapped keys remain valid until the KMS key is disabled or deleted.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'rt-kms-4',
          kind: 'code-fill',
          bridge: 'Finish by hardening the key definition.',
          interviewer: 'Fill in the Terraform for a customer managed key with automatic rotation and a deletion safety window.',
          lang: 'hcl',
          template:
            'resource "aws_kms_key" "data" {\n  description             = "customer documents"\n  ___                     = true\n  deletion_window_in_days = ___\n}',
          blanks: [['enable_key_rotation'], ['30', '14', '7', '10', '20', '15', '21', '25', '28']],
          explanation:
            'enable_key_rotation turns on automatic rotation of the key material for symmetric keys, without changing the key ID. The deletion window, between 7 and 30 days, gives you time to notice and cancel an accidental or malicious deletion. Longer is safer.',
        },
      ],
      takeaway:
        'Use envelope encryption for anything bigger than a few KB, bind data to a tenant with encryption context, and remember the key policy is the root of KMS authorization.',
    },

    // ───────────────────────── J. CloudTrail alerting ─────────────────────────
    {
      id: 'rt-cloudtrail',
      title: 'CloudTrail alerting and a tamper-resistant trail',
      level: 'core',
      setup:
        'The interviewer asks how you would notice, and later prove, that someone abused cloud credentials.',
      steps: [
        {
          id: 'rt-cloudtrail-1',
          kind: 'open',
          interviewer:
            'How would you set up CloudTrail so that you reliably record account activity, and which events would you alert on in near real time?',
          modelAnswer:
            "I would create an organization trail, multi-region, owned by the management or a dedicated security account, so new accounts and regions are covered automatically. Logs go to an S3 bucket in a separate log-archive account, with log file validation on, SSE-KMS, versioning and a bucket policy that stops member accounts deleting them. That separation matters because an attacker with admin in a workload account will try to turn off or wipe its own logs.\n\nManagement events are on by default in a trail. Data events, such as S3 object reads, are chargeable, so I'd enable them selectively for sensitive buckets.\n\nFor alerting I'd route events through EventBridge, or a CloudWatch Logs metric filter, to an alert channel. High-signal events: root account sign-in or use, console login without MFA, `StopLogging`, `DeleteTrail` or Config changes, IAM policy changes and access key creation, disabling or scheduling deletion of a KMS key, changes to security groups opening the world, and a GuardDuty finding being archived. Also the use of an access key from an unusual source.\n\nI'd test each alert by triggering it in a sandbox account, and measure the time from event to notification and the number of alerts that needed action.",
          keyPoints: [
            'Organization, multi-region trail to a separate log-archive account',
            'Log file validation, KMS, versioning and restricted deletion',
            'Selective data events because of cost',
            'Alert on root use, trail tampering, IAM and KMS changes, no-MFA logins',
            'Test alerts in a sandbox and track time to notify',
          ],
        },
        {
          id: 'rt-cloudtrail-2',
          kind: 'oneword',
          bridge: 'Good. A quick service name check.',
          interviewer:
            'Which AWS service would you use to match CloudTrail events by pattern, such as the StopLogging API call, and route them to an SNS topic or Lambda function?',
          accepted: ['EventBridge', 'Amazon EventBridge', 'CloudWatch Events'],
          explanation:
            'EventBridge (formerly CloudWatch Events) receives CloudTrail management events and matches them against event patterns, delivering matches to targets such as SNS, Lambda or an incident tool, typically within a short time of the API call.',
        },
        {
          id: 'rt-cloudtrail-3',
          kind: 'code-fill',
          bridge: 'Now create the trail itself.',
          interviewer: 'Fill in the flags for a multi-region trail with log file integrity validation.',
          lang: 'bash',
          template:
            'aws cloudtrail create-trail --name org-trail --s3-bucket-name acme-log-archive --___ --___',
          blanks: [['is-multi-region-trail'], ['enable-log-file-validation']],
          explanation:
            'is-multi-region-trail records API calls from all regions, so an attacker cannot hide in an unused region. enable-log-file-validation produces signed digest files that let you prove the log files were not modified or deleted after delivery.',
        },
        {
          id: 'rt-cloudtrail-4',
          kind: 'open',
          bridge: 'Good. Now suppose the attacker is already admin in a workload account.',
          interviewer:
            'You find a CloudTrail StopLogging call made by a role in a production account. What do you do, and what design choices would have limited the damage?',
          modelAnswer:
            "First I'd treat it as a likely compromise, not a mistake. I'd re-enable logging immediately, since the gap is the thing the attacker wants. Then I'd look at who called it: the role, the session, source IP and user agent, and I'd find the original credentials, for example an access key or an assumed role chain, and trace what that identity did before and after, using the organization trail and the log archive copy.\n\nContainment: revoke that identity's active sessions, rotate keys, and review what resources it created, such as new users, access keys, roles or open security groups. Then check GuardDuty for related findings.\n\nThe design choices that limit this: an organization trail that member accounts can't modify, so StopLogging in a workload account isn't possible at all, enforced with a service control policy that denies `cloudtrail:StopLogging` and `DeleteTrail`. A log archive in a separate account with deletion blocked, and log file validation so tampering is provable. Alerts on that API call. And least privilege, so a production role couldn't call it anyway.\n\nI'd measure how long the gap lasted, and afterwards check that the SCP is attached to every OU.",
          keyPoints: [
            'Treat tampering as compromise and restore logging first',
            'Trace the identity and session through the preserved log archive',
            'Revoke sessions and rotate credentials, review resources created',
            'SCPs deny StopLogging and DeleteTrail, organization trail is not editable by members',
            'Separate log archive account and log file validation',
          ],
          code: {
            lang: 'hcl',
            caption: 'Service control policy fragment',
            source:
              'data "aws_iam_policy_document" "protect_trail" {\n  statement {\n    effect    = "Deny"\n    actions   = ["cloudtrail:StopLogging", "cloudtrail:DeleteTrail", "cloudtrail:UpdateTrail"]\n    resources = ["*"]\n  }\n}',
          },
        },
      ],
      takeaway:
        'Centralise the trail outside the accounts it watches, make tampering provable and preventable with SCPs, and alert on the few API calls that signal an attacker covering tracks.',
    },

    // ───────────────────────── K. Isolating a compromised workload ─────────────────────────
    {
      id: 'rt-incident',
      title: 'Isolating a compromised workload',
      level: 'deep',
      setup:
        'Falco has just paged you. The interviewer plays the incident commander and asks what you do in the next thirty minutes.',
      steps: [
        {
          id: 'rt-incident-1',
          kind: 'open',
          interviewer:
            'A pod in production is confirmed to be running a reverse shell. You are the on-call engineer. How do you isolate it without destroying evidence or causing an outage?',
          modelAnswer:
            "My first instinct is not to delete the pod, because that destroys memory, process state and the filesystem I need to find out how they got in. I want to cut it off, keep it, and keep serving traffic.\n\nStep one: remove it from service and from its controller. Changing the pod's label so its Service and ReplicaSet selectors no longer match does both: traffic stops going to it, and the ReplicaSet starts a clean replacement, so capacity is preserved. Step two: apply a quarantine NetworkPolicy matching the new label that denies all ingress and egress, which kills the reverse shell's channel but leaves the pod alive for forensics. I would verify the connection really dropped, because some CNIs let already-established flows survive a new policy. I'd keep a pre-made manifest for this.\n\nStep three: capture evidence. Record the pod spec and logs, take a snapshot of the node volume, and cordon the node so nothing else is scheduled on it. If tooling allows it, capture memory and the process list.\n\nStep four: contain identity. Revoke or rotate whatever the pod could use, the service account token, secrets mounted in it, and any IAM role session, as the attacker has those.\n\nThen I investigate the entry point, rebuild from a clean image and write the timeline. I'd measure time to isolate and whether evidence survived.",
          keyPoints: [
            'Do not delete the pod, preserve memory and filesystem',
            'Relabel to leave Service and ReplicaSet selectors so a replacement starts',
            'Quarantine NetworkPolicy denying all ingress and egress',
            'Capture logs, spec, disk snapshot and cordon the node',
            'Revoke or rotate the identity and secrets the pod held',
          ],
          code: {
            lang: 'yaml',
            caption: 'Pre-made quarantine policy, selected by a label.',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: quarantine\n  namespace: shop\nspec:\n  podSelector:\n    matchLabels:\n      quarantine: "true"\n  policyTypes: [Ingress, Egress]',
          },
        },
        {
          id: 'rt-incident-2',
          kind: 'code-fill',
          bridge: 'Good plan. Show me the commands.',
          interviewer:
            'Fill in the commands to relabel the pod out of its Deployment and Service, adding the quarantine label, then cordon the node.',
          lang: 'bash',
          template:
            'kubectl ___ pod web-7d9c-xk2lp app=quarantine quarantine=true --overwrite\nkubectl ___ node ip-10-0-3-17.ec2.internal',
          blanks: [['label'], ['cordon']],
          explanation:
            'Overwriting the app label removes the pod from the Service endpoints and from the ReplicaSet selector, so the controller creates a replacement while the original stays running. The quarantine label then matches the deny-all NetworkPolicy. Cordon stops new pods from landing on a node you may need to inspect.',
        },
        {
          id: 'rt-incident-3',
          kind: 'mcq',
          bridge: 'Now the cloud side. The pod ran with an IAM role through IRSA.',
          interviewer:
            'The attacker may have copied the pod temporary AWS credentials. What is the right way to cut off those already-issued credentials?',
          options: [
            {
              text: 'Delete the Kubernetes service account',
              why: 'This prevents future token requests, but credentials the attacker already obtained remain valid until they expire.',
            },
            {
              text: 'Attach an inline deny policy to the role conditioned on aws:TokenIssueTime being before now, which invalidates existing sessions, then fix the trust and permissions',
              why: 'Correct. IAM has no kill switch for a single session, but a deny keyed on the token issue time (the console Revoke active sessions action does this) blocks all earlier sessions while allowing new ones.',
            },
            {
              text: 'Wait, because the credentials expire on their own and the exposure is small',
              why: 'Session credentials can last up to the role maximum, which may be hours, and an attacker can do a lot in that time.',
            },
            {
              text: 'Restart the node',
              why: 'Restarting a node does nothing to credentials that were already copied off it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-incident-4',
          kind: 'open',
          bridge: 'Good. After the fire, the review.',
          interviewer:
            'Two weeks later, leadership asks how you know it will go better next time. What incident-readiness work would you have in place?',
          modelAnswer:
            "I'd focus on what makes the first thirty minutes fast, and prove it by practice.\n\nLogging first, because I can't investigate what I didn't record. Kubernetes audit logs enabled and shipped off-cluster, CloudTrail in a separate account, Falco alerts, VPC flow logs and application logs, all retained long enough, with time sync. I'd check I can answer a question like who ran `kubectl exec` into that pod.\n\nAccess for forensics: a break-glass role for the security team to read logs, snapshot volumes and attach debug containers, that's audited and normally unused, so responders aren't requesting permissions mid-incident.\n\nPre-built containment: the quarantine policy, a runbook with exact commands, and a script to revoke IAM sessions. Also a way to rebuild: images from a trusted pipeline, so we can redeploy known-good artifacts and rotate secrets quickly.\n\nThen rehearsal. A game day: open a shell in a pod, curl an external host, and see whether Falco alerts, the right person is paged, and isolation takes minutes. The numbers I'd bring back are time to detect, time to isolate, and the gaps found, each with an owner. The recommendation is to run it quarterly and fix what it finds.",
          keyPoints: [
            'Audit logs, cloud logs and runtime alerts shipped off-cluster and retained',
            'Break-glass forensic access that is audited',
            'Pre-built quarantine policy, runbooks and credential revocation scripts',
            'Ability to rebuild from trusted images and rotate secrets',
            'Game days measuring time to detect and isolate',
          ],
        },
      ],
      takeaway:
        'Isolate rather than delete: relabel, quarantine with a deny-all policy, snapshot, then revoke the identity the pod held. Rehearse it so the first thirty minutes are scripted.',
    },

    // ───────────────────────── L. Audit logging ─────────────────────────
    {
      id: 'rt-audit',
      title: 'Kubernetes audit logging and forensic access',
      level: 'deep',
      setup:
        'The interviewer wants to know whether you can reconstruct who did what in the cluster after the fact.',
      steps: [
        {
          id: 'rt-audit-1',
          kind: 'open',
          interviewer:
            'After an incident you need to know who ran kubectl exec into a pod and what they read. What do you need to have configured beforehand, and how do you design the audit policy?',
          modelAnswer:
            "The API server audit log is the source for this. It must be enabled before the incident, and shipped off the control plane, because on managed clusters like EKS it only exists if you turn on the audit log type and send it to CloudWatch.\n\nThe audit policy sets how much detail to record per request. The levels are `None`, `Metadata`, `Request` and `RequestResponse`, and the first matching rule wins, so rule order is important. My design: drop noisy, low-value traffic, like kube-proxy watches and health checks, using `None`. Record `Metadata` as the baseline, which gives user, verb, resource and time without bodies. Use `Request` or `RequestResponse` for sensitive changes, like RBAC objects and pod exec or attach. And I'd keep secrets, configmaps and tokens at `Metadata` only, since higher levels would write secret values into the log.\n\nExec itself appears as a request to the pods/exec subresource, so I can answer who and when. The commands typed inside aren't in audit logs, which is where runtime tools like Falco come in.\n\nI'd measure log volume and cost, retention, and test it with a query: find all exec calls in the last day, by user.",
          keyPoints: [
            'Enable audit logging and ship it off the control plane before an incident',
            'Levels None, Metadata, Request and RequestResponse, first match wins',
            'Drop noisy requests, higher detail only for sensitive operations',
            'Secrets at Metadata only so values are not logged',
            'Exec shows up as pods/exec but typed commands need runtime tooling',
          ],
        },
        {
          id: 'rt-audit-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a policy from a colleague who wants maximum visibility.',
          interviewer: 'Click the line that creates a security problem of its own.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: audit.k8s.io/v1\nkind: Policy\nomitStages: ["RequestReceived"]\nrules:\n  - level: None\n    users: ["system:kube-proxy"]\n    verbs: ["watch"]\n  - level: RequestResponse\n    resources:\n      - group: ""\n        resources: ["secrets"]\n  - level: Metadata',
          },
          bugLines: [8],
          explanation:
            'RequestResponse records both request and response bodies. For secrets, that writes the secret values into the audit log, which is typically readable by far more people and systems than the secrets themselves. Use Metadata for secrets, configmaps and tokens.',
          fixedSource:
            'apiVersion: audit.k8s.io/v1\nkind: Policy\nomitStages: ["RequestReceived"]\nrules:\n  - level: None\n    users: ["system:kube-proxy"]\n    verbs: ["watch"]\n  - level: Metadata\n    resources:\n      - group: ""\n        resources: ["secrets"]\n  - level: Metadata',
        },
        {
          id: 'rt-audit-3',
          kind: 'mcq',
          bridge: 'Yes. And ordering is the other trap.',
          interviewer:
            'An audit policy lists a catch-all rule with level Metadata first, then a later rule with level RequestResponse for RBAC changes. What is the outcome for RBAC changes?',
          options: [
            {
              text: 'They are logged at RequestResponse, because the most detailed level always wins',
              why: 'Audit rules are not merged by detail. Evaluation stops at the first rule that matches.',
            },
            {
              text: 'They are logged at Metadata, because the first matching rule is applied and the later rule is never reached',
              why: 'Correct. The API server applies the first matching rule, so a catch-all at the top shadows every more specific rule below it. Specific rules go first, the catch-all last.',
            },
            {
              text: 'They are logged twice, once per matching rule',
              why: 'Each request produces its audit events once, at the level of the first matching rule.',
            },
            {
              text: 'The API server refuses to start with the policy',
              why: 'The policy is valid. It just does not do what the author intended.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rt-audit-4',
          kind: 'open',
          bridge: 'Good. Last: how do you make sure responders can use this data under pressure?',
          interviewer:
            'The logs exist. How do you make them useful and safe for forensic work, including who is allowed to read them?',
          modelAnswer:
            "Usable means searchable and correlated. I'd ship audit logs to a central store, CloudWatch Logs Insights, OpenSearch or a SIEM, parse them into fields like user, verb, resource, namespace and source IP, and save the queries I will need: all `pods/exec` calls, all changes to RBAC objects, access to secrets by identity, and activity by a given service account. And I'd join them with CloudTrail, because the Kubernetes identity usually maps to an IAM principal. The `authenticator` log helps with that mapping on EKS.\n\nSafe means the data is trustworthy and access is controlled. Logs go to storage that cluster admins can't alter, such as a separate account bucket with object lock or versioning, because an attacker with cluster-admin will try to erase their tracks. Retention is set by compliance and by how long it takes you to notice an incident, often months.\n\nFor access, audit logs contain usernames, IPs and sometimes request bodies, so read access is limited to the security team, with a break-glass role for responders and access itself logged.\n\nI'd verify with a drill: pick an action from yesterday and see how fast someone can find the actor, and I'd monitor for gaps in log delivery.",
          keyPoints: [
            'Central searchable store with parsed fields and saved queries',
            'Correlate Kubernetes identity with the cloud principal',
            'Immutable, separately owned storage so admins cannot erase logs',
            'Retention sized to detection time and compliance',
            'Restricted read access, break-glass for responders, monitor delivery gaps',
          ],
        },
      ],
      takeaway:
        'Audit logging must exist before the incident, off the control plane, with specific rules before the catch-all and secrets at Metadata. Store it where admins cannot rewrite it.',
    },

    // ───────────────────────── M. ValidatingAdmissionPolicy ─────────────────────────
    {
      id: 'rt-vap',
      title: 'Built-in ValidatingAdmissionPolicy with CEL',
      level: 'core',
      setup:
        'The interviewer asks whether you really need a webhook-based policy engine for simple guardrails.',
      steps: [
        {
          id: 'rt-vap-1',
          kind: 'open',
          interviewer:
            'Your platform team runs Kyverno just to enforce a handful of simple rules, and its webhook outage already blocked a deploy once. Is there a built-in alternative, and when would you still keep Kyverno or Gatekeeper?',
          modelAnswer:
            "Yes, ValidatingAdmissionPolicy. It went GA in Kubernetes 1.30, so check your cluster version. You write the rule as a CEL expression in a `ValidatingAdmissionPolicy`, then attach it with a `ValidatingAdmissionPolicyBinding` that chooses namespaces and the actions: `Deny`, `Warn` or `Audit`. It runs inside the API server, so there is no webhook pod to keep alive, no network hop, and no deadlock where the policy engine can't start because it blocks itself.\n\nI'd use it for the simple, high-value checks: required labels, no `hostNetwork`, replica limits, approved registry prefixes. The expression sees `object`, `oldObject` and `params`, and I can parameterise one policy with a ConfigMap or CRD so teams don't copy it.\n\nI'd keep Kyverno or Gatekeeper when I need things in-tree CEL can't do: verifying image signatures, calling external data, generating resources such as a default NetworkPolicy per namespace, or rich policy reports and exception workflows. Mutation in-tree is newer, so check what your version supports before relying on it.\n\nMy recommendation is built-in policy for the basics, so the critical path has no extra component, and an engine only for what it uniquely provides. I'd roll out with `Audit` and `Warn` first and watch the audit annotations.",
          keyPoints: [
            'Policy and Binding objects with CEL, evaluated inside the API server',
            'GA in 1.30, so no webhook availability risk',
            'validationActions Deny, Warn and Audit allow a safe rollout',
            'Cannot verify signatures, fetch external data or generate resources',
            'Keep an engine only for what the built-in cannot do',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicy\nmetadata:\n  name: approved-registry\nspec:\n  failurePolicy: Fail\n  matchConstraints:\n    resourceRules:\n      - apiGroups: ["apps"]\n        apiVersions: ["v1"]\n        operations: ["CREATE", "UPDATE"]\n        resources: ["deployments"]\n  validations:\n    - expression: "object.spec.template.spec.containers.all(c, c.image.startsWith(\'registry.example.com/\'))"\n      message: "Images must come from registry.example.com."\n---\napiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicyBinding\nmetadata:\n  name: approved-registry-prod\nspec:\n  policyName: approved-registry\n  validationActions: ["Warn", "Audit"]\n  matchResources:\n    namespaceSelector:\n      matchLabels:\n        env: prod',
          },
        },
        {
          id: 'rt-vap-2',
          kind: 'mcq',
          bridge: 'Fair. Now a gotcha with how you roll it out.',
          interviewer:
            'You create a ValidatingAdmissionPolicy and nothing is ever rejected, even though a test deployment clearly violates it. What is the most likely cause?',
          options: [
            {
              text: 'There is no ValidatingAdmissionPolicyBinding, or its validationActions lacks Deny',
              why: 'Correct. A policy does nothing until a binding references it, and only bindings with Deny block requests. Warn and Audit just report.',
            },
            {
              text: 'CEL expressions are advisory and never reject requests',
              why: 'A false expression with a Deny action rejects the request. CEL itself is not advisory.',
            },
            {
              text: 'The API server needs a restart after a policy is created',
              why: 'Policies and bindings are picked up dynamically, with only a short delay.',
            },
            {
              text: 'Policies only apply to Pods, not Deployments',
              why: 'matchConstraints decides the kinds, and you can match any resource, including Deployments.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'rt-vap-3',
          kind: 'oneword',
          bridge: 'Right. One vocabulary check.',
          interviewer:
            'The C in CEL, the language used in these policy expressions, stands for what word?',
          accepted: ['Common', 'Common Expression Language'],
          explanation:
            'CEL is the Common Expression Language, a small, non-Turing-complete expression language. That limit is deliberate: the API server can bound its cost, so a policy cannot hang admission with an unbounded loop.',
        },
      ],
      takeaway:
        'Use built-in ValidatingAdmissionPolicy for simple guardrails with no webhook to fail, and keep a policy engine for signatures, generation and external data. A policy without a binding that has Deny enforces nothing.',
    },

    // ───────────────────────── N. etcd encryption ─────────────────────────
    {
      id: 'rt-etcd',
      title: 'Encrypting Secrets at rest in etcd',
      level: 'core',
      setup:
        'The interviewer asks about a stolen etcd backup and what Kubernetes Secrets really protect.',
      steps: [
        {
          id: 'rt-etcd-1',
          kind: 'open',
          interviewer:
            'Someone says Kubernetes Secrets are safe because they are base64 encoded. An etcd snapshot has just leaked. What is exposed, and how do you set up encryption at rest properly?',
          modelAnswer:
            "Base64 is an encoding, not protection, so by default every Secret in that snapshot is readable in plain text. Encryption at rest is a separate API server feature.\n\nYou give the API server an `EncryptionConfiguration` through `--encryption-provider-config`, listing the resources to encrypt, usually `secrets`, and an ordered list of providers. The first provider is used to write, and all listed providers are tried for reads, so `identity` (no encryption) goes last, only to read old data during migration. `aescbc` or `aesgcm` use a static key in a file on the control plane, so a control-plane compromise leaks the key. The better option is the `kms` provider (v2 is the one to use), which wraps data keys with a key in an external KMS, so the snapshot alone is useless and every unwrap is auditable.\n\nAfter enabling it, existing Secrets stay plaintext until rewritten, so I run a get-and-replace over all Secrets and then verify with etcdctl that the stored value starts with the provider prefix. On managed services like EKS, envelope encryption is a cluster setting; check your version and whether it is on by default and with whose key.\n\nIt doesn't protect against someone with RBAC read on Secrets, since the API server decrypts for them. So I'd pair it with tight RBAC, and measure the share of clusters verified encrypted.",
          keyPoints: [
            'Base64 is not encryption, so an etcd snapshot exposes Secrets by default',
            'EncryptionConfiguration with ordered providers, first one writes',
            'Prefer the KMS provider over static keys on the control plane disk',
            'Existing Secrets must be rewritten and then verified in etcd',
            'Does not protect against API read access, so RBAC still matters',
          ],
          code: {
            lang: 'bash',
            caption: 'Rewrite every Secret so it is stored with the new provider, then check one in etcd.',
            source:
              'kubectl get secrets --all-namespaces -o json | kubectl replace -f -\nETCDCTL_API=3 etcdctl get /registry/secrets/default/my-secret | hexdump -C | head',
          },
        },
        {
          id: 'rt-etcd-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate enabled it and claims it is done, yet the snapshot still shows plaintext.',
          interviewer: 'Click the line that stops new Secrets from being encrypted.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apiserver.config.k8s.io/v1\nkind: EncryptionConfiguration\nresources:\n  - resources: ["secrets"]\n    providers:\n      - identity: {}\n      - aescbc:\n          keys:\n            - name: key1\n              secret: <BASE64_32_BYTE_KEY>',
          },
          bugLines: [6],
          explanation:
            'The first provider in the list is used for writes. With identity first, new Secrets are stored unencrypted, and the aescbc provider is only tried when reading. Put the real provider first and keep identity last, if at all, to read legacy data.',
          fixedSource:
            'apiVersion: apiserver.config.k8s.io/v1\nkind: EncryptionConfiguration\nresources:\n  - resources: ["secrets"]\n    providers:\n      - aescbc:\n          keys:\n            - name: key1\n              secret: <BASE64_32_BYTE_KEY>\n      - identity: {}',
        },
        {
          id: 'rt-etcd-3',
          kind: 'mcq',
          bridge: 'Yes. Now what this does and does not buy you.',
          interviewer:
            'With KMS-provider encryption on, which attack is still fully possible?',
          options: [
            {
              text: 'A user with get on secrets in the namespace reading the values through the API',
              why: 'Correct. The API server decrypts transparently for any authorised caller, so RBAC is the control here, not at-rest encryption.',
            },
            {
              text: 'Reading Secret values from a stolen etcd disk snapshot',
              why: 'This is exactly what at-rest encryption defends against, provided the KMS key is not available to the thief.',
            },
            {
              text: 'Reading Secret values from an etcd backup copied to object storage',
              why: 'Same case as a snapshot: the stored values are ciphertext without access to the KMS key.',
            },
            {
              text: 'Reading Secrets from a raw copy of the etcd data directory by someone with no cluster access',
              why: 'Offline disk access is the threat model for encryption at rest, so the values stay protected.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Base64 protects nothing. Configure EncryptionConfiguration with the real provider first, prefer KMS, rewrite existing Secrets, verify in etcd, and keep RBAC tight because the API still decrypts.',
    },

    // ───────────────────────── O. Metadata service and pod identity ─────────────────────────
    {
      id: 'rt-imds',
      title: 'Metadata service, IRSA trust and pod credentials',
      level: 'deep',
      setup:
        'The interviewer walks through the classic cloud attack path: a bug in an app turns into stolen cloud credentials.',
      steps: [
        {
          id: 'rt-imds-1',
          kind: 'open',
          interviewer:
            'An SSRF bug in a web app running on an EKS node lets an attacker make the server fetch arbitrary URLs. What can they reach, and what do you change to make that bug much less valuable?',
          modelAnswer:
            "The first target is the instance metadata service at `169.254.169.254`. With IMDSv1 a plain GET returns the node role's temporary credentials, and with those the attacker acts as the node, which is often very broad. The 2019 Capital One breach followed this shape.\n\nFixes, layered. Require IMDSv2: it needs a PUT to get a session token and then a header on later requests, which a simple SSRF that can only issue GETs can't do. Set the hop limit to 1 so a request from inside a pod, which adds a network hop, can't reach it. Be aware that this breaks pods that legitimately read IMDS, so test first.\n\nThen make the node role boring. Pods get their own identity through IRSA or EKS Pod Identity, scoped per service account, so a stolen pod credential is narrow. Add a NetworkPolicy egress rule blocking the metadata address as a second layer.\n\nFinally the app: validate and allow-list outbound URLs, resolve DNS once and pin the IP to avoid rebinding, and block link-local and private ranges.\n\nI'd verify by running curl to the metadata address from a test pod and expecting a timeout, and use a config rule to flag instances without `HttpTokens: required`.",
          keyPoints: [
            'SSRF reaches the metadata service and steals node role credentials',
            'Require IMDSv2 and hop limit 1, testing for pods that need IMDS',
            'Per-pod identity via IRSA or Pod Identity so the node role stays small',
            'Egress block as a second layer, plus URL allow-listing in the app',
            'Verify from a pod and audit instances for HttpTokens required',
          ],
          code: {
            lang: 'bash',
            source:
              'aws ec2 modify-instance-metadata-options --instance-id i-0abc123 --http-tokens required --http-put-response-hop-limit 1 --http-endpoint enabled',
          },
        },
        {
          id: 'rt-imds-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the command that enforces it on an instance.',
          interviewer: 'Fill in the flags to require IMDSv2 tokens and limit the response hop count so pods cannot reach it.',
          lang: 'bash',
          template:
            'aws ec2 modify-instance-metadata-options --instance-id i-0abc123 --http-tokens ___ --http-put-response-hop-limit ___',
          blanks: [['required'], ['1']],
          explanation:
            'http-tokens required turns off IMDSv1 and forces the token flow. A hop limit of 1 stops the PUT response from crossing the extra hop into a container network namespace, so pods using default overlay networking cannot get a token. Workloads that must use IMDS need a deliberate exception.',
        },
        {
          id: 'rt-imds-3',
          kind: 'mcq',
          bridge: 'Now IRSA itself, which has its own common misconfiguration.',
          interviewer:
            'An IRSA role trust policy only checks that the OIDC provider is your cluster and that the audience is sts.amazonaws.com. What is the risk?',
          options: [
            {
              text: 'Any service account in the cluster can assume the role, because the sub claim was never restricted',
              why: 'Correct. The trust policy should also pin the OIDC provider sub condition to system:serviceaccount:namespace:name. Without it, anyone who can create a pod and service account can assume the role.',
            },
            {
              text: 'The role can only be assumed from outside the cluster',
              why: 'Nothing in the policy makes it external. The missing condition makes it too permissive, not unreachable.',
            },
            {
              text: 'Tokens never expire',
              why: 'Projected service account tokens are short-lived and the STS credentials have their own expiry.',
            },
            {
              text: 'There is no risk, because the audience check is enough',
              why: 'The audience only says the token was meant for STS. It says nothing about which service account holds it.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'SSRF to metadata is the textbook path to cloud credentials: require IMDSv2 with hop limit 1, give pods their own narrowly scoped identity, and pin IRSA trust to a specific service account.',
    },

    // ───────────────────────── P. Triage at 3am ─────────────────────────
    {
      id: 'rt-triage',
      title: 'Triaging a cryptomining finding at 3am',
      level: 'deep',
      setup:
        'You are on call. A GuardDuty finding for cryptocurrency activity on an EKS worker node just paged you.',
      steps: [
        {
          id: 'rt-triage-1',
          kind: 'open',
          interviewer:
            'GuardDuty reports DNS lookups for a mining pool from one of your EKS nodes. It is 3am. What do you check first, and in what order?',
          modelAnswer:
            "First, confirm it is real and find the workload, because the finding names an instance, not a pod. I'd check the finding details for the instance, the domain and the time, then find what is burning CPU: `kubectl top pods -A --sort-by=cpu`, or on the node `crictl ps` plus `top`. Cryptominers are rarely subtle about CPU.\n\nSecond, scope the blast radius before touching anything. Which image digest and who deployed it, from the audit log? Does the pod have a service account token or IAM role, and what can it reach? Check for other pods on the same node and other nodes resolving the same domain, using DNS query logs.\n\nThird, contain without destroying evidence. Relabel into the quarantine policy, cordon the node, and keep the pod. A deny policy may not cut connections that are already established on every CNI, so I'd verify the traffic actually stopped.\n\nFourth, find the entry point, because the miner is the symptom. The usual suspects are an exposed dashboard or API with no auth, a vulnerable public app, a compromised image or dependency, and leaked credentials. I'd review recent audit events for unusual creates and exec calls.\n\nThen rotate whatever that pod could use, rebuild from a clean image, and add a guard against the entry point. I'd record time to contain.",
          keyPoints: [
            'Map the instance-level finding to a pod using CPU and process data',
            'Scope identity, image provenance and other affected nodes before acting',
            'Contain by quarantine and cordon, and verify traffic really stopped',
            'Find the entry point, since the miner is only the symptom',
            'Rotate credentials, rebuild clean and close the entry path',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl top pods -A --sort-by=cpu | tail\nkubectl get pod -n shop web-7d9c-xk2lp -o jsonpath=\'{.status.containerStatuses[*].imageID}\'\nkubectl cordon ip-10-0-3-17.ec2.internal',
          },
        },
        {
          id: 'rt-triage-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see you find the culprit fast.',
          interviewer: 'Fill in the flag value to list pods across all namespaces ordered by CPU use.',
          lang: 'bash',
          template:
            'kubectl top pods -A --sort-by=___',
          blanks: [['cpu']],
          explanation:
            'kubectl top needs metrics-server installed. Sorting by cpu puts the busiest pods at the end of the list, so pipe through tail to see the top consumers. A miner usually pins a core or more.',
        },
        {
          id: 'rt-triage-3',
          kind: 'mcq',
          bridge: 'Last judgment call.',
          interviewer:
            'The pod is clearly running a miner and your teammate wants to delete the pod and the Deployment right now to stop the cost. What is the best reply?',
          options: [
            {
              text: 'Go ahead, the miner is the incident and deleting it ends it',
              why: 'Deleting removes the evidence of how they got in, and the same entry point will be exploited again by the replacement pod.',
            },
            {
              text: 'Isolate first with a quarantine label and deny-all policy, preserve evidence, then rebuild after finding the entry point',
              why: 'Correct. Cost stops once the pod is cut off from the pool, while the pod, its logs and the image digest stay available to find the real entry point.',
            },
            {
              text: 'Ignore it until morning since mining only costs money',
              why: 'A miner means someone ran code on your infrastructure, and the same access can read secrets and credentials.',
            },
            {
              text: 'Reboot the node to clear it',
              why: 'A reboot destroys volatile evidence and does nothing about the entry point or any credentials already stolen.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'The miner is the symptom. Map the finding to a pod, scope identity and blast radius, isolate without deleting, then hunt the entry point before rebuilding and rotating credentials.',
    },
  ],
}
