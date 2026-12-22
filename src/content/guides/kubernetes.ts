import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "kubernetes",
  "intro": "Kubernetes is a control loop machine. You write down what you want (three copies of this container, reachable at this name, never fewer than two running during maintenance) and a set of independent controllers keeps comparing that wish with reality and nudging reality toward it. Almost everything that confuses newcomers, from a Pod stuck in Pending to a rollout that takes the site down, is a consequence of that design, and almost everything that works well is too. This guide is a textbook chapter and a lab manual in equal parts. Each concept section explains the mechanism from first principles and then shows it on a real machine, using a throwaway kind cluster on your laptop: the control plane and the apply flow, rollouts and workload types, requests, limits and QoS, scheduling and disruption budgets, Services, DNS, ingress and network policy, configuration and storage, probes and graceful shutdown, autoscaling, security, and day-two operation. Five labs and a field troubleshooting chapter close it out. Output marked real was captured on kind v0.27.0 running Kubernetes v1.32.2. The five labs were validated with read-only commands and server-side dry runs only, so their output blocks are labelled as expected output, not pasted transcripts. It does not cover managed-cloud specifics beyond a few notes, service meshes, multi-cluster, or the Windows node stack.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "what-kubernetes-is",
      "title": "What Kubernetes is, the control plane, and the apply flow",
      "blocks": [
        {
          "type": "p",
          "text": "Start with the problem. You have a container image and a few machines. Something has to decide which machine runs each copy, restart a copy when it dies, give the copies a stable address even though they come and go, roll out a new image without dropping requests, and add capacity when load rises. You can script that with SSH and cron, and many teams did, and every script ended up reinventing the same three ideas: a record of what should exist, a loop that compares the record with reality, and a way to act on the difference. Kubernetes is those three ideas as a product."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Object",
              "meaning": "A record in the API with a `spec` (what you want) and a `status` (what a controller observed). A Deployment, a Pod and a Service are all objects."
            },
            {
              "term": "Controller",
              "meaning": "A loop that watches objects of some kind and acts until `status` matches `spec`. The ReplicaSet controller makes the Pod count equal `replicas`."
            },
            {
              "term": "API server (`kube-apiserver`)",
              "meaning": "The only component that reads and writes the database. Everything else, including `kubectl`, is a client of it."
            },
            {
              "term": "etcd",
              "meaning": "The consistent key-value store behind the API server. It holds all cluster state and is the one thing you must back up."
            },
            {
              "term": "Scheduler (`kube-scheduler`)",
              "meaning": "Picks a node for each Pod that has none. It does not start anything; it only records the choice."
            },
            {
              "term": "Kubelet",
              "meaning": "The agent on each node. It watches for Pods assigned to its node, asks the container runtime to run them, runs probes and reports status."
            },
            {
              "term": "kube-proxy",
              "meaning": "A per-node agent that programs the kernel so Service virtual IPs reach Pod IPs."
            },
            {
              "term": "Pod",
              "meaning": "The smallest schedulable unit: one or more containers that share a network namespace and volumes and always run on the same node."
            }
          ]
        },
        {
          "type": "p",
          "text": "The architecture page in the Kubernetes docs lists the same split: kube-apiserver, etcd, kube-scheduler and kube-controller-manager on the control plane, and a kubelet and kube-proxy on every node. Here is the picture I keep in my head."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Every arrow touches the API server; components never talk to each other directly. The scheduler, kubelet and kube-proxy are just watchers that write results back.",
          "source": "        you (kubectl)                  controllers (in kube-controller-manager)\n              |                                      |\n              v                                      v\n        +-------------------- kube-apiserver ----------------------+\n        |  authn -> authz (RBAC) -> admission -> validation -> etcd |\n        +-----------------------------------------------------------+\n              ^                       ^                       ^\n              | watch unscheduled     | watch my pods         | watch services\n              |                       |                       |\n        kube-scheduler            kubelet (per node)      kube-proxy (per node)\n        records nodeName          runs containers         writes iptables rules"
        },
        {
          "type": "p",
          "text": "Three consequences follow, and they explain most production behaviour. First, **everything is eventually consistent**: after you write an object nothing has happened yet, and each downstream loop adds latency. Second, **the API server is the single choke point**: if it is down, running Pods keep running (the kubelet and the kernel rules do not need it) but nothing can change. Third, **etcd is the real source of truth**: lose it without a backup and you lose the cluster's memory even though the containers keep running."
        },
        {
          "type": "p",
          "text": "**Looking at a real control plane**. In kind the control plane is a Docker container that runs the four components as **static Pods**: manifests the kubelet reads from a directory and runs itself, which is how kubeadm bootstraps a cluster before there is an API server to talk to."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the throwaway cluster used for the rest of the guide. One control plane and two workers. The cluster name keeps it separate from any other context you have, and the KUBECONFIG file keeps it out of ~/.kube/config.",
          "source": "mkdir -p ~/k8s-guide && cd ~/k8s-guide\ncat > kind.yaml <<'YAML'\nkind: Cluster\napiVersion: kind.x-k8s.io/v1alpha4\nnodes:\n  - role: control-plane\n  - role: worker\n  - role: worker\nYAML\nkind create cluster --name k8s-guide-lab --config kind.yaml --kubeconfig ./kubeconfig\nexport KUBECONFIG=$PWD/kubeconfig\nkubectl get nodes -o wide"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed) on kind v0.27.0. The server is v1.32.2 while my kubectl client is v1.31.3, a skew the version policy allows (one minor version either way).",
          "source": "NAME                          STATUS   ROLES           AGE   VERSION   INTERNAL-IP   OS-IMAGE\nk8s-guide-lab-control-plane   Ready    control-plane   74s   v1.32.2   172.19.0.3    Debian GNU/Linux 12 (bookworm)\nk8s-guide-lab-worker          Ready    <none>          60s   v1.32.2   172.19.0.2    Debian GNU/Linux 12 (bookworm)\nk8s-guide-lab-worker2         Ready    <none>          60s   v1.32.2   172.19.0.4    Debian GNU/Linux 12 (bookworm)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "List the control-plane components and the static Pod manifests that define them. The apiserver flags show the authorization chain and the Service IP range.",
          "source": "kubectl -n kube-system get pods -o wide\ndocker exec k8s-guide-lab-control-plane ls /etc/kubernetes/manifests\ndocker exec k8s-guide-lab-control-plane grep -E \"^\\s+- --(etcd-servers|service-cluster-ip-range|authorization-mode|enable-admission-plugins)\" /etc/kubernetes/manifests/kube-apiserver.yaml"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed). The four control-plane Pods are named after the node they are pinned to. The apiserver authorizes with Node then RBAC, and only NodeRestriction is added to the default admission plugins.",
          "source": "etcd-k8s-guide-lab-control-plane                      1/1     Running\nkube-apiserver-k8s-guide-lab-control-plane            1/1     Running\nkube-controller-manager-k8s-guide-lab-control-plane   1/1     Running\nkube-scheduler-k8s-guide-lab-control-plane            1/1     Running\netcd.yaml  kube-apiserver.yaml  kube-controller-manager.yaml  kube-scheduler.yaml\n    - --authorization-mode=Node,RBAC\n    - --enable-admission-plugins=NodeRestriction\n    - --etcd-servers=https://127.0.0.1:2379\n    - --service-cluster-ip-range=10.96.0.0/16"
        },
        {
          "type": "p",
          "text": "The scheduler and controller manager are replicated for availability, but only one instance acts at a time, using **leader election**: each instance tries to renew a Lease object, and whoever holds it is the leader. You can see the holder."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Leader election is a normal API object. The duration is how long a standby waits before taking over if the holder stops renewing.",
          "source": "kubectl -n kube-system get lease -o custom-columns=NAME:.metadata.name,HOLDER:.spec.holderIdentity,DURATION:.spec.leaseDurationSeconds"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (holder IDs trimmed). The scheduler and controller manager each hold a 15 second lease. An HA control plane would have standbys waiting on the same names.",
          "source": "NAME                      HOLDER                                     DURATION\nkube-controller-manager   k8s-guide-lab-control-plane_50a2f2d0-...   15\nkube-scheduler            k8s-guide-lab-control-plane_45bb0fea-...   15"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the etcd project says about member counts",
          "text": "The etcd FAQ says a cluster needs a majority of members, (n/2)+1 rounded down, to accept writes, and recommends an odd member count because an even count tolerates no more failures than the odd count below it. Worked out: 3 members need 2, so one can fail; 5 need 3, so two can fail; 4 need 3, so still only one can fail, while adding a machine that can break. That is why production control planes run 3 or 5 etcd members, and why 2 members is no more tolerant than 1 and has twice as many machines to fail."
        },
        {
          "type": "p",
          "text": "**From kubectl apply to a running container**. Here is the sequence when you submit a Deployment. Every Pending, ImagePullBackOff and \"why is nothing happening\" question is a question about one step of it."
        },
        {
          "type": "list",
          "items": [
            "`kubectl` reads your YAML and sends an HTTPS request to the API server.",
            "The API server **authenticates** you (client certificate, bearer token, OIDC), **authorizes** the verb on that resource (RBAC), runs **admission** (mutating webhooks first, then validating ones, plus built-in plugins that fill defaults and enforce quotas), validates the schema, and writes the object to etcd.",
            "The Deployment controller, inside kube-controller-manager, was watching Deployments. It sees the new object and creates a **ReplicaSet** with a pod-template hash in its name.",
            "The ReplicaSet controller sees `replicas: 3` and zero Pods, and creates three Pod objects. They have no `spec.nodeName` yet; they are **Pending**.",
            "The scheduler, watching for Pods with no node, filters out nodes that cannot run each Pod, scores the rest, and records the winner by creating a binding.",
            "The kubelet on that node, watching for Pods bound to it, pulls the image, creates the sandbox and containers through the container runtime (containerd in kind), sets up networking through the CNI plugin, starts the probes, and patches the Pod's `status`.",
            "The EndpointSlice controller sees a Ready Pod that matches a Service selector and adds its IP to the Service's EndpointSlice. kube-proxy on every node sees the change and updates its rules."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A tiny Deployment. Apply it, then read the events sorted by time to see each component announce itself.",
          "source": "cat > web.yaml <<'YAML'\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 3\n  selector:\n    matchLabels: {app: web}\n  template:\n    metadata:\n      labels: {app: web}\n    spec:\n      containers:\n        - name: web\n          image: nginx:1.27\n          ports: [{containerPort: 80}]\nYAML\nkubectl apply -f web.yaml\nkubectl get events --sort-by=.metadata.creationTimestamp \\\n  -o custom-columns=REASON:.reason,FROM:.source.component,MSG:.message"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): You should see roughly this order: ScalingReplicaSet from deployment-controller, SuccessfulCreate from replicaset-controller, Scheduled from default-scheduler, then Pulling and Started from kubelet. The component column is the proof of who did what.",
          "source": "REASON               FROM                   MSG\nScalingReplicaSet    deployment-controller  Scaled up replica set web-<hash> from 0 to 3\nSuccessfulCreate     replicaset-controller  Created pod: web-<hash>-<id>\nScheduled            default-scheduler      Successfully assigned default/web-<hash>-<id> to k8s-guide-lab-worker\nPulling              kubelet                Pulling image \"nginx:1.27\"\nStarted              kubelet                Started container web"
        },
        {
          "type": "p",
          "text": "You can watch the API conversation itself. `-v=6` makes kubectl log each request and its response code, and `--dry-run=server` sends the object through the whole admission chain without persisting it, so you see the defaults the server fills in."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A real run. --dry-run=server shows server-side defaulting without changing the cluster; -v=6 shows the single HTTP call a simple get makes.",
          "source": "kubectl get nodes -v=6 2>&1 | grep GET\nkubectl create deployment demo --image=nginx:1.27 --replicas=3 --dry-run=server -o yaml | sed -n 12,24p"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. One request, 200 OK. In the dry run the server added progressDeadlineSeconds 600, revisionHistoryLimit 10 and a RollingUpdate strategy with 25 percent surge and unavailable. You wrote none of that; defaulting did.",
          "source": "I1219 22:00:03.410498   41566 round_trippers.go:553] GET https://127.0.0.1:58941/api/v1/nodes?limit=500 200 OK in 1647 milliseconds\nspec:\n  progressDeadlineSeconds: 600\n  replicas: 3\n  revisionHistoryLimit: 10\n  selector:\n    matchLabels:\n      app: demo\n  strategy:\n    rollingUpdate:\n      maxSurge: 25%\n      maxUnavailable: 25%\n    type: RollingUpdate"
        },
        {
          "type": "p",
          "text": "**Controllers, CRDs and operators**. A **controller** is any process that implements the loop: watch objects, compare spec with observed state, act, write status, repeat. The built-ins are the same pattern you can write yourself. A **CustomResourceDefinition** (CRD) teaches the API server a new kind, say `Certificate` or `PostgresCluster`, and stores it in etcd like any other object. An **operator** is a CRD plus a controller that knows how to run that thing: cert-manager turns a Certificate into a Secret, and a database operator turns a PostgresCluster into StatefulSets, a backup schedule and a failover routine."
        },
        {
          "type": "p",
          "text": "The loop is **level-triggered**, not edge-triggered. The controller does not react to \"a Pod was deleted\", it reacts to \"there are 2 Pods and I want 3\", and it re-reads that fact each time. A missed event is harmless and a crashed controller recovers by starting. That is the property to design for if you write one: reconcile must be idempotent and must derive what to do from current state, not from the event that woke it."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Read the generation pair and the owner chain for a Pod, then list CRDs. Use the first two when you suspect a controller has not noticed your change.",
          "source": "kubectl get deploy web -o jsonpath='{.metadata.generation} {.status.observedGeneration}{\"\\n\"}'\nkubectl get pod -l app=web -o jsonpath='{.items[0].metadata.ownerReferences[0].kind}/{.items[0].metadata.ownerReferences[0].name}{\"\\n\"}'\nkubectl get crd\nkubectl api-resources | wc -l"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like) for the first two lines: \"1 1\" and ReplicaSet/web-<hash>. The last two are real on a fresh kind cluster: no CRDs are installed, and the API serves 58 resource types (59 lines with the header).",
          "source": "No resources found\n      59"
        },
        {
          "type": "p",
          "text": "**A tiny CRD and the loop behind it**. Here is the smallest useful CRD: a `Widget` with a `size` between 1 and 10. The schema is enforced by the API server, so a bad object never reaches the controller. The status subresource lets a controller write `status` without being able to change `spec`."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "widget-crd.yaml. The openAPIV3Schema gives you validation for free: size must be an integer from 1 to 10.",
          "source": "apiVersion: apiextensions.k8s.io/v1\nkind: CustomResourceDefinition\nmetadata:\n  name: widgets.example.com\nspec:\n  group: example.com\n  scope: Namespaced\n  names: {plural: widgets, singular: widget, kind: Widget}\n  versions:\n    - name: v1\n      served: true\n      storage: true\n      subresources: {status: {}}\n      schema:\n        openAPIV3Schema:\n          type: object\n          properties:\n            spec:\n              type: object\n              required: [size]\n              properties:\n                size: {type: integer, minimum: 1, maximum: 10}\n            status:\n              type: object\n              properties:\n                ready: {type: integer}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate against the live API server without creating anything, then (when you do create it) read the new kind from discovery.",
          "source": "kubectl apply --dry-run=server -f widget-crd.yaml\nkubectl api-resources | grep -i widget"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run on kind v1.32.2. The second command prints a line for widgets.example.com only after a real apply.",
          "source": "customresourcedefinition.apiextensions.k8s.io/widgets.example.com created (server dry run)"
        },
        {
          "type": "p",
          "text": "A controller for it is a loop around three calls. This is pseudocode in Python, with the shape every real controller (client-go, controller-runtime, kopf) shares. Note that it never uses the event, only the key."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Level-triggered reconcile. It re-reads current state each time, computes the difference and acts, so running it twice or after a missed event is harmless. Errors requeue the key with backoff.",
          "source": "def reconcile(key):\n    widget = api.get(\"widgets\", key)               # desired state\n    if widget is None:\n        return                                     # deleted; owned children are garbage collected\n    pods = api.list(\"pods\", owner=widget.uid)      # observed state\n    want = widget.spec.size\n    if len(pods) < want:\n        for _ in range(want - len(pods)):\n            api.create(\"pods\", pod_for(widget))    # ownerReferences point at the Widget\n    elif len(pods) > want:\n        for pod in pods[: len(pods) - want]:\n            api.delete(\"pods\", pod.name)\n    ready = sum(1 for p in pods if p.is_ready)\n    api.patch_status(\"widgets\", key, {\"ready\": ready})\n\nfor key in work_queue.watch(\"widgets\", also_watch=\"pods\"):  # wakes on changes to either kind\n    try:\n        reconcile(key)\n    except Exception:\n        work_queue.requeue(key, backoff=True)"
        }
      ]
    },
    {
      "id": "rollouts-and-workloads",
      "title": "Deployments, rolling updates and the other workload kinds",
      "blocks": [
        {
          "type": "p",
          "text": "A bare Pod is a poor unit to run. If its node dies it is gone, and nothing replaces it. Controllers exist to own Pods, and the choice of controller is a choice about what you promise the application."
        },
        {
          "type": "table",
          "caption": "Which controller for which job",
          "head": [
            "Kind",
            "Promise",
            "Pods are",
            "Typical use"
          ],
          "rows": [
            [
              "Deployment",
              "N interchangeable copies, rolled out gradually",
              "Fungible, random names",
              "Stateless web and API services"
            ],
            [
              "StatefulSet",
              "Stable identity, ordered start, one volume per replica",
              "Named `db-0`, `db-1`, each with its own PVC",
              "Databases, queues, anything that remembers who it is"
            ],
            [
              "DaemonSet",
              "One copy per matching node",
              "Tied to nodes",
              "Log shippers, CNI, node exporters, kube-proxy itself"
            ],
            [
              "Job",
              "Run to completion N times, retrying on failure",
              "Short-lived",
              "Migrations, batch work"
            ],
            [
              "CronJob",
              "A Job on a schedule",
              "Short-lived",
              "Nightly reports, cleanup"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**How a Deployment rolls out**. A Deployment does not manage Pods directly. It manages **ReplicaSets**, one per version of the pod template. A rollout creates a new ReplicaSet and shifts replicas from the old one to the new one in steps, bounded by two numbers."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "maxSurge",
              "meaning": "How many Pods above the desired count may exist during a rollout. Default 25 percent, rounded up. It costs extra capacity."
            },
            {
              "term": "maxUnavailable",
              "meaning": "How many Pods below the desired count may be not Ready during a rollout. Default 25 percent, rounded down. It costs serving capacity."
            },
            {
              "term": "minReadySeconds",
              "meaning": "How long a new Pod must stay Ready before it counts as Available. Default 0, which means a Pod that is Ready for one second is trusted."
            },
            {
              "term": "progressDeadlineSeconds",
              "meaning": "How long the Deployment may make no progress before it is marked failed. Default 600. It does not roll back; it only reports."
            }
          ]
        },
        {
          "type": "p",
          "text": "The two knobs cannot both be zero, because then no step is legal. The docs state the rounding rules and I verified the defaults above with a server-side dry run. Work through the arithmetic, because this is where people get surprised."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Rollout arithmetic for three sizes",
          "text": "With 10 replicas and the defaults: maxSurge = ceil(2.5) = 3 and maxUnavailable = floor(2.5) = 2, so the total never exceeds 13 and Ready Pods never drop below 8. With 4 replicas: surge 1, unavailable 1. With 3 replicas: surge = ceil(0.75) = 1, unavailable = floor(0.75) = 0, so one new Pod must be Ready before an old one goes. That last shape is the safe one; for a small service I set `maxUnavailable: 0` explicitly so a later replica-count edit cannot change the behaviour."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A rollout configuration I would start with for a small stateless service: surge first, never reduce Ready capacity, and require 10 seconds of stable readiness before a new Pod counts.",
          "source": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\nspec:\n  replicas: 3\n  minReadySeconds: 10\n  progressDeadlineSeconds: 300\n  strategy:\n    type: RollingUpdate\n    rollingUpdate:\n      maxSurge: 1\n      maxUnavailable: 0\n  selector:\n    matchLabels: {app: web}\n  template:\n    metadata:\n      labels: {app: web}\n    spec:\n      containers:\n        - name: web\n          image: nginx:1.27"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Change the image, watch the two ReplicaSets trade replicas, then read the history and roll back. The REVISION annotation is how rollout undo finds the old template.",
          "source": "kubectl set image deploy/web web=nginx:1.27.1\nkubectl rollout status deploy/web\nkubectl get rs -l app=web\nkubectl rollout history deploy/web\nkubectl rollout undo deploy/web"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): Two ReplicaSets, the new one at 3 and the old at 0 but kept (revisionHistoryLimit defaults to 10 so you can undo). If the new image cannot be pulled, rollout status hangs and, after progressDeadlineSeconds, reports \"exceeded its progress deadline\" without removing the old Pods, since maxUnavailable stopped the rollout.",
          "source": "NAME             DESIRED   CURRENT   READY\nweb-6c8b9f7d5    0         0         0\nweb-7d94c6b58    3         3         3"
        },
        {
          "type": "p",
          "text": "**StatefulSets**. A StatefulSet gives each replica a stable name (`db-0`, `db-1`), a stable DNS name through a headless Service, and its own PersistentVolumeClaim from `volumeClaimTemplates` that stays when the Pod is rescheduled. By default it starts Pods in order, one at a time, and waits for each to be Ready before the next. That ordering is what you want for a database cluster that has to bootstrap a primary first, and it is a nuisance for a stateless app, so do not use a StatefulSet for something a Deployment could run."
        },
        {
          "type": "p",
          "text": "A StatefulSet gives a database identity and storage, not replication, failover or backups. My rule: if you cannot name who promotes a replica and who tests restores, use a managed database."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A headless Service (clusterIP None) plus a StatefulSet whose volumeClaimTemplates create one PVC per replica, named data-db-0 and data-db-1. serviceName ties the Pods' DNS names (db-0.db) to the headless Service.",
          "source": "apiVersion: v1\nkind: Service\nmetadata:\n  name: db\nspec:\n  clusterIP: None\n  selector: {app: db}\n  ports: [{port: 80, name: web}]\n---\napiVersion: apps/v1\nkind: StatefulSet\nmetadata:\n  name: db\nspec:\n  serviceName: db\n  replicas: 2\n  selector:\n    matchLabels: {app: db}\n  template:\n    metadata:\n      labels: {app: db}\n    spec:\n      containers:\n        - name: web\n          image: nginx:1.27\n          ports: [{containerPort: 80, name: web}]\n          volumeMounts: [{name: data, mountPath: /usr/share/nginx/html}]\n  volumeClaimTemplates:\n    - metadata:\n        name: data\n      spec:\n        accessModes: [\"ReadWriteOnce\"]\n        resources:\n          requests: {storage: 100Mi}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate on the live API server, then create it and watch the ordered start. Pod db-1 is not created until db-0 is Ready.",
          "source": "kubectl apply --dry-run=server -f sts.yaml\nkubectl apply -f sts.yaml\nkubectl get pods -l app=db -w\nkubectl get pvc"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run (server v1.32.2). The two lines after it are the expected output (you should see something like): ordered Pod creation, and two PVCs that outlive the Pods.",
          "source": "service/db created (server dry run)\nstatefulset.apps/db created (server dry run)\ndb-0   0/1   Pending   0   0s\ndb-0   1/1   Running   0   6s\ndb-1   1/1   Running   0   12s\ndata-db-0   Bound   pvc-...   100Mi   RWO   standard\ndata-db-1   Bound   pvc-...   100Mi   RWO   standard"
        },
        {
          "type": "p",
          "text": "**DaemonSets, Jobs and CronJobs**. A DaemonSet runs one Pod on each matching node and adds one when a node joins; your kind cluster already has two (kindnet and kube-proxy), each with three Pods for three nodes. A Job runs Pods until `completions` succeed, retrying failures up to `backoffLimit` (6 by default) with a 10s, 20s, 40s... delay, which the v1.32 Job docs say is capped at six minutes (current main-branch docs say ten). A CronJob creates Jobs on a schedule; use `concurrencyPolicy: Forbid` unless overlap is safe, and `startingDeadlineSeconds` so a missed run does not pile up."
        },
        {
          "type": "p",
          "text": "A **sidecar** is a second container in the Pod that supports the first: a log shipper, a proxy. A sidecar is declared (beta and on by default since Kubernetes v1.29, per the sidecar docs) as an init container with `restartPolicy: Always`, which starts before the main container, restarts independently and, importantly, shuts down after it. That fixes the old Job problem where a proxy sidecar never exited and the Job never completed."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A Job that runs a task 3 times, 2 at a time, and a CronJob that creates such Jobs nightly. Forbid skips a run if the last one is still going; startingDeadlineSeconds drops a run that could not start within 5 minutes; the history limits stop finished Jobs piling up.",
          "source": "apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: pi\nspec:\n  completions: 3\n  parallelism: 2\n  backoffLimit: 2\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: pi\n          image: busybox:1.36\n          command: [\"sh\", \"-c\", \"echo working; sleep 5\"]\n---\napiVersion: batch/v1\nkind: CronJob\nmetadata:\n  name: nightly\nspec:\n  schedule: \"0 2 * * *\"\n  concurrencyPolicy: Forbid\n  startingDeadlineSeconds: 300\n  successfulJobsHistoryLimit: 3\n  failedJobsHistoryLimit: 1\n  jobTemplate:\n    spec:\n      backoffLimit: 1\n      template:\n        spec:\n          restartPolicy: Never\n          containers:\n            - name: report\n              image: busybox:1.36\n              command: [\"sh\", \"-c\", \"echo nightly report\"]"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate, run the Job, and read its completion count. COMPLETIONS reads 3/3 when it is done.",
          "source": "kubectl apply --dry-run=server -f jobs.yaml\nkubectl apply -f jobs.yaml\nkubectl get job pi -w\nkubectl get cronjob nightly"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run. The rest is the expected output (you should see something like): two Pods at a time until three have succeeded, and the CronJob listing with SUSPEND False and no last run yet.",
          "source": "job.batch/pi created (server dry run)\ncronjob.batch/nightly created (server dry run)\npi   Complete   3/3   14s   20s\nnightly   0 2 * * *   <none>   False   0   <none>   5s"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "List the DaemonSets that exist in a fresh cluster and their node selectors. DESIRED equals the number of matching nodes.",
          "source": "kubectl -n kube-system get ds,deploy"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Both DaemonSets are at 3 because there are three nodes; CoreDNS is a Deployment with 2 replicas.",
          "source": "NAME                        DESIRED   CURRENT   READY   UP-TO-DATE   AVAILABLE   NODE SELECTOR\ndaemonset.apps/kindnet      3         3         3       3            3           kubernetes.io/os=linux\ndaemonset.apps/kube-proxy   3         3         3       3            3           kubernetes.io/os=linux\n\nNAME                      READY   UP-TO-DATE   AVAILABLE   AGE\ndeployment.apps/coredns   2/2     2            2           3m6s"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A native sidecar (init container with restartPolicy Always) next to a Job's main container. It starts first, keeps running, and is stopped after the main container exits, so the Job can finish.",
          "source": "apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: report\nspec:\n  backoffLimit: 2\n  template:\n    spec:\n      restartPolicy: Never\n      initContainers:\n        - name: log-shipper\n          image: busybox:1.36\n          command: [\"sh\", \"-c\", \"tail -F /var/log/app/out.log\"]\n          restartPolicy: Always\n          volumeMounts: [{name: logs, mountPath: /var/log/app}]\n      containers:\n        - name: main\n          image: busybox:1.36\n          command: [\"sh\", \"-c\", \"echo working > /var/log/app/out.log; sleep 5\"]\n          volumeMounts: [{name: logs, mountPath: /var/log/app}]\n      volumes:\n        - name: logs\n          emptyDir: {}"
        }
      ]
    },
    {
      "id": "resources-and-qos",
      "title": "Requests, limits and QoS: what the kernel actually does",
      "blocks": [
        {
          "type": "p",
          "text": "Every container can declare two numbers per resource. A **request** is what the scheduler reserves: it sums requests of Pods on a node and refuses to place a Pod that would push the total past the node's allocatable capacity. A **limit** is what the kernel enforces at runtime. The two do different jobs, and confusing them is the root of a large share of production incidents."
        },
        {
          "type": "p",
          "text": "CPU and memory behave differently because CPU is compressible and memory is not. A container that hits its CPU limit is **throttled**: the kernel's CFS bandwidth controller pauses it for the rest of each scheduling period, so latency rises but nothing dies. A container that hits its memory limit gets an **OOM kill**: the kernel kills the process, the kubelet sees exit code 137 and reason `OOMKilled`, and restarts it with backoff. The docs say it plainly: memory limits are enforced by the kernel with out-of-memory kills."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Allocatable",
              "meaning": "Node capacity minus what the system and kubelet reserve. It is what the scheduler counts against."
            },
            {
              "term": "QoS class",
              "meaning": "A label the kubelet derives from requests and limits: Guaranteed, Burstable or BestEffort. It decides eviction order and OOM score."
            },
            {
              "term": "Throttling",
              "meaning": "CPU limit enforcement by pausing the process for part of each period."
            },
            {
              "term": "OOMKilled",
              "meaning": "A container terminated by the kernel for exceeding its memory limit, or by node memory pressure."
            },
            {
              "term": "Eviction",
              "meaning": "The kubelet killing Pods on a node under resource pressure, lowest QoS first."
            }
          ]
        },
        {
          "type": "p",
          "text": "The QoS class is computed, not set. A Pod is **Guaranteed** if every container has a CPU and memory limit and the requests equal the limits (an unset request defaults to the limit). It is **BestEffort** if no container sets any request or limit. Everything else is **Burstable**. Under node pressure, the Kubernetes docs say BestEffort Pods are evicted first, then Burstable, then Guaranteed, and within the middle class those using the most above their request go first."
        },
        {
          "type": "p",
          "text": "You can see the classes on your own control plane without creating anything."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "List the QoS class of the system Pods. They show every class because they were written with different resource settings.",
          "source": "kubectl -n kube-system get pod -o custom-columns=NAME:.metadata.name,QOS:.status.qosClass\nkubectl -n kube-system get pod kube-scheduler-k8s-guide-lab-control-plane -o jsonpath='{.spec.containers[0].resources}{\"\\n\"}'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed). kindnet sets requests equal to limits so it is Guaranteed. The scheduler has only a CPU request of 100m, so it is Burstable. kube-proxy sets no resources at all, so it is BestEffort and the first to be evicted on a pressured node.",
          "source": "coredns-668d6bf9bc-pjdgc                              Burstable\nkindnet-8g6rm                                         Guaranteed\nkube-proxy-bhshm                                      BestEffort\nkube-scheduler-k8s-guide-lab-control-plane            Burstable\n{\"requests\":{\"cpu\":\"100m\"}}"
        },
        {
          "type": "p",
          "text": "**What to set on Monday**. My defaults for a typical service: memory request equal to memory limit, because memory cannot be reclaimed without killing, and a Pod bursting past its request can be evicted when a neighbour needs the memory. A CPU request near steady-state use so the scheduler packs honestly, and think hard before setting a CPU limit at all: limits cause throttling even when the node has idle cores, which shows up as p99 spikes under a low average CPU graph. Some teams run CPU requests without limits for latency-sensitive services; others require limits for fairness. State the reason either way."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Read a node's allocatable resources and the kubelet's own eviction and cgroup settings. Allocatable is what the scheduler counts requests against, and the kubelet config shows how the node enforces limits.",
          "source": "kubectl get node k8s-guide-lab-worker -o jsonpath='{.status.allocatable}{\"\\n\"}'\ndocker exec k8s-guide-lab-worker grep -E \"cgroupDriver|maxPods|shutdownGracePeriod\" /var/lib/kubelet/config.yaml"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (hugepages fields trimmed). 8 CPUs, 4,012,908 Ki of memory and a 110 Pod ceiling. cgroupDriver systemd means limits are enforced through systemd-managed cgroups. shutdownGracePeriod 0s means the kubelet does not delay node shutdown for Pods, relevant when a node is rebooted.",
          "source": "{\"cpu\":\"8\",\"ephemeral-storage\":\"234492896Ki\",\"memory\":\"4012908Ki\",\"pods\":\"110\"}\ncgroupDriver: systemd\nshutdownGracePeriod: 0s\nshutdownGracePeriodCriticalPods: 0s"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Packing arithmetic, and why requests set your bill",
          "text": "A kind worker has allocatable CPU of 8 cores and 4,012,908 Ki of memory (about 3.83 GiB). Pods requesting 500m CPU and 512Mi each fit 8000 / 500 = 16 by CPU but 4,012,908 / 524,288 = 7.65, so 7, by memory. Memory binds, and the 8th Pod goes Pending with `Insufficient memory` while CPU idles. If those Pods really use 100Mi you pay for 5x the memory you need. Over-requesting wastes money and under-requesting causes noisy neighbours and evictions, so measure usage (the VPA recommender or a week of metrics) and set requests near p90."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A Pod that will be OOM killed on purpose: it allocates past its 64Mi limit. Run it to see the symptom in the Break it on purpose section of Lab 2.",
          "source": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: oom-demo\nspec:\n  restartPolicy: Never\n  containers:\n    - name: hog\n      image: python:3.12-slim\n      command: [\"python\", \"-c\", \"b = bytearray(200 * 1024 * 1024); print(len(b))\"]\n      resources:\n        requests: {memory: 64Mi, cpu: 50m}\n        limits: {memory: 64Mi}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "After applying the Pod above, the reason and exit code are in the container status, and the events show nothing at all because the kernel acted, not Kubernetes. That is the diagnostic signature of an OOM kill.",
          "source": "kubectl get pod oom-demo -o jsonpath='{.status.containerStatuses[0].state.terminated}{\"\\n\"}'\nkubectl describe pod oom-demo | grep -A3 \"Last State\\|State:\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): reason OOMKilled, exitCode 137 (128 plus signal 9).",
          "source": "{\"containerID\":\"containerd://...\",\"exitCode\":137,\"reason\":\"OOMKilled\", ...}"
        }
      ]
    },
    {
      "id": "scheduling-and-disruption",
      "title": "Scheduling, taints, spreading and disruption budgets",
      "blocks": [
        {
          "type": "p",
          "text": "The scheduler's job is small and precise. **Filtering** removes nodes that cannot host the Pod: too little allocatable CPU or memory after summing requests, an untolerated taint, a non-matching selector or required affinity, a volume in another zone, a port conflict. **Scoring** ranks the survivors and picks the best. If filtering removes every node the Pod stays Pending and the scheduler writes a `FailedScheduling` event counting rejections per reason. That event is the first thing to read on a Pending Pod."
        },
        {
          "type": "table",
          "caption": "Placement tools",
          "head": [
            "Tool",
            "Whose idea",
            "Use it to",
            "Cost of getting it wrong"
          ],
          "rows": [
            [
              "`nodeSelector` / node affinity",
              "The Pod's",
              "Land on nodes with a label (GPU, arch, zone)",
              "Pending forever if no node matches"
            ],
            [
              "Pod affinity and anti-affinity",
              "The Pod's",
              "Co-locate with, or stay away from, other Pods",
              "Expensive to evaluate at scale; hard rules leave Pods Pending"
            ],
            [
              "Taints and tolerations",
              "The node's",
              "Reserve nodes: only Pods that tolerate the taint may land",
              "A missing toleration means Pending; a missing taint means strangers on your nodes"
            ],
            [
              "Topology spread constraints",
              "The Pod's",
              "Keep replicas balanced across zones or nodes",
              "A hard constraint can block scale-up when a zone is full"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Four ways to steer placement**. A **taint** is a node property with an effect. `NoSchedule` stops new Pods without a matching toleration. `PreferNoSchedule` is a soft version. `NoExecute` also evicts running Pods that do not tolerate it, optionally after `tolerationSeconds`. The control plane in your kind cluster carries a taint, which is why your Pods land on the workers."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Show each node's taints and pod CIDR. The control-plane taint is applied by kubeadm so ordinary workloads stay off it.",
          "source": "kubectl get nodes -o 'custom-columns=NAME:.metadata.name,TAINTS:.spec.taints[*].key,CIDR:.spec.podCIDR'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. Only the control-plane node is tainted. Each node owns a /24 slice of the cluster CIDR 10.244.0.0/16 (the controller manager's --cluster-cidr), which is how Pod IPs are assigned without conflicts.",
          "source": "NAME                          TAINTS                                  CIDR\nk8s-guide-lab-control-plane   node-role.kubernetes.io/control-plane   10.244.0.0/24\nk8s-guide-lab-worker          <none>                                  10.244.1.0/24\nk8s-guide-lab-worker2         <none>                                  10.244.3.0/24"
        },
        {
          "type": "p",
          "text": "Kubernetes also adds taints for you: when a node stops reporting, the node lifecycle controller applies `node.kubernetes.io/not-ready` or `unreachable` with `NoExecute`, and the admission controller gives every Pod a default toleration for those with `tolerationSeconds: 300`. So a Pod on a dead node is evicted after about five minutes, not at once. That default is the reason a node failure looks like a five-minute outage for single-replica services. Lower it per Pod if five minutes is too long."
        },
        {
          "type": "p",
          "text": "**Spreading replicas**. A topology spread constraint has three parts: a `topologyKey` (the node label that defines a domain, such as `topology.kubernetes.io/zone` or `kubernetes.io/hostname`), a `maxSkew`, and a `whenUnsatisfiable` action. Skew is the difference between the number of matching Pods in a domain and the minimum across domains. With `DoNotSchedule` the rule is hard; with `ScheduleAnyway` it is a preference."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Skew arithmetic for two nodes and five replicas",
          "text": "Two worker nodes, `maxSkew: 1`, topologyKey hostname. Pods placed one at a time give counts 1/0, 1/1, 2/1, 2/2, 3/2, 3/3; a Pod that would make 3/1 has skew 3 - 1 = 2 and is rejected. Now suppose node A is full while both hold 2 Pods. A is still a domain, so a fifth Pod on B makes 3 against 2 (skew 1, allowed) but a sixth makes 4 against 2 (skew 2) and is refused, so with `DoNotSchedule` it stays Pending. That is the trade: balanced or nothing. For zones I default to `ScheduleAnyway` plus a PodDisruptionBudget, and keep `DoNotSchedule` for services where one domain must never carry more than a fixed share."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Spread a Deployment's Pods evenly across nodes with a hard constraint. The labelSelector must match the Pod's own labels or the constraint counts nothing.",
          "source": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: spread\nspec:\n  replicas: 4\n  selector:\n    matchLabels: {app: spread}\n  template:\n    metadata:\n      labels: {app: spread}\n    spec:\n      topologySpreadConstraints:\n        - maxSkew: 1\n          topologyKey: kubernetes.io/hostname\n          whenUnsatisfiable: DoNotSchedule\n          labelSelector:\n            matchLabels: {app: spread}\n      containers:\n        - name: pause\n          image: registry.k8s.io/pause:3.10\n          resources:\n            requests: {cpu: 100m, memory: 32Mi}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Apply it and see where Pods landed. NODE is the column to read.",
          "source": "kubectl get pods -l app=spread -o wide -o custom-columns=POD:.metadata.name,NODE:.spec.nodeName"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): with two workers and a hard maxSkew of 1, two Pods per worker (the control plane is tainted so it holds none).",
          "source": "spread-5d7c-aaaaa   k8s-guide-lab-worker\nspread-5d7c-bbbbb   k8s-guide-lab-worker2\nspread-5d7c-ccccc   k8s-guide-lab-worker\nspread-5d7c-ddddd   k8s-guide-lab-worker2"
        },
        {
          "type": "p",
          "text": "**Pod affinity and anti-affinity in practice.** Required anti-affinity against your own label is the blunt way to say \"one per node\". Preferred affinity toward another Deployment's label is the soft way to say \"near my cache\". The topologyKey decides what near means: hostname for same node, zone for same zone."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Three replicas that must not share a node (required anti-affinity) and prefer a node that already runs app=web. With only two schedulable workers, the third replica cannot be placed.",
          "source": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: cache\nspec:\n  replicas: 3\n  selector:\n    matchLabels: {app: cache}\n  template:\n    metadata:\n      labels: {app: cache}\n    spec:\n      affinity:\n        podAntiAffinity:\n          requiredDuringSchedulingIgnoredDuringExecution:\n            - labelSelector:\n                matchLabels: {app: cache}\n              topologyKey: kubernetes.io/hostname\n        podAffinity:\n          preferredDuringSchedulingIgnoredDuringExecution:\n            - weight: 50\n              podAffinityTerm:\n                labelSelector:\n                  matchLabels: {app: web}\n                topologyKey: kubernetes.io/hostname\n      containers:\n        - name: pause\n          image: registry.k8s.io/pause:3.10"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate, create, and look at where the Pods went and why the last one is Pending.",
          "source": "kubectl apply --dry-run=server -f affinity.yaml\nkubectl apply -f affinity.yaml\nkubectl get pods -l app=cache -o wide\nkubectl describe pod -l app=cache | grep -A2 FailedScheduling"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run. The rest is the expected output (you should see something like): two Pods Running on different workers and one Pending, with an event that counts nodes rejected for each reason. The control-plane node is rejected by its taint.",
          "source": "deployment.apps/cache created (server dry run)\nWarning  FailedScheduling  default-scheduler  0/3 nodes are available: 1 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 2 node(s) didn't match pod anti-affinity rules."
        },
        {
          "type": "p",
          "text": "I prefer topology spread over required anti-affinity for most services: spread degrades (with `ScheduleAnyway`) and scales past the node count, while required anti-affinity caps replicas at the number of nodes and leaves Pods Pending when you scale past it."
        },
        {
          "type": "p",
          "text": "**Disruptions, PodDisruptionBudgets and drains**. Pods die for two kinds of reasons. **Involuntary** disruptions are hardware failure, a kernel panic, a spot instance being reclaimed. **Voluntary** ones are things you or your platform do on purpose: draining a node for an upgrade, the cluster autoscaler removing an underused node, a Deployment rollout. A **PodDisruptionBudget** (PDB) constrains only the voluntary kind, and only for evictions that go through the **eviction API**. `kubectl drain` uses it. A direct `kubectl delete pod` does not, and neither does a node crash."
        },
        {
          "type": "p",
          "text": "A PDB is a selector plus either `minAvailable` or `maxUnavailable`. The API computes how many disruptions are currently allowed from the number of healthy Pods. Healthy means Ready, so a PDB is only as good as your readiness probe."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "PDB arithmetic, and the budget that blocks every drain",
          "text": "A Deployment has 3 replicas, all Ready. With `minAvailable: 2`, allowed disruptions = 3 - 2 = 1, so one Pod may be evicted at a time. With `minAvailable: 3` (or `maxUnavailable: 0`), allowed = 0, every eviction is refused and a node drain waits forever, the classic way to hang a cluster upgrade. A single replica with `minAvailable: 1` also allows 0. Always read the ALLOWED DISRUPTIONS column of `kubectl get pdb`; it should be at least 1 for every workload you expect to drain."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A PDB for the spread Deployment. maxUnavailable is easier to reason about than minAvailable because it keeps working when you change replicas.",
          "source": "apiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata:\n  name: spread\nspec:\n  maxUnavailable: 1\n  selector:\n    matchLabels: {app: spread}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cordon marks the node unschedulable; drain also evicts through the eviction API and respects PDBs. Run the drain in one terminal and watch Pods move in another.",
          "source": "kubectl get pdb\nkubectl drain k8s-guide-lab-worker --ignore-daemonsets --delete-emptydir-data\nkubectl get pods -l app=spread -o wide\nkubectl uncordon k8s-guide-lab-worker"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): The drain evicts Pods one at a time because the budget allows one disruption. With the hard spread constraint and only one schedulable worker left, the replacement Pods may sit Pending (skew would exceed 1), and the drain then waits for the budget to recover. Seeing \"Cannot evict pod as it would violate the pod's disruption budget\" repeated is the symptom of a PDB that allows zero.",
          "source": "evicting pod default/spread-5d7c-aaaaa\nerror when evicting pods/\"spread-5d7c-ccccc\" -n \"default\" (will retry after 5s): Cannot evict pod as it would violate the pod's disruption budget."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the Kubernetes docs recommend for budgets",
          "text": "The Kubernetes PDB task page suggests a budget per workload shape: for stateless frontends, `minAvailable: 90%` so capacity never drops more than 10 percent; for a single-instance stateful app, either no PDB and tolerate downtime, or `maxUnavailable: 0` with a human agreement to delete the budget before maintenance; for quorum systems such as Consul, ZooKeeper or etcd, `maxUnavailable: 1` or `minAvailable` set to the quorum size (3 of 5). PDBs protect against voluntary disruption only, which is why I pair a budget with spreading: the budget limits how many Pods you lose to maintenance, and the spread limits how many a single node or zone failure takes."
        }
      ]
    },
    {
      "id": "networking-and-dns",
      "title": "Services, kube-proxy, DNS, Ingress, Gateway and NetworkPolicy",
      "blocks": [
        {
          "type": "p",
          "text": "Pods get IPs, but Pod IPs change every time a Pod is replaced, so no client should use them. A **Service** is a stable virtual IP and DNS name in front of a changing set of Pods chosen by a label selector. The word virtual matters: that IP is not on any interface. No process listens on it. It exists only as rules in each node's kernel that rewrite traffic addressed to it."
        },
        {
          "type": "p",
          "text": "The control plane keeps the Pod list current. An **EndpointSlice** controller watches Services and Pods and writes EndpointSlice objects listing the IPs of Ready Pods that match. kube-proxy on every node watches EndpointSlices and programs packet-forwarding rules. In the default **iptables mode** (the docs say that is the default today, with nftables planned as a future default), kube-proxy installs, for each Service, a chain that picks a backend at random using the `statistic` module, and for each backend a chain that does DNAT to the Pod IP. Nothing on the data path is a process; it is the kernel's netfilter."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "ClusterIP",
              "meaning": "The default Service type: a virtual IP reachable only inside the cluster."
            },
            {
              "term": "NodePort",
              "meaning": "Opens the same port on every node and forwards to the Service. A building block, rarely something you expose directly."
            },
            {
              "term": "LoadBalancer",
              "meaning": "Asks the cloud provider for an external load balancer in front of the NodePorts."
            },
            {
              "term": "Headless Service",
              "meaning": "`clusterIP: None`. No virtual IP; DNS returns the Pod IPs directly. StatefulSets use it for stable per-Pod names."
            },
            {
              "term": "EndpointSlice",
              "meaning": "The list of backend IPs for a Service, split into slices so large Services do not make one huge object."
            },
            {
              "term": "DNAT",
              "meaning": "Destination NAT: rewriting the destination address of a packet, which is how the virtual IP becomes a Pod IP."
            }
          ]
        },
        {
          "type": "p",
          "text": "You can read the real rules on a worker node. Here are the Services and EndpointSlices of a fresh cluster, then the iptables chains for the cluster DNS Service."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Look at the built-in Services, then dump the iptables NAT rules that kube-proxy wrote for kube-dns on a worker. docker exec enters the kind node container.",
          "source": "kubectl get svc,endpointslice -A\ndocker exec k8s-guide-lab-worker sh -c 'iptables-save -t nat | grep -E \"kube-dns:dns \" | grep -E \"KUBE-SERVICES|KUBE-SVC|KUBE-SEP\"'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed). 10.96.0.10 is the DNS Service virtual IP. Traffic to it on UDP 53 jumps to a KUBE-SVC chain, which picks one of two backends with probability 0.5 (the first rule), otherwise falls to the second. Each backend is a CoreDNS Pod IP.",
          "source": "default       service/kubernetes   ClusterIP   10.96.0.1    443/TCP\nkube-system   service/kube-dns     ClusterIP   10.96.0.10   53/UDP,53/TCP,9153/TCP\nkube-system   endpointslice.discovery.k8s.io/kube-dns-56scb   IPv4   9153,53,53   10.244.0.2,10.244.0.4\n\n-A KUBE-SERVICES -d 10.96.0.10/32 -p udp -m comment --comment \"kube-system/kube-dns:dns cluster IP\" -m udp --dport 53 -j KUBE-SVC-TCOU7JCQXEZGVUNU\n-A KUBE-SVC-TCOU7JCQXEZGVUNU -m comment --comment \"kube-system/kube-dns:dns -> 10.244.0.2:53\" -m statistic --mode random --probability 0.50000000000 -j KUBE-SEP-YIL6JZP7A3QYXJU2\n-A KUBE-SVC-TCOU7JCQXEZGVUNU -m comment --comment \"kube-system/kube-dns:dns -> 10.244.0.4:53\" -j KUBE-SEP-WXWGHGKZOCNYRYI7\n-A KUBE-SEP-WXWGHGKZOCNYRYI7 -p udp -m comment --comment \"kube-system/kube-dns:dns\" -m udp -j DNAT --to-destination 10.244.0.4:53"
        },
        {
          "type": "p",
          "text": "The random selection is why a Service is **not** a smart load balancer. It picks per connection, not per request, so a single long-lived HTTP/2 or gRPC connection pins to one Pod and your three replicas are not sharing load. For gRPC you need client-side balancing over a headless Service, or a proxy that balances per request. The rule count is also a scaling limit: iptables mode creates a few rules per Service and per endpoint, and the docs say a very large number of Services can make rule updates slow, and list IPVS and nftables as the other modes."
        },
        {
          "type": "p",
          "text": "**DNS**. CoreDNS runs as a Deployment behind the `kube-dns` Service, and every Pod's `/etc/resolv.conf` points at 10.96.0.10. Its `kubernetes` plugin answers `<service>.<namespace>.svc.cluster.local`. Pod resolv.conf also sets a search path and `options ndots:5`: any name with fewer than 5 dots is first tried with each search suffix appended. Looking up `api.example.com` (2 dots) therefore generates several failed queries (`api.example.com.default.svc.cluster.local`, and so on) before the real one, which is why DNS-heavy services see extra latency and why a trailing dot or a lower ndots helps."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Read the real Corefile that controls this. The kubernetes block serves cluster.local; everything else is forwarded to the node's resolver.",
          "source": "kubectl -n kube-system get cm coredns -o jsonpath='{.data.Corefile}'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, trimmed to the lines that matter: the cluster domain, a 30s TTL on cluster records, the forward to the node's resolver, and the cache block that deliberately does not cache cluster.local success or denial.",
          "source": ".:53 {\n    kubernetes cluster.local in-addr.arpa ip6.arpa {\n       pods insecure\n       fallthrough in-addr.arpa ip6.arpa\n       ttl 30\n    }\n    forward . /etc/resolv.conf {\n       max_concurrent 1000\n    }\n    cache 30 {\n       disable success cluster.local\n       disable denial cluster.local\n    }\n}"
        },
        {
          "type": "p",
          "text": "**Ingress and Gateway API**. A Service of type LoadBalancer gives you one cloud load balancer per Service, which gets expensive and gives you no routing by host or path. **Ingress** is the older answer: one resource describing host and path rules, implemented by an ingress controller (NGINX, Traefik, an AWS or GCP controller) that you install. It terminates TLS and routes to Services. The Kubernetes docs now say the Ingress API is frozen: it stays generally available and will not be removed, but it gets no further development, and the project recommends **Gateway API** for new work."
        },
        {
          "type": "p",
          "text": "Gateway API splits the job by role. A **GatewayClass** names a controller implementation (infrastructure provider), a **Gateway** is a listener on ports and hostnames (platform team), and an **HTTPRoute** attaches routing rules to a Gateway (application team). That split is the real improvement: app teams can add routes without being able to change the listener or TLS config, and a route can match headers and weight traffic between backends, which Ingress needed vendor annotations for."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A minimal Gateway API pair. The Gateway belongs to the platform team; the HTTPRoute belongs to the app team and sends 90 percent of traffic to v1 and 10 percent to v2. Needs a Gateway controller installed; not part of a stock kind cluster.",
          "source": "apiVersion: gateway.networking.k8s.io/v1\nkind: Gateway\nmetadata:\n  name: public\nspec:\n  gatewayClassName: example-class\n  listeners:\n    - name: http\n      port: 80\n      protocol: HTTP\n---\napiVersion: gateway.networking.k8s.io/v1\nkind: HTTPRoute\nmetadata:\n  name: web\nspec:\n  parentRefs: [{name: public}]\n  hostnames: [\"web.example.test\"]\n  rules:\n    - backendRefs:\n        - {name: web-v1, port: 80, weight: 90}\n        - {name: web-v2, port: 80, weight: 10}"
        },
        {
          "type": "p",
          "text": "The classic Ingress for the same job needs an installed controller (the `ingressClassName` selects which one) and a TLS Secret. It routes by host and path to Services."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A classic Ingress: TLS for one host, /api to the api Service, everything else to web. Longest-prefix matching decides between the two paths.",
          "source": "apiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: web\nspec:\n  ingressClassName: nginx\n  tls:\n    - hosts: [web.example.test]\n      secretName: web-tls\n  rules:\n    - host: web.example.test\n      http:\n        paths:\n          - path: /api\n            pathType: Prefix\n            backend:\n              service: {name: api, port: {number: 80}}\n          - path: /\n            pathType: Prefix\n            backend:\n              service: {name: web, port: {number: 80}}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate against the API server (this works without a controller; the object is only data until one reconciles it), then read the Ingress.",
          "source": "kubectl apply --dry-run=server -f ingress.yaml\nkubectl get ingress web"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run. After a real create with no controller installed, ADDRESS stays empty, which is the symptom of a missing or mismatched ingress class (expected output).",
          "source": "ingress.networking.k8s.io/web created (server dry run)\nNAME   CLASS   HOSTS              ADDRESS   PORTS     AGE\nweb    nginx   web.example.test             80, 443   5s"
        },
        {
          "type": "p",
          "text": "**NetworkPolicy**. By default every Pod can reach every other Pod. A **NetworkPolicy** selects Pods and, once any policy selects a Pod for a direction, denies everything in that direction except what the policies allow. The model is additive allow-lists: there are no deny rules, and the union of all matching policies applies. The important caveat is that a NetworkPolicy is only a request. The **CNI plugin** has to enforce it, and a plugin that does not will accept the object and silently ignore it. I would never trust a policy until I had tested that a blocked connection really fails."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Default-deny ingress for a namespace, then allow only Pods labelled app=frontend to reach app=api on 8080. Egress is untouched, so DNS keeps working.",
          "source": "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: default-deny-ingress\nspec:\n  podSelector: {}\n  policyTypes: [Ingress]\n---\napiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: allow-frontend-to-api\nspec:\n  podSelector:\n    matchLabels: {app: api}\n  policyTypes: [Ingress]\n  ingress:\n    - from:\n        - podSelector:\n            matchLabels: {app: frontend}\n      ports:\n        - {protocol: TCP, port: 8080}"
        },
        {
          "type": "p",
          "text": "The kindnet manifest shipped with kind v0.27.0 grants itself `list` and `watch` on NetworkPolicy objects, which suggests it enforces them, but Lab 4 tests that instead of assuming. If the blocked connection succeeds, the kind docs describe `disableDefaultCNI: true` so you can install a CNI that enforces policy (Calico is the one they name as known to work)."
        }
      ]
    },
    {
      "id": "config-secrets-storage",
      "title": "ConfigMaps, Secrets and persistent storage",
      "blocks": [
        {
          "type": "p",
          "text": "A container image should be the same in every environment, so what differs (URLs, feature flags, credentials) has to be injected. Kubernetes has two objects for that and one abstraction for data that must outlive a Pod."
        },
        {
          "type": "p",
          "text": "A **ConfigMap** holds non-secret key-value data. As **environment variables** it is read once at container start, so changing it changes nothing in running Pods. As a **volume** the kubelet projects each key as a file and, per the docs, keys are eventually updated with a delay that depends on the cache type; a `subPath` mount never updates. For config that must change safely I put a hash of the ConfigMap in the pod-template annotations so a change rolls the Pods deliberately."
        },
        {
          "type": "p",
          "text": "A **Secret** has the same shape with two differences. Values are base64-encoded, which is **encoding, not encryption**. And by default the API server stores them unencrypted in etcd; you must enable encryption at rest or a KMS provider. The real protection is access control: who can `get` or `list` Secrets (RBAC), who can exec into a Pod that mounts one, and who can read etcd backups. Mount Secrets as files rather than environment variables, which leak into crash dumps and child processes."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create a ConfigMap and a Secret from literals, and show that the Secret is only base64. The decode step is the point: no key is needed.",
          "source": "kubectl create configmap app-config --from-literal=LOG_LEVEL=info --from-literal=FEATURE_X=off\nkubectl create secret generic db-cred --from-literal=password=hunter2\nkubectl get secret db-cred -o jsonpath='{.data.password}{\"\\n\"}'\nkubectl get secret db-cred -o jsonpath='{.data.password}' | base64 -d; echo"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output: base64 of hunter2 is aHVudGVyMg==, and decoding gives the original with no key involved.",
          "source": "aHVudGVyMg==\nhunter2"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A Pod consuming both: the ConfigMap as env (fixed at start) and the Secret as a read-only file (refreshed, and never in the environment).",
          "source": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: config-demo\nspec:\n  containers:\n    - name: app\n      image: busybox:1.36\n      command: [\"sh\", \"-c\", \"env | grep LOG_LEVEL; cat /etc/creds/password; sleep 3600\"]\n      envFrom:\n        - configMapRef: {name: app-config}\n      volumeMounts:\n        - {name: creds, mountPath: /etc/creds, readOnly: true}\n  volumes:\n    - name: creds\n      secret: {secretName: db-cred}"
        },
        {
          "type": "p",
          "text": "**Persistent storage**. A container's filesystem dies with it. To keep data you declare a **PersistentVolumeClaim** (PVC): a request for storage of some size and access mode. A **StorageClass** names a provisioner (an EBS CSI driver, a local-path provisioner) that creates a **PersistentVolume** (PV) to satisfy the claim, and the kubelet attaches and mounts it into the Pod. The claim is the contract; the volume is the thing."
        },
        {
          "type": "p",
          "text": "Three settings decide most storage incidents. **Binding mode**: `Immediate` creates the volume when the claim is created, possibly in a zone where your Pod cannot run; `WaitForFirstConsumer` waits until a Pod is scheduled, so the volume lands where the Pod does. **Reclaim policy**: `Delete` removes the underlying disk when the claim is deleted, `Retain` keeps it for manual recovery. **Access mode**: `ReadWriteOnce` allows one node at a time, so a Deployment with a RWO claim and a rolling update can wedge when the new Pod lands on a different node than the old one."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The default StorageClass in kind. Read the provisioner, reclaim policy and binding mode, because they decide what happens when you delete a claim.",
          "source": "kubectl get sc"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The provisioner is rancher.io/local-path, the reclaim policy is Delete, and binding waits for the first consumer, so a PVC stays Pending until a Pod uses it. That Pending is normal, not a fault.",
          "source": "NAME                 PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE      ALLOWVOLUMEEXPANSION\nstandard (default)   rancher.io/local-path   Delete          WaitForFirstConsumer   false"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A StorageClass with WaitForFirstConsumer and Retain, a claim that uses it, and a Pod that mounts the claim. The provisioner is the local-path one kind ships, so this works on your cluster.",
          "source": "apiVersion: storage.k8s.io/v1\nkind: StorageClass\nmetadata:\n  name: fast-local\nprovisioner: rancher.io/local-path\nreclaimPolicy: Retain\nvolumeBindingMode: WaitForFirstConsumer\n---\napiVersion: v1\nkind: PersistentVolumeClaim\nmetadata:\n  name: data\nspec:\n  storageClassName: fast-local\n  accessModes: [\"ReadWriteOnce\"]\n  resources:\n    requests: {storage: 100Mi}\n---\napiVersion: v1\nkind: Pod\nmetadata:\n  name: writer\nspec:\n  containers:\n    - name: app\n      image: busybox:1.36\n      command: [\"sh\", \"-c\", \"date > /data/stamp; sleep 3600\"]\n      volumeMounts: [{name: data, mountPath: /data}]\n  volumes:\n    - name: data\n      persistentVolumeClaim: {claimName: data}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate, create only the StorageClass and claim first, and see that the claim stays Pending. Then create the Pod and watch it bind.",
          "source": "kubectl apply --dry-run=server -f storage.yaml\nkubectl get pvc data\nkubectl get pod writer -w\nkubectl get pvc,pv"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run. The rest is the expected output (you should see something like): Pending with a WaitForFirstConsumer event before any Pod exists, then Bound after the Pod is scheduled. With reclaimPolicy Retain, deleting the claim leaves the PV in Released state with its data.",
          "source": "storageclass.storage.k8s.io/fast-local created (server dry run)\npersistentvolumeclaim/data created (server dry run)\npod/writer created (server dry run)\ndata   Pending   fast-local   <unset>   5s\n  Normal  WaitForFirstConsumer  persistentvolume-controller  waiting for first consumer to be created before binding\ndata   Bound   pvc-...   100Mi   RWO   fast-local"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Why StatefulSet storage is zone-sticky in the cloud",
          "text": "On AWS, an EBS volume exists in one availability zone and can only attach to instances in that zone (that is how EBS works, not a Kubernetes rule). A StatefulSet Pod with a volume is therefore pinned to its zone after first scheduling, which is exactly the problem `WaitForFirstConsumer` solves. The StorageClass docs say that without it, volumes are provisioned without knowledge of the Pod's scheduling requirements, which can produce unschedulable Pods; with it, the volume is provisioned to match the topology the scheduler picks. The consequence for capacity planning is that a zone failure takes its StatefulSet Pods with it, and spare capacity has to exist in the same zone."
        }
      ]
    },
    {
      "id": "probes-and-termination",
      "title": "Probes, restarts and graceful shutdown",
      "blocks": [
        {
          "type": "p",
          "text": "The kubelet runs three kinds of probe against each container, and each one answers a different question. Getting them confused is the commonest cause of self-inflicted outages."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Liveness probe",
              "meaning": "Is the process stuck beyond recovery. On failure the kubelet restarts the container. It must test the process itself, never its dependencies."
            },
            {
              "term": "Readiness probe",
              "meaning": "Can it take traffic right now. On failure the Pod's IP is removed from Service EndpointSlices; the container is not restarted. It runs for the whole life of the Pod."
            },
            {
              "term": "Startup probe",
              "meaning": "Has it finished starting. Until it succeeds, liveness and readiness probes are held off. Use it for slow starters instead of a huge `initialDelaySeconds`."
            }
          ]
        },
        {
          "type": "p",
          "text": "Probe defaults (confirmed with `kubectl explain` on this cluster): `periodSeconds` 10, `timeoutSeconds` 1, `failureThreshold` 3, `successThreshold` 1 (and it must be 1 for liveness and startup). So by default a liveness probe declares a hung process dead after 3 failures 10 seconds apart, about 30 seconds. The 1 second timeout is the one that bites: under load a healthy app answers its health check in 1.2 seconds, the probe fails, and the kubelet restarts it, which removes capacity exactly when you needed it."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "A liveness probe that turns a slow database into an outage",
          "text": "A service's `/health` endpoint runs `SELECT 1` against Postgres and is used as the liveness probe. The database slows for 40 seconds, so each of 10 replicas fails three probes in a row (3 x 10 s = 30 s) and is restarted. All 10 restart at once, pools are empty, and when the database recovers the apps reopen their pools together and knock it over again. The fix is two probes with different meaning: liveness checks only that the process responds (an in-memory handler), while readiness may check dependencies, because leaving endpoints on a blip is cheap and reversible."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A sensible trio. The startup probe gives up to 30 x 5 = 150 seconds to boot; liveness only starts after it passes; readiness gates traffic and may be stricter.",
          "source": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: probes-demo\nspec:\n  containers:\n    - name: app\n      image: nginx:1.27\n      ports: [{containerPort: 80}]\n      startupProbe:\n        httpGet: {path: /, port: 80}\n        periodSeconds: 5\n        failureThreshold: 30\n      livenessProbe:\n        httpGet: {path: /, port: 80}\n        periodSeconds: 10\n        timeoutSeconds: 2\n        failureThreshold: 3\n      readinessProbe:\n        httpGet: {path: /, port: 80}\n        periodSeconds: 5\n        timeoutSeconds: 2\n        failureThreshold: 2"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Confirm the probe defaults and the grace period yourself instead of trusting a blog. explain prints the API's own field documentation.",
          "source": "kubectl explain pod.spec.containers.livenessProbe.periodSeconds | sed -n 5,6p\nkubectl explain pod.spec.containers.livenessProbe.timeoutSeconds | sed -n 5,6p\nkubectl explain pod.spec.containers.livenessProbe.failureThreshold | sed -n 5,6p\nkubectl create deployment demo --image=nginx:1.27 --dry-run=server -o yaml | grep terminationGracePeriodSeconds"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The first three are the probe defaults (10 seconds, 1 second, 3 failures). The last line is the server-defaulted grace period of 30 seconds.",
          "source": "How often (in seconds) to perform the probe. Default to 10 seconds. Minimum\nNumber of seconds after which the probe times out. Defaults to 1 second.\nMinimum consecutive failures for the probe to be considered failed after\n      terminationGracePeriodSeconds: 30"
        },
        {
          "type": "p",
          "text": "**Restarts and CrashLoopBackOff**. When a container exits, the Pod's `restartPolicy` (default `Always`) decides what happens. The kubelet restarts it with exponential backoff: 10 seconds, 20, 40 and so on, capped at 300 seconds, and the timer resets after the container runs 10 minutes without problems, per the Pod lifecycle docs. `CrashLoopBackOff` is not an error from your app; it is the kubelet saying it is waiting out the backoff before the next try. The cause is in the previous run's logs and exit code (`kubectl logs --previous`, and `lastState.terminated`)."
        },
        {
          "type": "p",
          "text": "**Graceful shutdown, and the race that drops requests**. When a Pod is deleted, two things start at once and nobody orders them. The EndpointSlice controller removes its IP from Services, and the kubelet runs `preStop`, sends SIGTERM, waits up to `terminationGracePeriodSeconds` (30 by default, as the server's defaulted object shows) and sends SIGKILL. The race: endpoint removal must reach every kube-proxy, ingress controller and sidecar proxy, while SIGTERM reaches your process at once. If the app closes its listener on SIGTERM, requests already routed to it hit a closed port and clients see resets on every deploy."
        },
        {
          "type": "p",
          "text": "The fix is boring and works. Keep serving for a few seconds after you are told to stop. A `preStop` that sleeps does that without any code change, and the app then handles SIGTERM by finishing in-flight requests and exiting. The grace period must cover the sleep plus your longest request, or SIGKILL cuts it short."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Sizing the grace period",
          "text": "The ingress controller takes up to about 5 seconds to stop sending to a removed endpoint, and your slowest request takes 20 seconds. preStop sleep 8 (margin over 5) + drain 20 + margin 5 = 33 seconds, so `terminationGracePeriodSeconds: 45` leaves headroom. If you leave the default 30, SIGKILL lands at second 30 and any request still running at the 28-second mark is cut. Check the arithmetic against your own p99, not mine."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Graceful termination: a preStop sleep so endpoint removal propagates, then the app gets SIGTERM and finishes in-flight work. Note exec form: a shell wrapper as PID 1 would swallow SIGTERM unless it forwards it.",
          "source": "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: graceful\nspec:\n  replicas: 3\n  selector:\n    matchLabels: {app: graceful}\n  template:\n    metadata:\n      labels: {app: graceful}\n    spec:\n      terminationGracePeriodSeconds: 45\n      containers:\n        - name: app\n          image: nginx:1.27\n          lifecycle:\n            preStop:\n              exec: {command: [\"sleep\", \"8\"]}\n          readinessProbe:\n            httpGet: {path: /, port: 80}\n            periodSeconds: 3"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Delete one Pod while watching it. Terminating should last about the preStop time plus shutdown; if it lasts exactly the grace period, your app ignored SIGTERM and was SIGKILLed.",
          "source": "kubectl delete pod -l app=graceful --wait=false\nkubectl get pods -l app=graceful -w"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): the deleted Pod shows Terminating for roughly 8 seconds then disappears; nginx exits promptly on SIGTERM (it treats SIGTERM as fast shutdown, so in-flight requests are not drained by nginx itself, which is why the sleep matters more than the signal handling here).",
          "source": "graceful-6f7d9-abcde   1/1   Terminating   0   2m"
        }
      ]
    },
    {
      "id": "scaling",
      "title": "Autoscaling: HPA, VPA, KEDA and node autoscalers",
      "blocks": [
        {
          "type": "p",
          "text": "**The HorizontalPodAutoscaler**. The HPA is a controller that reads a metric, compares it with your target, and writes a replica count to the scale subresource of a Deployment or StatefulSet. The docs give the whole algorithm in one line: `desiredReplicas = ceil[currentReplicas x (currentMetricValue / desiredMetricValue)]`. By default it runs every 15 seconds, and it does nothing when the ratio is within 10 percent of 1.0 (the default tolerance)."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "HPA arithmetic with three real cases",
          "text": "Target CPU utilization 50 percent, 4 replicas, average usage 90 percent of requests: ratio 1.8, desired = ceil(4 x 1.8) = ceil(7.2) = 8. At 52 percent the ratio 1.04 is inside the 10 percent tolerance and nothing happens. At 20 percent the ratio 0.4 gives ceil(1.6) = 2, but the 300 second scale-down stabilization window takes the highest recommendation of the last five minutes, so the drop waits. Scale-up has no window and may add the larger of 4 Pods or 100 percent per 15 seconds, so 4 can become 8 in one step. \"Utilization\" is percent of the container **request**; without a request the metric is undefined and the HPA does nothing."
        },
        {
          "type": "p",
          "text": "That last point is the most common HPA failure: a Deployment with no CPU request shows `<unknown>` for its target forever. The HPA also needs a metrics source. For CPU and memory that is **metrics-server**, which scrapes each kubelet and serves the Metrics API; it is not installed by default in kind."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "An HPA on CPU with a faster scale-down than default. The behavior block merges with defaults, so you only write what you change.",
          "source": "apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: web\nspec:\n  scaleTargetRef: {apiVersion: apps/v1, kind: Deployment, name: web}\n  minReplicas: 2\n  maxReplicas: 10\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target: {type: Utilization, averageUtilization: 50}\n  behavior:\n    scaleDown:\n      stabilizationWindowSeconds: 120"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Watch the HPA react. TARGETS shows current over target; it reads <unknown> until metrics-server has data and the Pod has a CPU request.",
          "source": "kubectl get hpa web -w"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): Under load the first number climbs, REPLICAS steps up, then after the stabilization window it steps down.",
          "source": "NAME   REFERENCE        TARGETS    MINPODS   MAXPODS   REPLICAS\nweb    Deployment/web   cpu: 4%/50%   2      10        2\nweb    Deployment/web   cpu: 180%/50% 2      10        2\nweb    Deployment/web   cpu: 62%/50%  2      10        8"
        },
        {
          "type": "p",
          "text": "**VPA, KEDA and the node layer**. The **Vertical Pod Autoscaler** recommends request values from observed usage; applying them restarts Pods, so I use recommendation-only mode to right-size and never run it with an HPA on the same metric. **KEDA** extends the HPA with event sources (queue length, Kafka lag, a cron schedule) and, per its README, scaling to and from zero. The HPA docs say scale-to-zero works only for object and external metrics behind the `HPAScaleToZero` gate, which the Kubernetes source marks alpha and off by default until beta in v1.37, so on v1.32 KEDA is how you get it. It is the right tool for a worker whose load is a queue, not CPU."
        },
        {
          "type": "p",
          "text": "The node layer reacts to unschedulable Pods. The Kubernetes node-autoscaling docs describe two implementations. **Cluster Autoscaler** adds or removes nodes in pre-configured **node groups** (for example an AWS Auto Scaling group). **Karpenter** has no node groups: it looks at pending Pods' requests, constraints and tolerations and launches a fitting instance directly, and later consolidates by replacing underused nodes with fewer or cheaper ones. The docs use the terms provisioning (the scale-up side) and consolidation (scale-down). Both depend on honest requests: a node autoscaler counts requests, not usage, so inflated requests mean more nodes than needed."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A KEDA ScaledObject using the cron scaler: hold 5 replicas of the worker Deployment inside a daily window and fall back to the minimum otherwise. Field names come from the KEDA docs; it needs KEDA installed, so this is not part of the kind labs.",
          "source": "apiVersion: keda.sh/v1alpha1\nkind: ScaledObject\nmetadata:\n  name: worker\nspec:\n  scaleTargetRef:\n    name: worker\n  minReplicaCount: 1\n  maxReplicaCount: 10\n  pollingInterval: 30\n  triggers:\n    - type: cron\n      metadata:\n        timezone: Europe/Berlin\n        start: 0 8 * * 1-5\n        end: 0 18 * * 1-5\n        desiredReplicas: \"5\""
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A VerticalPodAutoscaler in recommendation-only mode (updateMode Off): it computes requests from usage and shows them in its status without evicting Pods. It needs the VPA components installed.",
          "source": "apiVersion: autoscaling.k8s.io/v1\nkind: VerticalPodAutoscaler\nmetadata:\n  name: web\nspec:\n  targetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: web\n  updatePolicy:\n    updateMode: \"Off\""
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Read what each controller decided. KEDA creates and drives an HPA for you, so the second command shows the HPA it owns; the VPA recommendation is in its status.",
          "source": "kubectl get scaledobject worker\nkubectl get hpa\nkubectl describe vpa web | grep -A8 \"Recommendation\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): the ScaledObject READY True, a KEDA-named HPA (keda-hpa-worker) with min 1 and max 10, and a recommendation with lower bound, target and upper bound for CPU and memory per container.",
          "source": "NAME     SCALETARGETKIND      SCALETARGETNAME   MIN   MAX   READY   ACTIVE\nworker   apps/v1.Deployment   worker            1     10    True    True\nkeda-hpa-worker   Deployment/worker   cpu: ...   1   10   5"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Why node scale-up is slow and what teams do about it",
          "text": "Launching an instance, joining the cluster and pulling the image takes minutes, so node autoscaling cannot absorb a sudden spike alone. The Cluster Autoscaler FAQ documents one mitigation, overprovisioning: run a Deployment of pause Pods with very low priority that hold spare capacity; when real Pods need room they preempt the pause Pods, and the now-unschedulable pause Pods make the autoscaler add a node in the background. Small images and warm image caches shorten the rest of the path."
        }
      ]
    },
    {
      "id": "security",
      "title": "RBAC, ServiceAccounts, IRSA, Pod Security and admission",
      "blocks": [
        {
          "type": "p",
          "text": "Security in Kubernetes is a set of gates the API server applies in order (authenticate, authorize, admit, persist) plus what the Pod can do once it runs. This section is defensive only and everything runs against your own local cluster."
        },
        {
          "type": "p",
          "text": "**RBAC**. Role-based access control answers: may this subject perform this verb on this resource. Four objects make it up. A **Role** lists permissions (verbs on resources) inside one namespace; a **ClusterRole** does the same cluster-wide or for cluster-scoped resources. A **RoleBinding** grants a Role or ClusterRole to a user, group or ServiceAccount within a namespace; a **ClusterRoleBinding** grants it everywhere. RBAC is purely additive: there is no deny, and no permission means no access. The kubeadm default your kind cluster uses is `--authorization-mode=Node,RBAC`, the line you read earlier."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Ask the API server what a subject can do, using impersonation. can-i is a read-only check and the fastest way to review RBAC. The default ServiceAccount here has only the discovery permissions every authenticated user gets.",
          "source": "kubectl auth can-i '*' '*'\nkubectl auth can-i create pods --as=system:serviceaccount:default:default\nkubectl auth can-i get secrets --as=system:serviceaccount:default:default\nkubectl auth can-i --list --as=system:serviceaccount:default:default | head -5"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. You are cluster-admin through the kind kubeconfig, so the first answer is yes. The default ServiceAccount cannot create pods or read secrets; its list contains only self-review and discovery endpoints.",
          "source": "yes\nno\nno\nResources                                       Non-Resource URLs   Resource Names   Verbs\nselfsubjectreviews.authentication.k8s.io        []                  []               [create]\nselfsubjectaccessreviews.authorization.k8s.io   []                  []               [create]\nselfsubjectrulesreviews.authorization.k8s.io    []                  []               [create]"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A least-privilege identity for a controller that only needs to read ConfigMaps in one namespace: a dedicated ServiceAccount, a Role with two verbs, and a RoleBinding.",
          "source": "apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: config-reader\n---\napiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: read-configmaps\nrules:\n  - apiGroups: [\"\"]\n    resources: [\"configmaps\"]\n    verbs: [\"get\", \"list\"]\n---\napiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: config-reader\nsubjects:\n  - kind: ServiceAccount\n    name: config-reader\nroleRef:\n  kind: Role\n  name: read-configmaps\n  apiGroup: rbac.authorization.k8s.io"
        },
        {
          "type": "p",
          "text": "**ServiceAccounts and cloud identity**. A ServiceAccount is the identity a Pod uses to talk to the API server. Modern clusters do not use the old long-lived Secret tokens; the kubelet projects a short-lived, audience-bound token into the Pod through the TokenRequest API, and it is refreshed automatically. If a Pod never calls the API, set `automountServiceAccountToken: false` so a compromised container has no token to steal."
        },
        {
          "type": "p",
          "text": "The same projected token gives Pods **cloud** identity without static keys. The EKS docs on IAM roles for service accounts (IRSA) describe it: the cluster publishes an OIDC issuer, an IAM role trusts it for one ServiceAccount, and the Pod's token is exchanged for temporary credentials through STS `AssumeRoleWithWebIdentity`. Only Pods using that ServiceAccount get the role, and nothing is stored in a Secret. The AWS page also says containers are not a security boundary and that unless instance metadata access is restricted a Pod may reach the node's IAM role, so block IMDS for Pods."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The ServiceAccount side of IRSA: one annotation naming the IAM role. The role's trust policy, created in AWS, must name this exact namespace and ServiceAccount. The ARN here is a placeholder, so this will not work on kind.",
          "source": "apiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: uploader\n  annotations:\n    eks.amazonaws.com/role-arn: arn:aws:iam::111122223333:role/uploader-s3-write\nautomountServiceAccountToken: true"
        },
        {
          "type": "p",
          "text": "**Pod Security Standards and admission**. Admission is the last gate before persistence. Admission plugins can **mutate** an object (inject a sidecar, set defaults) and **validate** it (refuse it). Mutating runs first, then validating, per the admission-controller docs. You extend the gate with webhooks or, in newer clusters, built-in policy objects, and you should know it exists because a misbehaving webhook with `failurePolicy: Fail` blocks every create of the kinds it watches when the webhook service is down."
        },
        {
          "type": "p",
          "text": "The built-in **Pod Security admission** enforces the Pod Security Standards, three profiles: **Privileged** (unrestricted), **Baseline** (blocks known privilege escalations while allowing a default Pod) and **Restricted** (current hardening practice: non-root, no privilege escalation, dropped capabilities, seccomp). You apply a profile per namespace through labels, in one of three modes: `enforce` rejects violating Pods, `audit` records an annotation in the audit log, and `warn` returns a warning to the user. The sensible rollout is `warn` and `audit` first, fix what they flag, then `enforce`."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Label a namespace to warn on Restricted violations, then dry-run a root Pod into it. Only warn, so nothing is rejected yet. The server prints the exact fields that violate the profile.",
          "source": "kubectl create namespace hardened\nkubectl label namespace hardened pod-security.kubernetes.io/warn=restricted pod-security.kubernetes.io/enforce=baseline\nkubectl -n hardened run root-pod --image=nginx:1.27 --dry-run=server"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): nginx:1.27 runs as root and allows privilege escalation, so Restricted warns about allowPrivilegeEscalation, capabilities, runAsNonRoot and seccompProfile, but Baseline (enforced) allows it. You should see a \"Warning: would violate PodSecurity\" line naming those fields.",
          "source": "Warning: would violate PodSecurity \"restricted:latest\": allowPrivilegeEscalation != false (container \"root-pod\" must set securityContext.allowPrivilegeEscalation=false), unrestricted capabilities, runAsNonRoot != true, seccompProfile"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A container security context that satisfies Restricted: non-root, no privilege escalation, all capabilities dropped, runtime-default seccomp, read-only root filesystem. The image must actually run as that user.",
          "source": "securityContext:\n  runAsNonRoot: true\n  runAsUser: 10001\n  allowPrivilegeEscalation: false\n  readOnlyRootFilesystem: true\n  capabilities: {drop: [\"ALL\"]}\n  seccompProfile: {type: RuntimeDefault}"
        },
        {
          "type": "p",
          "text": "Newer clusters also have a built-in, webhook-free way to write validating rules: a **ValidatingAdmissionPolicy** with a CEL expression, bound to namespaces by a **ValidatingAdmissionPolicyBinding**. There is no server to keep alive, so there is no `failurePolicy` outage if a webhook pod is down."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A policy that rejects Deployments with more than 5 replicas, bound only to namespaces labelled limits=enforced. validationActions Deny rejects; Warn or Audit would report without blocking.",
          "source": "apiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicy\nmetadata:\n  name: max-replicas\nspec:\n  failurePolicy: Fail\n  matchConstraints:\n    resourceRules:\n      - apiGroups: [\"apps\"]\n        apiVersions: [\"v1\"]\n        operations: [\"CREATE\", \"UPDATE\"]\n        resources: [\"deployments\"]\n  validations:\n    - expression: \"object.spec.replicas <= 5\"\n      message: \"Deployments in this cluster may not exceed 5 replicas.\"\n---\napiVersion: admissionregistration.k8s.io/v1\nkind: ValidatingAdmissionPolicyBinding\nmetadata:\n  name: max-replicas\nspec:\n  policyName: max-replicas\n  validationActions: [Deny]\n  matchResources:\n    namespaceSelector:\n      matchLabels: {limits: enforced}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Validate the CEL expression on the live server, then try to break the rule in a labelled namespace.",
          "source": "kubectl apply --dry-run=server -f vap.yaml\nkubectl apply -f vap.yaml\nkubectl create namespace limited\nkubectl label namespace limited limits=enforced\nkubectl -n limited create deployment big --image=nginx:1.27 --replicas=8"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for the dry run. The rest is the expected output (you should see something like): the last command is rejected by the policy with your message. It can take a few seconds after creating the binding before the policy is active.",
          "source": "validatingadmissionpolicy.admissionregistration.k8s.io/max-replicas created (server dry run)\nvalidatingadmissionpolicybinding.admissionregistration.k8s.io/max-replicas created (server dry run)\nerror: failed to create deployment: deployments.apps \"big\" is forbidden: ValidatingAdmissionPolicy 'max-replicas' with binding 'max-replicas' denied request: Deployments in this cluster may not exceed 5 replicas."
        }
      ]
    },
    {
      "id": "operating",
      "title": "Debugging, proving zero downtime, and upgrading",
      "blocks": [
        {
          "type": "p",
          "text": "Everything above is only useful if you can see what is going on. This section is the operator's toolkit: the order I debug in, how to prove a change is safe, and how clusters get upgraded."
        },
        {
          "type": "p",
          "text": "**The debugging ladder**. Work from the outside in, and read the cluster's own explanation before guessing. Four commands cover most cases, in this order."
        },
        {
          "type": "list",
          "items": [
            "`kubectl get pod -o wide`: the status word (Pending, ContainerCreating, CrashLoopBackOff, ImagePullBackOff, Terminating), the node, the restart count.",
            "`kubectl describe pod`: the Events at the bottom, which carry the scheduler's reasons, image pull errors, probe failures and OOM kills.",
            "`kubectl logs` with `--previous` for the crashed run, and `-c` to pick a container.",
            "`kubectl get events --sort-by=.lastTimestamp` for the namespace, when the Pod is gone or the cause is upstream (quota, admission, a ReplicaSet that cannot create Pods)."
          ],
          "ordered": true
        },
        {
          "type": "p",
          "text": "When the image has no shell, `kubectl debug` attaches an **ephemeral container** with tools to a running Pod, or `kubectl debug node/<name>` gives a host-level shell. `kubectl port-forward` reaches a Pod directly, skipping Services, which separates \"the app is broken\" from \"the Service routing is broken\". `kubectl get --raw /readyz` and `/livez` query the API server's own health, with `?verbose` listing each check."
        },
        {
          "type": "table",
          "caption": "What each Pod status word usually means",
          "head": [
            "Status",
            "Stage that failed",
            "First place to look"
          ],
          "rows": [
            [
              "Pending (no node)",
              "Scheduling",
              "`describe` Events: `FailedScheduling` and the per-reason node counts"
            ],
            [
              "ContainerCreating (long)",
              "Kubelet, CNI, volume mount",
              "`describe` Events: `FailedMount`, sandbox or CNI errors"
            ],
            [
              "ImagePullBackOff",
              "Image pull",
              "Events: wrong tag, no auth, rate limit, no network from the node"
            ],
            [
              "CrashLoopBackOff",
              "The process exits",
              "`logs --previous`, exit code in `lastState`"
            ],
            [
              "Running but not Ready",
              "Readiness probe",
              "Probe failure events; the app may be up but the probe wrong"
            ],
            [
              "Terminating (long)",
              "Shutdown or finalizer",
              "App ignoring SIGTERM, or a finalizer on the object"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Real: the API server's own health endpoint, verbose. Each line is a named check; a failing [-] line tells you which subsystem is unhealthy, which kubectl get nodes will not.",
          "source": "kubectl get --raw '/readyz?verbose' | tail -7"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (last lines). Everything reports ok on a healthy kind cluster.",
          "source": "[+]poststarthook/apiservice-discovery-controller ok\n[+]poststarthook/kube-apiserver-autoregistration ok\n[+]autoregister-completion ok\n[+]poststarthook/apiservice-openapi-controller ok\n[+]poststarthook/apiservice-openapiv3-controller ok\n[+]shutdown ok\nreadyz check passed"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Real: see what is actually running on a worker at the container-runtime level. crictl talks to containerd directly, which is useful when the API server is unreachable or a kubelet is misbehaving.",
          "source": "docker exec k8s-guide-lab-worker crictl ps"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed to name and namespace columns). Only kube-proxy and kindnet run on a fresh worker, matching the two DaemonSets. If a Pod is Running in the API but absent here, the kubelet has not started it.",
          "source": "CONTAINER   NAME         POD                NAMESPACE\ndae8d099    kube-proxy   kube-proxy-qlmxs   kube-system\n45c7ea30    kindnet-cni  kindnet-d5hgz      kube-system"
        },
        {
          "type": "p",
          "text": "**Proving a change causes zero downtime**. Zero-downtime is a measurement, not a belief. Run a client that sends a request every 50 to 100 milliseconds and counts non-200 responses, perform the disruptive action (rollout, drain, deleting a Pod), and read the count. Failures usually cluster at the start of termination (endpoint-removal race), at the start of a new Pod's life (readiness too early) or when capacity dipped (no surge, no spread, a loose PDB)."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A crude load client you can run in a second terminal while you roll out or drain. It prints only failures and a final count, so silence means success. Port-forward targets a single Pod, so use a Service address through an in-cluster client for a real test (Lab 2 does this).",
          "source": "ok=0; bad=0\nfor i in $(seq 1 600); do\n  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 1 http://localhost:8080/)\n  if [ \"$code\" = \"200\" ]; then ok=$((ok+1)); else bad=$((bad+1)); echo \"request $i: $code\"; fi\n  sleep 0.1\ndone\necho \"ok=$ok bad=$bad\""
        },
        {
          "type": "p",
          "text": "**Upgrading a cluster**. The version-skew policy sets the order. The kubelet must not be newer than the API server and may be up to three minor versions older, so you upgrade the control plane first, then nodes, one minor version at a time. For nodes, **replace, not mutate**: add new-version nodes, cordon and drain the old ones through the eviction API so PDBs apply, delete them when empty. Failure shapes are predictable: a PDB allowing zero stalls the drain, local storage cannot move, and an API you use was removed (read the release notes' removals list before upgrading, not after)."
        },
        {
          "type": "p",
          "text": "**Backing up etcd.** Before an upgrade, snapshot etcd. On kubeadm clusters (kind included) etcd runs as a static Pod and its client certificates live in `/etc/kubernetes/pki/etcd`. The paths below are the ones I read from this cluster's etcd manifest."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Read the etcd flags that name the certificates and endpoint (real, read-only), then take a snapshot and check it. The snapshot is written inside the etcd container, so copy it out for a real backup.",
          "source": "docker exec k8s-guide-lab-control-plane grep -E \"^\\s+- --(cert-file|key-file|trusted-ca-file|listen-client-urls|data-dir)\" /etc/kubernetes/manifests/etcd.yaml\nkubectl -n kube-system exec etcd-k8s-guide-lab-control-plane -- etcdctl \\\n  --endpoints=https://127.0.0.1:2379 \\\n  --cacert=/etc/kubernetes/pki/etcd/ca.crt \\\n  --cert=/etc/kubernetes/pki/etcd/server.crt \\\n  --key=/etc/kubernetes/pki/etcd/server.key \\\n  snapshot save /var/lib/etcd/snapshot.db\nkubectl -n kube-system exec etcd-k8s-guide-lab-control-plane -- etcdctl snapshot status /var/lib/etcd/snapshot.db -w table"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The first five lines are real output from this cluster. The snapshot lines are the expected output (you should see something like): a confirmation that the snapshot was saved, then a table with hash, revision, total keys and size. A snapshot you have never restored is a hope, not a backup.",
          "source": "    - --cert-file=/etc/kubernetes/pki/etcd/server.crt\n    - --data-dir=/var/lib/etcd\n    - --key-file=/etc/kubernetes/pki/etcd/server.key\n    - --listen-client-urls=https://127.0.0.1:2379,https://172.19.0.2:2379\n    - --trusted-ca-file=/etc/kubernetes/pki/etcd/ca.crt\nSnapshot saved at /var/lib/etcd/snapshot.db"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Order of upgrades in practice",
          "text": "The Kubernetes version-skew policy is the authority here: control plane first because the kubelet may lag the API server but never lead it. The node side is where most upgrade pain lives, so budget for draining time in proportion to your slowest-terminating workload: if a Pod needs a 45 second grace period and you drain nodes one at a time across 30 nodes, the floor is 30 x 45 s = 22.5 minutes of just waiting for shutdown."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A pre-upgrade checklist as commands. Each one is read-only. A zero in the ALLOWED DISRUPTIONS column is a drain that will hang.",
          "source": "kubectl get nodes -o wide\nkubectl get pdb -A\nkubectl get pods -A --field-selector=status.phase!=Running,status.phase!=Succeeded\nkubectl get --raw '/readyz?verbose' | tail -2"
        }
      ]
    },
    {
      "id": "lab-1-control-plane",
      "title": "Lab 1: Watch the control plane work, then stop the scheduler",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 logistics",
          "text": "About 20 minutes. Needs Docker, kind v0.27 and kubectl. Uses the k8s-guide-lab cluster from the first section, with KUBECONFIG pointing at ./kubeconfig so no other context is touched. Output blocks labelled real were captured on kind v0.27.0 with Kubernetes v1.32.2; the others are expected output."
        },
        {
          "type": "p",
          "text": "Goal: see each control-plane component do its one job, then remove the scheduler and observe that Pods are created but never placed, with no error anywhere. You will learn to recognise \"a component is down\" from the shape of the symptom."
        },
        {
          "type": "list",
          "items": [
            "Make sure the cluster exists and `export KUBECONFIG=$PWD/kubeconfig`. Apply `web.yaml` from the apply-flow section.",
            "Read the events sorted by time and match each line to a component (deployment-controller, replicaset-controller, default-scheduler, kubelet).",
            "Delete one Pod and watch the ReplicaSet controller replace it within a second or two.",
            "Read the generation and ownerReferences fields for the Deployment and a Pod.",
            "Break it on purpose: move the scheduler's static Pod manifest out of the watched directory, scale the Deployment, and examine a Pending Pod.",
            "Restore the manifest and watch the backlog schedule."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 1 to 4. The label selector keeps every command scoped to this lab's Pods.",
          "source": "kubectl apply -f web.yaml\nkubectl rollout status deploy/web\nkubectl get events --sort-by=.metadata.creationTimestamp -o custom-columns=REASON:.reason,FROM:.source.component\nkubectl delete $(kubectl get pod -l app=web -o name | head -1) --wait=false\nkubectl get pods -l app=web -w"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): Within a second of the deletion a new Pod appears, ContainerCreating then Running, because the ReplicaSet controller saw 2 of 3 and acted. The age column on the new Pod is the evidence.",
          "source": "pod \"web-7d94c6b58-xxxxx\" deleted\nweb-7d94c6b58-yyyyy   0/1   Pending             0   0s\nweb-7d94c6b58-yyyyy   0/1   ContainerCreating   0   0s\nweb-7d94c6b58-yyyyy   1/1   Running             0   3s"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Break it on purpose. The kubelet runs whatever manifests sit in /etc/kubernetes/manifests, so moving the file stops the scheduler Pod. This only touches your kind node container.",
          "source": "docker exec k8s-guide-lab-control-plane mv /etc/kubernetes/manifests/kube-scheduler.yaml /tmp/kube-scheduler.yaml\nsleep 20\nkubectl -n kube-system get pods | grep scheduler\nkubectl scale deploy/web --replicas=5\nkubectl get pods -l app=web\nkubectl describe pod -l app=web | grep -A4 \"^Events\" | head -12"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): The scheduler Pod is gone. Two new Pods appear and stay Pending, with node shown as <none>, and describe shows Events: <none>, because the component that would write the Scheduled or FailedScheduling event is the one that is down. The existing three Pods keep serving.",
          "source": "web-7d94c6b58-aaaaa   1/1   Running   0   9m\nweb-7d94c6b58-bbbbb   1/1   Running   0   9m\nweb-7d94c6b58-ccccc   1/1   Running   0   9m\nweb-7d94c6b58-ddddd   0/1   Pending   0   10s\nweb-7d94c6b58-eeeee   0/1   Pending   0   10s\nEvents:                      <none>"
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix: Pods that are Pending with no events at all point away from capacity (a full cluster produces a `FailedScheduling` event) and toward \"nothing is scheduling\". Check `kubectl -n kube-system get pods -l component=kube-scheduler`, then the lease with `kubectl -n kube-system get lease kube-scheduler`: a stale `renewTime` confirms no leader. Fix by restoring the component. Prevention is running the scheduler replicated, and alerting on pending Pods older than a few minutes with no events."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup for this lab: restore the manifest, confirm the backlog schedules, and scale back. The cluster itself stays for the next labs.",
          "source": "docker exec k8s-guide-lab-control-plane mv /tmp/kube-scheduler.yaml /etc/kubernetes/manifests/kube-scheduler.yaml\nsleep 20\nkubectl get pods -l app=web\nkubectl scale deploy/web --replicas=3"
        }
      ]
    },
    {
      "id": "lab-2-zero-downtime",
      "title": "Lab 2: A rollout that drops requests, then one that does not",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 logistics",
          "text": "About 30 minutes. Needs the cluster from Lab 1. Output is expected output; failure counts will vary from run to run, so judge by order of magnitude, not exact numbers."
        },
        {
          "type": "p",
          "text": "Goal: measure dropped requests during a rollout of an app that exits immediately on SIGTERM, then add a preStop sleep and measure again. You will see the endpoint-removal race that the termination section describes, with numbers."
        },
        {
          "type": "list",
          "items": [
            "Create the app (a Python HTTP server that exits on SIGTERM), a Service, and a readiness probe.",
            "Start an in-cluster load generator that calls the Service every 50 ms and prints every failure.",
            "Trigger a rollout with `kubectl rollout restart` and read the load generator's output.",
            "Add the preStop sleep and a longer grace period, restart again, and compare.",
            "Break it on purpose: point the readiness probe at the wrong port and watch the rollout stall without taking the site down."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "app.yaml. The script exits on SIGTERM, which is what many frameworks do. maxUnavailable 0 and maxSurge 1 mean capacity never dips, so any failures you see come from the shutdown race, not from lost capacity.",
          "source": "apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: app-src\ndata:\n  server.py: |\n    import signal, sys\n    from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler\n    class H(BaseHTTPRequestHandler):\n        def do_GET(self):\n            self.send_response(200); self.end_headers(); self.wfile.write(b\"ok\")\n        def log_message(self, *a): pass\n    signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))\n    ThreadingHTTPServer((\"\", 8080), H).serve_forever()\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: app\nspec:\n  replicas: 3\n  progressDeadlineSeconds: 60\n  strategy:\n    rollingUpdate: {maxSurge: 1, maxUnavailable: 0}\n  selector:\n    matchLabels: {app: app}\n  template:\n    metadata:\n      labels: {app: app}\n    spec:\n      containers:\n        - name: app\n          image: python:3.12-slim\n          command: [\"python\", \"/src/server.py\"]\n          ports: [{containerPort: 8080}]\n          readinessProbe:\n            httpGet: {path: /, port: 8080}\n            periodSeconds: 1\n          volumeMounts: [{name: src, mountPath: /src}]\n      volumes:\n        - name: src\n          configMap: {name: app-src}\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: app\nspec:\n  selector: {app: app}\n  ports: [{port: 80, targetPort: 8080}]"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "loadgen.yaml. Prints a line per failed request and a summary every 200 requests. A new connection per request, so it follows endpoint changes like any client.",
          "source": "apiVersion: v1\nkind: Pod\nmetadata:\n  name: loadgen\nspec:\n  containers:\n    - name: loadgen\n      image: python:3.12-slim\n      command:\n        - python\n        - -c\n        - |\n          import urllib.request, time\n          ok = bad = 0\n          for i in range(1, 100000):\n              try:\n                  urllib.request.urlopen(\"http://app/\", timeout=1).read(); ok += 1\n              except Exception as e:\n                  bad += 1; print(\"FAIL\", i, type(e).__name__, flush=True)\n              if i % 200 == 0: print(\"ok\", ok, \"bad\", bad, flush=True)\n              time.sleep(0.05)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it, roll the app, and count the failures during the rollout only. A timestamp taken just before the restart plus --since-time keeps earlier log lines out of the count. Wait for clean summaries from the load generator first.",
          "source": "kubectl apply -f app.yaml && kubectl rollout status deploy/app\nkubectl apply -f loadgen.yaml\nkubectl logs loadgen --tail=3\nSTART=$(date -u +%Y-%m-%dT%H:%M:%SZ)\nkubectl rollout restart deploy/app && kubectl rollout status deploy/app\nkubectl logs loadgen --since-time=$START | grep -c FAIL"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): with no preStop, a handful of FAIL lines (connection refused or timeouts) around each old Pod's termination, because SIGTERM killed the listener before every proxy had dropped its IP. Exact numbers vary. Treat zero as luck on a quiet cluster and repeat.",
          "source": "deployment \"app\" successfully rolled out\n3"
        },
        {
          "type": "p",
          "text": "Now the fix. Save the patch below as `prestop-patch.yaml`. `kubectl patch` uses a strategic merge by default, and containers merge by `name`, so only the lifecycle hook and grace period change. Patching the template starts a rollout whose old Pods have no hook, so wait for it to finish, then restart once more so the Pods being terminated are the ones that have the hook."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "prestop-patch.yaml. The 8 second sleep covers endpoint propagation; the app then gets SIGTERM. The grace period of 30 covers the sleep plus shutdown.",
          "source": "spec:\n  template:\n    spec:\n      terminationGracePeriodSeconds: 30\n      containers:\n        - name: app\n          lifecycle:\n            preStop:\n              exec:\n                command: [\"sleep\", \"8\"]"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Patch, wait for the patch's own rollout, then restart and count failures after a fresh timestamp.",
          "source": "kubectl patch deploy/app --patch-file prestop-patch.yaml\nkubectl rollout status deploy/app\nSTART=$(date -u +%Y-%m-%dT%H:%M:%SZ)\nkubectl rollout restart deploy/app && kubectl rollout status deploy/app\nkubectl logs loadgen --since-time=$START | grep -c FAIL"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): 0 failures. Each old Pod stays in Terminating for about 8 seconds while the app still answers, then gets SIGTERM and exits.",
          "source": "0"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Break it on purpose. Point the readiness probe at a port nothing listens on, which simulates a bad release that never becomes Ready. The progress deadline is 60 seconds, so a 90 second timeout outlasts it.",
          "source": "START=$(date -u +%Y-%m-%dT%H:%M:%SZ)\nkubectl patch deploy/app --type=json -p='[{\"op\":\"replace\",\"path\":\"/spec/template/spec/containers/0/readinessProbe/httpGet/port\",\"value\":9999}]'\nkubectl rollout status deploy/app --timeout=90s\nkubectl get pods -l app=app\nkubectl describe deploy app | grep -A3 \"Conditions\"\nkubectl logs loadgen --since-time=$START | grep -c FAIL"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): the new Pod is Running but 0/1 Ready, the old three stay Ready, and the load generator sees no failures. After 60 seconds rollout status gives up with the message below, and the Deployment reports Progressing False with ProgressDeadlineExceeded. The bad release is stuck, not live.",
          "source": "Waiting for deployment \"app\" rollout to finish: 1 out of 3 new replicas have been updated...\nerror: deployment \"app\" exceeded its progress deadline\napp-5b9c-newpod   0/1   Running   0   80s\n  Progressing    False   ProgressDeadlineExceeded\n0"
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix: rollout status stalls and then reports the deadline, one new Pod is not Ready, nothing is down. `describe pod` shows `Readiness probe failed: ... connection refused`. The cause is the probe, not the app. Fix with `kubectl rollout undo deploy/app` or correct the probe. This is the design working: `maxUnavailable: 0` plus a readiness gate means a bad release cannot take capacity away. The failure mode to fear is the opposite, a readiness probe that always passes."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup for this lab.",
          "source": "kubectl delete -f loadgen.yaml -f app.yaml"
        }
      ]
    },
    {
      "id": "lab-3-resources-and-drain",
      "title": "Lab 3: Requests, Pending Pods, OOM kills and a drain that hangs",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 logistics",
          "text": "About 30 minutes. Needs the cluster from Lab 1 with its two workers. Output is expected output. Docker Desktop VMs often have only a few GiB of memory, so keep the Pods here small."
        },
        {
          "type": "p",
          "text": "Goal: read a scheduler rejection, trigger a real OOM kill, and watch a PodDisruptionBudget stop a drain."
        },
        {
          "type": "list",
          "items": [
            "Create a Pod that requests more CPU than any node has. Read the FailedScheduling message and the reason counts in it.",
            "Apply the `oom-demo` Pod from the resources section and read its termination reason and exit code.",
            "Create a 3-replica Deployment with a PDB of `maxUnavailable: 0`, then try to drain a worker and see the eviction refused.",
            "Fix the budget and drain successfully."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 1: an impossible request. The node has 8 allocatable CPUs, so 100 cannot fit anywhere.",
          "source": "kubectl run big --image=registry.k8s.io/pause:3.10 --overrides='{\"spec\":{\"containers\":[{\"name\":\"big\",\"image\":\"registry.k8s.io/pause:3.10\",\"resources\":{\"requests\":{\"cpu\":\"100\"}}}]}}'\nkubectl get pod big\nkubectl describe pod big | grep -A3 Events"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): The wording of the message varies between Kubernetes versions, but it has the same parts: how many nodes, then a count per reason. The control plane contributes its taint; the two workers contribute Insufficient cpu.",
          "source": "big   0/1   Pending   0   10s\nWarning  FailedScheduling  default-scheduler  0/3 nodes are available: 1 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 2 Insufficient cpu."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 2: write the OOM Pod from the resources section to a file and run it. Exit 137 is 128 plus SIGKILL (9).",
          "source": "cat > oom-demo.yaml <<'YAML'\napiVersion: v1\nkind: Pod\nmetadata:\n  name: oom-demo\nspec:\n  restartPolicy: Never\n  containers:\n    - name: hog\n      image: python:3.12-slim\n      command: [\"python\", \"-c\", \"b = bytearray(200 * 1024 * 1024); print(len(b))\"]\n      resources:\n        requests: {memory: 64Mi, cpu: 50m}\n        limits: {memory: 64Mi}\nYAML\nkubectl apply -f oom-demo.yaml\nsleep 10\nkubectl get pod oom-demo\nkubectl get pod oom-demo -o jsonpath='{.status.containerStatuses[0].state.terminated.reason} {.status.containerStatuses[0].state.terminated.exitCode}{\"\\n\"}'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): STATUS shows OOMKilled and the termination reason is OOMKilled with exit code 137. Compare with a crash from a bug, which exits with 1 and a stack trace in the logs; here the logs are empty.",
          "source": "oom-demo   0/1   OOMKilled   0   10s\nOOMKilled 137"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 3: three replicas guarded by a budget that allows no disruption. Break it on purpose: this budget will make the drain hang. The node to drain is whichever one the first Pod landed on, so the drain always has something to evict.",
          "source": "cat > guarded.yaml <<'YAML'\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: guarded\nspec:\n  replicas: 3\n  selector:\n    matchLabels: {app: guarded}\n  template:\n    metadata:\n      labels: {app: guarded}\n    spec:\n      containers:\n        - name: pause\n          image: registry.k8s.io/pause:3.10\n---\napiVersion: policy/v1\nkind: PodDisruptionBudget\nmetadata:\n  name: guarded\nspec:\n  maxUnavailable: 0\n  selector:\n    matchLabels: {app: guarded}\nYAML\nkubectl apply -f guarded.yaml\nkubectl rollout status deploy/guarded\nkubectl get pods -l app=guarded -o wide\nNODE=$(kubectl get pods -l app=guarded -o jsonpath='{.items[0].spec.nodeName}')\necho \"draining $NODE\"\nkubectl get pdb guarded\nkubectl drain $NODE --ignore-daemonsets --delete-emptydir-data --timeout=30s\nkubectl patch pdb guarded --type=merge -p '{\"spec\":{\"maxUnavailable\":1}}'\nkubectl drain $NODE --ignore-daemonsets --delete-emptydir-data --timeout=60s\nkubectl get pods -l app=guarded -o wide"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like). First drain: ALLOWED DISRUPTIONS is 0 and the eviction is refused repeatedly until the timeout. After the patch it is 1, the Pod is evicted, the replacement schedules on another node, and the drain completes. If the control-plane node hosted none of the Pods, the target is always a worker.",
          "source": "NAME      MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS\nguarded   N/A             0                 0\nerror when evicting pods/\"guarded-...\" -n \"default\" (will retry after 5s): Cannot evict pod as it would violate the pod's disruption budget.\nnode/k8s-guide-lab-worker drained"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup: put the node back in service and remove the lab objects.",
          "source": "kubectl uncordon $NODE\nkubectl delete pod big oom-demo\nkubectl delete -f guarded.yaml"
        }
      ]
    },
    {
      "id": "lab-4-networking",
      "title": "Lab 4: Services, DNS and a NetworkPolicy you have to test",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 logistics",
          "text": "About 35 minutes. Needs the cluster from Lab 1. The iptables inspection runs `iptables-save` inside a kind node container with `docker exec`, which only reads. The real output for the built-in DNS Service is in the networking section; the output for your new Service is expected output."
        },
        {
          "type": "p",
          "text": "Goal: follow a Service from DNS name to virtual IP to iptables chain to Pod, watch the rules change when you scale, and test whether your cluster actually enforces NetworkPolicy."
        },
        {
          "type": "list",
          "items": [
            "Create a Deployment `api` with 3 replicas and a Service in front of it.",
            "From a client Pod, resolve the Service name and fetch it.",
            "On a worker node, dump the iptables rules for the new Service and find the three backend chains.",
            "Scale to 2 and see the rules change; compute the per-backend probabilities.",
            "Apply a default-deny ingress policy and test from the client. Debug this: decide from the result whether your CNI enforces policy."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Steps 1 and 2. The client uses busybox, whose nslookup and wget are enough. The FQDN form always works; the short name works through the search path.",
          "source": "kubectl create deployment api --image=nginx:1.27 --replicas=3\nkubectl expose deployment api --port=80\nkubectl run client --image=busybox:1.36 --restart=Never -- sleep 3600\nkubectl wait --for=condition=Ready pod/client --timeout=60s\nkubectl exec client -- nslookup api.default.svc.cluster.local\nkubectl exec client -- wget -qO- -T 3 http://api | head -3\nkubectl exec client -- cat /etc/resolv.conf"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): The name resolves to the Service ClusterIP in the 10.96.0.0/16 range (the apiserver's --service-cluster-ip-range). resolv.conf shows the search path, the nameserver 10.96.0.10 (the kube-dns Service you inspected earlier) and ndots:5, which the docs also show.",
          "source": "Name:   api.default.svc.cluster.local\nAddress: 10.96.x.y\nsearch default.svc.cluster.local svc.cluster.local cluster.local\nnameserver 10.96.0.10\noptions ndots:5"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Step 3 and 4. Find the Service's chains on a worker, then scale and re-read. The comment field names each backend, so grep for the Service name.",
          "source": "SVC_IP=$(kubectl get svc api -o jsonpath='{.spec.clusterIP}')\ndocker exec k8s-guide-lab-worker sh -c \"iptables-save -t nat | grep -E 'default/api' | grep -E 'KUBE-SERVICES|KUBE-SVC|statistic'\"\nkubectl scale deploy/api --replicas=2\nsleep 5\ndocker exec k8s-guide-lab-worker sh -c \"iptables-save -t nat | grep -E 'default/api' | grep statistic\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): With three backends the first rule has probability 0.33333333349, the second 0.5, and the third has none, so every backend is chosen with probability 1/3 (first 1/3; then 1/2 of the remaining 2/3 is 1/3; then the rest is 1/3). With two backends it is 0.5 then the remainder. The chains are evaluated in order, which is why the numbers are not equal.",
          "source": "-A KUBE-SVC-XXXX ... --probability 0.33333333349 -j KUBE-SEP-AAAA\n-A KUBE-SVC-XXXX ... --probability 0.50000000000 -j KUBE-SEP-BBBB\n-A KUBE-SVC-XXXX ... -j KUBE-SEP-CCCC"
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Step 5: default-deny for the api Pods, with no allow rule. After applying it, the client should not reach api if your CNI enforces NetworkPolicy.",
          "source": "apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: deny-all-to-api\nspec:\n  podSelector:\n    matchLabels: {app: api}\n  policyTypes: [Ingress]"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Apply the policy and retry the request with a short timeout. Then add the allow rule from the networking section and retry.",
          "source": "kubectl apply -f deny.yaml\nkubectl exec client -- wget -qO- -T 3 http://api; echo \"exit=$?\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): if the CNI enforces policy the request times out (wget: download timed out, nonzero exit). If it prints the nginx page, the policy object exists but nothing enforces it. kindnet's manifest in kind v0.27.0 grants list and watch on NetworkPolicy objects, so I expect the timeout, but verify it.",
          "source": "wget: download timed out\nexit=1"
        },
        {
          "type": "p",
          "text": "Debug this: if the request succeeded, do not conclude the policy is wrong. The question is whether anything enforces policy at all. Evidence to gather: the CNI Pods in `kube-system` (kindnet here), and the CNI's documentation for NetworkPolicy support. The fix is a cluster built with `networking.disableDefaultCNI: true` and a policy-capable CNI such as Calico, which the kind configuration docs name as a CNI known to work. Prevention in real clusters: a test in CI that applies a deny policy and asserts a connection fails."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup for this lab.",
          "source": "kubectl delete networkpolicy deny-all-to-api\nkubectl delete svc api\nkubectl delete deploy api\nkubectl delete pod client"
        }
      ]
    },
    {
      "id": "lab-5-autoscaling",
      "title": "Lab 5: Watch a HorizontalPodAutoscaler scale a Deployment",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 5 logistics",
          "text": "About 25 minutes. Needs the cluster from Lab 1 and internet access to pull images and the metrics-server manifest. Output is expected output. The CPU load comes from the Kubernetes HPA walkthrough's `hpa-example` image."
        },
        {
          "type": "p",
          "text": "Goal: install metrics-server on kind, create an HPA with a CPU target, generate load, and watch REPLICAS follow the formula from the scaling section."
        },
        {
          "type": "list",
          "items": [
            "Install metrics-server and patch it to accept kind's kubelet certificates.",
            "Deploy `php-apache` with a CPU request (without a request the HPA reports unknown).",
            "Create the HPA with a 50 percent target and 1 to 5 replicas.",
            "Start a load generator and watch TARGETS and REPLICAS change.",
            "Stop the load and watch the slower scale-down."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "metrics-server needs --kubelet-insecure-tls on kind because the node certificates are not signed by the cluster CA (the metrics-server README lists this flag as for testing only). Never use it in production.",
          "source": "kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.9.2/components.yaml\nkubectl -n kube-system patch deploy metrics-server --type=json -p='[{\"op\":\"add\",\"path\":\"/spec/template/spec/containers/0/args/-\",\"value\":\"--kubelet-insecure-tls\"}]'\nkubectl -n kube-system rollout status deploy/metrics-server\nkubectl top nodes"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The walkthrough's Deployment and Service, an HPA through the imperative command, then a load generator in a second terminal.",
          "source": "kubectl apply -f https://k8s.io/examples/application/php-apache.yaml\nkubectl autoscale deployment php-apache --cpu=50% --min=1 --max=5\nkubectl run load-generator --image=busybox:1.28 --restart=Never -- /bin/sh -c \"while sleep 0.01; do wget -q -O- http://php-apache; done\"\nkubectl get hpa php-apache -w"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): TARGETS starts at 0 percent over 50 percent, climbs once the load starts, REPLICAS steps up (at most doubling or adding 4 per 15 seconds by default), and settles. Check the arithmetic against the formula: at 1 replica and 250 percent of request, desired is ceil(1 x 250 / 50) = 5, which is the max.",
          "source": "NAME         REFERENCE               TARGETS        MINPODS   MAXPODS   REPLICAS\nphp-apache   Deployment/php-apache   cpu: 0%/50%    1         5         1\nphp-apache   Deployment/php-apache   cpu: 250%/50%  1         5         1\nphp-apache   Deployment/php-apache   cpu: 95%/50%   1         5         5"
        },
        {
          "type": "list",
          "items": [
            "Delete the load generator and keep watching. Replicas should not drop for about five minutes, the default scale-down stabilization window.",
            "Break it on purpose: remove the CPU request from the Deployment and read the HPA's conditions."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "With no request, utilization cannot be computed. The HPA's conditions say so in words, which is how you recognise this fault in production.",
          "source": "kubectl delete pod load-generator\nkubectl patch deploy php-apache --type=json -p='[{\"op\":\"remove\",\"path\":\"/spec/template/spec/containers/0/resources\"}]'\nkubectl describe hpa php-apache | grep -A6 Conditions"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Expected output (you should see something like): The HPA reports it cannot compute a utilization because the Pods have no request. Docs say that without a request for the resource utilization is undefined and the autoscaler takes no action for that metric.",
          "source": "  ScalingActive  False  FailedGetResourceMetric  the HPA was unable to compute the replica count: failed to get cpu utilization: missing request for cpu"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup for this lab, and then for the whole guide: delete the kind cluster. Deleting the cluster also removes the kubeconfig context it created in ./kubeconfig only.",
          "source": "kubectl delete hpa php-apache\nkubectl delete -f https://k8s.io/examples/application/php-apache.yaml\nkubectl delete -f https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.9.2/components.yaml\nkind delete cluster --name k8s-guide-lab\nrm -rf ~/k8s-guide"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "These are composites of the failure shapes you meet in real clusters, written so you can follow the evidence. None is a transcript of a specific incident; the commands are read-only and the outputs are described, not captured. In each one, the order of commands matters more than the commands."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: a StatefulSet Pod is Pending after a zone change",
          "text": "Symptom: after a node was replaced, `db-1` stays Pending for ten minutes. First three commands: `kubectl describe pod db-1`, then `kubectl get pvc data-db-1`, then `kubectl get nodes -L topology.kubernetes.io/zone`. The describe Events say `0/6 nodes are available: 3 node(s) had volume node affinity conflict, 3 Insufficient memory` or similar; the PVC is Bound; the node list shows the only nodes with free memory are in a zone different from the volume's. Root cause: the disk exists in zone A and can only attach there, the scheduler filtered every other zone out, and the zone A nodes are full. Fix: add capacity in zone A (or free memory there); do not delete the PVC, since that deletes data if the reclaim policy is Delete. Prevention: spread nodes across zones with spare headroom per zone, size requests honestly, and use `WaitForFirstConsumer` so volumes are placed with their Pods."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: CrashLoopBackOff right after a config change",
          "text": "Symptom: a new revision of an API crash-loops, the old Pods still serve, the rollout is stuck. First three commands: `kubectl get pods`, `kubectl logs <pod> --previous`, `kubectl describe pod <pod>`. The status may be `CrashLoopBackOff` (the process starts and dies) or `CreateContainerConfigError` (it never starts). Logs show the stack trace if the app ran. Describe shows `Last State: Terminated, Reason: OOMKilled, Exit Code: 137` when memory is the cause, `Error` with exit 1 when the app failed, or an event like `secret \"db-cred\" not found` when the Pod references a Secret or ConfigMap key that does not exist. Root cause here: a new env var references a Secret key that was added to a different namespace. Fix: create the Secret or revert (`kubectl rollout undo`). Prevention: the site never went down because maxUnavailable limited the rollout, which is the guard working; add a CI check that referenced Secrets exist, and alert on a Deployment past its progress deadline."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: a Service answers connection refused or hangs",
          "text": "Symptom: clients calling `http://api` get timeouts, while `kubectl get pods` shows three Running Pods. First three commands: `kubectl get endpointslice -l kubernetes.io/service-name=api`, `kubectl get pods --show-labels`, `kubectl describe svc api`. If the endpoint list is empty, the Service selector matches no Ready Pod: either the labels differ (a typo, a changed label in the Deployment template) or the Pods are not Ready. `describe svc` shows `Endpoints: <none>`. If the list has IPs but traffic still fails, test the Pod directly with `kubectl port-forward`; if that works, suspect `targetPort` or a NetworkPolicy; if not, the app is not listening there. Root cause in the common case: selector `app: api` against Pods labelled `app.kubernetes.io/name: api`. Fix the selector or labels. Prevention: always check the endpoints after creating a Service, and use one label convention across a repo."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: a Pod is stuck in Terminating, and so is the namespace",
          "text": "Symptom: a Pod, then a namespace, shows Terminating for hours. First three commands: `kubectl get pod <pod> -o yaml | grep -A3 -E \"deletionTimestamp|finalizers\"`, `kubectl describe pod <pod>`, `kubectl get node <node>`. A set `deletionTimestamp` with a non-empty `finalizers` list means the object is waiting for a controller to clear the finalizer before deletion completes. If there are no finalizers, check whether the node is NotReady: the kubelet that must confirm the containers stopped is not reporting, so the API server cannot finish. For a stuck namespace, look for a leftover custom resource whose operator was removed first, so nobody clears its finalizer. Root cause: the controller that owns the finalizer is gone or broken. Fix: restore the controller; only as a last resort remove the finalizer by patching it, knowing that you skip whatever cleanup it protected. Prevention: uninstall operators after their custom resources, and never force delete as a habit."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 5: ImagePullBackOff on a new release",
          "text": "Symptom: a rollout stalls with new Pods in `ErrImagePull` then `ImagePullBackOff`, old Pods fine. First three commands: `kubectl get pods`, `kubectl describe pod <pod>`, then `kubectl get events --sort-by=.lastTimestamp`. The Events carry the registry's own words: `manifest unknown` or `not found` means the tag does not exist (CI pushed a different tag, or the push had not finished); `pull access denied` or `unauthorized` means the node has no credentials for a private registry (a missing `imagePullSecrets` entry); `toomanyrequests` is a registry rate limit; `i/o timeout` or `no such host` is node networking or DNS. Root cause in the common case: the manifest names a tag the pipeline never pushed. Fix: correct the tag, or add the pull secret to the Pod or its ServiceAccount, then watch the rollout recover (`kubectl rollout status`). Prevention: deploy by digest or immutable tag, make the pipeline fail when the push fails, and mirror critical images so a public registry's limit cannot stop a rollout."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 6: Pods stuck in ContainerCreating",
          "text": "Symptom: Pods sit in `ContainerCreating` for minutes, so the scheduler placed them and something in the kubelet's start-up path is failing. First three commands: `kubectl describe pod <pod>`, `kubectl get pvc`, `kubectl get pods -n kube-system -o wide`. In Events, `FailedMount ... persistentvolumeclaim \"x\" not found` or `waiting for ... attach` points at storage (a missing claim, or a volume still attached to a dead node); `MountVolume.SetUp failed ... secret \"x\" not found` or `configmap \"x\" not found` is a missing object the Pod references; `FailedCreatePodSandBox ... failed to set up sandbox ... network` means the CNI plugin is not ready on that node, which you confirm by finding the CNI Pod (kindnet here) not Running on it. Root cause depends on which line you read; the point is that this stage belongs to the kubelet, so the scheduler's events will look healthy. Fix: create the missing object, free the volume, or restart the CNI Pod on the node. Prevention: alert on Pods in ContainerCreating longer than a few minutes, and apply ConfigMaps, Secrets and PVCs before the workload that mounts them."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The read-only evidence-gathering commands for these scenarios, in the order I run them. Memorise the shape: status, describe, previous logs, endpoints, node.",
          "source": "kubectl get pods -A -o wide | grep -v Running\nkubectl describe pod <pod> | sed -n '/Events/,$p'\nkubectl logs <pod> --previous --tail=50\nkubectl get endpointslice -l kubernetes.io/service-name=<svc>\nkubectl get events -A --sort-by=.lastTimestamp | tail -20\nkubectl get nodes -o wide"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Kubernetes documentation: Cluster Architecture",
      "url": "https://kubernetes.io/docs/concepts/architecture/",
      "note": "Component list for the control plane and nodes; the basis for the mental model in section 1."
    },
    {
      "title": "Kubernetes documentation: Deployments",
      "url": "https://kubernetes.io/docs/concepts/workloads/controllers/deployment/",
      "note": "maxSurge and maxUnavailable defaults and rounding, progressDeadlineSeconds and rollback behaviour."
    },
    {
      "title": "Kubernetes documentation: Pod Lifecycle",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/",
      "note": "Probe semantics, restart backoff (10s doubling to a 300s cap, reset after 10 minutes), termination and EndpointSlice removal."
    },
    {
      "title": "Kubernetes documentation: Virtual IPs and Service Proxies",
      "url": "https://kubernetes.io/docs/reference/networking/virtual-ips/",
      "note": "kube-proxy modes (iptables, ipvs, nftables) and how Service virtual IPs are implemented."
    },
    {
      "title": "Kubernetes documentation: Horizontal Pod Autoscaling",
      "url": "https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/",
      "note": "The desiredReplicas formula, 10 percent tolerance, 15 second sync period, default scale-up and scale-down behaviour."
    },
    {
      "title": "Kubernetes documentation: Taints and Tolerations",
      "url": "https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/",
      "note": "NoSchedule, PreferNoSchedule, NoExecute and tolerationSeconds."
    },
    {
      "title": "Kubernetes documentation: Pod Topology Spread Constraints",
      "url": "https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/",
      "note": "maxSkew, topologyKey and whenUnsatisfiable semantics."
    },
    {
      "title": "Kubernetes documentation: Pod Quality of Service Classes",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/",
      "note": "Guaranteed, Burstable and BestEffort rules and eviction order."
    },
    {
      "title": "Kubernetes documentation: Disruptions and PodDisruptionBudgets",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/disruptions/",
      "note": "Voluntary versus involuntary disruption; the eviction API that drains use."
    },
    {
      "title": "Kubernetes documentation: Pod Security Standards",
      "url": "https://kubernetes.io/docs/concepts/security/pod-security-standards/",
      "note": "Privileged, Baseline and Restricted policies."
    },
    {
      "title": "Kubernetes documentation: Node Autoscaling",
      "url": "https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/",
      "note": "Provisioning and consolidation; Cluster Autoscaler node groups versus Karpenter."
    },
    {
      "title": "Kubernetes documentation: Version Skew Policy",
      "url": "https://kubernetes.io/releases/version-skew-policy/",
      "note": "kubelet may be up to three minor versions older than the API server, never newer; drives upgrade order."
    },
    {
      "title": "etcd FAQ",
      "url": "https://etcd.io/docs/v3.5/faq/",
      "note": "Quorum is (n/2)+1; why odd member counts; behaviour on quorum loss."
    },
    {
      "title": "kind v0.27.0 release notes",
      "url": "https://github.com/kubernetes-sigs/kind/releases/tag/v0.27.0",
      "note": "Default node image is Kubernetes 1.32.2; its kindnet manifest grants list and watch on NetworkPolicy objects."
    },
    {
      "title": "kind configuration: disableDefaultCNI and kube-proxy mode",
      "url": "https://kind.sigs.k8s.io/docs/user/configuration/",
      "note": "How to swap the default CNI (needed for enforcing NetworkPolicy) and choose iptables, nftables or ipvs."
    },
    {
      "title": "metrics-server README",
      "url": "https://github.com/kubernetes-sigs/metrics-server",
      "note": "Requirements and the kubelet-insecure-tls flag used for local clusters in Lab 5; the guide pins release v0.9.2."
    },
    {
      "title": "KEDA README",
      "url": "https://github.com/kedacore/keda",
      "note": "Event-driven autoscaling and scale to zero."
    },
    {
      "title": "Kubernetes documentation: Gateway API and Ingress",
      "url": "https://kubernetes.io/docs/concepts/services-networking/gateway/",
      "note": "GatewayClass, Gateway and HTTPRoute roles; the Ingress page states the Ingress API is frozen and recommends Gateway."
    },
    {
      "title": "Kubernetes documentation: ConfigMaps",
      "url": "https://kubernetes.io/docs/concepts/configuration/configmap/",
      "note": "Volume-mounted keys are eventually updated; env vars need a restart; subPath mounts never update."
    },
    {
      "title": "Kubernetes documentation: Secrets",
      "url": "https://kubernetes.io/docs/concepts/configuration/secret/",
      "note": "Secrets are stored unencrypted in the data store by default; enable encryption at rest."
    },
    {
      "title": "Kubernetes documentation: Storage Classes",
      "url": "https://kubernetes.io/docs/concepts/storage/storage-classes/",
      "note": "WaitForFirstConsumer binding mode and the unschedulable-Pod problem it avoids."
    },
    {
      "title": "Kubernetes documentation: Sidecar Containers",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/",
      "note": "Init containers with restartPolicy Always; active by default since v1.29."
    },
    {
      "title": "Kubernetes documentation: Jobs",
      "url": "https://kubernetes.io/docs/concepts/workloads/controllers/job/",
      "note": "backoffLimit default 6 and the exponential retry delay."
    },
    {
      "title": "Kubernetes task: Specifying a Disruption Budget",
      "url": "https://kubernetes.io/docs/tasks/run-application/configure-pdb/",
      "note": "Guidance on PDB values for stateless, single-instance stateful and quorum workloads."
    },
    {
      "title": "Kubernetes task: HPA walkthrough",
      "url": "https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/",
      "note": "The php-apache example and load-generator command used in Lab 5."
    },
    {
      "title": "Kubernetes documentation: Admission Controllers",
      "url": "https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/",
      "note": "Mutating versus validating admission."
    },
    {
      "title": "Kubernetes documentation: Pod Security Admission",
      "url": "https://kubernetes.io/docs/concepts/security/pod-security-admission/",
      "note": "enforce, audit and warn modes applied by namespace label."
    },
    {
      "title": "Amazon EKS user guide: IAM roles for service accounts",
      "url": "https://docs.aws.amazon.com/eks/latest/userguide/iam-roles-for-service-accounts.html",
      "note": "OIDC issuer, AssumeRoleWithWebIdentity, least privilege per ServiceAccount, and the IMDS caveat."
    },
    {
      "title": "Cluster Autoscaler FAQ",
      "url": "https://github.com/kubernetes/autoscaler/blob/master/cluster-autoscaler/FAQ.md",
      "note": "Overprovisioning with low-priority pause Pods."
    },
    {
      "title": "Kubernetes documentation: Role Based Access Control",
      "url": "https://kubernetes.io/docs/reference/access-authn-authz/rbac/",
      "note": "Roles, bindings and privilege escalation prevention."
    }
  ]
}
