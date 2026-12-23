# CKA Hands-on Mock Exam

Seventeen tasks, **120 minutes**, pass mark **66%** — the shape of the real exam. The tasks are
deliberately harder than the exam: most combine two or three faults or requirements, and several
have a trap that only verification catches. A score near the pass mark here is a good sign.

These tasks are written for this project. They are not real exam questions.

| Domain | Tasks | Weight |
|--------|-------|-------:|
| Cluster Architecture, Installation & Configuration | 1–4 | 25% |
| Workloads & Scheduling | 5–7 | 15% |
| Storage | 8–9 | 10% |
| Services & Networking | 10–13 | 20% |
| Troubleshooting | 14–17 | 30% |

## Before you start

**Use a disposable cluster.** The setup commands break the control plane and a kubelet on purpose.
Never run them on a cluster you care about.

You need:

- A **kubeadm** cluster with one control plane node (`cp1`) and at least one worker (`worker1`),
  on virtual machines you can `ssh` to. kind and minikube cannot run tasks 1, 2, 14 and 15.
- A CNI plugin that enforces NetworkPolicy (Calico or Cilium).
- [metrics-server](https://github.com/kubernetes-sigs/metrics-server) (on a practice cluster, with
  `--kubelet-insecure-tls`).
- [local-path-provisioner](https://github.com/rancher/local-path-provisioner) for task 8.
- A Gateway API implementation with a GatewayClass for task 11 (for example NGINX Gateway Fabric
  or Envoy Gateway). Note its GatewayClass name: `kubectl get gatewayclass`.
- `helm` on the node you work from, and Internet access for task 4.
- For task 2, a cluster that is one minor version behind the newest release.

No such cluster yet? [Build a throwaway cluster](#build-a-throwaway-cluster) below takes about
20 minutes.

Replace `cp1` and `worker1` with your node names. The setup blocks have not been run against every
Kubernetes version; if one fails, create the described state by hand.

## Build a throwaway cluster

Skip this section if you already have a disposable kubeadm cluster that meets the list above.
These steps build one from two virtual machines with [Multipass](https://multipass.run/install),
which works on Linux, macOS and Windows. Plan about 20 minutes, 8 GB of free memory and 40 GB of
disk. Any other way of getting two Ubuntu VMs works the same from step 2 on.

The cluster is installed **one minor version behind** the exam version, so that task 2 has
something to upgrade to. With the exam on v1.37, that is v1.36.

**1. Create the two VMs** (on your own machine)

```bash
multipass launch 24.04 --name cp1     --cpus 2 --memory 4G --disk 20G
multipass launch 24.04 --name worker1 --cpus 2 --memory 4G --disk 20G
multipass list                          # both Running, each with an IPv4 address
```

The VM names become the node names, so the tasks' `cp1` and `worker1` match without changes.
Where a task says "host `cp1`", open a shell with `multipass shell cp1`.

**2. Prepare both nodes**

Save this as `node-prep.sh` on your own machine. It is the same preparation the study guide
explains: kernel modules, sysctl settings, containerd with the systemd cgroup driver, and the
kubeadm packages.

```bash
#!/usr/bin/env bash
set -euo pipefail
K8S_MINOR=v1.36        # one minor behind the exam version

sudo swapoff -a
sudo sed -i '/\sswap\s/s/^/#/' /etc/fstab

printf 'overlay\nbr_netfilter\n' | sudo tee /etc/modules-load.d/k8s.conf
sudo modprobe overlay
sudo modprobe br_netfilter
printf 'net.ipv4.ip_forward = 1\nnet.bridge.bridge-nf-call-iptables = 1\nnet.bridge.bridge-nf-call-ip6tables = 1\n' \
  | sudo tee /etc/sysctl.d/99-kubernetes.conf
sudo sysctl --system

sudo apt-get update
sudo apt-get install -y containerd apt-transport-https ca-certificates curl gpg
sudo mkdir -p /etc/containerd
containerd config default | sudo tee /etc/containerd/config.toml >/dev/null
sudo sed -i 's/SystemdCgroup = false/SystemdCgroup = true/' /etc/containerd/config.toml
sudo systemctl restart containerd

sudo mkdir -p /etc/apt/keyrings
curl -fsSL https://pkgs.k8s.io/core:/stable:/$K8S_MINOR/deb/Release.key \
  | sudo gpg --dearmor -o /etc/apt/keyrings/kubernetes-apt-keyring.gpg
echo "deb [signed-by=/etc/apt/keyrings/kubernetes-apt-keyring.gpg] https://pkgs.k8s.io/core:/stable:/$K8S_MINOR/deb/ /" \
  | sudo tee /etc/apt/sources.list.d/kubernetes.list
sudo apt-get update
sudo apt-get install -y kubelet kubeadm kubectl
sudo apt-mark hold kubelet kubeadm kubectl
```

Run it on both VMs:

```bash
for n in cp1 worker1; do
  multipass transfer node-prep.sh $n:node-prep.sh
  multipass exec $n -- bash node-prep.sh
done
```

**3. Initialise the control plane** (`multipass shell cp1`)

```bash
sudo kubeadm init --pod-network-cidr=10.244.0.0/16
mkdir -p ~/.kube
sudo cp /etc/kubernetes/admin.conf ~/.kube/config
sudo chown "$(id -u):$(id -g)" ~/.kube/config

# CNI plugin that enforces NetworkPolicy; it reads the pod CIDR from kubeadm
kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.33.1/manifests/calico.yaml
```

**4. Join the worker** (on your own machine)

```bash
multipass exec worker1 -- sudo $(multipass exec cp1 -- sudo kubeadm token create --print-join-command)
multipass exec cp1 -- kubectl get nodes     # both Ready after a minute or two
```

**5. Install what the tasks expect** (`multipass shell cp1`)

```bash
# metrics-server (tasks with kubectl top and the HPA)
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl -n kube-system patch deployment metrics-server --type=json \
  -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'

# local-path-provisioner (task 8)
kubectl apply -f https://raw.githubusercontent.com/rancher/local-path-provisioner/v0.0.39/deploy/local-path-storage.yaml

# Helm (task 4, and the Gateway controller below)
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4 | bash

# Gateway API CRDs and NGINX Gateway Fabric (task 11); the GatewayClass is named "nginx"
kubectl kustomize "https://github.com/nginx/nginx-gateway-fabric/config/crd/gateway-api/standard?ref=v2.9.2" \
  | kubectl apply -f -
helm install ngf oci://ghcr.io/nginx/charts/nginx-gateway-fabric \
  --namespace nginx-gateway --create-namespace --set nginx.service.type=NodePort

# etcdctl and etcdutl on the host (task 1)
ETCD=v3.7.5; ARCH=$(dpkg --print-architecture)
curl -fsSL https://github.com/etcd-io/etcd/releases/download/$ETCD/etcd-$ETCD-linux-$ARCH.tar.gz | tar xz
sudo install etcd-$ETCD-linux-$ARCH/etcdctl etcd-$ETCD-linux-$ARCH/etcdutl /usr/local/bin/
```

**6. Confirm the cluster is ready**

```bash
kubectl get nodes                  # cp1 and worker1 Ready, both on v1.36.x
kubectl get pods -A                # everything Running
kubectl top nodes                  # numbers, not an error
kubectl get sc,gatewayclass        # local-path, and nginx with ACCEPTED True
etcdutl version
```

**Taking the exam again.** The setup and the tasks change the cluster for good (task 2 upgrades
it). To start clean a second time, snapshot the stopped VMs now and restore them later:

```bash
multipass stop cp1 worker1
multipass snapshot cp1 --name clean && multipass snapshot worker1 --name clean
multipass start cp1 worker1
# later:  multipass stop cp1 worker1
#         multipass restore cp1.clean && multipass restore worker1.clean
```

**Throwing it away**

```bash
multipass delete --purge cp1 worker1
```

The version numbers above (Calico, local-path-provisioner, NGINX Gateway Fabric, etcd) were the
newest releases in December 2026. Newer ones should work; change the number in the URL.

## Rules

1. Run **all setup blocks first**, then start a 120-minute timer.
2. Allowed documentation: kubernetes.io/docs, kubernetes.io/blog, helm.sh/docs,
   gateway-api.sigs.k8s.io. Nothing else — no notes, no search engine, no AI assistant.
3. Do the tasks in any order. Skip one that is stuck after six minutes and come back.
4. When the time is up, stop. Then run each **Check** and give yourself the task's points only if
   every line passes. Partial credit: half the points if more than half the checks pass.
5. Open the solutions only after scoring.

---

## Setup

Run on a machine with `kubectl` access unless a block says otherwise.

```bash
# Tasks 3, 5, 6, 7
kubectl create ns apps
kubectl create ns scale
kubectl -n scale create deployment api --image=nginx:1.27 --replicas=2
kubectl create priorityclass standard --value=100000 --global-default=false
kubectl create priorityclass low --value=1000
kubectl create ns batch
cat <<'EOF' | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata: {name: report, namespace: batch}
spec:
  replicas: 1
  selector: {matchLabels: {app: report}}
  template:
    metadata: {labels: {app: report}}
    spec:
      containers:
      - name: app
        image: busybox:1.36
        command: ['sh', '-c', 'mkdir -p /var/log/app; while true; do date >> /var/log/app/out.log; sleep 5; done']
---
apiVersion: apps/v1
kind: Deployment
metadata: {name: wp, namespace: batch}
spec:
  replicas: 3
  selector: {matchLabels: {app: wp}}
  template:
    metadata: {labels: {app: wp}}
    spec:
      nodeSelector: {kubernetes.io/hostname: worker1}
      initContainers:
      - name: init
        image: busybox:1.36
        command: ['sh', '-c', 'sleep 2']
        resources: {requests: {cpu: '4', memory: 4Gi}}
      containers:
      - name: wp
        image: nginx:1.27
        resources: {requests: {cpu: '4', memory: 4Gi}}
EOF
```

```bash
# Task 9 — a database volume whose claim was "deleted by mistake"
kubectl create ns db
cat <<'EOF' | kubectl apply -f -
apiVersion: v1
kind: PersistentVolume
metadata: {name: mariadb-pv}
spec:
  capacity: {storage: 250Mi}
  accessModes: [ReadWriteOnce]
  persistentVolumeReclaimPolicy: Retain
  storageClassName: manual
  hostPath: {path: /mnt/mariadb, type: DirectoryOrCreate}
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: mariadb, namespace: db}
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: manual
  resources: {requests: {storage: 250Mi}}
EOF
sudo mkdir -p /opt/mock
cat <<'EOF' | sudo tee /opt/mock/mariadb-deploy.yaml
apiVersion: apps/v1
kind: Deployment
metadata: {name: mariadb, namespace: db}
spec:
  replicas: 1
  selector: {matchLabels: {app: mariadb}}
  template:
    metadata: {labels: {app: mariadb}}
    spec:
      containers:
      - name: db
        image: busybox:1.36
        command: ['sh', '-c', 'date >> /var/lib/mysql/started.log; sleep 1d']
        volumeMounts:
        - {name: data, mountPath: /var/lib/mysql}
      volumes:
      - name: data
        persistentVolumeClaim: {claimName: ""}
EOF
kubectl -n db wait --for=jsonpath='{.status.phase}'=Bound pvc/mariadb --timeout=60s
kubectl -n db delete pvc mariadb
```

```bash
# Tasks 10, 11, 12
kubectl create ns frontend; kubectl create ns backend
kubectl -n backend create deployment api --image=nginx:1.27 --replicas=2
kubectl -n backend create deployment db --image=nginx:1.27
kubectl -n backend expose deployment api --port=80
kubectl -n backend expose deployment db --port=80
kubectl -n frontend create deployment web --image=busybox:1.36 -- sleep 1d
kubectl -n frontend create deployment other --image=busybox:1.36 -- sleep 1d

kubectl create ns shop
kubectl -n shop create deployment web --image=nginx:1.27 --replicas=2
kubectl -n shop expose deployment web --port=80
openssl req -x509 -nodes -newkey rsa:2048 -days 30 -subj '/CN=shop.example.com' \
  -keyout /tmp/shop.key -out /tmp/shop.crt
kubectl -n shop create secret tls shop-tls --cert=/tmp/shop.crt --key=/tmp/shop.key
kubectl -n shop create ingress shop --class=nginx \
  --rule='shop.example.com/*=web:80,tls=shop-tls'

kubectl create ns edge
kubectl -n edge create deployment portal --image=nginx:1.27 --replicas=2
```

```bash
# Task 16 — an application with three faults
kubectl create ns orders
cat <<'EOF' | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata: {name: api, namespace: orders}
spec:
  replicas: 2
  selector: {matchLabels: {app: api}}
  template:
    metadata: {labels: {app: api}}
    spec:
      containers:
      - name: api
        image: nginx:1.27
        readinessProbe:
          httpGet: {path: /, port: 8080}
          periodSeconds: 3
---
apiVersion: v1
kind: Service
metadata: {name: api, namespace: orders}
spec:
  selector: {app: api-server}
  ports:
  - {port: 8080, targetPort: 8080}
EOF
kubectl -n orders create deployment client --image=busybox:1.36 -- sleep 1d
```

```bash
# Task 17 — a budget that blocks a drain
kubectl create ns pay
kubectl -n pay create deployment web --image=nginx:1.27 --replicas=2
kubectl -n pay create pdb web-pdb --selector=app=web --min-available=2
```

```bash
# Task 14 — ON cp1, as the last control-plane step: break the control plane
sudo cp /etc/kubernetes/manifests/kube-apiserver.yaml /etc/kubernetes/manifests/kube-scheduler.yaml /root/
sudo sed -i 's#\(--etcd-servers=https://127.0.0.1:\)2379#\12380#' /etc/kubernetes/manifests/kube-apiserver.yaml
sudo sed -i '/kubeconfig=/s#/etc/kubernetes/scheduler.conf#/etc/kubernetes/scheduler.config#' /etc/kubernetes/manifests/kube-scheduler.yaml
```

```bash
# Task 15 — ON worker1: break the kubelet
sudo sed -i 's#/etc/kubernetes/pki/ca.crt#/etc/kubernetes/pki/CA.crt#' /var/lib/kubelet/config.yaml
sudo systemctl disable --now kubelet
```

After the last two blocks `kubectl` stops working. That is the starting state of the exam.

---

## Tasks

### Cluster Architecture, Installation & Configuration

**Task 1 (8%) — host `cp1`**

Save a snapshot of etcd to `/opt/mock/etcd-snapshot.db`. Then create namespace `after-backup`.
Restore the snapshot into `/var/lib/etcd-restore` and make the cluster run from the restored data.
Do this task after task 14, when the API server works again.

*Check:* `sudo etcdutl snapshot status /opt/mock/etcd-snapshot.db` prints a hash ·
`kubectl get ns after-backup` → `NotFound` · `kubectl get nodes` → all nodes listed ·
`sudo grep -A2 'hostPath' /etc/kubernetes/manifests/etcd.yaml` shows `/var/lib/etcd-restore`.

**Task 2 (7%) — host `cp1`**

Upgrade **only the control plane node** to the newest patch release of the next minor version.
The worker must keep running its workloads and must not be upgraded.

*Check:* `kubectl get nodes` → `cp1` shows the new version and `Ready` without
`SchedulingDisabled`; `worker1` shows the old version · `kubectl -n kube-system get pods` → all
control plane pods `Running` · `apt-mark showhold` lists kubeadm, kubelet and kubectl.

**Task 3 (4%)**

In namespace `apps`, create ServiceAccount `deployer`. It may create, update, patch, get and list
Deployments in `apps`, and may read (get, list, watch) pods in **every** namespace. It may do
nothing else. Use the built-in roles where one fits exactly; do not grant more than asked.

*Check:* with `--as=system:serviceaccount:apps:deployer`:
`kubectl auth can-i patch deployments -n apps` → `yes` ·
`kubectl auth can-i delete deployments -n apps` → `no` ·
`kubectl auth can-i list pods -n kube-system` → `yes` ·
`kubectl auth can-i get secrets -n apps` → `no` ·
`kubectl auth can-i create deployments -n default` → `no`.

**Task 4 (6%)**

1. Add the Helm repository `https://argoproj.github.io/argo-helm` as `argo`. Write the manifests
   that the chart `argo/argo-cd` would create as release `argocd` in namespace `argocd` to
   `/opt/mock/argocd.yaml`. Pin the newest chart version explicitly. The file must **not** contain
   CustomResourceDefinitions. Install nothing.
2. Install the chart `jetstack/cert-manager` (repository `https://charts.jetstack.io`) as release
   `cert-manager` in a new namespace `cert-manager`, **with** its CRDs.
3. Write the names of all cert-manager CRDs to `/opt/mock/crds.txt`, and the documentation of the
   field `spec.subject` of the kind `Certificate` to `/opt/mock/subject.txt`.

*Check:* `grep -c 'kind: CustomResourceDefinition' /opt/mock/argocd.yaml` → `0` ·
`helm list -A` shows `cert-manager` deployed and **no** `argocd` ·
`wc -l < /opt/mock/crds.txt` → 6 or more, every line containing `cert-manager.io` ·
`grep -i organizations /opt/mock/subject.txt` finds a line.

### Workloads & Scheduling

**Task 5 (5%)**

Create a HorizontalPodAutoscaler `api` for Deployment `api` in namespace `scale`: 2 to 8 replicas,
target 60% CPU utilisation. It may add at most 2 pods per 60 seconds and must wait 180 seconds
before scaling down. The HPA must show a real number, not `<unknown>`.

*Check:* `kubectl -n scale get hpa api` → TARGETS shows a percentage, not `<unknown>` ·
`kubectl -n scale get hpa api -o jsonpath='{.spec.behavior.scaleDown.stabilizationWindowSeconds}'`
→ `180` · `…{.spec.behavior.scaleUp.policies[0]}` → type `Pods`, value `2`, periodSeconds `60`.

**Task 6 (5%)**

In namespace `batch`:

1. Create PriorityClass `batch-high` with a value **one less than the highest user-defined
   PriorityClass**, and make Deployment `report` use it.
2. The container `app` of `report` writes `/var/log/app/out.log`. Add a container `shipper`
   (`busybox:1.36`) that runs `tail -F /var/log/app/out.log`. It must start before `app` and keep
   running. Do not change the `app` container's image or command.

*Check:* `kubectl get pc batch-high -o jsonpath='{.value}'` → `99999` ·
`kubectl -n batch get pods -l app=report` → `2/2 Running` ·
`kubectl -n batch logs deploy/report -c shipper --tail=2` prints dates ·
`kubectl -n batch get deploy report -o jsonpath='{.spec.template.spec.initContainers[0].restartPolicy}'`
→ `Always` · `…{.spec.template.spec.priorityClassName}` → `batch-high`.

**Task 7 (5%)**

Deployment `wp` in namespace `batch` has 3 replicas that are all `Pending`. They must all run on
`worker1`. Change **only resource requests**: give every container of the pod the same CPU and
memory request, sized so that the three pods share what is free on `worker1` evenly and about 10%
of the free capacity stays unused. Do not change replicas, limits or the node selector.

*Check:* `kubectl -n batch get pods -l app=wp -o wide` → 3 pods `Running` on `worker1` ·
the init container and the app container have identical requests ·
`kubectl describe node worker1` → Allocated CPU and memory requests below 100%.

### Storage

**Task 8 (5%)**

Create StorageClass `fast` with the provisioner `rancher.io/local-path`, volume binding mode
`WaitForFirstConsumer` and reclaim policy `Retain`. Make it the **only** default class. In
namespace `default`, create PVC `fast-claim` (500Mi, `ReadWriteOnce`) **without naming a class**,
and a pod `fast-pod` (`nginx:1.27`) that mounts it at `/data`. The claim must end up `Bound`.

*Check:* `kubectl get sc` → exactly one line marked `(default)`, and it is `fast` ·
`kubectl get pvc fast-claim` → `Bound`, STORAGECLASS `fast` ·
`kubectl exec fast-pod -- df /data` works ·
`kubectl get pv -o jsonpath='{.items[?(@.spec.claimRef.name=="fast-claim")].spec.persistentVolumeReclaimPolicy}'` → `Retain`.

**Task 9 (5%)**

The PVC of the MariaDB Deployment in namespace `db` was deleted. PersistentVolume `mariadb-pv`
still holds the data. Create PVC `mariadb` in `db` that binds to **that volume**, then deploy
`/opt/mock/mariadb-deploy.yaml` after completing its claim reference. The existing data must be
kept: do not delete or recreate the PV.

*Check:* `kubectl get pv mariadb-pv` → `Bound` to `db/mariadb`, age unchanged ·
`kubectl -n db get pods` → `1/1 Running` ·
`kubectl -n db exec deploy/mariadb -- wc -l /var/lib/mysql/started.log` → 1 or more.

### Services & Networking

**Task 10 (6%)**

In namespace `backend`:

1. Pods `app=api` accept traffic on TCP 80 **only** from pods `app=web` in namespace `frontend`.
2. Pods `app=db` accept traffic on TCP 80 **only** from pods `app=api` in `backend`.
3. Pods `app=api` may send traffic **only** to `app=db` on TCP 80 and to cluster DNS.

Do not create a policy that affects namespace `frontend`.

*Check (each with `wget -qO- -T 2`):*
`kubectl -n frontend exec deploy/web -- wget -qO- -T 2 http://api.backend` → HTML ·
`kubectl -n frontend exec deploy/other -- wget -qO- -T 2 http://api.backend` → timeout ·
`kubectl -n frontend exec deploy/web -- wget -qO- -T 2 http://db.backend` → timeout ·
from a pod of `api` (use `kubectl -n backend debug -it <api pod> --image=busybox:1.36 -- sh`):
`wget -qO- -T 2 http://db` → HTML, `wget -qO- -T 2 http://kubernetes.default.svc:443` → timeout,
`nslookup db` → resolves.

**Task 11 (7%)**

Replace Ingress `shop` in namespace `shop` with Gateway API resources: a Gateway `shop-gw` using
the cluster's existing GatewayClass and an HTTPRoute `shop`. Keep the host name, the path rule,
the backend and HTTPS with the existing certificate. When the route works, delete the Ingress.

*Check:* `kubectl -n shop get gateway shop-gw` → `PROGRAMMED True` ·
`kubectl -n shop get httproute shop -o jsonpath='{.status.parents[0].conditions[*].status}'` →
`True True` · `kubectl -n shop get ingress` → none ·
`curl -k --resolve shop.example.com:443:<gateway address> https://shop.example.com/` → the nginx
welcome page (use the Gateway Service's NodePort if it has no address).

**Task 12 (3%)**

Deployment `portal` in namespace `edge` runs nginx on port 80 but declares no container port.
Declare it with the name `http`, then expose the Deployment with a Service `portal` of type
NodePort on node port `30080` that refers to the port **by name**.

*Check:* `curl -s <node IP>:30080` → nginx welcome page ·
`kubectl -n edge get svc portal -o jsonpath='{.spec.ports[0].targetPort}'` → `http`.

**Task 13 (4%)**

Save the current CoreDNS configuration to `/opt/mock/coredns-backup.yaml`. Then make cluster DNS
forward every name under `corp.example.com` to the DNS server `10.150.0.1`, and make CoreDNS log
every query. Names in `cluster.local` must keep resolving.

*Check:* `kubectl -n kube-system get pods -l k8s-app=kube-dns` → all `Running`, no restarts ·
`kubectl run t --rm -it --image=busybox:1.36 --restart=Never -- nslookup kubernetes.default` →
resolves · `kubectl -n kube-system logs -l k8s-app=kube-dns --tail=5` shows query lines ·
the ConfigMap has a `corp.example.com:53` block (or a forward for that zone) pointing at
`10.150.0.1`.

### Troubleshooting

**Task 14 (9%) — host `cp1`**

`kubectl` cannot reach the cluster. Repair the control plane. Afterwards, new pods must also be
scheduled: `kubectl run probe --image=nginx:1.27` has to reach `Running`.

*Check:* `kubectl get nodes` answers · `kubectl get pod probe` → `Running` ·
`kubectl -n kube-system get pods` → kube-apiserver and kube-scheduler `Running` with a stable
restart count.

**Task 15 (8%) — host `worker1`**

`worker1` is `NotReady`. Repair it so that it is `Ready` and **stays healthy after a reboot**.

*Check:* `kubectl get node worker1` → `Ready` · on the node: `systemctl is-enabled kubelet` →
`enabled`, `systemctl is-active kubelet` → `active` ·
`sudo grep clientCAFile /var/lib/kubelet/config.yaml` → `/etc/kubernetes/pki/ca.crt`.

**Task 16 (7%)**

In namespace `orders`, the `client` pod cannot reach `http://api:8080`. Make it work without
changing the port the client uses, the image, or the number of replicas.

*Check:* `kubectl -n orders exec deploy/client -- wget -qO- -T 2 http://api:8080` → HTML ·
`kubectl -n orders get pods -l app=api` → `1/1` for both ·
`kubectl -n orders get endpointslices -l kubernetes.io/service-name=api` → two addresses.

**Task 17 (6%)**

1. Drain `worker1` for maintenance. Application `web` in namespace `pay` must never have fewer
   than 2 ready pods, and its PodDisruptionBudget must not be deleted or changed. (With a single
   worker, first remove the control plane taint so that pods have somewhere to go.) When the node
   is empty, make it schedulable again and return `web` to 2 replicas.
2. Write the name of the pod that uses the most memory across all namespaces to
   `/opt/mock/top-pod.txt` — the name only.

*Check:* `kubectl get node worker1` → `Ready`, not `SchedulingDisabled` ·
`kubectl -n pay get deploy web` → `2/2` · `kubectl -n pay get pdb web-pdb` → MIN AVAILABLE `2` ·
`cat /opt/mock/top-pod.txt` → one pod name, no header, no namespace.

---

## Scoring

Add the points of the tasks whose checks pass.

| Score | Reading |
|------:|---------|
| 80% or more | Ready. Book the exam. |
| 66–79% | At the pass mark on harder material. Redo the missed tasks, then take a killer.sh session. |
| 50–65% | The knowledge is there but the speed is not. Repeat the labs in the [study guide](CKA_STUDY_GUIDE.md) against the clock. |
| Below 50% | Go back to the study guide for the domains you lost. |

Then redo every task you missed until you can solve it without the documentation.

---

## Solutions

<details>
<summary>Task 1 — etcd backup and restore</summary>

```bash
sudo grep -E 'listen-client-urls|cert-file|key-file|trusted-ca-file' /etc/kubernetes/manifests/etcd.yaml
sudo etcdctl snapshot save /opt/mock/etcd-snapshot.db \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key
sudo etcdutl snapshot status /opt/mock/etcd-snapshot.db -w table
kubectl create ns after-backup

sudo etcdutl snapshot restore /opt/mock/etcd-snapshot.db --data-dir /var/lib/etcd-restore
sudo vi /etc/kubernetes/manifests/etcd.yaml   # volumes: etcd-data hostPath.path: /var/lib/etcd-restore
watch sudo crictl ps                          # etcd and kube-apiserver come back
kubectl get ns after-backup                   # NotFound
```

Traps: using the cluster CA instead of the etcd CA; changing `--data-dir` instead of the
`hostPath`; using `etcdctl snapshot restore`, which no longer exists in etcd 3.6 and later. If
`etcdctl` is not on the host, run it in the etcd pod and save to a host-mounted path, or copy the
binaries out of the container.
</details>

<details>
<summary>Task 2 — upgrade the control plane node only</summary>

```bash
# on cp1; NEW is the next minor version, for example 1.37
sudo sed -i 's/v1\.36/v1.37/' /etc/apt/sources.list.d/kubernetes.list
sudo apt-get update && apt-cache madison kubeadm | head -3

sudo apt-mark unhold kubeadm && sudo apt-get install -y kubeadm=1.37.1-1.1 && sudo apt-mark hold kubeadm
sudo kubeadm upgrade plan
sudo kubeadm upgrade apply v1.37.1

kubectl drain cp1 --ignore-daemonsets
sudo apt-mark unhold kubelet kubectl
sudo apt-get install -y kubelet=1.37.1-1.1 kubectl=1.37.1-1.1
sudo apt-mark hold kubelet kubectl
sudo systemctl daemon-reload && sudo systemctl restart kubelet
kubectl uncordon cp1
kubectl get nodes
```

Traps: forgetting the repository change (apt cannot see the new version); forgetting
`daemon-reload` and the kubelet restart (the node keeps reporting the old version); forgetting
`uncordon`; upgrading the worker although the task said not to.
</details>

<details>
<summary>Task 3 — RBAC</summary>

```bash
kubectl -n apps create serviceaccount deployer
kubectl -n apps create role deploy-manager --verb=create,update,patch,get,list --resource=deployments
kubectl -n apps create rolebinding deployer-deploy --role=deploy-manager --serviceaccount=apps:deployer
kubectl create clusterrole pod-reader --verb=get,list,watch --resource=pods
kubectl create clusterrolebinding deployer-pods --clusterrole=pod-reader --serviceaccount=apps:deployer
```

No built-in role fits exactly: `view` also reads Services, ConfigMaps and more, and `edit` grants
far more than Deployments. Binding either one fails "nothing else". Pods in every namespace need a
ClusterRoleBinding; a RoleBinding would cover `apps` only.
</details>

<details>
<summary>Task 4 — Helm, CRDs and kubectl explain</summary>

```bash
helm repo add argo https://argoproj.github.io/argo-helm
helm repo add jetstack https://charts.jetstack.io
helm repo update
helm search repo argo/argo-cd                      # note the chart version
helm show values argo/argo-cd | grep -i -B2 -A5 '^crds'
helm template argocd argo/argo-cd --version <chart version> -n argocd \
  --set crds.install=false > /opt/mock/argocd.yaml
grep -c 'kind: CustomResourceDefinition' /opt/mock/argocd.yaml   # 0

helm show values jetstack/cert-manager | grep -i -A3 '^crds'
helm install cert-manager jetstack/cert-manager -n cert-manager --create-namespace --set crds.enabled=true
kubectl get crd -o name | grep cert-manager > /opt/mock/crds.txt
kubectl explain certificate.spec.subject > /opt/mock/subject.txt
```

Traps: `helm install --dry-run` instead of `helm template`; guessing the CRD value instead of
reading `helm show values` (the two charts name it differently); writing the files before the
CRDs exist.
</details>

<details>
<summary>Task 5 — HPA with behavior</summary>

```bash
kubectl -n scale set resources deployment api --requests=cpu=100m     # without this: <unknown>
kubectl -n scale autoscale deployment api --min=2 --max=8 --cpu=60% --dry-run=client -o yaml > hpa.yaml
```

Add to `spec` in `hpa.yaml`, then `kubectl apply -f hpa.yaml`:

```yaml
  behavior:
    scaleUp:
      policies:
      - type: Pods
        value: 2
        periodSeconds: 60
    scaleDown:
      stabilizationWindowSeconds: 180
```

The setup Deployment has no CPU request, so the HPA cannot calculate utilisation until you add one.
That is the trap: the HPA applies cleanly either way.
</details>

<details>
<summary>Task 6 — PriorityClass and sidecar</summary>

```bash
kubectl get pc                       # highest user-defined: standard = 100000 (ignore system-*)
kubectl create priorityclass batch-high --value=99999
kubectl -n batch edit deploy report
```

```yaml
    spec:
      priorityClassName: batch-high
      initContainers:
      - name: shipper
        image: busybox:1.36
        restartPolicy: Always
        command: ['sh', '-c', 'tail -F /var/log/app/out.log']
        volumeMounts:
        - {name: logs, mountPath: /var/log/app}
      containers:
      - name: app
        # image and command unchanged
        volumeMounts:
        - {name: logs, mountPath: /var/log/app}
      volumes:
      - name: logs
        emptyDir: {}
```

"Start before `app` and keep running" is a sidecar: an init container with
`restartPolicy: Always`. A second entry under `containers` has no start order, and an ordinary
init container running `tail -F` would block `app` for ever. Both containers need the shared
volume; adding a mount to `app` does not change its image or command.
</details>

<details>
<summary>Task 7 — fit three pods onto a node</summary>

```bash
kubectl describe node worker1 | grep -A6 Allocatable
kubectl describe node worker1 | grep -A8 'Allocated resources'
```

Free = Allocatable − already requested. Keep 10% of that, divide the rest by 3. Example: 1900m
allocatable, 400m requested → 1500m free → 1350m usable → 450m per pod. Do the same for memory.

```bash
kubectl -n batch set resources deploy wp -c wp   --requests=cpu=450m,memory=<value>
kubectl -n batch set resources deploy wp -c init --requests=cpu=450m,memory=<value>
kubectl -n batch rollout status deploy wp
```

A pod's effective request is the larger of the sum of its app containers and its largest init
container, so the init container with the same request costs nothing extra — but leaving it at
4 CPUs keeps the pods `Pending`. Use the numbers from `describe node`, not `kubectl top`.
</details>

<details>
<summary>Task 8 — default StorageClass and WaitForFirstConsumer</summary>

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: fast
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
provisioner: rancher.io/local-path
volumeBindingMode: WaitForFirstConsumer
reclaimPolicy: Retain
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: fast-claim}
spec:
  accessModes: [ReadWriteOnce]
  resources: {requests: {storage: 500Mi}}
---
apiVersion: v1
kind: Pod
metadata: {name: fast-pod}
spec:
  containers:
  - name: nginx
    image: nginx:1.27
    volumeMounts:
    - {name: data, mountPath: /data}
  volumes:
  - name: data
    persistentVolumeClaim: {claimName: fast-claim}
```

```bash
kubectl get sc      # is another class marked (default)?
kubectl patch sc <old default> -p '{"metadata":{"annotations":{"storageclass.kubernetes.io/is-default-class":"false"}}}'
```

Order matters: remove the old default **before** creating the claim, or the claim may get the
other class, and its class cannot be changed afterwards. The claim stays `Pending` until the pod
exists; that is `WaitForFirstConsumer`, not a fault.
</details>

<details>
<summary>Task 9 — rebind a Released volume</summary>

```bash
kubectl get pv mariadb-pv            # Released, class manual, 250Mi, RWO
kubectl patch pv mariadb-pv --type=json -p '[{"op":"remove","path":"/spec/claimRef"}]'
```

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata: {name: mariadb, namespace: db}
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: manual
  volumeName: mariadb-pv
  resources: {requests: {storage: 250Mi}}
```

```bash
sudo sed -i 's/claimName: ""/claimName: mariadb/' /opt/mock/mariadb-deploy.yaml
kubectl apply -f /opt/mock/mariadb-deploy.yaml
```

A `Released` volume still points at the deleted claim's UID, so even a claim with the same name
does not bind until `claimRef` is removed. `volumeName` makes sure the claim takes this volume and
not a dynamically provisioned one.
</details>

<details>
<summary>Task 10 — NetworkPolicies</summary>

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: api, namespace: backend}
spec:
  podSelector: {matchLabels: {app: api}}
  policyTypes: [Ingress, Egress]
  ingress:
  - from:
    - namespaceSelector: {matchLabels: {kubernetes.io/metadata.name: frontend}}
      podSelector: {matchLabels: {app: web}}
    ports:
    - {protocol: TCP, port: 80}
  egress:
  - to:
    - podSelector: {matchLabels: {app: db}}
    ports:
    - {protocol: TCP, port: 80}
  - to:
    - namespaceSelector: {matchLabels: {kubernetes.io/metadata.name: kube-system}}
      podSelector: {matchLabels: {k8s-app: kube-dns}}
    ports:
    - {protocol: UDP, port: 53}
    - {protocol: TCP, port: 53}
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: db, namespace: backend}
spec:
  podSelector: {matchLabels: {app: db}}
  policyTypes: [Ingress]
  ingress:
  - from:
    - podSelector: {matchLabels: {app: api}}
    ports:
    - {protocol: TCP, port: 80}
```

Traps: a dash before `podSelector` in the first rule (that admits all of `frontend`); forgetting
DNS in the egress rules, which makes `wget http://db` fail with `bad address`; a default-deny
policy with `podSelector: {}` is not asked for and is not needed. Confirm with
`kubectl -n backend describe netpol`.
</details>

<details>
<summary>Task 11 — Ingress to Gateway API</summary>

```bash
kubectl -n shop get ingress shop -o yaml
kubectl get gatewayclass                    # use this name below
```

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata: {name: shop-gw, namespace: shop}
spec:
  gatewayClassName: <class>
  listeners:
  - name: https
    protocol: HTTPS
    port: 443
    hostname: shop.example.com
    tls:
      mode: Terminate
      certificateRefs:
      - {kind: Secret, name: shop-tls}
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: {name: shop, namespace: shop}
spec:
  parentRefs:
  - {name: shop-gw, sectionName: https}
  hostnames: [shop.example.com]
  rules:
  - matches:
    - path: {type: PathPrefix, value: /}
    backendRefs:
    - {name: web, port: 80}
```

```bash
kubectl -n shop describe gateway shop-gw     # Programmed True
kubectl -n shop describe httproute shop      # Accepted True, ResolvedRefs True
curl -k --resolve shop.example.com:443:<address> https://shop.example.com/
kubectl -n shop delete ingress shop          # only after the test
```

Traps: reusing the Ingress's class name `nginx` instead of reading the GatewayClass; putting TLS
on the route; deleting the Ingress before the route is accepted.
</details>

<details>
<summary>Task 12 — named port and NodePort</summary>

```bash
kubectl -n edge edit deploy portal
#   containers[0]:  ports: [{name: http, containerPort: 80, protocol: TCP}]
kubectl -n edge expose deploy portal --type=NodePort --port=80 --target-port=http --dry-run=client -o yaml > svc.yaml
#   add under ports[0]:  nodePort: 30080
kubectl apply -f svc.yaml
```

`kubectl expose` has no flag for the node port, so generate and edit.
</details>

<details>
<summary>Task 13 — CoreDNS</summary>

```bash
kubectl -n kube-system get cm coredns -o yaml > /opt/mock/coredns-backup.yaml
kubectl -n kube-system edit cm coredns
```

Add `log` inside the existing `.:53 { … }` block, and a second block after it:

```
    corp.example.com:53 {
        errors
        cache 30
        forward . 10.150.0.1
    }
```

```bash
kubectl -n kube-system rollout restart deploy coredns
kubectl -n kube-system get pods -l k8s-app=kube-dns
kubectl -n kube-system logs -l k8s-app=kube-dns --tail=5
```

A typo here crash-loops CoreDNS for the whole cluster; that is what the backup is for. Replacing
the upstream in the main `forward . /etc/resolv.conf` line would send **every** external name to
the corporate server, which is not what was asked.
</details>

<details>
<summary>Task 14 — control plane</summary>

```bash
sudo crictl ps -a | grep -E 'apiserver|etcd|scheduler'
sudo crictl logs <kube-apiserver id> 2>&1 | tail      # dial tcp 127.0.0.1:2380: connection refused
sudo vi /etc/kubernetes/manifests/kube-apiserver.yaml  # --etcd-servers=https://127.0.0.1:2379
watch sudo crictl ps                                   # wait for kube-apiserver

kubectl run probe --image=nginx:1.27
kubectl get pod probe                                  # Pending, no events
kubectl -n kube-system get pods | grep scheduler       # CrashLoopBackOff
kubectl -n kube-system logs kube-scheduler-cp1         # scheduler.config: no such file
sudo vi /etc/kubernetes/manifests/kube-scheduler.yaml  # scheduler.conf, in all three kubeconfig flags
kubectl get pod probe                                  # Running
```

There are two faults, and the second is invisible until you test scheduling. In the scheduler
manifest the wrong path is in three flags (`--kubeconfig`, `--authentication-kubeconfig`,
`--authorization-kubeconfig`); correcting only the first leaves it crash-looping.
</details>

<details>
<summary>Task 15 — kubelet on the worker</summary>

```bash
ssh worker1
systemctl status kubelet                          # inactive (dead), disabled
sudo systemctl enable --now kubelet
sudo journalctl -u kubelet --no-pager | tail -20  # unable to load client CA file …/CA.crt
sudo vi /var/lib/kubelet/config.yaml              # clientCAFile: /etc/kubernetes/pki/ca.crt
sudo systemctl restart kubelet
systemctl is-enabled kubelet; systemctl is-active kubelet
exit
kubectl get nodes
```

Two faults again. Starting the kubelet reveals the second one in the journal. `start` without
`enable` passes the first check and fails the reboot requirement.
</details>

<details>
<summary>Task 16 — application reachability</summary>

```bash
kubectl -n orders describe svc api            # Selector app=api-server, Endpoints <none>
kubectl -n orders get pods --show-labels      # app=api, 0/1 ready
kubectl -n orders describe pod -l app=api     # Readiness probe failed: … 8080 connection refused
```

1. Readiness probe: port `8080` → `80` (`kubectl -n orders edit deploy api`).
2. Service selector: `app: api-server` → `app: api`.
3. Service `targetPort`: `8080` → `80`. Keep `port: 8080`, because the client uses it.

```bash
kubectl -n orders exec deploy/client -- wget -qO- -T 2 http://api:8080
```

Fixing only the selector still leaves empty endpoints, because the pods are not ready; fixing the
probe and the selector gives endpoints that refuse connections. Verify with the real request.
</details>

<details>
<summary>Task 17 — drain with a budget, and kubectl top</summary>

```bash
kubectl -n pay get pdb                         # ALLOWED DISRUPTIONS 0
kubectl -n pay scale deploy web --replicas=3   # budget now allows one eviction
kubectl -n pay rollout status deploy web
kubectl drain worker1 --ignore-daemonsets --delete-emptydir-data
kubectl uncordon worker1
kubectl -n pay scale deploy web --replicas=2

kubectl top pods -A --sort-by=memory --no-headers | head -1 | awk '{print $2}' > /opt/mock/top-pod.txt
cat /opt/mock/top-pod.txt
```

Traps: `--disable-eviction` or deleting the pods breaks the "never fewer than 2" requirement; with
`-A` the pod name is the **second** column; without `--no-headers` the file contains `NAME`.
</details>
