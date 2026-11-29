# KCNA Two-Hour Revision

A single read-through of everything the KCNA exam covers, sized for about two hours. It sits
between the short [study guide](KCNA_STUDY_GUIDE.md) (a ten-minute overview) and the full guide in
the dashboard (several hours).

It is for revising what you have already studied. It names things quickly and does not always
explain them first, so it is not a good first read.

**The exam:** 60 multiple-choice questions, 90 minutes, pass mark 75% (45 correct). No terminal,
but you must recognise `kubectl` commands and read short YAML manifests.

**How to use this page**

| Part | Domain | Exam weight | Time |
|------|--------|------------:|-----:|
| 1 | Kubernetes Fundamentals | 44% | 45 min |
| 2 | Container Orchestration | 28% | 25 min |
| 3 | Cloud Native Application Delivery | 16% | 20 min |
| 4 | Cloud Native Architecture | 12% | 25 min |
| 5 | Last-minute sheet | — | 5 min |

Lines marked **Trap** are the points that wrong answer options are usually built from. If you are
short on time, read the tables and the traps. Each part ends with **Check yourself** questions:
answer them before you read the answer.

> Project maturity levels, Kubernetes version details and the exam outline change. Check
> <https://github.com/cncf/curriculum> and <https://landscape.cncf.io> before the exam.

---

## Part 1 — Kubernetes Fundamentals (44%, 45 min)

Official topics: core concepts, administration, scheduling, containerization.

### 1.1 Containers

A **container** is a normal Linux process that the kernel isolates and limits. It is not a small
virtual machine.

| Kernel feature | What it does |
|----------------|--------------|
| Namespaces | Isolate what a process can *see*: `pid`, `net`, `mnt`, `uts` (hostname), `ipc`, `user`, `cgroup` |
| cgroups | Limit and measure what a process can *use*: CPU, memory, I/O, number of processes |
| Capabilities | Split root's powers into small pieces that can be dropped (`NET_ADMIN`, `SYS_ADMIN`…) |
| seccomp, AppArmor, SELinux | Restrict system calls and file access |

| | Container | Virtual machine |
|-|-----------|-----------------|
| Kernel | Shares the host kernel | Own guest kernel on a hypervisor |
| Start time | Seconds or less | Tens of seconds to minutes |
| Size | Megabytes | Gigabytes |
| Isolation | Weaker (shared kernel) | Stronger |

**Images**

- An **image** is a read-only template made of stacked **layers**. A **container** is a running
  instance of an image with a thin writable layer on top. That layer is lost when the container is
  removed.
- A `Dockerfile` (or `Containerfile`) describes how to build an image. Each instruction such as
  `FROM`, `RUN`, `COPY` creates a layer. `CMD` and `ENTRYPOINT` set what runs at start.
- A **registry** stores images (Docker Hub, Harbor, `ghcr.io`, cloud registries).
- Image reference: `registry/repository:tag` or `registry/repository@sha256:<digest>`. A **tag** can
  be moved to another image. A **digest** is the content hash and never changes.
- `imagePullPolicy` decides when the kubelet pulls: `IfNotPresent` (the default; pull only if the
  node does not have the image), `Always`, or `Never`. If the tag is `:latest` or there is no tag,
  the default becomes `Always`.
- Build tools: Docker, BuildKit, Buildah, Podman. Small base images (distroless, Alpine) and
  multi-stage builds reduce size and attack surface.

**Standards and runtimes**

| Name | What it is |
|------|------------|
| OCI (Open Container Initiative) | Three specs: **image** format, **runtime** (how to run a container), **distribution** (registry API) |
| runc | The reference low-level runtime that implements the OCI runtime spec |
| containerd, CRI-O | High-level runtimes: pull images, manage containers, call runc. Both speak the CRI |
| CRI (Container Runtime Interface) | The gRPC API the kubelet uses to talk to a runtime |
| gVisor, Kata Containers | Sandboxed runtimes with stronger isolation (user-space kernel / lightweight VM) |
| `RuntimeClass` | Kubernetes object that lets a pod choose a runtime |

**Trap:** Kubernetes removed its built-in Docker support (dockershim) in v1.24. Images built with
Docker still run, because they are OCI images. Only the runtime on the node changed.

**Trap:** OCI standardises images and runtimes. CRI, CNI and CSI are Kubernetes plug-in interfaces
for runtime, network and storage. Do not mix the two groups.

### 1.2 Cluster architecture

**Control plane** components make decisions. **Node** components run the workloads.

| Component | Where | Job |
|-----------|-------|-----|
| `kube-apiserver` | Control plane | The front door. Authenticates, authorises, validates and stores every request. The **only** component that talks to etcd |
| `etcd` | Control plane | Consistent, distributed key-value store holding all cluster state. Uses Raft and needs a majority (quorum), so run 3 or 5 members |
| `kube-scheduler` | Control plane | Picks a node for each pod that has none. It filters nodes, scores them, then binds |
| `kube-controller-manager` | Control plane | Runs the built-in controllers: Deployment, ReplicaSet, Node, Job, EndpointSlice, ServiceAccount and others |
| `cloud-controller-manager` | Control plane | Cloud-specific controllers: load balancers, routes, node information. Absent on bare metal |
| `kubelet` | Every node | Node agent. Starts the containers of the pods assigned to its node through the CRI, runs probes, reports status |
| `kube-proxy` | Every node | Programs forwarding rules (iptables or nftables; IPVS is the older mode) so that Service IPs reach pods |
| Container runtime | Every node | Runs the containers (containerd, CRI-O) |

Add-ons that almost every cluster has: **CoreDNS** (cluster DNS), a **CNI plugin** (pod
networking), **metrics-server** (CPU and memory figures for `kubectl top` and the HPA).

**etcd quorum:** a cluster of N members needs more than half of them to agree. 3 members survive 1
failure and 5 survive 2. An even number adds nothing: 4 members still survive only 1. If quorum is
lost, the cluster becomes read-only: running pods continue, but nothing can change.

**What happens when you apply a Deployment manifest**

1. `kubectl` sends the object to the API server.
2. The API server authenticates, authorises, runs admission control, validates, and writes to etcd.
3. The Deployment controller sees the new Deployment and creates a ReplicaSet.
4. The ReplicaSet controller creates the Pod objects.
5. The scheduler sees pods with no node and assigns one to each.
6. The kubelet on that node sees its new pod and asks the runtime to pull the image and start it.
7. kube-proxy and the EndpointSlice controller make the pod reachable through its Service.

**Reconciliation** is the core idea. You declare the **desired state** (`spec`). Controllers watch
the **actual state** (`status`) and keep acting until the two match. This is why Kubernetes is
called **declarative** and **self-healing**.

**Trap:** the scheduler only *chooses* a node. It does not start containers (kubelet) and does not
create pods (controllers).

**Trap:** if the API server is down, running pods keep running. Nothing new can be created,
scheduled or changed.

**Trap:** if a node dies, the kubelet cannot restart anything. The node controller marks the node
`NotReady`, the pods are evicted after a timeout (about five minutes by default), and the
ReplicaSet controller creates replacements elsewhere. A pod with no controller is not replaced.

### 1.3 The API and objects

Every object has the same four top-level fields:

```yaml
apiVersion: apps/v1        # API group and version
kind: Deployment           # type of object
metadata:                  # name, namespace, labels, annotations
  name: web
spec:                      # desired state, written by you
  replicas: 3
# status:                  # observed state, written by Kubernetes
```

| Concept | What to know |
|---------|--------------|
| API groups | Core group is just `v1` (Pod, Service, ConfigMap, Secret, Namespace, Node, PV, PVC). Others: `apps/v1` (Deployment, StatefulSet, DaemonSet, ReplicaSet), `batch/v1` (Job, CronJob), `networking.k8s.io/v1` (Ingress, NetworkPolicy), `rbac.authorization.k8s.io/v1`, `storage.k8s.io/v1`, `autoscaling/v2` (HPA) |
| API maturity | **Alpha** (off by default, may vanish) → **Beta** (well tested, may still change) → **Stable** (`v1`, kept for the long term) |
| Labels | Key-value pairs used to **select** objects. Services, ReplicaSets and NetworkPolicies find pods by label selector |
| Annotations | Key-value pairs for **non-identifying** data (tool settings, descriptions). Not used for selection |
| Namespaces | Logical partitions of a cluster. Scope for names, RBAC, quotas and NetworkPolicies. Defaults: `default`, `kube-system`, `kube-public`, `kube-node-lease` |
| Cluster-scoped objects | Not in any namespace: Node, Namespace, PersistentVolume, StorageClass, ClusterRole, ClusterRoleBinding, CustomResourceDefinition |
| Owner references | A ReplicaSet owns its pods, a Deployment owns its ReplicaSets. Deleting the owner garbage-collects the children |
| Finalizers | Keys that block deletion until a controller has cleaned up. A stuck finalizer is why an object hangs in `Terminating` |

**Extending Kubernetes**

- A **CustomResourceDefinition (CRD)** adds a new object type to the API.
- A **controller** watches objects and reconciles them.
- An **operator** = CRD + custom controller that encodes the operational knowledge for an
  application (install, upgrade, backup, failover). Example: a `PostgresCluster` resource.
- **Admission webhooks** let external code change (mutating) or reject (validating) requests.

**Trap:** a namespace is not a security boundary by itself. Pods in different namespaces can talk
to each other unless a NetworkPolicy blocks it.

### 1.4 Pods

A **Pod** is the smallest deployable unit: one or more containers that share one network namespace
(one IP, `localhost` between them) and can share volumes. Pods are disposable. A replaced pod gets
a new name and a new IP.

| Container kind | Behaviour |
|----------------|-----------|
| App container | The main workload |
| Init container | Runs to completion **before** app containers start, one after another. Used for setup and waiting on dependencies |
| Sidecar | A helper that runs alongside the app for the pod's whole life (log shipper, mesh proxy). Declared as an init container with `restartPolicy: Always` |
| Ephemeral container | Added to a running pod for debugging with `kubectl debug`. Never restarted |

| Pod phase | Meaning |
|-----------|---------|
| `Pending` | Accepted, but not all containers are running yet: not scheduled, or pulling images |
| `Running` | Bound to a node and at least one container is running |
| `Succeeded` | All containers exited with code 0 and will not restart |
| `Failed` | All containers stopped and at least one failed |
| `Unknown` | The node cannot be reached |

- `restartPolicy`: `Always` (default; required for Deployments), `OnFailure`, `Never` (the last two
  are for Jobs). Restarts are done by the **kubelet**, in place, on the same node.
- **Termination:** the pod is removed from Service endpoints, the `preStop` hook runs, the
  container gets `SIGTERM`, and after the grace period (30 seconds by default) it gets `SIGKILL`.
- A **static pod** is defined by a file on the node (`/etc/kubernetes/manifests`) and managed by
  the kubelet directly. kubeadm runs the control plane this way.

**Probes** (run by the kubelet; types: HTTP GET, TCP socket, exec, gRPC)

| Probe | When it fails |
|-------|---------------|
| Liveness | The container is **restarted** |
| Readiness | The pod is **removed from Service endpoints**. No restart |
| Startup | Liveness and readiness are held back until it succeeds. For slow-starting apps |

**Trap:** a failing readiness probe never restarts a container. A failing liveness probe never just
stops traffic.

### 1.5 Workload controllers

| Resource | Use it for | Key facts |
|----------|-----------|-----------|
| ReplicaSet | Keep N identical pods running | You rarely create one yourself. A Deployment manages it |
| Deployment | Stateless applications | Rolling updates, rollbacks, scaling. Each new pod template creates a new ReplicaSet |
| StatefulSet | Databases, clustered stateful apps | Stable names (`db-0`, `db-1`), ordered start and stop, one PVC per replica through `volumeClaimTemplates`, needs a headless Service |
| DaemonSet | One pod on every (or every selected) node | Log collectors, monitoring agents, CNI plugins. New nodes get a pod automatically |
| Job | Run to completion | `completions`, `parallelism`, `backoffLimit` |
| CronJob | Jobs on a schedule | Cron syntax, for example `0 2 * * *` |

**Reading a Deployment manifest.** There are three nested levels: the Deployment's own `spec`, the
pod `template`, and the containers inside it.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web              # which pods this Deployment owns
  template:                 # the pod template starts here
    metadata:
      labels:
        app: web            # must match the selector above
    spec:
      containers:
        - name: app
          image: nginx:1.27
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: 100m     # 0.1 of a CPU core
              memory: 128Mi
            limits:
              memory: 256Mi
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
```

- `selector.matchLabels` must match `template.metadata.labels`. If it does not, the API server
  rejects the Deployment.
- A Service with `selector: app: web` finds the same pods. The Deployment's own name plays no part.
- The selector cannot be changed after creation.

**Deployment update strategies**

- `RollingUpdate` (default): replaces pods gradually. `maxSurge` is how many extra pods may exist,
  `maxUnavailable` is how many may be missing. Both default to 25%.
- `Recreate`: stops all old pods, then starts the new ones. Causes downtime. Used when two versions
  must not run together.

```
kubectl rollout status deployment/web
kubectl rollout history deployment/web
kubectl rollout undo deployment/web          # back to the previous revision
kubectl scale deployment/web --replicas=5
kubectl set image deployment/web app=nginx:1.27
```

**Trap:** deleting a StatefulSet does not delete its PersistentVolumeClaims. The data stays.

**Trap:** a Deployment does not run pods on every node. That is a DaemonSet.

### 1.6 Configuration

| Object | Holds | Notes |
|--------|-------|-------|
| ConfigMap | Non-sensitive settings | Consumed as environment variables, command arguments, or files in a volume |
| Secret | Passwords, tokens, keys, TLS certificates | Same consumption options. Values are **base64-encoded, not encrypted** |

- Files mounted from a ConfigMap or Secret are updated when the object changes. Environment
  variables are not; the pod must be restarted.
- Protect Secrets with: encryption at rest for etcd (`EncryptionConfiguration` or a KMS), tight
  RBAC, and external stores (Vault, External Secrets Operator, Secrets Store CSI driver).
- Both can be marked `immutable: true`.

**Resources**

| Field | Meaning |
|-------|---------|
| `requests` | What the container is guaranteed. The **scheduler** uses requests to pick a node |
| `limits` | The maximum. Over the CPU limit the container is **throttled**. Over the memory limit it is **killed** (`OOMKilled`) |

| QoS class | Condition | Eviction order |
|-----------|-----------|----------------|
| `Guaranteed` | Every container has requests equal to limits for CPU and memory | Last |
| `Burstable` | Some requests or limits are set, but not equal | Middle |
| `BestEffort` | Nothing set | First |

- `LimitRange`: default, minimum and maximum requests and limits **per container or pod** in a
  namespace.
- `ResourceQuota`: caps the **total** for a namespace (CPU, memory, number of pods, PVCs…).

### 1.7 Scheduling

The scheduler **filters** nodes that cannot run the pod, **scores** the rest, and **binds** the pod
to the best one.

| Mechanism | Set on | Effect |
|-----------|--------|--------|
| `nodeSelector` | Pod | Only nodes with these labels. Simple and strict |
| Node affinity | Pod | Like `nodeSelector` with operators. `required…` is a hard rule, `preferred…` is a soft one |
| Pod affinity / anti-affinity | Pod | Place near, or away from, pods with given labels. Anti-affinity spreads replicas across nodes or zones |
| Taint | **Node** | Repels pods. Effects: `NoSchedule`, `PreferNoSchedule` (soft), `NoExecute` (also evicts running pods) |
| Toleration | Pod | Allows the pod onto a tainted node |
| Topology spread constraints | Pod | Even spread across zones or nodes |
| `PriorityClass` | Pod | Higher priority pods are scheduled first and can **preempt** (evict) lower ones |
| `nodeName` | Pod | Skips the scheduler completely |

**Trap:** a toleration only *permits* a pod on a tainted node. It does not *send* it there. To
reserve nodes for a workload you need a taint **and** node affinity (or a `nodeSelector`).

**Trap:** affinity attracts, taints repel. Affinity is written on the pod; a taint is written on
the node.

A pod stays `Pending` when no node passes the filters: not enough CPU or memory requested, an
untolerated taint, an unmatched selector, or an unbound PVC. `kubectl describe pod` shows the
reason under Events.

### 1.8 Administration

| Topic | What to know |
|-------|--------------|
| `kubeconfig` | File (`~/.kube/config`) with **clusters**, **users** and **contexts**. A context = cluster + user + namespace. `kubectl config use-context <name>` switches |
| Installing | `kubeadm` (standard bootstrap tool), managed services (EKS, GKE, AKS), local clusters (kind, minikube, k3s) |
| High availability | Several control plane nodes behind a load balancer, with an odd number of etcd members |
| Releases | About three minor releases a year. The newest three minor versions get patches (roughly one year each) |
| Upgrades | Control plane first, then nodes. One minor version at a time. The kubelet may be older than the API server, never newer |
| Node maintenance | `kubectl cordon` (no new pods), `kubectl drain` (cordon and evict pods), `kubectl uncordon` |
| `PodDisruptionBudget` | Limits how many pods of an app may be down during **voluntary** disruptions such as a drain. No effect on crashes |
| Backup | Snapshot etcd (`etcdctl snapshot save`). Everything in the cluster is stored there |

**kubectl you must recognise**

| Command | Purpose |
|---------|---------|
| `kubectl get pods -A -o wide` | List across all namespaces with node and IP |
| `kubectl describe pod <name>` | Details and **events** |
| `kubectl logs <pod> [-c container] [--previous] [-f]` | Container output; `--previous` shows the crashed instance |
| `kubectl exec -it <pod> -- sh` | Run a command inside a container |
| `kubectl apply -f file.yaml` | Declarative create or update |
| `kubectl create`, `kubectl run`, `kubectl expose` | Imperative creation |
| `kubectl delete -f file.yaml` | Remove |
| `kubectl explain deployment.spec` | Built-in field documentation |
| `kubectl api-resources` | All resource types, short names, namespaced or not |
| `kubectl port-forward svc/web 8080:80` | Reach a Service or pod from your machine |
| `kubectl top nodes` / `top pods` | CPU and memory use (needs metrics-server) |
| `kubectl get events --sort-by=.lastTimestamp` | Recent cluster events |
| `kubectl auth can-i create pods --as jane` | Check permissions |
| `kubectl get pods -l app=web` | Select by label |
| `kubectl get pod <name> -o yaml` | The full object, including `status` |
| `kubectl create deployment web --image=nginx --dry-run=client -o yaml` | Print the manifest without creating anything |
| `kubectl diff -f file.yaml` | Show what `apply` would change |
| `-n <namespace>`, `-A` | One namespace, or all of them |

**Trap:** `kubectl apply` is declarative (give the desired state, it works out the change).
`kubectl create`, `run`, `scale` and `edit` are imperative (you give the action).

### Check yourself

- A node loses power. Which component notices, and which one creates the replacement pods? — **Answer:** The node controller in `kube-controller-manager` marks the node `NotReady` and its pods are evicted after a timeout. The ReplicaSet controller creates the replacements. The kubelet on the dead node can do nothing.
- A pod has a toleration for the taint on the GPU nodes, but it is scheduled on a normal node. Why? — **Answer:** A toleration only allows the pod onto tainted nodes. It does not attract it. Add node affinity or a `nodeSelector` as well.
- A container uses more memory than its limit. What happens? And for CPU? — **Answer:** Over the memory limit the container is killed (`OOMKilled`, exit code 137). Over the CPU limit it is only throttled.
- The readiness probe of one pod starts failing. What does Kubernetes do? — **Answer:** It removes the pod from the Service endpoints, so the pod gets no traffic. The container is not restarted; that is the liveness probe.
- You change a ConfigMap that a pod uses as environment variables. When does the pod see the new values? — **Answer:** Only after the pod is restarted. Files mounted from a ConfigMap volume are updated without a restart.
- A Deployment manifest has `matchLabels: app: web` but the template labels say `app: api`. What happens on apply? — **Answer:** The API server rejects it, because the selector must match the template labels.
- Why run 3 etcd members and not 4? — **Answer:** Quorum needs more than half. 3 members survive 1 failure and 4 also survive only 1, so the fourth adds cost and no tolerance.
- An image is referenced as `nginx` with no tag. Which image is pulled, and how often? — **Answer:** `nginx:latest`, and because the tag is `latest` the pull policy defaults to `Always`, so the kubelet checks the registry every time a container starts.

---

## Part 2 — Container Orchestration (28%, 25 min)

Official topics: networking, security, troubleshooting, storage.

**Why orchestration:** running containers on many machines needs scheduling, self-healing, scaling,
service discovery, load balancing, rollouts, and configuration and storage management. An
orchestrator automates these.

### 2.1 Networking

**The Kubernetes network model**

- Every pod gets its own IP address.
- Every pod can reach every other pod without NAT, on any node.
- Containers in the same pod share the network namespace and talk over `localhost`.

| Traffic | Solved by |
|---------|-----------|
| Container to container in one pod | `localhost` |
| Pod to pod | The **CNI plugin** (Calico, Cilium, Flannel…) |
| Pod to Service | **kube-proxy** and **CoreDNS** |
| Outside to Service | NodePort, LoadBalancer, Ingress, Gateway API |

**Services** give a group of pods one stable IP and DNS name. The Service finds its pods with a
**label selector**; the matching pod IPs are kept in **EndpointSlices**.

| Type | Reachable from | Notes |
|------|----------------|-------|
| `ClusterIP` | Inside the cluster | The default |
| `NodePort` | `<any node IP>:<30000-32767>` | Builds on ClusterIP |
| `LoadBalancer` | Outside, through a cloud load balancer | Builds on NodePort. Needs a cloud provider or something like MetalLB |
| `ExternalName` | — | A DNS `CNAME` to a host outside the cluster. No proxying |
| Headless (`clusterIP: None`) | Inside the cluster | Not a separate type. DNS returns the pod IPs directly. Used by StatefulSets |

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web          # must match the pod labels
  ports:
    - port: 80        # port of the Service
      targetPort: 8080  # port of the container
```

**DNS** (CoreDNS)

- Service: `<service>.<namespace>.svc.cluster.local`
- From the same namespace the short name `web` works. From another namespace use `web.shop`.
- StatefulSet pod through a headless Service: `db-0.<service>.<namespace>.svc.cluster.local`

**HTTP routing from outside**

| Resource | What it is |
|----------|------------|
| Ingress | Layer 7 rules: route by host and path to Services, terminate TLS. Does nothing without an **Ingress controller** (NGINX, Traefik, HAProxy…). The API is frozen: stable but no new features |
| Gateway API | The successor. Role-based split: `GatewayClass` (infrastructure provider), `Gateway` (cluster operator), `HTTPRoute` (application developer). Supports traffic splitting, header matching and protocols beyond HTTP |

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: shop
spec:
  ingressClassName: nginx        # which controller handles it
  tls:
    - hosts: [shop.example.com]
      secretName: shop-tls       # a Secret of type kubernetes.io/tls
  rules:
    - host: shop.example.com
      http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: api        # traffic goes to this Service
                port:
                  number: 80
```

**NetworkPolicy**

- By default all pods can talk to all pods.
- A NetworkPolicy selects pods by label and lists the allowed `ingress` and/or `egress`.
- Once any policy selects a pod, that pod is isolated in that direction and only listed traffic is
  allowed. Policies are **additive**; there are no deny rules.
- Rules can match by `podSelector`, `namespaceSelector` and `ipBlock`.
- The **CNI plugin must enforce it**. Calico and Cilium do. Plain Flannel does not.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: shop
spec:
  podSelector: {}          # all pods in the namespace
  policyTypes: [Ingress]   # no ingress rules listed = deny all inbound
```

**Service mesh**

- Handles service-to-service traffic outside the application code: **mTLS**, retries and timeouts,
  traffic splitting, and metrics and traces.
- **Data plane:** proxies next to each workload (Envoy as a sidecar). **Control plane:** configures
  the proxies (for example `istiod`).
- Projects: Istio, Linkerd, Cilium Service Mesh. Newer sidecar-less designs (Istio ambient mode,
  eBPF) move the proxy to the node.

**Trap:** Ingress and Gateway API are for traffic entering the cluster (north-south). A service
mesh is mainly for traffic between services (east-west). NetworkPolicy is a firewall at layers 3
and 4 and knows nothing about HTTP paths.

**Trap:** a Service with no matching pods has no endpoints. The usual cause is a selector that does
not match the pod labels.

### 2.2 Security

| Principle | Meaning |
|-----------|---------|
| Least privilege | Give every user and workload only the permissions it needs |
| Defence in depth | Several independent layers of protection, so one failure is not a breach |
| Zero trust | Trust nothing because of where it sits in the network. Authenticate and authorise every request, and encrypt traffic between services (mTLS) |
| Shift left | Find problems early: scan code, images and manifests in the pipeline, not in production |

**The 4 Cs of cloud native security** — each layer depends on the one outside it:

`Cloud` → `Cluster` → `Container` → `Code`

**How a request passes the API server**

1. **Authentication** — who are you? Client certificates, bearer tokens, OIDC, ServiceAccount
   tokens. Kubernetes has no user objects for humans.
2. **Authorization** — may you do this? **RBAC** is the standard. Others: Node, Webhook, ABAC.
3. **Admission control** — should it be changed or rejected? **Mutating** webhooks run first, then
   **validating** ones. Built-in examples: Pod Security Admission, LimitRanger, ResourceQuota.

**RBAC**

| Object | Scope | Purpose |
|--------|-------|---------|
| `Role` | One namespace | A set of allowed verbs on resources |
| `ClusterRole` | Whole cluster | Same, plus cluster-scoped resources. Reusable in any namespace |
| `RoleBinding` | One namespace | Grants a Role **or a ClusterRole** to subjects, inside that namespace |
| `ClusterRoleBinding` | Whole cluster | Grants a ClusterRole everywhere |

- Subjects: `User`, `Group`, `ServiceAccount`.
- Rules are **allow only**. There is no deny. Follow least privilege.
- A **ServiceAccount** is the identity of a pod. Every namespace has a `default` one. Its token is
  mounted into the pod as a short-lived projected token.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: staging
  name: deployer
rules:
  - apiGroups: ["apps"]
    resources: ["deployments"]
    verbs: ["get", "list", "create", "update"]
```

**Trap:** a RoleBinding that refers to a ClusterRole grants the permissions only in the binding's
namespace.

**Pod and container hardening**

| Tool | What it does |
|------|--------------|
| `securityContext` | Per pod or container: `runAsNonRoot`, `runAsUser`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, `privileged`, `capabilities` to add or drop, seccomp profile |
| Pod Security Standards | Three levels: `Privileged` (no restrictions), `Baseline` (blocks known privilege escalations), `Restricted` (hardened best practice) |
| Pod Security Admission | Built-in admission controller that applies a standard per namespace through labels, in mode `enforce`, `audit` or `warn`. It replaced PodSecurityPolicy, which was removed in v1.25 |
| OPA Gatekeeper, Kyverno | Policy engines for custom rules, running as admission webhooks |
| Falco | Runtime threat detection from system calls |
| Trivy, Grype | Scan images for known vulnerabilities |
| Sigstore cosign, Notary | Sign and verify images |
| SBOM | Software bill of materials: the list of components inside an artifact |
| SPIFFE / SPIRE | Standard and implementation for workload identity |
| cert-manager | Issues and renews TLS certificates |

Other points: use TLS between all components, encrypt Secrets at rest, enable audit logging, keep
images minimal, never run as root unless needed, and scan in the CI pipeline ("shift left").

### 2.3 Storage

Container file systems are temporary. Data that must survive needs a **volume**.

| Volume type | Lifetime |
|-------------|----------|
| `emptyDir` | Lives as long as the **pod**. Survives a container restart, deleted with the pod. Shared between the pod's containers |
| `configMap`, `secret`, `projected`, `downwardAPI` | Inject configuration as files |
| `hostPath` | A directory on the node. Tied to one node and a security risk |
| `persistentVolumeClaim` | Durable storage that outlives the pod |

**Persistent storage objects**

| Object | Who creates it | What it is |
|--------|---------------|------------|
| PersistentVolume (PV) | Admin, or a provisioner automatically | A piece of real storage. Cluster-scoped |
| PersistentVolumeClaim (PVC) | The user | A request for storage: size, access mode, class. Namespaced. Binds to one PV |
| StorageClass | Admin | A storage "profile" naming a provisioner and its parameters. Enables **dynamic provisioning** |
| CSI driver | Storage vendor | The plug-in that actually creates and attaches volumes |

Flow with dynamic provisioning: pod → PVC → StorageClass → CSI driver creates a PV → PVC binds →
kubelet mounts the volume into the pod.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: fast-ssd     # leave out to use the default class
  resources:
    requests:
      storage: 10Gi
---
# In the pod spec: the pod names the claim, never the PV.
volumes:
  - name: data
    persistentVolumeClaim:
      claimName: data
containers:
  - name: db
    image: postgres:17
    volumeMounts:
      - name: data
        mountPath: /var/lib/postgresql/data
```

| Access mode | Meaning |
|-------------|---------|
| `ReadWriteOnce` (RWO) | Read-write by one **node** |
| `ReadOnlyMany` (ROX) | Read-only by many nodes |
| `ReadWriteMany` (RWX) | Read-write by many nodes (needs shared storage such as NFS or CephFS) |
| `ReadWriteOncePod` (RWOP) | Read-write by one **pod** |

| Reclaim policy | When the PVC is deleted |
|----------------|-------------------------|
| `Delete` | The PV and the underlying storage are deleted. Default for dynamic provisioning |
| `Retain` | The PV and data are kept for manual clean-up |

- `volumeBindingMode: WaitForFirstConsumer` delays creating the volume until a pod is scheduled, so
  the volume lands in the right zone.
- Volume snapshots and expansion exist if the CSI driver supports them.
- Cloud native storage projects: Rook (runs Ceph), Longhorn, CubeFS.

**Trap:** deleting a pod never touches the PVC or its data. The reclaim policy matters only when
the **PVC** is deleted.

**Trap:** RWO is per node, not per pod. Two pods on the same node can both mount an RWO volume.

### 2.4 Troubleshooting

Start with `kubectl get`, then `kubectl describe` (read the Events), then `kubectl logs`.

| Symptom | Usual cause | Look at |
|---------|-------------|---------|
| `Pending` | No node fits: insufficient CPU or memory, taint, selector, unbound PVC | `describe pod` events |
| `ContainerCreating` for a long time | Volume cannot mount, CNI problem, missing ConfigMap or Secret volume | `describe pod` events |
| `ErrImagePull` / `ImagePullBackOff` | Wrong image name or tag, private registry without `imagePullSecrets`, registry unreachable | `describe pod` events |
| `CreateContainerConfigError` | A referenced ConfigMap or Secret (or key) does not exist | `describe pod` events |
| `CrashLoopBackOff` | The container starts and exits repeatedly: application error, bad command, missing config, failing liveness probe | `logs --previous`, exit code |
| `OOMKilled` (exit code 137) | Memory limit exceeded | `describe pod`, raise the limit or fix the leak |
| `Running` but `0/1` ready | Readiness probe failing | `describe pod`, `logs` |
| `Evicted` | Node ran out of memory or disk | `describe pod`, `describe node` |
| Stuck `Terminating` | A finalizer has not been cleared, or the node is unreachable | `get pod -o yaml` |
| Service does not respond | Selector does not match labels, wrong `targetPort`, pods not ready, NetworkPolicy | `get endpointslices`, `describe svc` |
| Node `NotReady` | kubelet stopped, runtime down, network or disk pressure | `describe node`, kubelet logs |
| `Forbidden` from the API | RBAC does not allow it | `kubectl auth can-i` |

**Trap:** `ImagePullBackOff` means the image never arrived. `CrashLoopBackOff` means the image ran
and the process exited. `Pending` means no node was chosen yet.

### Check yourself

- A Service has a ClusterIP, but requests to it time out. Name two things to check first. — **Answer:** Whether the Service has endpoints (`kubectl get endpointslices`): the selector must match the pod labels and the pods must be ready. Then the `targetPort`, and whether a NetworkPolicy blocks the traffic.
- You apply a NetworkPolicy and nothing changes. What is the likely reason? — **Answer:** The CNI plugin does not enforce NetworkPolicy (plain Flannel, for example). The API accepts the object anyway.
- A RoleBinding in namespace `dev` refers to the ClusterRole `edit`. Where do the permissions apply? — **Answer:** Only in `dev`. A RoleBinding always grants within its own namespace, even when it points at a ClusterRole.
- A pod is deleted. Its PVC uses a StorageClass with reclaim policy `Delete`. Is the data lost? — **Answer:** No. The reclaim policy applies when the PVC is deleted, not the pod. A new pod that uses the same PVC sees the data.
- What is the difference between `ImagePullBackOff` and `CrashLoopBackOff`, and which command explains each? — **Answer:** `ImagePullBackOff`: the image could not be fetched; read the events in `kubectl describe pod`. `CrashLoopBackOff`: the container ran and exited; read `kubectl logs --previous`.
- In which order does the API server run authentication, admission and authorization? — **Answer:** Authentication, then authorization, then admission control (mutating webhooks before validating ones).

---

## Part 3 — Cloud Native Application Delivery (16%, 20 min)

Official topics: application delivery, debugging.

### 3.1 CI/CD

| Term | Meaning |
|------|---------|
| Continuous Integration (CI) | Every change is merged, built and tested automatically. Output: a tested artifact, such as a container image pushed to a registry |
| Continuous Delivery | Every change is ready to release; the final step to production is a manual approval |
| Continuous Deployment | Every change that passes the pipeline goes to production with no manual step |

Tools: Jenkins, GitHub Actions, GitLab CI, Tekton (Kubernetes-native pipelines), Argo Workflows.

**A typical pipeline for a containerised application**

1. A commit or merge triggers the pipeline.
2. Build the code and run the unit tests.
3. Build the container image.
4. Scan the image for vulnerabilities and produce an SBOM.
5. Sign the image and push it to a registry.
6. Deploy to a test environment and run integration tests.
7. Promote the **same image** to staging and then production.

**Trap:** the image is built once and promoted. Rebuilding it per environment means that what you
tested is not what you ship. Differences between environments belong in configuration.

### 3.2 GitOps

Git holds the desired state. An agent in the cluster keeps the cluster equal to Git.

The four OpenGitOps principles — the desired state is:

1. **Declarative**
2. **Versioned and immutable** (stored in Git with full history)
3. **Pulled automatically** (the agent pulls; nothing pushes into the cluster)
4. **Continuously reconciled** (drift is detected and corrected)

| | Push model (classic CI/CD) | Pull model (GitOps) |
|-|----------------------------|----------------------|
| Who applies changes | The pipeline runs `kubectl apply` | An agent inside the cluster |
| Cluster credentials | Stored in the CI system | Stay inside the cluster |
| Drift | Not noticed | Detected and reverted |
| Rollback | Re-run a pipeline | `git revert` |

| | Argo CD | Flux |
|-|---------|------|
| Shape | One application with a web UI and CLI | A set of small controllers (the GitOps Toolkit) |
| Main resource | `Application`: a Git source, a target cluster and namespace | `GitRepository` or `HelmRepository` as source, `Kustomization` or `HelmRelease` to apply it |
| States shown | `Synced` or `OutOfSync`, and `Healthy` or `Degraded` | Ready conditions on each resource |

Both are CNCF graduated projects, both work with plain YAML, Helm and Kustomize, and both can
correct drift automatically ("self-heal") and delete resources removed from Git ("prune").

A common layout is two repositories: one for application code and one for the manifests. That
keeps deployment history clean and lets the cluster agent read only the manifests.

**Trap:** in GitOps the CI pipeline still builds and tests the image. It stops at updating the
manifest in Git; it does not deploy to the cluster.

### 3.3 Packaging and configuration

| Tool | How it works |
|------|--------------|
| Helm | The package manager. A **chart** is a versioned package of templated manifests. `values.yaml` supplies the settings. An installed chart is a **release**, and Helm keeps its history for `helm rollback`. Charts are shared through repositories or OCI registries |
| Kustomize | No templates. A `base` of plain YAML plus `overlays` with patches per environment. Built into `kubectl` (`kubectl apply -k`) |
| Operators | For applications that need ongoing management, not just installation |

```
helm install my-app ./chart -f values-prod.yaml
helm upgrade my-app ./chart
helm rollback my-app 1
helm list
```

| Helm chart file | Contains |
|-----------------|----------|
| `Chart.yaml` | Chart name, chart `version`, and `appVersion` of the application |
| `values.yaml` | Default settings, overridden with `-f file.yaml` or `--set key=value` |
| `templates/` | Manifests with Go template placeholders such as `{{ .Values.replicaCount }}` |
| `charts/` | Charts this one depends on |

`helm template` renders the manifests locally without installing. Helm 3 has no component inside
the cluster; release history is stored in Secrets in the release's namespace.

A Kustomize overlay is a `kustomization.yaml` that points at a base and lists changes:

```yaml
# overlays/prod/kustomization.yaml
resources:
  - ../../base
namePrefix: prod-
images:
  - name: web
    newTag: "1.27"
patches:
  - path: replicas.yaml
```

**Trap:** Helm uses templates and tracks releases. Kustomize uses plain YAML with patches and tracks
nothing. They are often combined, and neither one needs the other.

**Infrastructure as Code:** Terraform and OpenTofu (declarative provisioning), Pulumi (general
programming languages), Crossplane (cloud resources managed as Kubernetes objects), Ansible
(configuration management).

### 3.4 Release strategies

| Strategy | How | Trade-off |
|----------|-----|-----------|
| Recreate | Stop the old version, start the new | Downtime; simple |
| Rolling update | Replace pods a few at a time | No downtime; two versions run together for a while. Kubernetes default |
| Blue/green | Run both versions fully, switch all traffic at once | Instant switch and rollback; double the resources |
| Canary | Send a small share of traffic to the new version, increase if healthy | Lowest risk; needs traffic control and good metrics |
| A/B testing | Route chosen users (by header, cookie, region) to a version | For comparing features, not for safety |
| Feature flags | Ship the code turned off, enable it at run time | Separates deploy from release |

Kubernetes has only `RollingUpdate` and `Recreate` built in. Blue/green and canary need extra
tooling: **Argo Rollouts**, **Flagger**, a service mesh, or Gateway API traffic weights.

**Progressive delivery** is the general name for releasing gradually and letting metrics decide: a
tool shifts a little traffic, checks error rate and latency, and continues or rolls back by itself.

Rolling back: `kubectl rollout undo` for a Deployment, `helm rollback` for a Helm release, and
`git revert` under GitOps. Under GitOps a manual `kubectl` change is reverted by the agent.

**Good practices:** immutable images, pinned versions or digests in place of `:latest`, the same
image promoted through every environment, configuration kept outside the image.

**Trap:** `:latest` is just a tag. It can point to a different image tomorrow, which breaks
reproducible deployments and rollbacks. Kubernetes does not reject it.

### 3.5 Debugging applications

| Need | Command |
|------|---------|
| Why did it not start? | `kubectl describe pod <pod>` |
| What did the app print? | `kubectl logs <pod>` |
| What did the crashed container print? | `kubectl logs <pod> --previous` |
| Look inside a running container | `kubectl exec -it <pod> -- sh` |
| Container has no shell | `kubectl debug -it <pod> --image=busybox --target=<container>` (ephemeral container) |
| Debug a node | `kubectl debug node/<node> -it --image=busybox` |
| Reach the app from your machine | `kubectl port-forward <pod> 8080:80` |
| Resource use | `kubectl top pod` |
| Did the rollout finish? | `kubectl rollout status deployment/<name>` |
| What changed recently? | `kubectl get events --sort-by=.lastTimestamp` |

**A method that answers most "what do you check first" questions**

1. `kubectl get pods` — what state is the pod in?
2. `kubectl describe pod` — read the Events at the bottom. This explains anything that happens
   **before** the container runs: scheduling, image pull, volume mounts, missing config.
3. `kubectl logs` — explains what happens **after** the container starts: application errors. Add
   `--previous` if it has already restarted.
4. `kubectl exec` or `kubectl debug` — look from inside: can it resolve DNS, reach the database?
5. If the pod is healthy but unreachable, move to the Service: do its endpoints list the pod?

**Worked examples**

- *New version deployed, rollout never finishes, the site still works.* The new pods fail their
  readiness probe, so the rolling update stops and the old pods keep serving. Check
  `describe pod` and `logs` on a new pod, then `kubectl rollout undo`.
- *Pod is `Running` and `1/1` ready, but the Service returns nothing.* The pod is fine, so look at
  the wiring: `kubectl get endpointslices` is empty when the Service selector does not match the
  pod labels, and a wrong `targetPort` gives connection refused.
- *Pod restarts every few minutes with no error in the logs.* Look at `describe pod`: `OOMKilled`
  means the memory limit is too low, and a failing liveness probe means the probe is too strict or
  the app is slow.

**Trap:** `kubectl logs` shows nothing for a pod that never started. For `Pending` and
`ImagePullBackOff` the answer is in `kubectl describe`.

### Check yourself

- In a GitOps setup, what does the CI pipeline do after it has pushed the image? — **Answer:** It updates the image tag in the manifest repository. The agent in the cluster (Argo CD or Flux) notices the change and applies it. The pipeline does not touch the cluster.
- Someone edits a Deployment by hand with `kubectl edit` in a cluster managed by Argo CD with self-heal on. What happens? — **Answer:** Argo CD sees the drift from Git and changes the Deployment back.
- Which two release strategies does a Deployment support by itself, and what do you need for a canary? — **Answer:** `RollingUpdate` and `Recreate`. A canary needs traffic control from Argo Rollouts, Flagger, a service mesh or Gateway API weights.
- What is the difference between continuous delivery and continuous deployment? — **Answer:** With continuous delivery every change is ready to release but a person approves the production step. With continuous deployment that step is automatic too.
- A pod is `Pending`. Why is `kubectl logs` the wrong command? — **Answer:** No container has started, so there are no logs. `kubectl describe pod` shows the scheduling events with the reason.
- Name one thing Helm does that Kustomize does not. — **Answer:** Helm tracks releases and their history, so it can roll back. It also packages and versions charts for sharing. Kustomize only transforms YAML.

---

## Part 4 — Cloud Native Architecture (12%, 25 min)

Official topics: observability, cloud native ecosystem and principles, community and collaboration.

### 4.1 Principles

**CNCF definition, in short:** cloud native technologies let organisations build and run scalable
applications in public, private and hybrid clouds. Containers, service meshes, microservices,
immutable infrastructure and declarative APIs are examples. They make systems **loosely coupled,
resilient, manageable and observable**, and with automation allow frequent, predictable changes.

| Idea | Meaning |
|------|---------|
| Microservices | Small, independently deployable services, each owning one capability. Opposite: a monolith |
| Immutable infrastructure | Never change a running server or container. Build a new one and replace it |
| Declarative APIs | Describe the result you want, not the steps |
| Self-healing | The system detects failures and repairs them |
| Elasticity | Scale out and in automatically with demand |
| Loose coupling | Services interact through stable APIs and can fail or change independently |
| Stateless design | Keep state in backing services so that any replica can serve any request |
| Twelve-factor app | A method for such apps: config in the environment, stateless processes, logs as streams, disposability, dev/prod parity |

### 4.2 Autoscaling

| Autoscaler | Changes | Based on |
|------------|---------|----------|
| Horizontal Pod Autoscaler (HPA) | **Number of pods** | CPU, memory, custom or external metrics. Needs metrics-server and resource requests |
| Vertical Pod Autoscaler (VPA) | **Size of pods** (requests and limits) | Observed usage. An add-on |
| Cluster Autoscaler | **Number of nodes** | Pods that cannot be scheduled; nodes that are underused |
| Karpenter | **Nodes**, choosing instance types directly | Pending pods |
| KEDA | **Number of pods**, including down to zero | Events: queue length, Kafka lag, cron, many more |

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  scaleTargetRef:               # what to scale
    apiVersion: apps/v1
    kind: Deployment
    name: web
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70   # percent of the CPU request
```

Horizontal = more copies. Vertical = bigger copies.

**Trap:** the HPA never adds nodes, and the Cluster Autoscaler never looks at CPU usage. It reacts
to pods that are `Pending` for lack of room.

### 4.3 Serverless

- You deploy code or a container; the platform handles servers, scaling and **scale to zero**. You
  pay per use. Servers still exist; you just do not manage them.
- **FaaS** (Function as a Service): AWS Lambda, Azure Functions, Google Cloud Functions.
- On Kubernetes: **Knative** (Serving for request-driven scale to zero, Eventing for events),
  OpenFaaS, **KEDA** for event-driven scaling.
- **CloudEvents** is the CNCF specification for describing events in a common format.
- Drawbacks: cold starts, execution limits, vendor lock-in.

### 4.4 Open standards

| Standard | Covers |
|----------|--------|
| OCI | Image, runtime and distribution specs |
| CRI | Kubelet to container runtime |
| CNI | Pod networking plug-ins |
| CSI | Storage plug-ins |
| Gateway API | Traffic routing into and inside the cluster |
| OpenTelemetry / OTLP | Telemetry collection and transport |
| OpenMetrics | The Prometheus exposition format as a standard |
| CloudEvents | Event format |
| SPIFFE | Workload identity |
| SMI (Service Mesh Interface) | Early mesh standard, now archived in favour of Gateway API |

Standards prevent vendor lock-in: any conforming implementation can be swapped in.

### 4.5 Observability

**Monitoring** tells you that something is wrong. **Observability** lets you ask why, from the
system's outputs.

| Signal | What it is | Typical tools |
|--------|------------|---------------|
| Metrics | Numbers over time (request rate, CPU) | Prometheus, Thanos, Cortex; Grafana for dashboards |
| Logs | Timestamped event records | Fluentd, Fluent Bit (collect and forward); Loki, Elasticsearch/OpenSearch (store) |
| Traces | The path of one request through many services, made of **spans** | Jaeger, Zipkin, Tempo |

Profiling and events are sometimes listed as further signals.

**Prometheus**

- **Pull model:** it scrapes HTTP `/metrics` endpoints at intervals. Short-lived jobs push to a
  **Pushgateway**, which is then scraped.
- Finds targets through **service discovery**. Stores data in its own time-series database.
- Query language: **PromQL**.
- **Alertmanager** groups, silences and routes alerts (email, Slack, PagerDuty).
- **Exporters** expose metrics for things that have none of their own: **node-exporter** (host),
  **kube-state-metrics** (state of Kubernetes objects). **cAdvisor** in the kubelet gives container
  metrics.
- Metric types: **counter** (only goes up), **gauge** (up and down), **histogram** and **summary**
  (distributions, for latency).

**OpenTelemetry (OTel)**

- A vendor-neutral standard, with APIs, SDKs and the **Collector**, for producing and exporting
  traces, metrics and logs. It came from merging OpenTracing and OpenCensus.
- **OTLP** is its wire protocol.
- It is **not a backend**. It does not store or display data; it sends it to Jaeger, Prometheus and
  others.

**Logging in Kubernetes**

- Containers should write to `stdout` and `stderr`. The runtime writes these to files on the node,
  and `kubectl logs` reads them.
- Kubernetes has no built-in central log store. Common pattern: a node-level agent as a
  **DaemonSet** (Fluent Bit) ships logs to a backend. Alternative: a sidecar per pod.

**SRE vocabulary**

| Term | Meaning |
|------|---------|
| SLI (indicator) | A measurement, such as the share of successful requests |
| SLO (objective) | The internal target for an SLI, such as 99.9% |
| SLA (agreement) | A contract with customers, with consequences if missed |
| Error budget | 100% minus the SLO: how much failure is acceptable |
| Four golden signals | Latency, traffic, errors, saturation |
| RED | Rate, errors, duration — for services |
| USE | Utilisation, saturation, errors — for resources |

**Cost management (FinOps):** set right-sized requests, autoscale, use spot instances where
suitable, and attribute cost per namespace or team with **OpenCost** or Kubecost.

**Trap:** metrics-server is for autoscaling and `kubectl top` only. It keeps no history and is not
a monitoring system. Prometheus is.

**Trap:** Grafana displays data; it does not collect it. Jaeger is for traces, not metrics.

### 4.6 CNCF and community

**CNCF** (Cloud Native Computing Foundation) is part of the Linux Foundation. It hosts projects
under vendor-neutral governance. Kubernetes was its first project, donated by Google, and the
first to graduate.

| Maturity level | Meaning | Typical adopters |
|----------------|---------|------------------|
| Sandbox | Early stage, experimental | Innovators |
| Incubating | Used in production by several organisations, healthy contributor base | Early adopters |
| Graduated | Proven, with wide adoption, a security audit and clear governance | Majority |

Projects that are no longer maintained are **archived**.

| Body | Role |
|------|------|
| Governing Board | Budget, marketing, legal. Not technical decisions |
| Technical Oversight Committee (TOC) | Technical direction of CNCF. Accepts projects and decides on moving between maturity levels |
| Technical Advisory Groups (TAGs) | Subject experts who advise the TOC (security, observability, and so on) |
| End User Community | Organisations that use the technology and give feedback |

**Inside the Kubernetes project**

| Term | Meaning |
|------|---------|
| Steering Committee | Governs the Kubernetes project as a whole |
| SIG (Special Interest Group) | Permanent group that owns an area: SIG Network, SIG Storage, SIG Node, SIG Auth… |
| Working Group (WG) | Temporary group for a topic that crosses SIGs. Owns no code |
| KEP (Kubernetes Enhancement Proposal) | The design document required for any significant change |
| Contributor ladder | Member → Reviewer → Approver → Subproject owner |

Features move through **alpha → beta → stable (GA)**, controlled by feature gates.

**Roles and personas**

| Role | Focus |
|------|-------|
| Developer | Writes the application |
| DevOps engineer | Bridges development and operations; pipelines and automation |
| Site Reliability Engineer (SRE) | Reliability through software engineering; SLOs and error budgets |
| Platform engineer | Builds the internal platform that developers self-serve from |
| Cloud architect | Designs the overall cloud solution |
| Security engineer / DevSecOps | Builds security into every stage |
| FinOps practitioner | Cloud cost accountability |
| Data engineer | Data pipelines and storage |

### 4.7 Ecosystem map

Know which category each project belongs to and one sentence about it.

| Category | Projects |
|----------|----------|
| Orchestration | Kubernetes |
| Container runtime | containerd, CRI-O |
| Key-value store | etcd |
| DNS / service discovery | CoreDNS |
| Networking (CNI) | Cilium (eBPF-based), Calico, Flannel |
| Proxy | Envoy |
| Service mesh | Istio, Linkerd |
| Ingress / gateway | Contour, Emissary-ingress, Envoy Gateway |
| Metrics | Prometheus, Thanos, Cortex |
| Logging | Fluentd, Fluent Bit |
| Tracing | Jaeger |
| Telemetry standard | OpenTelemetry |
| GitOps / delivery | Argo (CD, Workflows, Rollouts, Events), Flux, Flagger |
| Packaging | Helm |
| Pipelines | Tekton |
| Registry | Harbor |
| Policy | Open Policy Agent (OPA), Kyverno |
| Runtime security | Falco |
| Identity | SPIFFE, SPIRE |
| Supply chain | TUF, in-toto, Notary, Sigstore (cosign) |
| Certificates | cert-manager |
| Storage | Rook, Longhorn, CubeFS |
| Databases | Vitess (MySQL scaling), TiKV (key-value) |
| Messaging | NATS, Strimzi (Kafka on Kubernetes), CloudEvents |
| Serverless / scaling | Knative, KEDA |
| Application runtime | Dapr |
| Infrastructure | Crossplane |
| Developer portal | Backstage |
| Cost | OpenCost |
| Chaos engineering | Chaos Mesh, Litmus |

Graduated projects that are safe to remember as such: Kubernetes, Prometheus, Envoy, CoreDNS,
containerd, CRI-O, etcd, Fluentd, Jaeger, Helm, Harbor, Argo, Flux, Linkerd, Istio, Cilium, OPA,
Falco, SPIFFE and SPIRE, Rook, Vitess, TiKV, TUF, KEDA.

**Trap:** Grafana, Terraform, Docker, Jenkins, Elasticsearch and Kafka are widely used in cloud
native stacks but are **not** CNCF projects.

### Check yourself

- Traffic doubles. The HPA adds pods, but some stay `Pending`. Which component fixes that? — **Answer:** The Cluster Autoscaler (or Karpenter), which adds nodes when pods cannot be scheduled. The HPA only changes the pod count.
- Is OpenTelemetry a place to store and view traces? — **Answer:** No. It is a standard with SDKs and a Collector for producing and exporting telemetry. Storage and display are done by a backend such as Jaeger or Prometheus.
- How does Prometheus get metrics from a job that runs for ten seconds? — **Answer:** The job pushes to the Pushgateway, and Prometheus scrapes the Pushgateway. Prometheus itself always pulls.
- Who decides whether a CNCF project moves from Incubating to Graduated? — **Answer:** The Technical Oversight Committee (TOC). The Governing Board handles budget and legal matters, not technical decisions.
- An SLO is 99.9% successful requests. What is the error budget, and what is it for? — **Answer:** 0.1% of requests may fail. While budget remains the team can release; when it is spent, work shifts to reliability.
- Which of these are CNCF projects: Prometheus, Grafana, Terraform, Helm? — **Answer:** Prometheus and Helm. Grafana and Terraform are widely used with Kubernetes but are not CNCF projects.

---

## Part 5 — Last-minute sheet (5 min)

### Who does what

- Stores state: **etcd**. Talks to etcd: only the **API server**.
- Picks the node: **scheduler**. Starts the container: **kubelet** through the **runtime**.
- Creates replacement pods: **controllers**. Implements Service IPs: **kube-proxy**.
- Pod IPs: **CNI**. Names: **CoreDNS**. Volumes: **CSI**. Runtime: **CRI**. Image format: **OCI**.

### Pairs that get confused

| This | Not that |
|------|----------|
| Liveness fails → restart | Readiness fails → out of endpoints |
| Requests → scheduling | Limits → throttling (CPU) or kill (memory) |
| Taint on node, toleration on pod | Affinity on pod |
| Label → selection | Annotation → information |
| Role + RoleBinding → namespace | ClusterRole + ClusterRoleBinding → cluster |
| ConfigMap → plain settings | Secret → base64, not encrypted |
| Deployment → stateless | StatefulSet → stable identity and storage |
| DaemonSet → one per node | Job → run to completion |
| HPA → pod count | VPA → pod size; Cluster Autoscaler → node count |
| `ImagePullBackOff` → cannot fetch | `CrashLoopBackOff` → runs and exits |
| Ingress / Gateway → into the cluster | Service mesh → between services |
| NetworkPolicy → layer 3/4 firewall | Ingress → layer 7 routing |
| Helm → templates and releases | Kustomize → overlays, no templates |
| Blue/green → switch all at once | Canary → small share first |
| Continuous delivery → manual approval | Continuous deployment → fully automatic |
| Prometheus → pulls metrics | OpenTelemetry → standard, not a backend |
| SLO → internal target | SLA → contract |
| TOC → technical decisions | Governing Board → budget |
| SIG → permanent, owns code | Working Group → temporary |
| `emptyDir` → dies with the pod | PVC → outlives the pod |
| PV → cluster-scoped | PVC → namespaced |

### Numbers

- NodePort range: 30000–32767
- etcd: 3 members survive 1 failure, 5 survive 2
- `:latest` or no tag: `imagePullPolicy` defaults to `Always`
- Default termination grace period: 30 seconds
- Rolling update defaults: `maxSurge` 25%, `maxUnavailable` 25%
- etcd members: 3 or 5
- `OOMKilled` exit code: 137
- Service DNS: `<service>.<namespace>.svc.cluster.local`
- Maturity: Sandbox → Incubating → Graduated
- 4 Cs: Cloud, Cluster, Container, Code
- Pod Security Standards: Privileged, Baseline, Restricted
- QoS classes: Guaranteed, Burstable, BestEffort

### In the exam

- Read the last sentence of the question first; it says what is being asked.
- Watch for "NOT", "best", "first" and "default".
- Remove the options that belong to another layer (a storage answer to a networking question).
- No penalty for a wrong answer. Flag, guess, and come back.
- 90 seconds per question on average. Most take far less.

After this page, take a timed mock test in the dashboard and reread the parts where you lost marks.
