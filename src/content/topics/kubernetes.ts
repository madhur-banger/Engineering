import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'kubernetes',
  number: 8,
  title: 'Kubernetes',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '☸️',
  blurb: 'Control plane, scheduling, networking, probes, scaling.',
  chains: [
    // ───────────────────────── A. kubectl apply walkthrough ─────────────────────────
    {
      id: 'k8s-apply-flow',
      title: 'What happens when you kubectl apply a Deployment',
      level: 'core',
      setup:
        'You are interviewing for a platform engineer role. The interviewer wants to know whether Kubernetes is a black box to you or whether you can trace a request through the control plane.',
      steps: [
        {
          id: 'k8s-apply-flow-1',
          kind: 'open',
          interviewer:
            'You run kubectl apply -f deployment.yaml for a new Deployment with three replicas. Walk me through, component by component, what happens until traffic can reach a running pod.',
          modelAnswer:
            "kubectl sends the manifest to the **kube-apiserver**, which authenticates and authorizes me, runs mutating admission, validates the schema, runs validating admission, and only then persists the object to **etcd**. The API server is the only component that talks to etcd.\n\nEverything after that is controllers watching the API server. The Deployment controller, inside kube-controller-manager, sees the new Deployment and creates a ReplicaSet. The ReplicaSet controller sees it and creates three Pod objects. Those pods have no `nodeName` yet, so the **scheduler** picks them up, filters out nodes that can't fit them, scores the rest, and binds each pod by writing the node name back.\n\nThe **kubelet** on that node sees a pod bound to it, asks the container runtime through CRI to pull the image and start the containers, and the CNI plugin wires up the pod network. The kubelet runs probes and reports status. Once the pod is Ready, the EndpointSlice controller adds it to the Service's endpoints, and **kube-proxy** on each node updates its rules so traffic can reach it.\n\nThe key idea is that nothing calls anything else directly. Each component watches desired state and reconciles toward it.",
          keyPoints: [
            'API server does authn, authz, admission, then writes to etcd',
            'Deployment controller creates a ReplicaSet, which creates Pods',
            'Scheduler binds unscheduled pods to nodes (filter, then score)',
            'Kubelet and the container runtime start containers; CNI sets up networking',
            'Ready pods get added to EndpointSlices and kube-proxy programs rules',
            'Components communicate by watching the API server, not by calling each other',
          ],
          code: {
            lang: 'bash',
            caption: 'Watching each stage happen.',
            source:
              'kubectl apply -f deployment.yaml\nkubectl get rs,pods -l app=api -w\nkubectl get events --sort-by=.metadata.creationTimestamp\nkubectl get endpointslices -l kubernetes.io/service-name=api',
          },
        },
        {
          id: 'k8s-apply-flow-2',
          kind: 'oneword',
          bridge: "Good, that is the full chain. Let me check you know who owns the state.",
          interviewer:
            'Which single control-plane component is the only one that reads and writes etcd directly?',
          accepted: ['kube-apiserver', 'apiserver', 'api server', 'the api server', 'kube apiserver'],
          explanation:
            'The kube-apiserver is the only component that talks to etcd. The scheduler, controllers and kubelets all go through the API server, which gives one place for authentication, authorization, admission and auditing.',
        },
        {
          id: 'k8s-apply-flow-3',
          kind: 'mcq',
          bridge: 'Right. Now a symptom, and I want you to name who made the decision.',
          interviewer:
            "A new pod sits in Pending, and kubectl describe shows the event: 0/5 nodes are available: 5 Insufficient memory. Which component produced that message?",
          options: [
            {
              text: 'The kubelet on one of the nodes',
              why: 'The kubelet only acts after a pod has been bound to its node. A Pending pod with no node has not reached any kubelet yet.',
            },
            {
              text: 'kube-controller-manager',
              why: 'Controllers create the pod objects, but they do not choose nodes. Placement is the scheduler job.',
            },
            {
              text: 'kube-scheduler',
              why: 'The scheduler tried to filter all five nodes against the pod resource requests, none fit, and it recorded a FailedScheduling event.',
            },
            {
              text: 'kube-proxy',
              why: 'kube-proxy programs Service routing rules on nodes. It plays no part in deciding where pods run.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'k8s-apply-flow-4',
          kind: 'open',
          bridge: 'Exactly. Last one: think about blast radius.',
          interviewer:
            'The scheduler and controller manager both crash and stay down for ten minutes. What happens to the running application, and what can you not do during that time?',
          modelAnswer:
            "Running workloads keep running. The kubelet already has the pod specs and keeps the containers alive, restarts crashed ones per the restart policy, and runs probes. kube-proxy rules stay in place and traffic keeps flowing. The data plane does not depend on the scheduler or controller manager.\n\nWhat stops is reconciliation. No new pods get placed, so a pending pod stays pending. No ReplicaSet controller means a deleted pod is not replaced, and a node that dies is not noticed, so its pods are not rescheduled elsewhere. HPA scaling and rollouts stall too, because they are driven by those controllers.\n\nI would contrast that with an etcd or API server outage. If the API server is gone, running pods still run, but kubelets cannot report status and nothing can change. If etcd loses quorum, the cluster stops accepting writes entirely.\n\nSo in production I run three or five control-plane replicas with leader election for the scheduler and controller manager, back up etcd regularly, and alert on scheduler and controller manager leader loss and on pending-pod age. On EKS the provider runs this for me, but the failure model is the same.",
          keyPoints: [
            'Running pods and Service routing keep working without the scheduler or controllers',
            'No new placement, no replacement of dead pods, no rescheduling off failed nodes',
            'Rollouts and autoscaling stall because controllers drive them',
            'Contrasts with API server and etcd quorum loss',
            'Control-plane HA with leader election, etcd backups, alerts on pending age',
          ],
        },
      ],
      takeaway:
        'Kubernetes is a set of independent control loops reading and writing desired state through the API server. Knowing which loop owns which step is how you debug a stuck rollout.',
    },

    // ───────────────────────── B. Rolling updates ─────────────────────────
    {
      id: 'k8s-rolling-update',
      title: 'Rolling updates, maxSurge and maxUnavailable',
      level: 'warmup',
      setup:
        'A fintech runs a four-replica API on Kubernetes. Deploys currently cause a short burst of errors and the interviewer wants you to fix the rollout behaviour.',
      steps: [
        {
          id: 'k8s-rolling-update-1',
          kind: 'open',
          interviewer:
            'Every deploy of our four-replica API causes a few seconds of 503s. We use the default RollingUpdate strategy. How do maxSurge and maxUnavailable work, and what would you set?',
          modelAnswer:
            "A Deployment rollout creates a new ReplicaSet and shifts pods from the old one. **maxSurge** is how many pods above the desired count can exist during the rollout. **maxUnavailable** is how many pods below the desired count may be unavailable. Both accept an absolute number or a percentage, and both default to 25 percent. Surge rounds up and unavailable rounds down, and they can't both be zero.\n\nWith four replicas and the defaults, that is one surge and one unavailable, so capacity can briefly drop to three of four. If the app is already near its limit, that shows up as errors.\n\nFor a latency-sensitive API I would set `maxUnavailable: 0` and `maxSurge: 1`, or 25 percent for bigger fleets. Kubernetes then starts a new pod first and only removes an old one after the new one is Ready. The trade-off is a slower rollout and extra temporary capacity, which means node headroom.\n\nThis only works if the **readiness probe** is honest, because Ready is what the rollout waits for. Pair it with `minReadySeconds` to avoid pods that flap right after starting, and with a preStop delay so old pods drain. I would verify by running load during a deploy and watching error rate.",
          keyPoints: [
            'maxSurge is extra pods above desired, maxUnavailable is how many may be missing',
            'Defaults are 25 percent each; they cannot both be zero',
            'maxUnavailable 0 keeps full capacity but needs headroom and slows the rollout',
            'Rollout progress depends on a truthful readiness probe',
            'Verify with load during a deploy',
          ],
          code: {
            lang: 'yaml',
            caption: 'Start the new pod first, never drop below four ready.',
            source:
              'spec:\n  replicas: 4\n  minReadySeconds: 10\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: 0',
          },
        },
        {
          id: 'k8s-rolling-update-2',
          kind: 'code-fill',
          bridge: 'That is the right instinct. Let me see you write it.',
          interviewer:
            'Fill in the blanks so the rollout never reduces the number of available pods below the desired count.',
          lang: 'yaml',
          template:
            'spec:\n  replicas: 4\n  strategy:\n    type: ___\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: ___',
          blanks: [['RollingUpdate'], ['0', '"0"', '0%']],
          explanation:
            'RollingUpdate is the default strategy; the alternative, Recreate, kills every old pod first and causes downtime. Setting maxUnavailable to 0 means an old pod is only removed after a surged new pod is Ready, so available capacity never dips.',
        },
        {
          id: 'k8s-rolling-update-3',
          kind: 'code-bug',
          bridge: 'Now a pipeline problem. Our CI pushes a fixed image tag and runs kubectl apply, and the cluster just sits there.',
          interviewer:
            'CI rebuilds the image, pushes it to the same tag, and runs kubectl apply. The new code never reaches the pods. Click the line responsible.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:latest\n          imagePullPolicy: Always\n          readinessProbe:\n            httpGet:\n              path: /ready\n              port: 8000',
          },
          bugLines: [17],
          explanation:
            'A rollout only starts when the pod template changes. Re-pushing the same tag leaves the manifest byte-for-byte identical, so apply is a no-op and no new ReplicaSet is created. Use an immutable tag such as the git SHA or an image digest so every build changes the template and is also traceable and rollback-able.',
          fixedSource:
            'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 4\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:3f9c2ab\n          imagePullPolicy: IfNotPresent\n          readinessProbe:\n            httpGet:\n              path: /ready\n              port: 8000',
        },
        {
          id: 'k8s-rolling-update-4',
          kind: 'open',
          bridge: 'Good catch. Last scenario: a bad version did get out.',
          interviewer:
            'A new version is crashing on startup, and the rollout has been stuck at two of four pods for ten minutes. What is happening, what do you do, and how do you stop this from becoming an outage?',
          modelAnswer:
            "The rollout is blocked by design. New pods never become Ready, so with `maxUnavailable: 0` the Deployment controller refuses to remove more old pods. Users are still being served by the old ones, which is exactly why I like that setting.\n\nTo investigate I run `kubectl rollout status` and `kubectl describe deployment`, then look at the new pods with `kubectl logs --previous` and describe for events. After `progressDeadlineSeconds`, which defaults to 600, the Deployment gets a `ProgressDeadlineExceeded` condition. It does not roll back by itself. Kubernetes only reports it, so CI or a tool like Argo Rollouts has to act on it.\n\nTo recover I run `kubectl rollout undo deployment/api`, which scales the previous ReplicaSet back up. That works because `revisionHistoryLimit`, default 10, keeps old ReplicaSets around. In a GitOps setup I would rather revert the commit than undo imperatively, otherwise the controller reapplies the bad version.\n\nTo prevent it: a real readiness probe, a canary or progressive-delivery step, and a CI gate that waits on `rollout status` with a timeout and fails the pipeline.",
          keyPoints: [
            'Stuck rollout is the safety mechanism working: old pods stay up',
            'Diagnose with rollout status, describe, and logs --previous',
            'progressDeadlineSeconds marks failure but does not roll back',
            'rollout undo uses retained ReplicaSets; in GitOps revert the commit',
            'Prevent with readiness probes, canaries, and a CI gate on rollout status',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl rollout status deployment/api --timeout=300s || {\n  kubectl rollout undo deployment/api\n  exit 1\n}',
          },
        },
      ],
      takeaway:
        'maxUnavailable 0 plus an honest readiness probe turns a bad deploy into a stalled rollout instead of an outage. Use immutable image tags so every build is a rollout.',
    },

    // ───────────────────────── C. StatefulSets ─────────────────────────
    {
      id: 'k8s-stateful-workloads',
      title: 'StatefulSets and running databases on Kubernetes',
      level: 'core',
      setup:
        'A team wants to move a three-node Postgres or Kafka-style cluster onto Kubernetes. The interviewer probes what StatefulSets actually give you.',
      steps: [
        {
          id: 'k8s-stateful-workloads-1',
          kind: 'open',
          interviewer:
            'Why can you not just run a three-node database as a Deployment with three replicas? What does a StatefulSet guarantee that a Deployment does not?',
          modelAnswer:
            "A Deployment treats pods as interchangeable cattle. They get random names, can start in any order, and share whatever volume the template names. A clustered database needs each member to keep an identity.\n\nA **StatefulSet** gives each pod a stable ordinal name like `pg-0`, `pg-1`, `pg-2`, and a stable DNS name through a headless Service, so `pg-0.pg-headless` always resolves to that member even after it is rescheduled. It gives each pod its own PersistentVolumeClaim from `volumeClaimTemplates`, and when `pg-1` is recreated it reattaches to the same volume. It also starts and stops pods in order by default, with `podManagementPolicy: Parallel` as the opt-out, and rolling updates go from the highest ordinal down.\n\nWhat it does not give me is database logic. Replication, failover and backups are still my problem, which is why people use an operator. Also, PVCs are not deleted on scale-down by default, so storage can quietly accumulate.\n\nOn the storage side, a zonal volume like EBS pins the pod to its zone, so the scheduler must keep that in mind.",
          keyPoints: [
            'Stable ordinal pod names and stable DNS via a headless Service',
            'Per-pod PVCs from volumeClaimTemplates that follow the pod identity',
            'Ordered start, stop and updates, with Parallel as an option',
            'Does not provide replication or failover logic itself',
            'Volumes persist after scale-down; zonal storage pins pods to a zone',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: pg\nspec:\n  serviceName: pg-headless\n  replicas: 3\n  selector:\n    matchLabels:\n      app: pg\n  template:\n    metadata:\n      labels:\n        app: pg\n    spec:\n      containers:\n        - name: pg\n          image: postgres:16\n          volumeMounts:\n            - name: data\n              mountPath: /var/lib/postgresql/data\n  volumeClaimTemplates:\n    - metadata:\n        name: data\n      spec:\n        accessModes: [ReadWriteOnce]\n        resources:\n          requests:\n            storage: 50Gi',
          },
        },
        {
          id: 'k8s-stateful-workloads-2',
          kind: 'mcq',
          bridge: 'Good. Now a cost and data-safety question.',
          interviewer:
            'You scale the StatefulSet from three replicas down to one with kubectl scale. By default, what happens to the PersistentVolumeClaims of pg-1 and pg-2?',
          options: [
            {
              text: 'They are deleted immediately along with the pods',
              why: 'Deleting data on scale-down would be dangerous, so the default is the opposite. Newer versions have an opt-in retention policy for this.',
            },
            {
              text: 'They are retained, still bound to their volumes, until you delete them',
              why: 'By default the PVCs remain. Scaling back up reattaches pg-1 and pg-2 to their old data, but you keep paying for the storage until you clean up.',
            },
            {
              text: 'They are released and their PersistentVolumes become reusable by any pod',
              why: 'The claims are not released at all. A bound PV stays bound to its claim, and nothing else can take it over automatically.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-stateful-workloads-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a StatefulSet someone wrote. The DNS names for the members never resolve.',
          interviewer:
            'Pods are running, but pg-0.pg-headless.default.svc never resolves. Click the line that is wrong.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: v1\nkind: Service\nmetadata:\n  name: pg-headless\nspec:\n  clusterIP: None\n  selector:\n    app: pg\n  ports:\n    - port: 5432\n---\napiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: pg\nspec:\n  serviceName: pg\n  replicas: 3\n  selector:\n    matchLabels:\n      app: pg\n  template:\n    metadata:\n      labels:\n        app: pg\n    spec:\n      containers:\n        - name: pg\n          image: postgres:16',
          },
          bugLines: [17],
          explanation:
            'serviceName must name the governing headless Service, because that is what creates the per-pod DNS records. The Service is called pg-headless, but the StatefulSet points at a Service named pg that does not exist, so no pod-ordinal records are published.',
          fixedSource:
            'apiVersion: v1\nkind: Service\nmetadata:\n  name: pg-headless\nspec:\n  clusterIP: None\n  selector:\n    app: pg\n  ports:\n    - port: 5432\n---\napiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: pg\nspec:\n  serviceName: pg-headless\n  replicas: 3\n  selector:\n    matchLabels:\n      app: pg\n  template:\n    metadata:\n      labels:\n        app: pg\n    spec:\n      containers:\n        - name: pg\n          image: postgres:16',
        },
        {
          id: 'k8s-stateful-workloads-4',
          kind: 'open',
          bridge: 'Fixed. So here is the question I actually care about.',
          interviewer:
            'Would you run the production Postgres for a payments service inside Kubernetes, or use a managed service like RDS? Defend your choice.',
          modelAnswer:
            "My default recommendation is RDS or Aurora for a payments database, unless there is a strong reason not to. Backups, point-in-time recovery, patching, Multi-AZ failover and monitoring come built in, and the team's time is better spent on the product than on operating Postgres.\n\nThat said, Postgres on Kubernetes is viable. A mature operator such as CloudNativePG or Zalando's handles replication, failover, backups to object storage and rolling minor upgrades. The hard parts are still there: storage performance and zone-bound volumes, getting `terminationGracePeriodSeconds` long enough for a clean shutdown, PDBs so a node drain cannot take the primary and a replica together, anti-affinity across zones, and tested restores. You also need people on call who understand both layers.\n\nI would choose in-cluster when I need many small databases per tenant or per environment, need extensions the managed service doesn't allow, run on-prem, or have cost reasons at scale. For ephemeral dev and CI databases it is a great fit.\n\nEither way, I would measure recovery by actually restoring a backup and timing the failover, because an untested backup is not a backup.",
          keyPoints: [
            'Managed service by default: backups, PITR, failover, patching included',
            'In-cluster needs an operator and still leaves storage, drains and restores to you',
            'Names PDBs, anti-affinity and graceful shutdown as requirements',
            'Lists real reasons to self-host: on-prem, extensions, per-tenant sprawl, cost',
            'Verifies by restoring a backup and timing failover',
          ],
        },
      ],
      takeaway:
        'A StatefulSet gives identity and storage, not database intelligence. For critical data, default to managed, and self-host only with an operator and a tested restore.',
    },

    // ───────────────────────── D. DaemonSets, Jobs, sidecars ─────────────────────────
    {
      id: 'k8s-jobs-daemons-sidecars',
      title: 'DaemonSets, Jobs, CronJobs and sidecars',
      level: 'core',
      setup:
        'The interviewer covers the rest of the workload zoo: things that run on every node, run to completion, or run beside your main container.',
      steps: [
        {
          id: 'k8s-jobs-daemons-sidecars-1',
          kind: 'open',
          interviewer:
            'We need a nightly report job and also a log shipper on every node. Which workload types do you use, and what are the production pitfalls of the nightly job?',
          modelAnswer:
            "The log shipper is a **DaemonSet**: one pod per matching node, scheduled automatically as nodes join. I'd give it tolerations so it also runs on tainted nodes, low-but-sane resource requests, and a priority class so it is not evicted first.\n\nThe nightly report is a **CronJob**, which creates a **Job** on a schedule, and the Job runs pods to completion. The pitfalls are in the details. Pods in a Job must use `restartPolicy: OnFailure` or `Never`. `backoffLimit` controls retries. `concurrencyPolicy` decides what happens if last night's run is still going: `Allow` overlaps, `Forbid` skips, `Replace` kills the old one. For a report I'd use `Forbid`. `startingDeadlineSeconds` bounds how late a missed run may still start, and too many missed schedules can make the controller stop scheduling. The CronJob schedule uses the controller's timezone unless I set `timeZone`.\n\nI'd also set `ttlSecondsAfterFinished` so finished pods are cleaned up, and `activeDeadlineSeconds` as a hard stop. And the job code must be idempotent, since at-least-once execution is possible.",
          keyPoints: [
            'DaemonSet for per-node agents, with tolerations for tainted nodes',
            'CronJob creates Jobs; restartPolicy must be OnFailure or Never',
            'concurrencyPolicy Forbid avoids overlapping runs',
            'startingDeadlineSeconds, backoffLimit, activeDeadlineSeconds, ttlSecondsAfterFinished',
            'Job logic must be idempotent',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: nightly-report\nspec:\n  schedule: "0 2 * * *"\n  timeZone: Etc/UTC\n  concurrencyPolicy: Forbid\n  startingDeadlineSeconds: 600\n  jobTemplate:\n    spec:\n      backoffLimit: 2\n      activeDeadlineSeconds: 3600\n      ttlSecondsAfterFinished: 86400\n      template:\n        spec:\n          restartPolicy: OnFailure\n          containers:\n            - name: report\n              image: registry.example.com/report:1.4.0',
          },
        },
        {
          id: 'k8s-jobs-daemons-sidecars-2',
          kind: 'code-fill',
          bridge: 'Good list. Let me see the two fields that matter most.',
          interviewer:
            'Fill in the blanks so overlapping runs are skipped and failed pods are retried in place.',
          lang: 'yaml',
          template:
            'apiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: nightly-report\nspec:\n  schedule: "0 2 * * *"\n  concurrencyPolicy: ___\n  jobTemplate:\n    spec:\n      template:\n        spec:\n          restartPolicy: ___\n          containers:\n            - name: report\n              image: registry.example.com/report:1.4.0',
          blanks: [['Forbid'], ['OnFailure']],
          explanation:
            'Forbid skips a new run while the previous one is still active. OnFailure restarts the failed container in the same pod, subject to backoffLimit; Never would instead create a fresh pod per retry. Always is not allowed for Job pods.',
        },
        {
          id: 'k8s-jobs-daemons-sidecars-3',
          kind: 'mcq',
          bridge: 'Now a classic trap with sidecars.',
          interviewer:
            'A Job pod has the main container plus a log-forwarding sidecar. The main container finishes, but the Job never completes because the sidecar keeps running. What is the cleanest modern fix?',
          options: [
            {
              text: 'Set activeDeadlineSeconds so the Job is eventually killed',
              why: 'That ends the Job by force and marks it failed once the deadline is reached. It does not make the sidecar exit cleanly after the work is done.',
            },
            {
              text: 'Run the forwarder as a native sidecar: an init container with restartPolicy Always',
              why: 'Native sidecars start before the main container and are terminated automatically once the regular containers finish, so the pod can complete. Support depends on a recent cluster version.',
            },
            {
              text: 'Add a liveness probe to the sidecar',
              why: 'Liveness probes only restart a failing container. They do not signal that a healthy sidecar should stop.',
            },
            {
              text: 'Convert the sidecar into a DaemonSet and drop it from the Job',
              why: 'A DaemonSet is a legitimate pattern for node-level log collection, but it changes the architecture. It does not fix the sidecar-blocks-completion problem that was asked about.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-jobs-daemons-sidecars-4',
          kind: 'oneword',
          bridge: 'Good. One more fact check on Job pods.',
          interviewer:
            'Which restartPolicy value, the default for ordinary pods, is rejected in a Job pod template?',
          accepted: ['Always'],
          explanation:
            'Always means the kubelet restarts the container forever, which contradicts run-to-completion. Jobs require OnFailure or Never.',
        },
      ],
      takeaway:
        'DaemonSets for per-node agents, CronJobs with Forbid and a deadline for batch, and native sidecars so helpers do not block completion.',
    },

    // ───────────────────────── E. Requests, limits, QoS ─────────────────────────
    {
      id: 'k8s-resources-qos',
      title: 'Requests, limits and QoS classes',
      level: 'core',
      setup:
        'Pods in the cluster are getting OOM-killed and latency is spiky even though nodes look idle. The interviewer starts with resource configuration.',
      steps: [
        {
          id: 'k8s-resources-qos-1',
          kind: 'open',
          interviewer:
            'Explain requests versus limits, who uses each one, and the three QoS classes. Why do they matter in production?',
          modelAnswer:
            "A **request** is what the pod is guaranteed and what the scheduler reserves. The scheduler places pods by the sum of requests against node allocatable, regardless of real usage. Requests also set the relative CPU share under contention. A **limit** is the ceiling the kubelet and the container runtime enforce through cgroups. Over a CPU limit the container is throttled. Over a memory limit it is OOM-killed.\n\nQoS class is derived from those values. **Guaranteed** means every container has CPU and memory requests equal to limits. **Burstable** means at least one request or limit is set but it does not meet Guaranteed. **BestEffort** means nothing is set. Under node memory pressure the kubelet evicts BestEffort first, then Burstable pods using more than they requested, and Guaranteed last.\n\nIn practice requests that are too low cause overcommit and noisy neighbours. Requests that are too high waste money and strand capacity. I set requests near typical p90 usage from metrics, set a memory limit with headroom above the peak, and review them with VPA recommendations or Prometheus data. HPA utilization is also measured against requests, so wrong requests break autoscaling too.",
          keyPoints: [
            'Scheduler uses requests, not live usage',
            'Limits are enforced by cgroups: CPU throttles, memory OOM-kills',
            'Guaranteed, Burstable and BestEffort definitions',
            'Eviction order under node pressure follows QoS',
            'Sizes requests from observed usage; HPA percentages depend on requests',
          ],
          code: {
            lang: 'yaml',
            source:
              'resources:\n  requests:\n    cpu: 250m\n    memory: 256Mi\n  limits:\n    memory: 384Mi',
          },
        },
        {
          id: 'k8s-resources-qos-2',
          kind: 'mcq',
          bridge: 'Good. Quick classification check.',
          interviewer:
            'A container has requests of cpu 500m and memory 512Mi, and limits of cpu 1 and memory 512Mi. What QoS class does the pod get, assuming it has only this one container?',
          options: [
            {
              text: 'Guaranteed',
              why: 'Guaranteed requires requests to equal limits for both CPU and memory. Here the CPU request of 500m differs from the CPU limit of 1.',
            },
            {
              text: 'Burstable',
              why: 'Memory matches but CPU does not, so it fails the Guaranteed rule while still having requests and limits set, which makes it Burstable.',
            },
            {
              text: 'BestEffort',
              why: 'BestEffort applies only when no requests or limits are set at all. This pod sets both.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-resources-qos-3',
          kind: 'open',
          bridge: 'Right. Now the debate I hear in every platform team.',
          interviewer:
            'Latency spikes on a pod that is far below its CPU limit on the dashboards. Why might that be, and why do many teams set memory limits but leave CPU limits off?',
          modelAnswer:
            "That is **CPU throttling**. A CPU limit is enforced with the CFS bandwidth controller, which gives the container a quota of CPU time per period, 100 ms by default. A multi-threaded app can burn its whole quota in the first part of a period and then be frozen until the next one, even though average usage over a minute looks low. That shows up as latency spikes at the tail.\n\nThe cause is that a limit caps bursts even when the node has idle CPU. CPU is compressible, so there is little to protect: if the node is contended, requests already give each pod its proportional share. So many teams set CPU requests, which drive scheduling and fair sharing, and omit CPU limits.\n\nMemory is different. It is incompressible, and one leaking pod can starve the node, so a memory limit gives a bounded blast radius, and I usually set it equal to the request to make the OOM behaviour predictable.\n\nTo confirm throttling I'd check `container_cpu_cfs_throttled_periods_total` over total periods in Prometheus. If CPU limits are required for multi-tenancy or cost control, I'd set them generously. The trade-off of no limit is noisy-neighbour risk, which I mitigate with accurate requests.",
          keyPoints: [
            'CFS quota per period throttles bursts even when average CPU is low',
            'Shows up as tail latency, not high average CPU',
            'CPU is compressible; requests already give fair sharing under contention',
            'Memory is incompressible so a limit bounds blast radius',
            'Confirms with cfs throttled-periods metrics',
          ],
        },
        {
          id: 'k8s-resources-qos-4',
          kind: 'code-bug',
          bridge: 'On memory then. This Node service keeps restarting.',
          interviewer:
            'This Node.js container is OOMKilled every few hours although the heap setting looks reasonable. Click the line that causes it.',
          code: {
            lang: 'yaml',
            source:
              'containers:\n  - name: web\n    image: registry.example.com/web:1.4.2\n    env:\n      - name: NODE_OPTIONS\n        value: "--max-old-space-size=512"\n    resources:\n      requests:\n        memory: 512Mi\n      limits:\n        memory: 512Mi',
          },
          bugLines: [6],
          explanation:
            'The V8 old-generation heap is allowed to grow to the full 512 MiB, which is the container memory limit. Node also uses memory outside that heap for buffers, native code and the runtime itself, so total usage crosses the cgroup limit and the kernel kills the process with exit code 137. Set the heap ceiling to roughly 70 to 75 percent of the limit, or raise the limit.',
          fixedSource:
            'containers:\n  - name: web\n    image: registry.example.com/web:1.4.2\n    env:\n      - name: NODE_OPTIONS\n        value: "--max-old-space-size=384"\n    resources:\n      requests:\n        memory: 512Mi\n      limits:\n        memory: 512Mi',
        },
      ],
      takeaway:
        'Requests drive scheduling and fair share, limits drive throttling and OOM kills. Set memory limits with headroom, be wary of CPU limits, and watch the throttling metric.',
    },

    // ───────────────────────── F. Scheduling and placement ─────────────────────────
    {
      id: 'k8s-scheduling-placement',
      title: 'Affinity, taints, tolerations and topology spread',
      level: 'core',
      setup:
        'The cluster spans three availability zones and has a GPU pool and a spot pool. The interviewer asks how you control where pods land.',
      steps: [
        {
          id: 'k8s-scheduling-placement-1',
          kind: 'open',
          interviewer:
            'Your API needs to survive the loss of a zone, GPU nodes must only run GPU workloads, and some batch pods should prefer spot nodes. Which scheduling features do you use for each?',
          modelAnswer:
            "For zone resilience I use **topologySpreadConstraints** with `topologyKey: topology.kubernetes.io/zone`, `maxSkew: 1` and `whenUnsatisfiable: DoNotSchedule`. That keeps replicas evenly spread, and it scales better than pod anti-affinity. Hard anti-affinity per hostname means you can't have more replicas than nodes, and zone-level required anti-affinity caps you at the zone count.\n\nFor the GPU pool I taint the nodes, for example `dedicated=gpu:NoSchedule`. Taints repel everything without a matching **toleration**. But a toleration only permits scheduling there. It doesn't attract. So GPU pods also need a nodeSelector or node affinity for the GPU label, and they request `nvidia.com/gpu` resources.\n\nFor spot-preferring batch pods I use `preferredDuringSchedulingIgnoredDuringExecution` node affinity on a spot label, plus a toleration if the spot nodes are tainted. It's a preference, so the job still runs if spot capacity is gone.\n\nThe trade-off is that hard constraints can leave pods Pending. I'd monitor Pending age, and use `ScheduleAnyway` for non-critical workloads.",
          keyPoints: [
            'Topology spread with zone key and maxSkew for even distribution',
            'Taints repel, tolerations only permit, affinity or selector attracts',
            'GPU pool needs taint plus selector plus resource request',
            'Preferred affinity for soft goals like spot',
            'Hard constraints risk Pending pods; monitor it',
          ],
          code: {
            lang: 'yaml',
            source:
              'spec:\n  topologySpreadConstraints:\n    - maxSkew: 1\n      topologyKey: topology.kubernetes.io/zone\n      whenUnsatisfiable: DoNotSchedule\n      labelSelector:\n        matchLabels:\n          app: api\n  tolerations:\n    - key: dedicated\n      operator: Equal\n      value: gpu\n      effect: NoSchedule\n  nodeSelector:\n    pool: gpu',
          },
        },
        {
          id: 'k8s-scheduling-placement-2',
          kind: 'mcq',
          bridge: 'Good. Let me test the taint and toleration distinction directly.',
          interviewer:
            'You add a toleration for dedicated=gpu:NoSchedule to a pod and nothing else. Which statement is true?',
          options: [
            {
              text: 'The pod is guaranteed to be scheduled onto the GPU nodes',
              why: 'A toleration is only permission. The scheduler can still place the pod on any untainted node.',
            },
            {
              text: 'The pod may land on the GPU nodes but is also free to run elsewhere',
              why: 'Tolerations lift the repelling effect of the taint but add no pull. To force placement you also need node affinity or a nodeSelector.',
            },
            {
              text: 'The pod is evicted from every non-GPU node',
              why: 'Taint effects act on pods lacking a toleration. Having one does not trigger any eviction from other nodes.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-scheduling-placement-3',
          kind: 'code-fill',
          bridge: 'Right. Now write the spread constraint yourself.',
          interviewer:
            'Fill in the blanks to spread replicas evenly across zones and refuse to schedule when that is impossible.',
          lang: 'yaml',
          template:
            'topologySpreadConstraints:\n  - maxSkew: 1\n    topologyKey: ___\n    whenUnsatisfiable: ___\n    labelSelector:\n      matchLabels:\n        app: api',
          blanks: [['topology.kubernetes.io/zone'], ['DoNotSchedule']],
          explanation:
            'topology.kubernetes.io/zone is the well-known node label for the availability zone. DoNotSchedule makes the constraint hard; ScheduleAnyway only treats it as a scoring preference.',
        },
        {
          id: 'k8s-scheduling-placement-4',
          kind: 'oneword',
          bridge: 'Last one on taints.',
          interviewer:
            'Which taint effect also evicts pods that are already running on the node and do not tolerate the taint?',
          accepted: ['NoExecute'],
          explanation:
            'NoSchedule only blocks new pods, and PreferNoSchedule is a soft hint. NoExecute additionally evicts running pods without a matching toleration, which is also how node-not-ready taints drive pod eviction.',
        },
      ],
      takeaway:
        'Taints repel, tolerations permit, and affinity or selectors attract. Use topology spread for zone balance and accept that hard rules can leave pods Pending.',
    },

    // ───────────────────────── G. PDB and drains ─────────────────────────
    {
      id: 'k8s-pdb-drain',
      title: 'PodDisruptionBudgets and node drains',
      level: 'core',
      setup:
        'The platform team upgrades node pools every month. The interviewer wants to know how you keep services up while nodes are replaced.',
      steps: [
        {
          id: 'k8s-pdb-drain-1',
          kind: 'open',
          interviewer:
            'We are about to roll every node in the cluster for a kernel upgrade. How do you keep services available, and what exactly does a PodDisruptionBudget protect you from?',
          modelAnswer:
            "I'd separate **voluntary** disruptions from **involuntary** ones. Draining a node, a cluster autoscaler scale-down, or an upgrade are voluntary and go through the Eviction API. A PDB limits those. Hardware failure, a kernel panic or an OOM kill are involuntary, and a PDB can't stop them.\n\nThe process is cordon, then drain. `kubectl drain` cordons the node so nothing new lands, then evicts pods through the Eviction API, which the API server refuses if it would violate a PDB. The drain waits and retries, so the budget turns a drain into a controlled, one-at-a-time operation. The replacement pods start on other nodes and become Ready before the next eviction proceeds.\n\nFor that to hold, every important workload needs at least two replicas spread over nodes and zones, a PDB with `maxUnavailable: 1` or a sensible `minAvailable`, honest readiness probes, and enough spare capacity for the displaced pods. A surge approach helps too: add new nodes first, then drain the old ones.\n\nI'd verify with a staging drain under load, and check `kubectl get pdb` for allowed disruptions before starting. Note that a PDB does not govern Deployment rolling updates, which use maxUnavailable.",
          keyPoints: [
            'PDB covers voluntary disruptions via the Eviction API only',
            'Cordon then drain, evictions blocked when budget would be violated',
            'Needs multiple replicas, spread, honest readiness and spare capacity',
            'Surge new nodes first, then drain old ones',
            'PDB is separate from rolling-update maxUnavailable',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl get pdb -A\nkubectl drain ip-10-0-3-21 --ignore-daemonsets --delete-emptydir-data --timeout=10m\nkubectl uncordon ip-10-0-3-21',
          },
        },
        {
          id: 'k8s-pdb-drain-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the manifest behind a drain that has hung for an hour.',
          interviewer:
            'kubectl drain hangs forever with: Cannot evict pod as it would violate the pod disruption budget. Click the offending line.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: checkout\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: checkout\n  template:\n    metadata:\n      labels:\n        app: checkout\n    spec:\n      containers:\n        - name: checkout\n          image: registry.example.com/checkout:2.3.0\n---\napiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata:\n  name: checkout\nspec:\n  minAvailable: 3\n  selector:\n    matchLabels:\n      app: checkout',
          },
          bugLines: [24],
          explanation:
            'With three replicas and minAvailable of 3, the budget allows zero disruptions, so every eviction is refused forever. Use minAvailable: 2 or, more robustly, maxUnavailable: 1 so the budget keeps working if replicas change.',
          fixedSource:
            'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: checkout\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: checkout\n  template:\n    metadata:\n      labels:\n        app: checkout\n    spec:\n      containers:\n        - name: checkout\n          image: registry.example.com/checkout:2.3.0\n---\napiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata:\n  name: checkout\nspec:\n  maxUnavailable: 1\n  selector:\n    matchLabels:\n      app: checkout',
        },
        {
          id: 'k8s-pdb-drain-3',
          kind: 'mcq',
          bridge: 'Now scope: what does the budget actually cover?',
          interviewer:
            'Which of these will a PodDisruptionBudget actually protect against?',
          options: [
            {
              text: 'A node losing power and all its pods disappearing',
              why: 'That is an involuntary disruption. The PDB only gates evictions that go through the Eviction API, so it cannot stop a crash.',
            },
            {
              text: 'A pod being OOM-killed by the kernel',
              why: 'The kernel kill never touches the Eviction API, so the budget is not consulted. It is an involuntary event.',
            },
            {
              text: 'kubectl drain evicting the pods from a node',
              why: 'Drain uses the Eviction API, which the API server checks against matching PDBs and refuses if the budget would be violated.',
            },
            {
              text: 'An engineer running kubectl delete pod directly',
              why: 'A direct delete does not use the Eviction API, so it bypasses the PDB. That is one reason to prefer drain or evict for planned work.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'k8s-pdb-drain-4',
          kind: 'open',
          bridge: 'Good. Now the on-call version of this.',
          interviewer:
            'The managed node group upgrade has been stuck for an hour on one node. How do you find out why, and what do you fix versus force?',
          modelAnswer:
            "I start by finding what is blocking the drain. `kubectl get pods -A --field-selector spec.nodeName=<node>` shows what is still there. Then `kubectl get pdb -A` and I look at **ALLOWED DISRUPTIONS**: a zero on any PDB covering one of those pods is the usual suspect.\n\nCommon causes: a single-replica workload with `minAvailable: 1`, so the budget can never allow an eviction. A PDB that is mis-scoped, or a workload that is already unhealthy, so one more eviction would breach it. Newer clusters have `unhealthyPodEvictionPolicy: AlwaysAllow` on the PDB for exactly the unhealthy case, so check your version. Replacement pods that can't be scheduled, because of capacity, a zone-bound volume, or a hard anti-affinity rule. Pods that block drain, like bare pods without a controller, or local emptyDir data without the delete flag. Or a long `terminationGracePeriodSeconds` plus a slow shutdown.\n\nThe right fix is to repair the cause: add replicas, correct the budget, add capacity, or fix the readiness of the already-unhealthy pods. I only force as a last resort, and consciously, for example by temporarily scaling up or editing the PDB with the owning team's agreement. Deleting pods directly bypasses the budget, and I treat that as accepting an outage risk.\n\nLong term I'd add policy that rejects PDBs allowing zero disruptions.",
          keyPoints: [
            'Looks at pods left on the node and ALLOWED DISRUPTIONS in kubectl get pdb',
            'Single replica with minAvailable 1 and unhealthy pods are common causes',
            'Checks if replacements can be scheduled (capacity, zonal volumes, anti-affinity)',
            'Bare pods and emptyDir need explicit handling',
            'Fix the cause first; forcing bypasses safety and needs agreement',
          ],
        },
      ],
      takeaway:
        'A PDB makes drains safe only if it permits at least one disruption. Check allowed disruptions before a node roll, and fix the cause of a stuck drain instead of bypassing it.',
    },

    // ───────────────────────── H. Services and kube-proxy ─────────────────────────
    {
      id: 'k8s-services-networking',
      title: 'Services, kube-proxy and CoreDNS',
      level: 'core',
      setup:
        'The interviewer moves to cluster networking and asks how a packet addressed to a Service actually finds a pod.',
      steps: [
        {
          id: 'k8s-services-networking-1',
          kind: 'open',
          interviewer:
            'A pod calls http://payments:8000. Explain how that name resolves, how traffic reaches a payments pod, and how the Service types ClusterIP, NodePort and LoadBalancer differ.',
          modelAnswer:
            "First DNS. The pod's `/etc/resolv.conf` points at **CoreDNS**, with a search path including its namespace, so `payments` expands to `payments.<ns>.svc.cluster.local` and resolves to the Service's **ClusterIP**.\n\nThat IP is virtual. No process listens on it. **kube-proxy** on every node watches Services and EndpointSlices and programs the node's dataplane. In iptables mode it adds DNAT rules that pick a ready backend pod IP with a random probability. In IPVS mode it uses kernel load balancing with more algorithms and better scaling for very large Service counts. Some CNIs like Cilium can replace kube-proxy with eBPF. The packet's destination is rewritten to a pod IP, and the CNI routes it to that pod.\n\nThe types layer on top. **ClusterIP** is internal only. **NodePort** also opens a port, 30000 to 32767 by default, on every node. **LoadBalancer** additionally asks the cloud provider to create an external load balancer pointing at those nodes or at pods directly.\n\nBecause rules are per node and eventually consistent, a pod that is slow to leave endpoints can still get traffic briefly, which is why graceful shutdown matters.",
          keyPoints: [
            'CoreDNS resolves service names via the search path to the ClusterIP',
            'ClusterIP is virtual; kube-proxy programs DNAT via iptables or IPVS',
            'Backends come from EndpointSlices of Ready pods',
            'NodePort builds on ClusterIP, LoadBalancer builds on NodePort or direct pod targeting',
            'Rule propagation is eventually consistent',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl get svc payments -o wide\nkubectl get endpointslices -l kubernetes.io/service-name=payments\nkubectl exec deploy/api -- nslookup payments\nsudo iptables-save | grep payments',
          },
        },
        {
          id: 'k8s-services-networking-2',
          kind: 'mcq',
          bridge: 'Right. Test the mental model.',
          interviewer: 'Which statement about a ClusterIP Service is correct?',
          options: [
            {
              text: 'A proxy process on one node listens on the ClusterIP and forwards every request',
              why: 'There is no single proxy in the data path. Every node translates the destination using locally programmed rules.',
            },
            {
              text: 'The IP exists only as a virtual address in each node dataplane rules, not on any interface',
              why: 'That is right. The address is matched and rewritten by iptables, IPVS or eBPF, which is why it usually does not answer ping.',
            },
            {
              text: 'The ClusterIP is the IP of the first backing pod',
              why: 'It is a separate virtual IP from the Service CIDR and stays stable as pods come and go.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-services-networking-3',
          kind: 'open',
          bridge: 'Good. Now an operational problem I see in real clusters.',
          interviewer:
            'Our service makes a lot of outbound calls and we see intermittent DNS latency and CoreDNS load. What in the pod DNS configuration could be contributing, and how would you reduce it?',
          modelAnswer:
            "The first suspect is **ndots**. Kubernetes sets `ndots:5` by default in a pod's resolv.conf, so any name with fewer than five dots is first tried against each search domain. A call to `api.stripe.com` has two dots, so the resolver first asks for `api.stripe.com.<ns>.svc.cluster.local`, then `.svc.cluster.local`, then `.cluster.local`, and so on, getting NXDOMAIN each time before the real lookup. That multiplies queries, and with A and AAAA lookups it multiplies again.\n\nMitigations, from cheapest. Use fully qualified names with a trailing dot for hot external hosts. Lower ndots to 2 in the pod's `dnsConfig`. Keep connections alive and pooled so you don't resolve per request. Run **NodeLocal DNSCache** so lookups hit a per-node cache. And scale CoreDNS with the cluster, since it is autoscaled by a proportional autoscaler in many installs.\n\nI'd measure rather than guess: CoreDNS request rate and latency metrics, the NXDOMAIN rate, and conntrack or UDP drops on busy nodes. The trade-off of lowering ndots is that short cross-namespace names stop expanding the way people expect, so I'd document it.",
          keyPoints: [
            'ndots:5 causes multiple failed search-domain lookups for external names',
            'Trailing-dot FQDNs or lower ndots in dnsConfig reduce them',
            'Connection reuse avoids repeated lookups',
            'NodeLocal DNSCache and scaling CoreDNS',
            'Measures query rate, NXDOMAIN rate and latency',
          ],
          code: {
            lang: 'yaml',
            source:
              'spec:\n  dnsConfig:\n    options:\n      - name: ndots\n        value: "2"',
          },
        },
        {
          id: 'k8s-services-networking-4',
          kind: 'code-bug',
          bridge: 'Good. Finally, a Service that has endpoints but still refuses connections.',
          interviewer:
            'kubectl get endpointslices shows two ready pod IPs for this Service, yet every call gets connection refused. Click the line.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: v1\nkind: Service\nmetadata:\n  name: api\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 80\n      targetPort: 80\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:1.0.0\n          ports:\n            - containerPort: 8000',
          },
          bugLines: [10],
          explanation:
            'port is what clients use on the Service, but targetPort is the port on the pod. The app listens on 8000, so traffic forwarded to pod port 80 is refused. The selector is fine, which is why endpoints exist. Set targetPort to 8000, or name the container port and reference the name.',
          fixedSource:
            'apiVersion: v1\nkind: Service\nmetadata:\n  name: api\nspec:\n  selector:\n    app: api\n  ports:\n    - port: 80\n      targetPort: 8000\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:1.0.0\n          ports:\n            - containerPort: 8000',
        },
      ],
      takeaway:
        'A ClusterIP is a virtual address translated on every node from EndpointSlices. When a Service misbehaves, check endpoints first, then targetPort, then DNS.',
    },

    // ───────────────────────── I. Ingress, Gateway API, NetworkPolicy ─────────────────────────
    {
      id: 'k8s-ingress-netpol',
      title: 'Ingress, Gateway API and NetworkPolicies',
      level: 'deep',
      setup:
        'The interviewer is assessing how you expose services to the internet and how you lock down pod-to-pod traffic in a multi-team cluster.',
      steps: [
        {
          id: 'k8s-ingress-netpol-1',
          kind: 'open',
          interviewer:
            'How do you expose twenty HTTP services from one cluster? Compare Ingress with the Gateway API and tell me which you would choose for a new cluster.',
          modelAnswer:
            "A **Service of type LoadBalancer** per app works but costs one cloud load balancer each, and it is only L4. For HTTP I put an L7 entry point in front: an **Ingress** or a **Gateway API** setup, backed by a controller such as Envoy-based gateways, Traefik, the cloud's load balancer controller, or NGINX from F5. The community ingress-nginx project was retired in March 2026 with no further security fixes, so if I inherit a cluster running it, migrating is on my list.\n\nIngress is simple: host and path rules to Services, TLS, and a single resource type. Its weakness is that anything beyond that, like rewrites, timeouts, header matching or canary weights, lives in controller-specific annotations, which makes it non-portable and hard to review. It also mixes the infrastructure owner and the app owner in one object.\n\nThe **Gateway API** splits the roles. A platform team owns `GatewayClass` and `Gateway`, which define listeners, ports and TLS. App teams own `HTTPRoute` objects attached to the gateway, with typed fields for header matches, weighted traffic splitting, redirects and cross-namespace rules governed by explicit allow-lists. It also covers TCP, gRPC and other routes.\n\nFor a new cluster I'd choose Gateway API if my controller supports it well, since it's where upstream development is going. I'd keep Ingress for existing setups that work, and not migrate just for fashion. I'd verify controller conformance and TLS automation with cert-manager first.",
          keyPoints: [
            'LoadBalancer per Service is expensive and L4 only',
            'Ingress is simple but extended through non-portable annotations',
            'Gateway API separates infra roles from app routing, with typed fields',
            'Recommends Gateway API for new clusters if the controller supports it',
            'Checks controller support and cert-manager integration',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: gateway.networking.k8s.io/v1\nkind: HTTPRoute\nmetadata:\n  name: payments\nspec:\n  parentRefs:\n    - name: public-gateway\n      namespace: infra\n  hostnames: ["api.example.com"]\n  rules:\n    - matches:\n        - path:\n            type: PathPrefix\n            value: /payments\n      backendRefs:\n        - name: payments\n          port: 80',
          },
        },
        {
          id: 'k8s-ingress-netpol-2',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary check on Gateway API.',
          interviewer:
            'In the Gateway API, which resource type holds the app team routing rules such as path and header matches?',
          accepted: ['HTTPRoute', 'HTTP Route'],
          explanation:
            'HTTPRoute attaches to a Gateway through parentRefs and carries matches, filters and backendRefs. Platform teams own the Gateway while app teams own their routes.',
        },
        {
          id: 'k8s-ingress-netpol-3',
          kind: 'open',
          bridge: 'Now the east-west side. Nothing stops pods talking to each other today.',
          interviewer:
            'Design NetworkPolicies so only the API can reach Postgres in a shared cluster. What are the prerequisites and the common gotchas?',
          modelAnswer:
            "First prerequisite: the CNI must enforce NetworkPolicy. Calico and Cilium do. A plain flannel install does not, and policies are silently ignored. I'd test by actually trying a blocked connection.\n\nPolicies are allow-lists and additive. Pods not selected by any policy accept everything. Once a pod is selected by a policy for a direction, only what some policy allows is permitted in that direction. So I start with a **default deny** per namespace: an empty `podSelector` with `policyTypes` of Ingress and Egress. Then I add narrow allows, such as ingress to Postgres on 5432 from pods labelled as the API.\n\nGotchas. Default-deny egress also blocks DNS, so I must allow egress to kube-dns on UDP and TCP 53 in the kube-system namespace. Selector semantics are subtle: `namespaceSelector` and `podSelector` in the same list item mean AND, in separate items mean OR. Policies are layer 3 and 4 only, they don't filter by hostname or HTTP path, so egress to external SaaS needs CIDR rules, an egress gateway or a mesh. And health checks and kubelet probes come from the node, which some CNIs handle specially.\n\nI'd test with a throwaway pod and `nc`, and run the policy set in CI against a kind cluster with Cilium or Calico.",
          keyPoints: [
            'CNI must enforce policies; verify by testing a blocked connection',
            'Allow-list and additive; default deny per namespace then narrow allows',
            'Default-deny egress breaks DNS unless explicitly allowed',
            'Same list item is AND, separate items are OR',
            'L3/L4 only; test policies rather than assume',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: default-deny\n  namespace: data\nspec:\n  podSelector: {}\n  policyTypes: [Ingress, Egress]\n---\napiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-dns\n  namespace: data\nspec:\n  podSelector: {}\n  policyTypes: [Egress]\n  egress:\n    - to:\n        - namespaceSelector:\n            matchLabels:\n              kubernetes.io/metadata.name: kube-system\n      ports:\n        - protocol: UDP\n          port: 53\n        - protocol: TCP\n          port: 53',
          },
        },
        {
          id: 'k8s-ingress-netpol-4',
          kind: 'code-bug',
          bridge: 'Exactly. Here is a policy where one character is the difference between locked down and wide open.',
          interviewer:
            'The intent is that only pods labelled app=web in namespaces labelled team=frontend can reach Postgres. A pod in the data namespace, labelled app=web, can connect too. Click the line.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: db-allow-web\n  namespace: data\nspec:\n  podSelector:\n    matchLabels:\n      app: postgres\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector:\n            matchLabels:\n              team: frontend\n        - podSelector:\n            matchLabels:\n              app: web\n      ports:\n        - port: 5432',
          },
          bugLines: [16],
          explanation:
            'The leading dash starts a second from-entry, so the rules are ORed: any pod in a team=frontend namespace, or any app=web pod in the policy namespace. To require both conditions, put podSelector in the same list item as namespaceSelector, without the dash.',
          fixedSource:
            'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: db-allow-web\n  namespace: data\nspec:\n  podSelector:\n    matchLabels:\n      app: postgres\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - namespaceSelector:\n            matchLabels:\n              team: frontend\n          podSelector:\n            matchLabels:\n              app: web\n      ports:\n        - port: 5432',
        },
      ],
      takeaway:
        'Prefer Gateway API for new L7 routing, and treat NetworkPolicy as an additive allow-list that needs an enforcing CNI, a default deny, an explicit DNS rule and careful selector nesting.',
    },

    // ───────────────────────── J. Config and storage ─────────────────────────
    {
      id: 'k8s-config-storage',
      title: 'ConfigMaps, Secrets and persistent storage',
      level: 'warmup',
      setup:
        'The interviewer starts with configuration and then storage, the two areas where Kubernetes defaults surprise people.',
      steps: [
        {
          id: 'k8s-config-storage-1',
          kind: 'open',
          interviewer:
            'A teammate says our database password is safe because it is in a Kubernetes Secret. How do you respond, and how would you handle secrets properly?',
          modelAnswer:
            "A Secret is not encrypted by default, it is **base64-encoded**, which is an encoding anyone can reverse. By default the value sits in etcd in plain form, so the real protection is access control and encryption at rest.\n\nWhat I'd put in place. First, RBAC: restrict `get`, `list` and `watch` on secrets, because list on secrets returns the values. Second, enable **encryption at rest** for etcd with an `EncryptionConfiguration`, ideally with a KMS provider so the key lives outside the cluster. Managed offerings like EKS support envelope encryption with KMS. Third, keep plaintext out of Git: use External Secrets Operator or the Secrets Store CSI driver to sync from AWS Secrets Manager, or Sealed Secrets or SOPS if the source of truth has to be Git.\n\nOn consumption, mounted files are better than environment variables. Env vars leak into crash dumps, `kubectl describe` output and child processes, and they never update without a restart. I'd also keep audit logging on for secret access.\n\nThe best option is often no static password at all, using IAM-based database auth or short-lived credentials. The trade-off is operational complexity, so I'd start with External Secrets plus KMS encryption.",
          keyPoints: [
            'Base64 is encoding, not encryption',
            'Encryption at rest for etcd, ideally with KMS',
            'RBAC on secrets; list returns values',
            'External Secrets, CSI driver, Sealed Secrets or SOPS keep plaintext out of Git',
            'Prefers mounted files over env vars; consider short-lived credentials',
          ],
        },
        {
          id: 'k8s-config-storage-2',
          kind: 'mcq',
          bridge: 'Good. Now what happens when config changes.',
          interviewer:
            'You edit a ConfigMap that one pod consumes as environment variables and another consumes as a mounted volume. Without restarting anything, what happens?',
          options: [
            {
              text: 'Both pods see the new values immediately',
              why: 'Environment variables are fixed when the container starts, so only the volume case can change in place.',
            },
            {
              text: 'The env var pod keeps the old values, while the mounted files update after a short delay',
              why: 'The kubelet periodically syncs mounted ConfigMap volumes, so files change eventually. The exception is subPath mounts, which never update.',
            },
            {
              text: 'Neither pod changes until the ConfigMap is deleted and recreated',
              why: 'Recreating is not required. Volume-mounted ConfigMaps pick up edits on the kubelet sync cycle.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-config-storage-3',
          kind: 'open',
          bridge: 'Right. On to storage.',
          interviewer:
            'Explain PersistentVolumes, PersistentVolumeClaims and StorageClasses. What goes wrong when an EBS-backed claim is provisioned before its pod is scheduled?',
          modelAnswer:
            "A **PersistentVolume** is a piece of storage in the cluster. A **PersistentVolumeClaim** is a pod's request for storage of a given size and access mode. A **StorageClass** describes how to provision it dynamically: which CSI driver, which parameters like volume type, the reclaim policy, and whether volumes can expand. With dynamic provisioning, I create a PVC, the CSI driver creates the cloud volume and a matching PV, and the two bind. The **CSI** driver, such as the EBS CSI driver, is the plug-in interface that handles create, attach, mount and snapshot.\n\nThe EBS problem: an EBS volume lives in one availability zone and can only attach to nodes in that zone. If the volume is provisioned immediately, the driver has to guess a zone before the scheduler has chosen a node, and the pod can end up unschedulable because its node's zone has no free capacity or doesn't match.\n\nThe fix is `volumeBindingMode: WaitForFirstConsumer`, which delays provisioning until a pod using the claim is scheduled, so the volume is created in the zone the scheduler picked.\n\nI'd also set `allowVolumeExpansion: true`, and think about `reclaimPolicy`: Delete is convenient but removes data with the claim, while Retain is safer for important data.",
          keyPoints: [
            'PV is the storage, PVC the request, StorageClass the provisioning recipe',
            'CSI driver handles create, attach and mount',
            'EBS is zonal and typically ReadWriteOnce',
            'WaitForFirstConsumer provisions in the scheduled pod zone',
            'Reclaim policy and volume expansion are deliberate choices',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: storage.k8s.io/v1\nkind: StorageClass\nmetadata:\n  name: gp3\nprovisioner: ebs.csi.aws.com\nparameters:\n  type: gp3\nvolumeBindingMode: WaitForFirstConsumer\nallowVolumeExpansion: true\nreclaimPolicy: Delete',
          },
        },
        {
          id: 'k8s-config-storage-4',
          kind: 'code-fill',
          bridge: 'Good. Write the class yourself.',
          interviewer:
            'Fill in the blanks for a StorageClass that uses the AWS EBS CSI driver and waits for pod scheduling before creating the volume.',
          lang: 'yaml',
          template:
            'apiVersion: storage.k8s.io/v1\nkind: StorageClass\nmetadata:\n  name: gp3\nprovisioner: ___\nparameters:\n  type: gp3\nvolumeBindingMode: ___',
          blanks: [['ebs.csi.aws.com'], ['WaitForFirstConsumer']],
          explanation:
            'ebs.csi.aws.com is the provisioner name of the AWS EBS CSI driver. WaitForFirstConsumer delays binding and provisioning until a pod is scheduled, so a zonal volume is created in the right zone.',
        },
      ],
      takeaway:
        'Base64 is not encryption, so combine RBAC, etcd encryption and an external secret store. For zonal storage, bind late with WaitForFirstConsumer.',
    },

    // ───────────────────────── K. Pod autoscaling ─────────────────────────
    {
      id: 'k8s-pod-autoscaling',
      title: 'HPA, VPA and KEDA',
      level: 'core',
      setup:
        'A traffic spike hits the API every time a marketing email goes out. The interviewer asks about pod-level autoscaling.',
      steps: [
        {
          id: 'k8s-pod-autoscaling-1',
          kind: 'open',
          interviewer:
            'Explain how the Horizontal Pod Autoscaler decides how many replicas to run, where its metrics come from, and what has to be true for CPU-based scaling to work.',
          modelAnswer:
            "The HPA control loop runs about every 15 seconds. It reads a metric, compares it with the target, and computes `desiredReplicas = ceil(currentReplicas * currentMetric / targetMetric)`. It adds a tolerance around the target to avoid thrashing, and a stabilization window, 300 seconds by default for scale-down, so it does not shrink on a brief dip.\n\nMetrics come from three APIs. Resource metrics, CPU and memory, come from **metrics-server**, which scrapes kubelets. Custom metrics, like requests per second per pod, come through an adapter such as the Prometheus adapter. External metrics, like queue depth outside the cluster, come from an external metrics provider. KEDA plugs in here too.\n\nFor CPU utilization to work, pods need **CPU requests**, because utilization is a percentage of the request. Without requests the HPA reports unknown. Also metrics-server must be installed, the target must be a scalable resource, and I shouldn't hard-code `replicas` in a manifest that I re-apply.\n\nAs for tuning, CPU is a lagging proxy for load. For request-driven services I prefer scaling on RPS or latency per pod where I can, and I use the `behavior` field for faster scale-up and slower scale-down.",
          keyPoints: [
            'Formula uses ratio of current to target metric',
            'Tolerance and stabilization window prevent flapping',
            'Resource, custom and external metric APIs and their sources',
            'Utilization is relative to requests, so requests are required',
            'behavior tunes scale-up and scale-down speed',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 3\n  maxReplicas: 30\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 60\n  behavior:\n    scaleUp:\n      stabilizationWindowSeconds: 0\n      policies:\n        - type: Percent\n          value: 100\n          periodSeconds: 30\n    scaleDown:\n      stabilizationWindowSeconds: 300',
          },
        },
        {
          id: 'k8s-pod-autoscaling-2',
          kind: 'code-bug',
          bridge: 'Good. Now a GitOps pipeline keeps resetting our replica count.',
          interviewer:
            'Every time CI applies this manifest, the API briefly drops back to a small replica count in the middle of a traffic peak. Click the line responsible.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:1.8.0\n          resources:\n            requests:\n              cpu: 250m\n---\napiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 2\n  maxReplicas: 20\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 70',
          },
          bugLines: [6],
          explanation:
            'The manifest declares replicas: 2, so each apply sets the Deployment back to 2 and fights the HPA, which then has to scale up again. When an HPA owns the scale, omit spec.replicas from the Deployment manifest. With server-side apply the field manager conflict can be avoided the same way.',
          fixedSource:
            'apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: api\nspec:\n  selector:\n    matchLabels:\n      app: api\n  template:\n    metadata:\n      labels:\n        app: api\n    spec:\n      containers:\n        - name: api\n          image: registry.example.com/api:1.8.0\n          resources:\n            requests:\n              cpu: 250m\n---\napiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 2\n  maxReplicas: 20\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          averageUtilization: 70',
        },
        {
          id: 'k8s-pod-autoscaling-3',
          kind: 'mcq',
          bridge: 'Good. Now a different workload.',
          interviewer:
            'A worker consumes an SQS queue that is empty most of the night and floods during the day. You want it to scale on queue depth, including down to zero pods. What is the best fit?',
          options: [
            {
              text: 'HPA on CPU utilization',
              why: 'An idle consumer has near-zero CPU, so CPU says nothing about backlog. A default HPA also keeps at least one replica.',
            },
            {
              text: 'VPA in Auto mode',
              why: 'VPA adjusts the size of pods, not their number. It will not scale from zero or react to queue depth.',
            },
            {
              text: 'KEDA with an SQS scaler',
              why: 'KEDA is built for event-driven scaling. It reads queue depth, drives an HPA for 1 to N, and itself handles the activation between zero and one.',
            },
            {
              text: 'Cluster Autoscaler',
              why: 'Cluster Autoscaler adds or removes nodes for pending pods. It does not decide how many pod replicas to run.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'k8s-pod-autoscaling-4',
          kind: 'open',
          bridge: 'Good. Back to the marketing spike, because I do not think the HPA alone rescues you.',
          interviewer:
            'Traffic goes up tenfold within thirty seconds. Even with an HPA, users see errors. Where does the time go, and how would you attack it?',
          modelAnswer:
            "The HPA reacts through a chain of delays. Metrics are scraped on an interval (metrics-server defaults to 15 seconds, and a Prometheus adapter adds its own scrape and rate-window lag), so the number the HPA sees is already stale. The HPA loop then runs every 15 seconds. New pods need scheduling, and if there is no node room, a node must be provisioned, which is minutes. Then the image pulls, the app starts, and the readiness probe passes. Add those up and the spike is over, or the existing pods have already collapsed.\n\nSo I attack each stage. For metrics, scale on a leading signal like requests per second or queue depth rather than CPU, and shorten the scrape interval. For scale-up policy, use `behavior` to allow doubling every 30 seconds with no stabilization window. For headroom, run a higher baseline with a lower target utilization, or use low-priority **overprovisioning** pods that hold spare nodes and get preempted instantly. For startup, shrink the image, pre-pull it with a DaemonSet or cached node images, and use a startup probe rather than a long initial delay.\n\nIf the spike is predictable, like a scheduled email, I'd pre-scale on a schedule with KEDA's cron scaler. I'd also protect the service meanwhile with rate limiting and load shedding. I'd test it with k6 and watch error rate against replica count.",
          keyPoints: [
            'Lists the delay chain: metric lag, HPA interval, scheduling, node provisioning, image pull, readiness',
            'Scales on leading signals rather than CPU',
            'Tunes HPA behavior for fast scale-up',
            'Headroom via lower targets or overprovisioning pods',
            'Pre-scales predictable spikes and sheds load meanwhile',
          ],
        },
      ],
      takeaway:
        'HPA is a delayed feedback loop. Scale on leading signals, keep headroom for provisioning and startup time, and never let a manifest hard-code replicas when an HPA owns them.',
    },

    // ───────────────────────── L. Node autoscaling ─────────────────────────
    {
      id: 'k8s-node-autoscaling',
      title: 'Cluster Autoscaler and Karpenter',
      level: 'deep',
      setup:
        'The cluster bill is high and pods occasionally sit Pending for minutes during scale-ups. The interviewer asks about node-level autoscaling.',
      steps: [
        {
          id: 'k8s-node-autoscaling-1',
          kind: 'open',
          interviewer:
            'How do the Cluster Autoscaler and Karpenter differ in how they add and remove nodes, and which would you pick for a new EKS cluster?',
          modelAnswer:
            "Both react to **unschedulable pods**, not to CPU graphs. The difference is the model.\n\nThe **Cluster Autoscaler** works on pre-defined node groups, which on AWS are Auto Scaling Groups. When pods are Pending, it simulates which node group would let them fit and bumps that group's desired size. You decide instance types per group up front, and mixing many shapes means many groups. Scale-down removes nodes that are underutilized for a while and whose pods can be moved.\n\n**Karpenter** skips the node group abstraction. It watches pending pods, looks at their combined requests, selectors, tolerations and topology constraints, and launches suitable instances directly from a broad set of allowed types through the EC2 API. That tends to start nodes faster and pack workloads better. It also does active **consolidation**, replacing or removing nodes when pods fit more cheaply elsewhere, and handles spot interruption notices.\n\nFor a new EKS cluster I'd lean Karpenter for flexibility and cost, keeping a small managed node group for system components, including Karpenter itself. The trade-offs are that consolidation causes voluntary disruptions, so PDBs and graceful shutdown must be solid, and it's a newer component to learn. I'd measure pending-pod time, node utilization and cost per workload.",
          keyPoints: [
            'Both are triggered by unschedulable pods',
            'Cluster Autoscaler resizes pre-defined node groups',
            'Karpenter launches right-sized instances directly and consolidates',
            'Spot and instance flexibility favour Karpenter; keep a small system node group',
            'Consolidation needs solid PDBs and graceful shutdown',
          ],
          code: {
            lang: 'yaml',
            caption: 'Sketch of a Karpenter NodePool; field names depend on the installed version.',
            source:
              'apiVersion: karpenter.sh/v1\nkind: NodePool\nmetadata:\n  name: general\nspec:\n  template:\n    spec:\n      requirements:\n        - key: karpenter.sh/capacity-type\n          operator: In\n          values: ["spot", "on-demand"]\n      nodeClassRef:\n        group: karpenter.k8s.aws\n        kind: EC2NodeClass\n        name: default\n  limits:\n    cpu: "200"\n  disruption:\n    consolidationPolicy: WhenEmptyOrUnderutilized\n    consolidateAfter: 1m',
          },
        },
        {
          id: 'k8s-node-autoscaling-2',
          kind: 'oneword',
          bridge: 'Right. A quick sanity check on the trigger.',
          interviewer:
            'When the HPA adds pods but no node has room, what pod phase do those pods sit in while a node autoscaler reacts?',
          accepted: ['Pending'],
          explanation:
            'Unschedulable pods stay in the Pending phase with a FailedScheduling event. That Pending, unschedulable state is exactly the signal both Cluster Autoscaler and Karpenter act on.',
        },
        {
          id: 'k8s-node-autoscaling-3',
          kind: 'mcq',
          bridge: 'Good. Now scale-down, where most surprises happen.',
          interviewer:
            'Cluster Autoscaler keeps a mostly empty node alive for hours. Which is a realistic cause?',
          options: [
            {
              text: 'A pod on it is not managed by a controller and cannot be safely rescheduled',
              why: 'By default the autoscaler will not evict standalone pods, since nothing would recreate them. Other blockers include restrictive PDBs, local storage, or a cluster-autoscaler.kubernetes.io/safe-to-evict: "false" annotation.',
            },
            {
              text: 'The node is in a different availability zone from the pending pods',
              why: 'Zone placement affects scale-up decisions, but it does not stop an underused node from being removed.',
            },
            {
              text: 'The node has more than 10 pods on it',
              why: 'There is no such fixed pod-count rule. Scale-down decisions use resource utilization and whether pods can move.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'k8s-node-autoscaling-4',
          kind: 'open',
          bridge: 'Fine. Last: how do you make scale-ups feel instant?',
          interviewer:
            'Product wants new capacity available in seconds, not minutes, without paying for a permanently oversized cluster. What do you propose?',
          modelAnswer:
            "I'd use **overprovisioning with preemptible placeholder pods**. I run a small Deployment of pause containers that request real CPU and memory, with a **PriorityClass of negative value**. They reserve warm node capacity. When real pods arrive, the scheduler preempts the placeholders immediately, because real pods have higher priority, and the real pods start in seconds on already-running nodes. The preempted placeholders go Pending, which makes the node autoscaler add a replacement node in the background, restoring the buffer.\n\nThe buffer size is the knob. I'd size it from observed spike size, for example enough for ten to twenty percent growth, and review it against cost. It is a deliberate trade: I pay for idle headroom to buy latency.\n\nOther levers: keep the node image small and pre-cache large images, use fast-starting instance types, and tune the autoscaler's scan interval. For predictable peaks, I scale on a schedule instead of reacting. I'd measure time from pod creation to Ready, and the percentage of pods that had to wait on a new node.",
          keyPoints: [
            'Placeholder pause pods with negative PriorityClass hold warm capacity',
            'Real pods preempt placeholders instantly; the autoscaler refills the buffer',
            'Buffer size is an explicit cost versus latency trade-off',
            'Image pre-caching and fast-start nodes help',
            'Measures pod-to-Ready time and share of pods waiting for new nodes',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: scheduling.k8s.io/v1\nkind: PriorityClass\nmetadata:\n  name: overprovisioning\nvalue: -10\nglobalDefault: false\ndescription: Placeholder pods that real workloads may preempt.\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: capacity-buffer\nspec:\n  replicas: 3\n  selector:\n    matchLabels:\n      app: capacity-buffer\n  template:\n    metadata:\n      labels:\n        app: capacity-buffer\n    spec:\n      priorityClassName: overprovisioning\n      containers:\n        - name: pause\n          image: registry.k8s.io/pause:3.9\n          resources:\n            requests:\n              cpu: "1"\n              memory: 2Gi',
          },
        },
      ],
      takeaway:
        'Node autoscalers react to Pending pods, so scale-up is never instant. Buy speed with negative-priority placeholder pods, and make sure consolidation and drains are safe.',
    },

    // ───────────────────────── M. RBAC and identity ─────────────────────────
    {
      id: 'k8s-rbac-identity',
      title: 'RBAC, ServiceAccounts and IRSA',
      level: 'core',
      setup:
        'A security review of your EKS cluster is coming. The interviewer asks how access is controlled for both people and workloads.',
      steps: [
        {
          id: 'k8s-rbac-identity-1',
          kind: 'open',
          interviewer:
            'Explain how Kubernetes RBAC works and how you would apply least privilege for a CI pipeline that deploys to one namespace.',
          modelAnswer:
            "RBAC is purely additive: there are no deny rules. A **Role** lists permitted verbs on resources within a namespace. A **ClusterRole** does the same cluster-wide, or for non-namespaced resources, and can also be reused in a single namespace. A **RoleBinding** grants a role to subjects, which are users, groups or ServiceAccounts, within a namespace. A **ClusterRoleBinding** grants across the whole cluster.\n\nFor a CI deployer I'd create a dedicated ServiceAccount in the target namespace. I'd write a Role listing only what the pipeline needs, for example get, list, patch and update on `deployments`, and `get` on `pods` and `replicasets` so `rollout status` works. No access to secrets unless it must manage them, no `*` verbs, and nothing cluster-wide. Then a RoleBinding. I'd verify with `kubectl auth can-i --as=system:serviceaccount:shop:ci-deployer`, including checking that it can't do things it shouldn't.\n\nBetter still, CI shouldn't hold a long-lived token. In the GitOps model the cluster pulls, so CI needs no cluster credentials. Otherwise I'd use short-lived federated credentials through OIDC.\n\nBeware escalation paths. Permission to create pods, bind roles, or read secrets can often be turned into broader access, so I review those verbs specifically.",
          keyPoints: [
            'RBAC is additive; Role vs ClusterRole vs bindings',
            'Dedicated ServiceAccount and narrow namespaced Role for CI',
            'Verifies with kubectl auth can-i using impersonation',
            'Prefers pull-based GitOps or short-lived OIDC credentials over long-lived tokens',
            'Watches escalation verbs: secrets, create pods, bind or escalate roles',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: ci-deployer\n  namespace: shop\nrules:\n  - apiGroups: ["apps"]\n    resources: ["deployments"]\n    verbs: ["get", "list", "watch", "patch", "update"]\n  - apiGroups: ["apps"]\n    resources: ["replicasets"]\n    verbs: ["get", "list", "watch"]\n  - apiGroups: [""]\n    resources: ["pods"]\n    verbs: ["get", "list", "watch"]',
          },
        },
        {
          id: 'k8s-rbac-identity-2',
          kind: 'code-bug',
          bridge: 'Good. Here is what I found in a real repo. The pipeline "just needed to work".',
          interviewer:
            'This binding was added to unblock the deployment pipeline. Click the line that creates the security problem.',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: ci-deployer\n  namespace: shop\nsubjects:\n  - kind: ServiceAccount\n    name: ci-deployer\n    namespace: shop\nroleRef:\n  apiGroup: rbac.authorization.k8s.io\n  kind: ClusterRole\n  name: cluster-admin',
          },
          bugLines: [13],
          explanation:
            'Binding cluster-admin through a RoleBinding limits it to the shop namespace, but that is still full control there, including reading every secret and editing RBAC. A leaked CI token becomes a namespace takeover. Bind a purpose-built Role that grants only deployment-related verbs.',
          fixedSource:
            'apiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: ci-deployer\n  namespace: shop\nsubjects:\n  - kind: ServiceAccount\n    name: ci-deployer\n    namespace: shop\nroleRef:\n  apiGroup: rbac.authorization.k8s.io\n  kind: Role\n  name: ci-deployer',
        },
        {
          id: 'k8s-rbac-identity-3',
          kind: 'open',
          bridge: 'Right. Now the workload side: pods that call AWS.',
          interviewer:
            'Your FastAPI pod needs to read one S3 bucket. How do you give it AWS credentials on EKS without putting keys in the cluster, and what is the difference between IRSA and EKS Pod Identity?',
          modelAnswer:
            "No static keys. The pod gets a short-lived credential tied to its Kubernetes ServiceAccount.\n\nWith **IRSA**, IAM Roles for Service Accounts, the cluster has an OIDC issuer registered as an IAM identity provider. I annotate the ServiceAccount with the role ARN. An admission webhook injects a projected ServiceAccount token with the STS audience and environment variables, and the AWS SDK exchanges that token through `AssumeRoleWithWebIdentity`. The role's trust policy matters most: it must pin the `sub` claim to `system:serviceaccount:<namespace>:<name>`, otherwise any pod in the cluster could assume it.\n\n**EKS Pod Identity** is the newer approach. I install an agent as a DaemonSet, and create an association between a role, a namespace and a ServiceAccount through the EKS API. The role trusts the EKS Pod Identity service principal rather than a per-cluster OIDC provider. No annotation is needed, and there is no per-cluster OIDC trust edit, so reusing a role across clusters is simpler.\n\nI'd choose Pod Identity for new clusters where supported, and IRSA where I need it, such as non-EKS or some older setups. In both cases one role per workload, scoped to the bucket and prefix, and CloudTrail to audit use.",
          keyPoints: [
            'Short-lived credentials via the ServiceAccount, no static keys',
            'IRSA uses an OIDC provider, annotation and a projected token with web identity',
            'Trust policy must pin the namespace and ServiceAccount in the sub claim',
            'Pod Identity uses an agent, an association, and the EKS service principal',
            'One narrowly scoped role per workload, audited in CloudTrail',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: api\n  namespace: prod\n  annotations:\n    eks.amazonaws.com/role-arn: arn:aws:iam::111122223333:role/api-prod-s3-read',
          },
        },
        {
          id: 'k8s-rbac-identity-4',
          kind: 'code-fill',
          bridge: 'Good. Write the annotation and think about the token.',
          interviewer:
            'Fill in the blanks. The first is the annotation key used for IRSA. The second turns off the default API token mount for a pod that never talks to the Kubernetes API.',
          lang: 'yaml',
          template:
            'apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: api\n  namespace: prod\n  annotations:\n    ___: arn:aws:iam::111122223333:role/api-prod-s3-read\n---\napiVersion: v1\nkind: Pod\nmetadata:\n  name: api\nspec:\n  serviceAccountName: api\n  ___: false\n  containers:\n    - name: api\n      image: registry.example.com/api:1.8.0',
          blanks: [['eks.amazonaws.com/role-arn'], ['automountServiceAccountToken']],
          explanation:
            'IRSA reads the role from the eks.amazonaws.com/role-arn annotation on the ServiceAccount. automountServiceAccountToken: false stops the default Kubernetes API token being mounted, which removes a credential an attacker could steal. The IRSA webhook injects its own projected token with the STS audience, so disabling the default mount is generally compatible, but test it in your cluster.',
        },
      ],
      takeaway:
        'RBAC grants only add, so bind narrow Roles. Give pods short-lived cloud credentials through IRSA or Pod Identity, with trust pinned to one namespace and ServiceAccount.',
    },

    // ───────────────────────── N. Pod security and admission ─────────────────────────
    {
      id: 'k8s-pod-security-admission',
      title: 'Pod Security Standards and admission control',
      level: 'deep',
      setup:
        'The security team wants guardrails so that no team can run privileged containers in production. The interviewer asks how you enforce this.',
      steps: [
        {
          id: 'k8s-pod-security-admission-1',
          kind: 'open',
          interviewer:
            'How would you stop teams from deploying privileged or root containers to production, and how would you roll that out without breaking existing workloads?',
          modelAnswer:
            "I'd use **Pod Security Admission**, which is built in and enforces the **Pod Security Standards** through namespace labels. The three profiles are `privileged`, which is unrestricted, `baseline`, which blocks known privilege escalations like hostNetwork and privileged containers, and `restricted`, which follows current hardening practice: non-root, no privilege escalation, drop all capabilities, and a seccomp profile.\n\nRollout is staged using the three modes. First set `warn` and `audit` to restricted on each namespace to see what would break, without blocking. Teams fix their manifests: `runAsNonRoot`, `allowPrivilegeEscalation: false`, `capabilities.drop: [ALL]` and `seccompProfile: RuntimeDefault`, often with `readOnlyRootFilesystem` too, which is good practice even though the standard does not require it. When the warnings are clean, switch `enforce`. System namespaces that truly need privilege get baseline or privileged, explicitly.\n\nPod Security Admission has no custom rules or exemptions per workload. For richer policy, like requiring resource limits, allowed registries or signed images, I'd add a policy engine: **ValidatingAdmissionPolicy** with CEL, built in, or Kyverno or Gatekeeper.\n\nI'd keep policies in Git, test them in CI, and measure the number of violations over time.",
          keyPoints: [
            'Pod Security Admission enforces Privileged, Baseline, Restricted through namespace labels',
            'Staged rollout: warn and audit first, then enforce',
            'Restricted requires non-root, no escalation, drop ALL and seccomp',
            'Custom rules need ValidatingAdmissionPolicy, Kyverno or Gatekeeper',
            'Policies live in Git and are tested in CI',
          ],
          code: {
            lang: 'yaml',
            source:
              'apiVersion: v1\nkind: Namespace\nmetadata:\n  name: payments\n  labels:\n    pod-security.kubernetes.io/enforce: baseline\n    pod-security.kubernetes.io/warn: restricted\n    pod-security.kubernetes.io/audit: restricted',
          },
        },
        {
          id: 'k8s-pod-security-admission-2',
          kind: 'mcq',
          bridge: 'Good. Now the ordering of admission, since people get it wrong.',
          interviewer:
            'One webhook injects a sidecar into pods, and another rejects pods that exceed a size limit. In what order does the API server run them?',
          options: [
            {
              text: 'Validating webhooks first, then mutating webhooks',
              why: 'That would validate objects that are about to be changed. Validation must see the final object, so it runs after mutation.',
            },
            {
              text: 'Mutating admission first, then schema validation, then validating admission',
              why: 'Mutations can change the object, so they run first. Validation then sees the final result, which is how the sidecar gets checked against your size rules.',
            },
            {
              text: 'They run in parallel with no guaranteed order',
              why: 'The phases are ordered. Mutating webhooks may even be invoked more than once if later mutations change the object.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-pod-security-admission-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a hardened container that still fails the restricted profile.',
          interviewer:
            'This otherwise hardened container is rejected in a namespace enforcing the restricted profile. Click the line that violates it.',
          code: {
            lang: 'yaml',
            source:
              'containers:\n  - name: api\n    image: registry.example.com/api:3.1.0\n    securityContext:\n      runAsNonRoot: true\n      allowPrivilegeEscalation: false\n      seccompProfile:\n        type: RuntimeDefault\n      capabilities:\n        drop: ["ALL"]\n        add: ["NET_ADMIN"]',
          },
          bugLines: [11],
          explanation:
            'The restricted profile requires dropping ALL capabilities and only allows adding back NET_BIND_SERVICE. NET_ADMIN lets the process reconfigure networking, which is exactly the kind of privilege the profile forbids. Remove the add entry, or if the app only needs a low port, add NET_BIND_SERVICE or listen on a high port.',
          fixedSource:
            'containers:\n  - name: api\n    image: registry.example.com/api:3.1.0\n    securityContext:\n      runAsNonRoot: true\n      allowPrivilegeEscalation: false\n      seccompProfile:\n        type: RuntimeDefault\n      capabilities:\n        drop: ["ALL"]',
        },
        {
          id: 'k8s-pod-security-admission-4',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary check to finish.',
          interviewer:
            'Which Pod Security Standards profile is the most locked down?',
          accepted: ['restricted'],
          explanation:
            'The restricted profile is the strictest of the three, followed by baseline and then privileged. It follows current pod hardening best practice and is the target for most application namespaces.',
        },
      ],
      takeaway:
        'Roll out Pod Security Standards with warn and audit before enforce, aim for restricted on application namespaces, and add a policy engine for rules the built-in profiles cannot express.',
    },

    // ───────────────────────── O. Probes ─────────────────────────
    {
      id: 'k8s-probes',
      title: 'Liveness, readiness and startup probes',
      level: 'warmup',
      setup:
        'An outage began when a database blip caused every API pod to restart at once. The interviewer wants to talk about probes.',
      steps: [
        {
          id: 'k8s-probes-1',
          kind: 'open',
          interviewer:
            'Explain the three probe types, what Kubernetes does when each one fails, and what you would make each one check for a FastAPI service.',
          modelAnswer:
            "A **liveness** probe asks whether the process is stuck beyond recovery. When it fails, the kubelet restarts the container. A **readiness** probe asks whether the pod should receive traffic right now. When it fails, the pod is removed from Service endpoints, but not restarted. A **startup** probe handles slow boot. Until it succeeds, the other two are disabled, and if it never succeeds the container is restarted.\n\nFor FastAPI, liveness should be cheap and local: an endpoint that returns 200 if the event loop can answer. It should not check Postgres or Redis. If it did, a database outage would fail liveness on every pod, restart them all, and turn a dependency blip into a full outage with a thundering herd on reconnect.\n\nReadiness can reflect the ability to serve: finished warmup, migrations done, and maybe a cheap check that the connection pool is usable. I'd be careful with shared dependencies though, because failing readiness on all pods because Redis is down removes the whole service from rotation, so I may only check what I truly need, and degrade gracefully otherwise.\n\nStartup is for apps that load models or caches, which gives a generous window without a huge liveness delay. I'd tune periods and failure thresholds with real startup times, and alert on restart counts.",
          keyPoints: [
            'Liveness restarts, readiness removes from endpoints, startup gates the others',
            'Liveness should be cheap and not depend on external systems',
            'Readiness reflects ability to serve; be careful with shared dependencies',
            'Startup probe replaces long initial delays for slow boots',
            'Alerts on restart count and probe failures',
          ],
          code: {
            lang: 'yaml',
            source:
              'startupProbe:\n  httpGet: { path: /livez, port: 8000 }\n  periodSeconds: 5\n  failureThreshold: 24\nlivenessProbe:\n  httpGet: { path: /livez, port: 8000 }\n  periodSeconds: 10\n  failureThreshold: 3\nreadinessProbe:\n  httpGet: { path: /readyz, port: 8000 }\n  periodSeconds: 5\n  failureThreshold: 2',
          },
        },
        {
          id: 'k8s-probes-2',
          kind: 'code-bug',
          bridge: 'That is the theory. This is the manifest behind our outage.',
          interviewer:
            'The /ready endpoint checks Postgres and Redis. When Postgres went down, every pod was restarted repeatedly. Click the line that turned a database blip into a restart storm.',
          code: {
            lang: 'yaml',
            source:
              'containers:\n  - name: api\n    image: registry.example.com/api:1.8.0\n    ports:\n      - containerPort: 8000\n    readinessProbe:\n      httpGet:\n        path: /ready\n        port: 8000\n      periodSeconds: 5\n    livenessProbe:\n      httpGet:\n        path: /ready\n        port: 8000\n      periodSeconds: 10',
          },
          bugLines: [13],
          explanation:
            'The liveness probe reuses /ready, which includes dependency checks. When Postgres fails, readiness correctly pulls pods from rotation, but liveness also fails and the kubelet restarts every container, which does nothing to fix the database and adds reconnect load. Liveness should call a cheap, local endpoint such as /livez.',
          fixedSource:
            'containers:\n  - name: api\n    image: registry.example.com/api:1.8.0\n    ports:\n      - containerPort: 8000\n    readinessProbe:\n      httpGet:\n        path: /ready\n        port: 8000\n      periodSeconds: 5\n    livenessProbe:\n      httpGet:\n        path: /livez\n        port: 8000\n      periodSeconds: 10',
        },
        {
          id: 'k8s-probes-3',
          kind: 'mcq',
          bridge: 'Exactly. Now a service that is slow to boot.',
          interviewer:
            'A service takes up to 90 seconds to load a model before it can answer. With a liveness probe it keeps being killed during boot. What is the best fix?',
          options: [
            {
              text: 'Add a startup probe that allows enough time, so liveness only begins after it passes',
              why: 'The startup probe holds off liveness and readiness until the app is up, so you can allow a long boot without making liveness slow to detect later hangs.',
            },
            {
              text: 'Remove the liveness probe entirely',
              why: 'That avoids the kill, but it also loses the restart safety net for a deadlocked process after startup.',
            },
            {
              text: 'Set a very large initialDelaySeconds on the liveness probe',
              why: 'It works, but it is blunt. A fast boot still waits the full delay and a real hang later is detected slowly. A startup probe adapts to actual boot time.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'k8s-probes-4',
          kind: 'oneword',
          bridge: 'Good. One last mechanic.',
          interviewer:
            'When a readiness probe fails, what does Kubernetes remove the pod from? Name the object type that lists the ready backends of a Service, in its modern sliced form.',
          accepted: ['EndpointSlice', 'EndpointSlices', 'Endpoint Slice', 'Endpoint Slices'],
          explanation:
            'A failing readiness probe marks the pod NotReady, and it is dropped from the Service EndpointSlices. The container keeps running. The older Endpoints resource is the same idea without slicing.',
        },
      ],
      takeaway:
        'Liveness is local and cheap, readiness decides traffic, startup buys boot time. Never wire a shared dependency into liveness.',
    },

    // ───────────────────────── P. Graceful shutdown ─────────────────────────
    {
      id: 'k8s-graceful-shutdown',
      title: 'Termination, preStop hooks and graceful shutdown',
      level: 'deep',
      setup:
        'Every deploy of your service produces a handful of 502s, and pods take exactly thirty seconds to go away. The interviewer digs into pod termination.',
      steps: [
        {
          id: 'k8s-graceful-shutdown-1',
          kind: 'open',
          interviewer:
            'Walk me through what happens when a pod is deleted during a rolling update, and why that can cause a few failed requests even with perfect readiness probes.',
          modelAnswer:
            "When a pod is deleted, two things start at the same time. The API server sets a deletion timestamp, and the kubelet begins shutting the pod down: it runs the **preStop** hook, then sends SIGTERM to PID 1 of each container, then waits up to **terminationGracePeriodSeconds**, 30 by default, and sends SIGKILL if it's still running. In parallel, the EndpointSlice controller removes the pod from the Service, and kube-proxy, the ingress controller or the load balancer must each learn about that and update.\n\nThe problem is the race. Endpoint removal propagates asynchronously, so for a moment after SIGTERM, some nodes or load balancers still send new requests to the pod. If the app closes its listener right on SIGTERM, those requests fail with 502s or resets.\n\nThe standard fix is a short **preStop sleep**, around 5 to 15 seconds, so the pod keeps serving while the removal propagates. After that, SIGTERM lets the app stop accepting new connections and finish in-flight ones. The grace period must cover preStop time plus the longest request or drain, because the preStop time counts against it. One catch: an exec `sleep` needs a sleep binary in the image, which distroless images lack. Newer clusters have a native `sleep` lifecycle action for that, so check your version.\n\nSo the order I want is: readiness drops and endpoints update, a delay, SIGTERM, a drain, a clean exit. I'd validate it with a load test during a rollout, expecting zero errors.",
          keyPoints: [
            'Deletion starts preStop, then SIGTERM, then SIGKILL after the grace period',
            'Endpoint removal is concurrent and asynchronous, creating a race',
            'preStop sleep covers propagation delay',
            'Grace period must include preStop time plus drain time',
            'Validates with load during a rollout',
          ],
          code: {
            lang: 'yaml',
            source:
              'spec:\n  terminationGracePeriodSeconds: 45\n  containers:\n    - name: api\n      lifecycle:\n        preStop:\n          exec:\n            command: ["sleep", "10"]',
          },
        },
        {
          id: 'k8s-graceful-shutdown-2',
          kind: 'mcq',
          bridge: 'Good. Now the other symptom: pods that always take exactly thirty seconds to die.',
          interviewer:
            'Every pod takes the full 30 seconds to terminate and is then SIGKILLed, even though the app handles SIGTERM when you run it locally. What is the most likely cause?',
          options: [
            {
              text: 'The readiness probe is still passing',
              why: 'Readiness affects traffic, not signal delivery. Termination proceeds regardless of probe state.',
            },
            {
              text: 'The container starts the app through a shell, so the shell is PID 1 and SIGTERM never reaches the app',
              why: 'Shell-form commands run under /bin/sh -c, which as PID 1 does not forward signals. The app never sees SIGTERM, so Kubernetes waits out the grace period then kills it. Use exec form or exec in the entrypoint.',
            },
            {
              text: 'The PodDisruptionBudget delays deletion',
              why: 'A PDB gates evictions, but once a pod is being deleted it does not hold back the shutdown itself.',
            },
            {
              text: 'The pod has too many replicas',
              why: 'Replica count has no bearing on how long a single pod takes to terminate.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-graceful-shutdown-3',
          kind: 'code-fill',
          bridge: 'Right. Put the pieces in the manifest.',
          interviewer:
            'Fill in the two field names: one for the total time Kubernetes waits before SIGKILL, and one for the hook that runs before SIGTERM.',
          lang: 'yaml',
          template:
            'spec:\n  ___: 45\n  containers:\n    - name: api\n      lifecycle:\n        ___:\n          exec:\n            command: ["sleep", "10"]',
          blanks: [['terminationGracePeriodSeconds'], ['preStop']],
          explanation:
            'terminationGracePeriodSeconds is the upper bound before SIGKILL, and it includes the preStop hook runtime. The preStop lifecycle hook runs before SIGTERM, which is where the propagation delay sleep goes.',
        },
        {
          id: 'k8s-graceful-shutdown-4',
          kind: 'open',
          bridge: 'Good. Make it concrete for our stack.',
          interviewer:
            'For a FastAPI service under uvicorn, how do you build the container and configure the shutdown so a rolling update drops nothing, including long-running requests?',
          modelAnswer:
            "First, make sure uvicorn is PID 1 or receives signals directly. I use exec form in the Dockerfile, `CMD [\"uvicorn\", ...]`, or `exec` in a shell entrypoint, never a bare shell-form command. Otherwise SIGTERM never arrives.\n\nOn SIGTERM, uvicorn stops accepting new connections, lets in-flight requests finish, and then runs the lifespan shutdown, where I close database pools and flush buffers. Recent uvicorn versions have `--timeout-graceful-shutdown` to cap the wait, and I set it below the pod's grace period so uvicorn exits cleanly before SIGKILL.\n\nOn the Kubernetes side: a preStop sleep of around 10 seconds for endpoint propagation, and `terminationGracePeriodSeconds` set to preStop plus the uvicorn timeout plus margin. For example 10 plus 25 inside a 45 second budget. Readiness stays as is, since the endpoint controller already removes the pod on deletion.\n\nFor genuinely long requests, like exports, I'd not hold the connection open for minutes. I'd move them to a background job with a status endpoint. For websockets, clients need reconnect logic.\n\nI'd verify with k6 running during a rollout and require zero failed requests and no 137 exit codes.",
          keyPoints: [
            'Exec-form CMD or exec in the entrypoint so SIGTERM reaches uvicorn',
            'Uvicorn stops accepting, drains in-flight requests, runs lifespan shutdown',
            'Graceful-shutdown timeout below the pod grace period',
            'preStop sleep plus timeout plus margin sizes terminationGracePeriodSeconds',
            'Moves very long work to background jobs; verifies with load and exit codes',
          ],
          code: {
            lang: 'bash',
            caption: 'Entrypoint: exec so uvicorn becomes PID 1 and receives SIGTERM.',
            source:
              '#!/bin/sh\nset -e\nexec uvicorn app.main:app --host 0.0.0.0 --port 8000 --timeout-graceful-shutdown 25',
          },
        },
      ],
      takeaway:
        'Termination is a race between endpoint removal and SIGTERM. Use a preStop sleep, make sure signals reach the app, and size the grace period to cover both.',
    },

    // ───────────────────────── Q. CRDs and operators ─────────────────────────
    {
      id: 'k8s-operators',
      title: 'CRDs, operators and the reconcile loop',
      level: 'deep',
      setup:
        'The interviewer is checking whether you understand how Kubernetes is extended, not just consumed.',
      steps: [
        {
          id: 'k8s-operators-1',
          kind: 'open',
          interviewer:
            'What is a CRD, what is an operator, and how does the reconcile loop work? What properties must a reconciler have to be safe?',
          modelAnswer:
            "A **CustomResourceDefinition** registers a new API type with the API server, say `Database`, with a schema. After that, `kubectl apply` works on it like on any built-in object, with validation, RBAC, watch and storage in etcd. A CRD by itself does nothing, it is just data.\n\nAn **operator** is a controller that watches those custom resources and drives the world toward what they say. It runs a **reconcile loop**: get an event for an object, read the desired state from its spec, observe the actual state, compute the difference, act to close it, record progress in `status`, and requeue if needed.\n\nA reconciler has to be **level-triggered** and **idempotent**. It should not depend on which event arrived, because events can be missed, duplicated or coalesced. It reads the current state and converges. Running it twice must give the same result, so creating a child resource should be create-or-update, not blind create. It also needs to handle partial failure, by retrying with backoff, and use **finalizers** for cleanup of external resources before the object is deleted. In HA setups, leader election ensures only one instance acts.\n\nI'd also set owner references so child objects are garbage collected, and expose metrics on reconcile errors and queue depth.",
          keyPoints: [
            'CRD adds an API type; an operator adds the behavior',
            'Reconcile loop: read spec, observe, diff, act, update status',
            'Level-triggered and idempotent rather than event-driven',
            'Create-or-update, retries with backoff, finalizers for cleanup',
            'Owner references, leader election and reconcile metrics',
          ],
          code: {
            lang: 'yaml',
            caption: 'A custom resource a hypothetical operator would reconcile.',
            source:
              'apiVersion: example.com/v1\nkind: Database\nmetadata:\n  name: orders\nspec:\n  engine: postgres\n  version: "16"\n  replicas: 3\n  storage: 100Gi\n  backup:\n    schedule: "0 3 * * *"',
          },
        },
        {
          id: 'k8s-operators-2',
          kind: 'mcq',
          bridge: 'Good. Let me probe the level-triggered point.',
          interviewer:
            'Your operator crashes for five minutes while someone changes a custom resource twice. When it restarts, what should a correct reconciler do?',
          options: [
            {
              text: 'Replay both missed change events in order',
              why: 'Controllers are not guaranteed a replay of every intermediate change. Designing for that leads to fragile logic.',
            },
            {
              text: 'List current objects, read the latest spec, and converge actual state to it',
              why: 'Level-triggered design only cares about the current desired state versus the current observed state, so missed intermediate events do not matter.',
            },
            {
              text: 'Wait for the next change event before doing anything',
              why: 'Informers re-list on startup and enqueue every object, and a robust controller reconciles them rather than waiting.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-operators-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a reconciler I reviewed. It works once and then logs errors forever.',
          interviewer:
            'After the first successful pass, every reconcile fails with an AlreadyExists error. Click the line.',
          code: {
            lang: 'python',
            source:
              'def reconcile(name: str, namespace: str) -> None:\n    app = api.get_app(name, namespace)\n    if app is None:\n        return\n    api.create_deployment(build_deployment(app))\n    api.update_status(app, phase="Reconciled")',
          },
          bugLines: [5],
          explanation:
            'A reconciler runs repeatedly for the same object, so it has to be idempotent. An unconditional create fails on the second run because the Deployment exists, and it would never apply spec changes either. Use get-then-patch or create-or-update, and compare desired against actual.',
          fixedSource:
            'def reconcile(name: str, namespace: str) -> None:\n    app = api.get_app(name, namespace)\n    if app is None:\n        return\n    api.apply_deployment(build_deployment(app))\n    api.update_status(app, phase="Reconciled")',
        },
        {
          id: 'k8s-operators-4',
          kind: 'open',
          bridge: 'Good. Now let me ask the production question.',
          interviewer:
            'Your platform team wants to write a custom operator for an internal service. When is that a good idea, and what operational risks come with it?',
          modelAnswer:
            "I'd write an operator only when three things are true. The domain has ongoing lifecycle work that humans would otherwise do repeatedly, like failover, upgrades or backups. The desired state can be expressed declaratively. And no mature operator already exists, because adopting one such as CloudNativePG or cert-manager beats building one. If all I need is templating manifests, Helm or Kustomize is enough, and a controller is overkill.\n\nThe risks. An operator is production software that sits in the control path, so bugs can mass-delete or mass-restart resources. Its RBAC is usually broad, which makes it a security target. A reconcile bug that loops can hammer the API server. CRD schema changes need versioning and conversion, and you can't casually change them once objects exist. A stuck **finalizer** can leave objects in Terminating forever. And upgrades of the operator itself must be safe for the objects it manages.\n\nMitigations: use a framework like kubebuilder or controller-runtime, keep reconcile idempotent, rate-limit work queues, add leader election, expose metrics, and test with envtest or a kind cluster. I'd start with a narrow scope and dry-run or observe-only mode before it acts.\n\nOwnership matters too: someone must own it on call.",
          keyPoints: [
            'Justifies operators for recurring lifecycle work with declarative state',
            'Prefers existing operators and uses Helm or Kustomize for plain templating',
            'Risks: broad RBAC, runaway loops, bad CRD versioning, stuck finalizers',
            'Uses a framework, idempotent reconcile, rate limits and leader election',
            'Tests in a real cluster and plans on-call ownership',
          ],
        },
      ],
      takeaway:
        'CRDs add vocabulary and operators add behaviour. Build only what you need to own, and make the reconciler level-triggered and idempotent.',
    },

    // ───────────────────────── R. Debugging toolkit ─────────────────────────
    {
      id: 'k8s-debugging',
      title: 'The kubectl debugging toolkit',
      level: 'warmup',
      setup:
        'It is 2 AM and you are paged. The interviewer wants to watch you debug a broken workload.',
      steps: [
        {
          id: 'k8s-debugging-1',
          kind: 'open',
          interviewer:
            'You are paged because the checkout pod is in CrashLoopBackOff. Walk me through exactly what you run and what you look for.',
          modelAnswer:
            "I start with `kubectl get pods` for the restart count and age, then `kubectl describe pod`. Describe tells me a lot: the **Last State** with its reason and exit code, such as OOMKilled with exit code 137, an error exit, or a failing probe, plus the **Events** section for image pull errors, failed mounts or probe failures.\n\nNext the logs. The current container may have just restarted and be empty, so `kubectl logs --previous` shows the output of the crashed instance. For multi-container pods I add `-c`. I also check recent cluster events sorted by time, because they show node-level problems.\n\nThen I split by cause. Exit 137 with OOMKilled means a memory limit problem, so I compare usage with the limit through `kubectl top` or Prometheus. Exit 1 with a stack trace means app or config, so I check the ConfigMap, Secret and environment. A liveness probe killing a slow starter points to a startup probe. A recent rollout points to `kubectl rollout undo` as the first move to restore service.\n\nIf logs don't explain it, I use `kubectl debug` to add an ephemeral container, or run a copy of the pod with a different command and a shell.\n\nCrashLoopBackOff itself is just the restart backoff, which grows up to five minutes, and not a root cause.",
          keyPoints: [
            'describe shows last state, exit code and events',
            'logs --previous for the crashed container',
            'Exit 137 and OOMKilled point to memory limits',
            'Considers recent rollouts and rolls back first to restore service',
            'kubectl debug for deeper investigation; CrashLoopBackOff is a symptom',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl get pods -l app=checkout\nkubectl describe pod checkout-7d9f8b6c5-x2k4m\nkubectl logs checkout-7d9f8b6c5-x2k4m --previous\nkubectl get events --sort-by=.lastTimestamp | tail -20\nkubectl top pod checkout-7d9f8b6c5-x2k4m --containers',
          },
        },
        {
          id: 'k8s-debugging-2',
          kind: 'oneword',
          bridge: 'Good. Quick one on logs.',
          interviewer:
            'Which kubectl logs flag shows the output of the previous, crashed instance of the container? Give the flag name.',
          accepted: ['--previous', 'previous', '-p', '--previous=true'],
          explanation:
            'kubectl logs --previous (or -p) returns the logs of the last terminated container instance. After a crash, the current instance is often empty, so this is where the failure message lives.',
        },
        {
          id: 'k8s-debugging-3',
          kind: 'code-fill',
          bridge: 'Right. Now suppose the image is distroless and has no shell.',
          interviewer:
            'Fill in the command to attach a busybox ephemeral container that shares the process namespace of the app container named api.',
          lang: 'bash',
          template: 'kubectl ___ -it checkout-7d9f8b6c5-x2k4m --image=busybox:1.36 ___=api -- sh',
          blanks: [['debug'], ['--target']],
          explanation:
            'kubectl debug adds an ephemeral container to a running pod, useful for distroless images with no shell. --target makes the debug container share the process namespace of the named container, where the runtime supports it, so you can inspect its processes.',
        },
        {
          id: 'k8s-debugging-4',
          kind: 'open',
          bridge: 'Good. A harder one: the pods are healthy but callers get errors.',
          interviewer:
            'All pods are Running and Ready, but clients calling the Service from another pod time out. How do you bisect the problem?',
          modelAnswer:
            "I walk the request path from the inside out and test each hop, so I only have one variable at a time.\n\nFirst the pod itself: `kubectl port-forward` to a pod and curl it. If that fails, the problem is in the app, its listen address, or port. A classic is binding to 127.0.0.1 instead of 0.0.0.0.\n\nSecond the Service: `kubectl get endpointslices` for that Service. Empty endpoints mean the selector doesn't match the pod labels or the pods aren't Ready. Then check that `targetPort` matches what the container listens on.\n\nThird DNS: from a debug pod, `nslookup service.namespace` and see whether it resolves to the ClusterIP. Then curl the ClusterIP directly. If the IP works and the name doesn't, it's CoreDNS or ndots. If neither works, suspect kube-proxy or the CNI on that node.\n\nFourth policy: is there a NetworkPolicy in either namespace? A default-deny without an allow rule gives silent timeouts, while a refused connection implies something is reachable but not listening. I test from pods in different namespaces and nodes to separate policy from node problems.\n\nLast, if traffic comes in via Ingress, I check the controller logs and its backend health.",
          keyPoints: [
            'Bisects hop by hop: pod, endpoints, Service, DNS, policy, ingress',
            'port-forward isolates the app from the network',
            'Empty EndpointSlices mean selector or readiness problems; check targetPort',
            'Compares name versus ClusterIP to separate DNS from routing',
            'Timeouts suggest NetworkPolicy drops while refusals suggest no listener',
          ],
          code: {
            lang: 'bash',
            source:
              'kubectl port-forward pod/payments-6b8d7c9f4-abcde 8000:8000 &\ncurl -s localhost:8000/healthz\nkubectl get endpointslices -l kubernetes.io/service-name=payments\nkubectl run netshoot --rm -it --image=nicolaka/netshoot -- sh\nnslookup payments.shop.svc.cluster.local\ncurl -sv http://payments.shop.svc.cluster.local:80/healthz',
          },
        },
      ],
      takeaway:
        'Debug with evidence in order: describe, previous logs, events, then ephemeral containers. For network faults, bisect pod, endpoints, Service, DNS and policy.',
    },

    // ───────────────────────── S. Chaos session ─────────────────────────
    {
      id: 'k8s-zero-downtime-chaos',
      title: 'Proving zero downtime: drains, load and chaos',
      level: 'deep',
      setup:
        'You built a local kind cluster running FastAPI, Postgres and Redis and want to prove it survives node loss. The interviewer asks how you would run the experiment.',
      steps: [
        {
          id: 'k8s-zero-downtime-chaos-1',
          kind: 'open',
          interviewer:
            'Design a chaos session on a local kind cluster: drain a node and kill pods while load runs, and prove that no requests failed. What must be true of the app and the manifests first, and how do you measure?',
          modelAnswer:
            "The experiment only passes if the preconditions are in place. The API needs at least two or three replicas, spread across nodes with topology spread or anti-affinity. A **PodDisruptionBudget** must allow only one pod down. Rolling updates use `maxUnavailable: 0`. The readiness probe is honest, a **preStop sleep** covers endpoint propagation, the app handles SIGTERM and drains, and the grace period is long enough. Clients should have sensible timeouts and retries on idempotent calls, since a connection already on a dying pod can still break.\n\nThe measurement is a **k6** script with constant arrival rate, fixed thresholds like `http_req_failed` at zero, and p99 latency bounds. I start the load first, get a steady baseline for a minute, then inject faults one at a time: cordon and drain a worker with the Eviction API, delete random pods, and restart a rollout. I watch k6's failed-request count and latency percentiles, and in parallel `kubectl get pods -w` to see the timeline.\n\nPass means zero failures and p99 within budget. When it fails, the timing of the errors tells me why: errors at the start of pod termination suggest the endpoint race, errors on node loss suggest too few replicas or no PDB.\n\nI'd then automate it in CI against kind so regressions are caught.",
          keyPoints: [
            'Preconditions: replicas spread over nodes, PDB, maxUnavailable 0, honest readiness',
            'preStop sleep and SIGTERM handling with a long enough grace period',
            'k6 with a failure-rate threshold and latency bounds, steady baseline first',
            'Inject faults one at a time and watch the timeline',
            'Uses error timing to diagnose, and automates the test',
          ],
          code: {
            lang: 'typescript',
            caption: 'k6 script: fail the run if any request fails.',
            source:
              "import http from 'k6/http'\n\nexport const options = {\n  scenarios: {\n    steady: {\n      executor: 'constant-arrival-rate',\n      rate: 100,\n      timeUnit: '1s',\n      duration: '5m',\n      preAllocatedVUs: 50,\n    },\n  },\n  thresholds: {\n    http_req_failed: ['rate==0'],\n    http_req_duration: ['p(99)<500'],\n  },\n}\n\nexport default function () {\n  http.get('http://localhost:8080/healthz')\n}",
          },
        },
        {
          id: 'k8s-zero-downtime-chaos-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the fault injection a teammate scripted. The test passes, but I do not trust it.',
          interviewer:
            'This script is supposed to simulate a planned node drain. Click the line that makes the experiment unrepresentative and risky.',
          code: {
            lang: 'bash',
            source:
              'kubectl cordon kind-worker\nkubectl delete pods -A --field-selector spec.nodeName=kind-worker --wait=false\nkubectl get pods -A -o wide\nkubectl uncordon kind-worker',
          },
          bugLines: [2],
          explanation:
            'Deleting pods directly bypasses the Eviction API, so PodDisruptionBudgets are not honoured and it does not model what upgrades and autoscalers do. It also hits system pods and DaemonSet pods indiscriminately. Use kubectl drain, which evicts respecting PDBs.',
          fixedSource:
            'kubectl cordon kind-worker\nkubectl drain kind-worker --ignore-daemonsets --delete-emptydir-data --timeout=5m\nkubectl get pods -A -o wide\nkubectl uncordon kind-worker',
        },
        {
          id: 'k8s-zero-downtime-chaos-3',
          kind: 'mcq',
          bridge: 'Right. Now interpret a result.',
          interviewer:
            'During the drain test, k6 reports a small burst of 502s that always begins right when a pod starts terminating, while node loss itself causes none. What is the most likely cause?',
          options: [
            {
              text: 'The PodDisruptionBudget is set too strictly',
              why: 'A too-strict PDB makes the drain slow or stuck, not produce 502s from pods that are being terminated.',
            },
            {
              text: 'The pod stops accepting connections on SIGTERM before the endpoint removal has propagated',
              why: 'This is the classic race. Requests still routed to the terminating pod fail. A preStop sleep that keeps serving during propagation fixes it.',
            },
            {
              text: 'The scheduler placed the new pods on the wrong node',
              why: 'Placement affects capacity or spread, not errors that line up with the start of termination.',
            },
            {
              text: 'The HPA scaled down at the same time',
              why: 'An unrelated scale-down could add noise, but errors that always start exactly when termination starts point to the shutdown sequence itself.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'k8s-zero-downtime-chaos-4',
          kind: 'open',
          bridge: 'Good. Finally, you mentioned doing the same on EKS.',
          interviewer:
            'You then deploy the same app to EKS with Terraform. What differs from kind in practice, and what new failure modes does the real cloud add?',
          modelAnswer:
            "The manifests are mostly the same, but around them a lot becomes real. Where kind gives me a single machine, EKS has real **availability zones**, so topology spread across zones matters and zonal EBS volumes pin Postgres pods. Where kind uses a port mapping or an ingress add-on, EKS needs the **AWS Load Balancer Controller** to create an ALB or NLB, which has its own health checks and target registration delay. That can reintroduce the termination race, so I'd use pod readiness gates or a longer preStop and deregistration delay.\n\nIdentity is new: IRSA or Pod Identity for AWS access, instead of nothing. Storage uses the EBS CSI driver and a StorageClass with WaitForFirstConsumer. Node capacity comes from managed node groups or Karpenter, so scale-up takes minutes and drains happen for real during upgrades. The control plane is managed, so I can't break etcd, but I do have upgrade windows and API version deprecations to handle.\n\nTerraform brings its own concerns: the VPC and subnets, cluster add-ons, state and the order of creating the cluster before the Kubernetes and Helm providers.\n\nFor Postgres and Redis I'd probably switch to RDS and ElastiCache, as the stateful parts are better managed. I'd rerun the same k6 and drain tests there, and add a zone failure test.",
          keyPoints: [
            'Real zones, zonal volumes and spread requirements',
            'Load balancer controller adds target registration and deregistration timing',
            'IRSA or Pod Identity, EBS CSI and node provisioning via node groups or Karpenter',
            'Managed control plane but real upgrade and API deprecation work',
            'Terraform ordering and a preference for managed Postgres and Redis',
          ],
          code: {
            lang: 'hcl',
            caption: 'Starting point only: EKS via the community module. Pin the module and a currently supported cluster version.',
            source:
              'module "eks" {\n  source  = "terraform-aws-modules/eks/aws"\n  version = "<pinned-module-version>"\n\n  cluster_name    = "interview-lab"\n  cluster_version = "<supported-version>"\n  vpc_id          = module.vpc.vpc_id\n  subnet_ids      = module.vpc.private_subnets\n\n  eks_managed_node_groups = {\n    default = {\n      instance_types = ["m6i.large"]\n      min_size       = 3\n      max_size       = 6\n      desired_size   = 3\n    }\n  }\n}',
          },
        },
      ],
      takeaway:
        'Zero downtime is a property you prove with load plus real faults. Use drain, not delete, read the timing of errors, and expect cloud load balancers to add their own propagation delays.',
    },

    // ───────────────────────── T. Stuck pods triage ─────────────────────────
    {
      id: 'k8s-stuck-pods',
      title: 'Pending, ContainerCreating, ImagePullBackOff and Terminating',
      level: 'core',
      setup:
        'The page says several pods are stuck, but not crashing. The interviewer wants to know how you read each stuck state.',
      steps: [
        {
          id: 'k8s-stuck-pods-1',
          kind: 'open',
          interviewer:
            'Four pods in the same namespace are stuck: one Pending, one ContainerCreating, one ImagePullBackOff and one Terminating for twenty minutes. How do you triage each, and what is the first command every time?',
          modelAnswer:
            "The first command is always `kubectl describe pod`, and I read the Events at the bottom, because each stuck state belongs to a different component and the event names it.\n\n**Pending** with no node means the scheduler. The `FailedScheduling` event lists why per node: insufficient CPU or memory against requests, untolerated taints, node affinity or selector mismatch, a PVC that is unbound, or topology spread that cannot be satisfied. **ContainerCreating** means the pod is bound and the kubelet is working. Usual suspects are `FailedMount` on a volume or secret that doesn't exist, a CNI problem such as no free IPs, or a RWO volume still attached to the old node. **ImagePullBackOff** is the kubelet failing to pull: wrong tag, a private registry without `imagePullSecrets` or node IAM permission, rate limits, or no network path. The event includes the real error, so I read it instead of guessing.\n\n**Terminating** means deletion started and something blocks it: a finalizer still on the object, a container ignoring SIGTERM until the grace period ends, or the node is unreachable so the kubelet can't confirm the stop. I check `metadata.finalizers` and the node status before I even think about `--force`, since force-deleting only removes the API object and can leave a stateful process running.\n\nAcross all of them, `kubectl get events -A --sort-by=.lastTimestamp` shows the cluster-wide picture.",
          keyPoints: [
            'describe pod Events name the component at fault',
            'Pending is the scheduler; read FailedScheduling per-node reasons',
            'ContainerCreating is kubelet, volumes or CNI; ImagePullBackOff is the registry path',
            'Terminating: finalizers, ignored SIGTERM, or an unreachable node',
            'Force delete removes the API object only and is a last resort',
          ],
          code: {
            lang: 'bash',
            caption: 'Same first moves for every stuck state.',
            source:
              'kubectl describe pod stuck-pod-abc12 | sed -n "/Events:/,\\$p"\nkubectl get pod stuck-pod-abc12 -o jsonpath="{.metadata.finalizers}"\nkubectl get nodes\nkubectl get events -A --sort-by=.lastTimestamp | tail -30',
          },
        },
        {
          id: 'k8s-stuck-pods-2',
          kind: 'mcq',
          bridge: 'Good. Now a specific one I see after node failures.',
          interviewer:
            "After a node died, the replacement StatefulSet pod has been in ContainerCreating for ten minutes with the event 'Multi-Attach error for volume: Volume is already exclusively attached to one node'. What is going on?",
          options: [
            {
              text: 'The ReadWriteOnce volume is still attached to the dead node, so it cannot attach to the new one until the old attachment is released.',
              why: 'Correct. RWO block volumes attach to one node at a time. After a node failure the attach/detach controller has to detach it, which can take minutes, and you can speed it up by confirming the node is really gone and deleting the stale VolumeAttachment or the node object.',
            },
            {
              text: 'The image is too large and the pull is still running.',
              why: 'A slow pull shows Pulling events, not a volume attach error.',
            },
            {
              text: 'The scheduler has not found a node with enough memory.',
              why: 'That would leave the pod Pending with FailedScheduling, not ContainerCreating with an attach error.',
            },
            {
              text: 'The PodDisruptionBudget is blocking the new pod from starting.',
              why: 'A PDB only gates evictions. It never delays the start of a replacement pod.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'k8s-stuck-pods-3',
          kind: 'code-fill',
          bridge: 'Right. Last, the quick way to see only the problems across the cluster.',
          interviewer: 'Fill in the event type filter and the sort field to list recent problem events across all namespaces.',
          lang: 'bash',
          template:
            'kubectl get events -A --field-selector type=___ --sort-by=.___',
          blanks: [['Warning'], ['lastTimestamp', 'metadata.creationTimestamp']],
          explanation:
            'Events are typed Normal or Warning, and filtering to Warning removes the routine noise. Sorting by lastTimestamp puts the most recent problems at the bottom. Events expire after about an hour by default, so on an old incident you need your logging pipeline instead.',
        },
      ],
      takeaway:
        'Each stuck state points at a component: Pending is the scheduler, ContainerCreating is the kubelet, volumes or CNI, ImagePullBackOff is the registry path, Terminating is a finalizer or a dead node. The Events section tells you which.',
    },

    // ───────────────────────── U. Cluster upgrades ─────────────────────────
    {
      id: 'k8s-cluster-upgrade',
      title: 'Upgrading a cluster without an outage',
      level: 'deep',
      setup:
        'Your EKS cluster is two minor versions behind and the provider will soon stop supporting it. The interviewer asks for the plan.',
      steps: [
        {
          id: 'k8s-cluster-upgrade-1',
          kind: 'open',
          interviewer:
            'You own a production EKS cluster that is two minor versions behind. How do you upgrade it, in what order, and what breaks most often?',
          modelAnswer:
            "One minor version at a time, never skipping, and I treat it as a project with a staging dry run. First I find what will break: removed or deprecated APIs. I scan manifests and Helm releases with a tool like pluto or kubent, and check the API server's `apiserver_requested_deprecated_apis` metric to see what clients are actually calling, since old controllers and CI tooling are the usual offenders. I also read the release notes for behaviour changes in the CNI, CSI drivers and ingress controller I run.\n\nOrder matters because of version skew. The control plane goes first, since kubelets can be older than the API server but never newer. Then the add-ons that have compatibility matrices, like CoreDNS, kube-proxy, the VPC CNI and the EBS CSI driver. Then the nodes, either by rolling a managed node group or, with Karpenter, by letting nodes drift to a new AMI. Node rolls are drains, so PDBs, spread and graceful shutdown decide whether users notice. Check the skew policy for your exact versions.\n\nThe control plane upgrade can't be rolled back, which is why staging matters. Falling too far behind costs money too, because EKS charges more for versions in extended support.\n\nI'd schedule this quarterly so each upgrade is small, and keep the upgrade runbook in Git.",
          keyPoints: [
            'One minor at a time; test in staging first',
            'Find removed APIs with pluto or kubent and the deprecated-APIs metric',
            'Control plane, then add-ons, then nodes, because kubelets may lag but never lead',
            'Node roll is a drain, so PDBs and graceful shutdown matter',
            'Control plane upgrades cannot be rolled back; do them regularly and small',
          ],
          code: {
            lang: 'bash',
            caption: 'Find deprecated API usage before touching the cluster.',
            source:
              'pluto detect-helm -o wide\npluto detect-files -d ./manifests\nkubectl get --raw /metrics | grep apiserver_requested_deprecated_apis',
          },
        },
        {
          id: 'k8s-cluster-upgrade-2',
          kind: 'oneword',
          bridge: 'Good. Name the kind of tooling you would use for the API scan.',
          interviewer:
            'Name one open-source CLI that scans manifests or Helm releases for deprecated or removed Kubernetes API versions.',
          accepted: ['pluto', 'kubent', 'kube-no-trouble', 'kube no trouble'],
          explanation:
            'Pluto and kubent (kube-no-trouble) both compare what you have deployed against the removed-API lists. Scanning live clients through the apiserver_requested_deprecated_apis metric complements them, because it catches callers that never appear in your manifests.',
        },
        {
          id: 'k8s-cluster-upgrade-3',
          kind: 'mcq',
          bridge: 'Fine. One ordering trap to finish.',
          interviewer: 'Which upgrade order is safe with respect to version skew?',
          options: [
            {
              text: 'Upgrade the nodes first, then the control plane.',
              why: 'Kubelets must not be newer than the API server. Upgrading nodes first would violate the skew policy.',
            },
            {
              text: 'Upgrade the control plane first, then the nodes.',
              why: 'Correct. The API server may be ahead of the kubelets within the supported skew, so you upgrade it first and roll the nodes after it.',
            },
            {
              text: 'Upgrade both at once so they never disagree.',
              why: 'They cannot be switched atomically, and a rolling node upgrade takes time. The skew window exists precisely so they can differ temporarily.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Upgrade one minor at a time: scan for removed APIs, control plane first, then add-ons, then nodes, and do it often enough that each step is boring.',
    },
  ],
}
