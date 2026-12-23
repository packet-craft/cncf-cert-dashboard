# CKA Study Guide

**Certified Kubernetes Administrator** — performance-based, 2 hours, online proctored, pass mark
66%. You solve 15–20 tasks in a real terminal, each on a host you `ssh` to. Inside the exam
browser you may use kubernetes.io/docs, kubernetes.io/blog, helm.sh/docs and
gateway-api.sigs.k8s.io. Speed matters as much as knowledge.

The exam environment runs **Kubernetes v1.37** (checked December 2026) and moves to each new
minor version four to eight weeks after its release. The examples below use 1.36 → 1.37; replace
the numbers with the versions your task names.

| Domain | Weight | Suggested weeks |
|--------|-------:|-----------------|
| Troubleshooting | 30% | 7–8 |
| Cluster Architecture, Installation & Configuration | 25% | 1–3 |
| Services & Networking | 20% | 5–6 |
| Workloads & Scheduling | 15% | 3–4 |
| Storage | 10% | 5 |

Confirm the current outline at <https://github.com/cncf/curriculum> and the environment's
Kubernetes version in the [exam instructions](https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad).

When the labs below feel routine, take the [hands-on mock exam](CKA_MOCK_EXAM.md): 17 tasks in
120 minutes, pitched above exam level, with checks and solutions.

## Exam-day rules of thumb

1. **Connect to the right host first.** Every task names a host; run the given `ssh` command
   before anything else, and `exit` back to the base host when the task is done. (Older exam
   versions and some practice environments use `kubectl config use-context` instead.) Use
   `sudo -i` on the host when you need root.
2. **Generate, don't type.** Use `--dry-run=client -o yaml` and edit the result.
3. **Skip and flag** anything that takes more than ~6 minutes; come back at the end.
4. **Verify every task** — `kubectl get`, `describe`, or a `curl` from a test pod.
5. Read the official instructions before exam day:
   <https://docs.linuxfoundation.org/tc-docs/certification/tips-cka-and-ckad>.

## `kubectl` imperative speed cheatsheet

```bash
# Setup (the alias and completion are usually already present)
alias k=kubectl
export do='--dry-run=client -o yaml'
export now='--force --grace-period=0'     # skips graceful shutdown — practice clusters only

# Pods
k run web --image=nginx --port=80 --labels=app=web $do > pod.yaml
k run tmp --rm -it --image=busybox:1.36 --restart=Never -- sh

# Workloads
k create deployment web --image=nginx --replicas=3 $do > deploy.yaml
k set image deployment/web nginx=nginx:1.27
k rollout status|history|undo deployment/web
k scale deployment web --replicas=5
k autoscale deployment web --min=2 --max=5 --cpu=70%      # --cpu-percent=70 is deprecated
k create job hello --image=busybox -- echo hi
k create cronjob tick --image=busybox --schedule='*/5 * * * *' -- date

# Config
k create configmap app-cfg --from-literal=MODE=prod --from-file=app.conf
k create secret generic db --from-literal=password=s3cr3t

# Networking
k expose deployment web --port=80 --target-port=8080 --type=NodePort
k create ingress web --rule='app.example.com/*=web:80' --class=<class>   # k get ingressclass

# RBAC
k create serviceaccount ci -n dev
k create role pod-reader --verb=get,list,watch --resource=pods -n dev
k create rolebinding read-pods --role=pod-reader --serviceaccount=dev:ci -n dev
k auth can-i list pods --as=system:serviceaccount:dev:ci -n dev

# Nodes
k cordon|uncordon <node>
k drain <node> --ignore-daemonsets --delete-emptydir-data
k taint nodes <node> key=value:NoSchedule      # append '-' to remove
k label nodes <node> disktype=ssd
k create pdb web-pdb --selector=app=web --min-available=2
k get pdb -A                                   # ALLOWED DISRUPTIONS 0 blocks a drain
k create priorityclass high --value=100000
k label ns dev pod-security.kubernetes.io/enforce=baseline

# Helm, Kustomize, CRDs
helm repo add <name> <url> && helm repo update
helm install <release> <name>/<chart> -n <ns> --create-namespace --set key=value
helm upgrade --install <release> <name>/<chart> -n <ns> -f values.yaml
helm list -A; helm show values <name>/<chart>; helm rollback <release> <revision>
helm template <release> <name>/<chart> -n <ns> --set key=value > out.yaml   # render, install nothing
helm version               # Helm 4: server-side apply by default, --atomic is now --rollback-on-failure
k kustomize <dir>          # render
k apply -k <dir>           # apply
k get crd; k api-resources --api-group=<group>

# Finding things
k explain pod.spec.affinity --recursive | less
k get pods -A -o wide --sort-by=.spec.nodeName
k get events -A --sort-by=.lastTimestamp
k get pod web -o jsonpath='{.status.podIP}'
k api-resources | grep -i <kind>
```

There is no imperative generator for PersistentVolume, PersistentVolumeClaim, NetworkPolicy,
StorageClass or Gateway API objects — copy a snippet from the docs and edit it.

## Cluster architecture reference

```
Control plane node                         Worker node
┌──────────────────────────────┐          ┌─────────────────────────┐
│ kube-apiserver  :6443        │◄─────────│ kubelet        :10250   │
│ etcd            :2379-2380   │          │ kube-proxy              │
│ kube-scheduler  :10259       │          │ containerd (CRI)        │
│ kube-controller-manager      │          │ CNI plugin              │
│                 :10257       │          │ pods                    │
│ kubelet + containerd         │          └─────────────────────────┘
└──────────────────────────────┘
```

| Path | Contents |
|------|----------|
| `/etc/kubernetes/manifests/` | Static pod manifests: apiserver, etcd, scheduler, controller-manager |
| `/etc/kubernetes/pki/` | Cluster CA and component certificates (`etcd/` subfolder for etcd) |
| `/etc/kubernetes/admin.conf` | Admin kubeconfig |
| `/var/lib/kubelet/config.yaml` | Kubelet configuration (includes `staticPodPath`) |
| `/var/lib/etcd/` | etcd data directory |
| `/etc/cni/net.d/`, `/opt/cni/bin/` | CNI configuration and binaries |
| `/var/log/pods/`, `/var/log/containers/` | Container logs on the node |

On a kubeadm cluster the control plane components are **static pods**: edit the manifest and the
kubelet restarts the component. The kubelet itself is a **systemd service**.

## Hands-on lab exercises

Do each lab until you can finish it without notes. Use a kubeadm cluster on VMs (or
[killercoda](https://killercoda.com) playgrounds). kind and minikube are fine for workload,
networking and storage practice, but they hide kubeadm, the kubelet service and etcd, which the
exam tests.

### Lab 1 — Bootstrap a cluster with kubeadm

1. On all nodes: disable swap, load `overlay` and `br_netfilter`, set
   `net.ipv4.ip_forward=1` in a file under `/etc/sysctl.d/` and load it with `sysctl --system`
   (`sysctl -w` alone is lost at reboot), install containerd (systemd cgroup driver; the node must
   use cgroup v2), kubeadm, kubelet, kubectl. Practise installing one component from a `.deb`
   file with `dpkg -i` and `systemctl enable --now`.
2. `kubeadm init --pod-network-cidr=10.244.0.0/16`; copy `admin.conf` to `~/.kube/config`.
3. Install a CNI plugin; wait for the node to become `Ready`.
4. `kubeadm token create --print-join-command`; run the output on each worker.

**Verify:** `kubectl get nodes` shows all nodes `Ready`.

### Lab 2 — Upgrade the cluster one minor version

Control plane node:

```bash
# point the apt repo at the new minor version (sed -i 's/v1.36/v1.37/' /etc/apt/sources.list.d/kubernetes.list),
# then (packages are normally held):
apt-mark unhold kubeadm && apt-get update && apt-get install -y kubeadm='1.xx.y-*' && apt-mark hold kubeadm
kubeadm upgrade plan
kubeadm upgrade apply v1.xx.y
kubectl drain <cp-node> --ignore-daemonsets
apt-mark unhold kubelet kubectl && apt-get install -y kubelet='1.xx.y-*' kubectl='1.xx.y-*' && apt-mark hold kubelet kubectl
systemctl daemon-reload && systemctl restart kubelet
kubectl uncordon <cp-node>
```

Workers: same, but `kubeadm upgrade node` instead of `plan`/`apply`, and run `drain`/`uncordon`
from a machine with cluster access.

Repeat the lab with a PodDisruptionBudget (`minAvailable` equal to the replica count) on an
application: the drain hangs until you scale the application up or repair its unready pods.

**Verify:** `kubectl get nodes` shows the new version on every node.

### Lab 3 — Back up and restore etcd

```bash
# Find endpoints and cert paths
grep -E 'listen-client-urls|cert-file|key-file|trusted-ca-file' /etc/kubernetes/manifests/etcd.yaml

etcdctl --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  snapshot save /opt/etcd-backup.db

# Create something, then restore to prove it disappears
kubectl create deployment after-backup --image=nginx
etcdutl snapshot restore /opt/etcd-backup.db --data-dir=/var/lib/etcd-restore
#   (Kubernetes 1.37 ships etcd 3.7; since etcd 3.6 there is no etcdctl snapshot restore any more)

# Point etcd at the restored data: edit the hostPath of the etcd-data volume
vi /etc/kubernetes/manifests/etcd.yaml      # path: /var/lib/etcd-restore
```

**Verify:** after etcd and the API server restart, `after-backup` is gone.

### Lab 4 — RBAC for a ServiceAccount

Create ServiceAccount `deployer` in namespace `apps` that can create and update Deployments there
and nothing else.

**Verify:**
`kubectl auth can-i create deployments --as=system:serviceaccount:apps:deployer -n apps` → `yes`;
the same for `delete pods` → `no`.

### Lab 5 — Scheduling

1. Taint a node `dedicated=batch:NoSchedule`; run a pod that tolerates it **and** is pinned there
   with node affinity.
2. Create a static pod by dropping a manifest into `/etc/kubernetes/manifests/` on a worker.
3. Create a PriorityClass whose value is one less than the highest user-defined class and assign
   it to a Deployment.
4. Add a sidecar (an init container with `restartPolicy: Always`) that tails a log file the main
   container writes to a shared `emptyDir`.
5. Label a namespace `pod-security.kubernetes.io/enforce=restricted`, deploy a plain nginx
   Deployment into it, find out why no pod appears, and fix the pod template.

**Verify:** `kubectl get pod -o wide` shows the expected node; the static pod's name ends in
`-<node-name>`.

### Lab 6 — Rolling update, rollback, autoscaling

Deploy `nginx:1.26` with 4 replicas, update to `1.27` with `maxUnavailable: 1`, update to a
non-existent tag, watch it stall, then `kubectl rollout undo`. Add an HPA targeting 70% CPU
(requires metrics-server and CPU requests) with a `behavior` section: at most 2 pods added per
minute and a 180-second scale-down stabilisation window.

### Lab 7 — Storage

1. Create a StorageClass with `volumeBindingMode: WaitForFirstConsumer`.
2. Create a 1Gi `hostPath` PV with `ReadWriteOnce` and reclaim policy `Retain`.
3. Create a PVC that binds to it and mount it in a pod at `/data`.
4. Write a file, delete the pod, recreate it and confirm the file is still there.

**Verify:** `kubectl get pv,pvc` shows `Bound`.

### Lab 8 — Services, Ingress and Gateway API

1. Expose a Deployment as ClusterIP and NodePort; `curl` both.
2. Install an ingress controller and route `app.example.com/` to the Service. The community
   ingress-nginx controller was retired in March 2026; practise with a maintained one (Traefik,
   HAProxy, F5 NGINX Ingress) and read the class name from `kubectl get ingressclass`.
3. Install a Gateway API implementation; create a `Gateway` and an `HTTPRoute` for the same
   backend, with an HTTPS listener that uses a TLS Secret. Then delete the Ingress.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: { name: web }
spec:
  parentRefs: [{ name: main-gateway }]
  hostnames: ["app.example.com"]
  rules:
    - matches: [{ path: { type: PathPrefix, value: / } }]
      backendRefs: [{ name: web, port: 80 }]
```

### Lab 9 — NetworkPolicy

Apply a default-deny ingress policy to a namespace, then allow only pods labelled `role=frontend`
to reach `app=api` on TCP 8080.

**Verify:** `curl -m 3` succeeds from a `role=frontend` pod and times out from any other pod.

### Lab 10 — Break-and-fix

Have a study partner (or a script) break the cluster, then repair it against the clock:

- Stop and disable the kubelet on a worker.
- Put a typo in the `image` or a flag in `/etc/kubernetes/manifests/kube-apiserver.yaml`.
- Change the scheduler's kubeconfig path.
- Change a Service's selector or `targetPort`.
- Scale CoreDNS to 0.
- Set a wrong CA path in `/var/lib/kubelet/config.yaml`.
- Change `--etcd-servers` on the API server to port 2380.
- Point `ExecStart` in the kubelet's drop-in at a wrong binary path.
- Combine two faults in one component, and leave the kubelet disabled as well as stopped.

## Troubleshooting patterns

Work **outside-in**: cluster → node → pod → container → application.

### Pod states

| Symptom | Likely cause | Check |
|---------|--------------|-------|
| `Pending` | No node fits: resources, taints, affinity, unbound PVC | `kubectl describe pod` → Events |
| `ImagePullBackOff` / `ErrImagePull` | Wrong image or tag, missing `imagePullSecrets` | Events |
| `CrashLoopBackOff` | App exits: bad command, config, failing liveness probe | `kubectl logs --previous` |
| `OOMKilled` (exit 137) | Memory limit too low | `describe pod` → Last State |
| `CreateContainerConfigError` | Missing ConfigMap or Secret | Events |
| `Running` but not `Ready` | Readiness probe failing | `describe pod`, probe port and path |
| `ContainerCreating` (stuck) | Volume mount or CNI failure | Events, CNI pods in `kube-system` |

### Node `NotReady`

```bash
kubectl describe node <node>          # Conditions, taints
ssh <node>
systemctl status kubelet              # stopped? → systemctl enable --now kubelet
journalctl -u kubelet --no-pager | tail -50
systemctl status containerd
crictl ps -a
df -h; free -m                        # disk or memory pressure
```

Common causes: kubelet stopped; wrong path in `/var/lib/kubelet/config.yaml` or
`/etc/kubernetes/kubelet.conf`; expired certificates; container runtime down; CNI not installed.

### Control plane down (`kubectl` refuses to connect)

```bash
crictl ps -a | grep -E 'apiserver|etcd|scheduler|controller'
crictl logs <container-id>
ls /etc/kubernetes/manifests/
journalctl -u kubelet | grep -i -E 'apiserver|manifest'
```

Look for YAML syntax errors, wrong certificate paths, wrong etcd endpoint, or a wrong `hostPath`
in the static pod manifest. After saving a fix, wait up to a minute for the kubelet to recreate the
pod.

### Service not reachable

1. `kubectl get endpointslices -l kubernetes.io/service-name=<svc>` — empty? Then the selector does
   not match pod labels, or pods are not Ready.
2. `targetPort` equals the container's listening port?
3. From a test pod: `curl <pod-ip>:<port>` works but `curl <svc>` does not → kube-proxy
   (`kubectl -n kube-system get pods -l k8s-app=kube-proxy`).
4. Name does not resolve → CoreDNS pods, `kube-dns` Service, Corefile ConfigMap.
5. Works by IP inside the namespace but not across → NetworkPolicy.

### PVC `Pending`

`kubectl describe pvc`: no matching PV (size, access mode, `storageClassName`), StorageClass does
not exist, or `WaitForFirstConsumer` with no pod using the claim yet.

### Certificates

```bash
kubeadm certs check-expiration
kubeadm certs renew all        # then restart the control plane static pods
openssl x509 -in /etc/kubernetes/pki/apiserver.crt -noout -dates -subject
```

## Eight-week plan

| Week | Focus |
|------|-------|
| 1 | Node preparation, kubeadm bootstrap, kubeconfig (Lab 1) |
| 2 | Upgrade, etcd backup/restore, RBAC, HA concepts (Labs 2–4) |
| 3 | Helm, Kustomize, CRDs; Deployments, ConfigMaps, Secrets |
| 4 | Scheduling, probes, autoscaling, quotas (Labs 5–6) |
| 5 | Storage; Service types and pod networking (Lab 7) |
| 6 | NetworkPolicy, Ingress, Gateway API, CoreDNS (Labs 8–9) |
| 7 | Troubleshooting nodes, control plane and pods (Lab 10) |
| 8 | Troubleshooting networking; two timed mock exams; review misses |

## Study resources

- Official curriculum: <https://github.com/cncf/curriculum>
- Exam page and candidate handbook: <https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/>
- Kubernetes docs — Tasks: <https://kubernetes.io/docs/tasks/>
- kubectl quick reference: <https://kubernetes.io/docs/reference/kubectl/quick-reference/>
- kubeadm upgrade guide: <https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-upgrade/>
- Gateway API: <https://gateway-api.sigs.k8s.io>
- [Hands-on mock exam](CKA_MOCK_EXAM.md) — 17 tasks, 120 minutes, with checks and solutions
- killer.sh simulator — two sessions are included with exam registration
- Killercoda CKA scenarios: <https://killercoda.com>
