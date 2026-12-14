# KCSA Two-Hour Revision

A single read-through of everything the KCSA exam covers, sized for about two hours. It sits between the short [study guide](KCSA_STUDY_GUIDE.md) (a ten-minute overview) and the full guide in the dashboard (several hours).

It is for revising what you have already studied. It names things quickly and does not always explain them first, so it is not a good first read.

**The exam:** 60 multiple-choice questions, 90 minutes, pass mark 75% (45 correct). No terminal, but you must recognise flags, fields, labels and file paths, and read short YAML manifests.

**How hard:** this page is written above the level of the easy practice questions you find online. The real exam asks for the best of several reasonable answers and for exact details, so the tables here name exact flags, fields and defaults.

**How to use this page**

| Part | Domain | Exam weight | Time |
|------|--------|------------:|-----:|
| 1 | Overview of Cloud Native Security | 14% | 15 min |
| 2 | Kubernetes Cluster Component Security | 22% | 25 min |
| 3 | Kubernetes Security Fundamentals | 22% | 25 min |
| 4 | Kubernetes Threat Model | 16% | 18 min |
| 5 | Platform Security | 16% | 18 min |
| 6 | Compliance and Security Frameworks | 10% | 12 min |
| 7 | Last-minute sheet | — | 7 min |

Lines marked **Trap** are the points that wrong answer options are usually built from. If you are short on time, read the tables and the traps. Each part ends with **Check yourself** questions: answer them before you read the answer.

> Kubernetes version details, project maturity levels and the exam outline change. Check <https://github.com/cncf/curriculum> and <https://kubernetes.io/docs/concepts/security/> before the exam.

---

## Part 1 — Overview of Cloud Native Security (14%, 15 min)

Official topics: the 4Cs, cloud provider and infrastructure security, controls and frameworks, isolation techniques, artifact repository and image security, workload and application code security.

### 1.1 The 4Cs

Four nested layers, from the outside in: **Cloud → Cluster → Container → Code**. Each layer is protected by the layers around it, and a weak outer layer cannot be repaired from inside.

| Layer | What it covers | Typical controls |
|-------|----------------|------------------|
| Cloud (or data centre) | Accounts, IAM, network, the machines, the provider's API | Least-privilege IAM, private subnets, firewall rules, disk encryption, cloud audit logs |
| Cluster | Control plane components and what runs in the cluster | TLS everywhere, RBAC, admission control, NetworkPolicy, encryption at rest, audit logging |
| Container | Image and runtime | Minimal signed images, scanning, non-root user, seccomp, dropped capabilities, sandboxed runtime |
| Code | The application and its dependencies | Input validation, TLS in the application, dependency scanning, SAST and DAST, no secrets in code |

The CNCF security whitepaper uses a second model, the **lifecycle phases**: Develop → Distribute → Deploy → Runtime. The 4Cs say *where* a control sits; the lifecycle says *when* it is applied.

**Trap:** the order is outside-in and "Code" is the innermost layer. A question that describes an attacker with cloud IAM access is a Cloud-layer problem, even if the damage is to pods.

**Trap:** an encrypted Secret, a strict NetworkPolicy and a signed image do not help when the attacker owns the node or the cloud account. Inner layers assume the outer ones hold.

### 1.2 Cloud provider and infrastructure security

**Shared responsibility:** the provider secures the cloud itself (buildings, hardware, hypervisor, the managed service). You secure what you put in it (identities, configuration, data, workloads).

| Model | Provider is responsible for | You are responsible for |
|-------|-----------------------------|-------------------------|
| Self-managed on VMs | Physical infrastructure, hypervisor | Everything from the OS up: control plane, etcd, nodes, upgrades, workloads |
| Managed Kubernetes (EKS, GKE, AKS) | Control plane, etcd, their availability and patching | Worker nodes (unless a serverless or autopilot mode), RBAC, network policies, pod security, workloads, data, IAM |
| Serverless containers | Nodes as well | Images, workload configuration, identities, data |

**Infrastructure controls to know**

- Keep the API server off the public internet: private endpoint or an allow-list of source addresses.
- Put nodes in private subnets, with no public IPs and no direct SSH. Use a bastion or a session service.
- Use an immutable, minimal node OS and replace nodes to patch them.
- Only the API server may reach etcd (ports 2379 and 2380 firewalled).
- Encrypt disks and backups with keys in a KMS.
- Turn on the cloud provider's own audit trail; Kubernetes audit logs do not show cloud API calls.
- Give pods cloud access through **workload identity** (a ServiceAccount is mapped to a cloud role and gets short-lived credentials), not through the node's role or static keys in a Secret.

**The instance metadata API** (`169.254.169.254`) hands out the node's cloud credentials to anything that can reach it. Any pod can, unless you block it. Defences: an egress NetworkPolicy that excludes that address, a metadata service that requires a session token and a low hop limit (AWS IMDSv2), and workload identity so the node role holds almost nothing.

**Trap:** in a managed cluster the provider does not secure your RBAC, your pods or your network policies. "It is a managed service" is never the answer to a workload question.

**Trap:** a pod with `hostNetwork: true` uses the node's network, so NetworkPolicy usually does not stop it from reaching the metadata API.

### 1.3 Security principles and controls

| Principle | Meaning | Kubernetes example |
|-----------|---------|--------------------|
| CIA triad | Confidentiality, integrity, availability | Encrypted Secrets, signed images, resource limits |
| Defence in depth | Several independent layers, so one failure is not a breach | RBAC and admission policy and NetworkPolicy and runtime detection |
| Least privilege | Only the rights the task needs | A Role with named verbs and resources, a dedicated ServiceAccount, dropped capabilities |
| Zero trust | No trust from network position; verify every request | mTLS between workloads, authorization on every call, short-lived credentials |
| Separation of duties | No single person or identity can complete a sensitive action alone | Different people write and approve a change; the CI system cannot approve its own deployment |
| Secure by default, fail closed | The safe state needs no action, and an error denies | Default-deny NetworkPolicy, webhook `failurePolicy: Fail` |
| Attack surface reduction | Remove what is not needed | Distroless images, disabled unused APIs and ports |
| Shift left | Find problems early in the lifecycle | Scan manifests and images in CI, before admission |

| Control type | Purpose | Example |
|--------------|---------|---------|
| Preventive | Stops the event | RBAC, admission policies, NetworkPolicy, Pod Security Admission |
| Detective | Notices the event | Audit logs, Falco, vulnerability scan reports |
| Corrective | Repairs after the event | Restore an etcd backup, rotate credentials, redeploy from a clean image |
| Deterrent or compensating | Discourages, or stands in for a control you cannot apply | Warning banners; extra monitoring for a workload that must run privileged |

Controls are also grouped as **technical** (RBAC), **administrative** (policies, training, reviews) and **physical** (data centre access).

**Trap:** zero trust is not "no trust in users". It removes *implicit* trust: a request from inside the cluster network is verified like one from outside.

**Trap:** defence in depth is about layers of different kinds. Two firewalls of the same type in a row is redundancy, not depth.

### 1.4 Isolation techniques

| Level | Mechanism | Strength |
|-------|-----------|----------|
| API | Namespaces with RBAC, ResourceQuota, LimitRange, Pod Security Admission | Logical only. A namespace alone isolates names, not network or kernel |
| Network | NetworkPolicy, service mesh authorization | Good, if the CNI plugin enforces it |
| Node | Taints and tolerations, node affinity, dedicated node pools | Separates tenants at the kernel level per node |
| Kernel features | Linux namespaces (what a process sees), cgroups (what it uses), capabilities, seccomp, AppArmor or SELinux | The normal container boundary: one shared kernel |
| Sandboxed runtime | gVisor (user-space kernel, `runsc`), Kata Containers (a lightweight VM per pod) | Strong: a kernel bug no longer gives the host |
| Cluster | A cluster per tenant | Strongest and most expensive |

- A sandboxed runtime is chosen per pod with `runtimeClassName`, which names a `RuntimeClass` object whose `handler` is configured in the container runtime.
- **User namespaces** (`hostUsers: false` in the pod spec) map root in the container to an unprivileged user on the node, so an escape lands without root.
- **Soft multi-tenancy:** tenants trust each other somewhat (teams of one company); namespaces plus policies are enough. **Hard multi-tenancy:** tenants are hostile (customers); needs sandboxing, dedicated nodes, virtual control planes or separate clusters.

**Trap:** gVisor intercepts system calls in user space; Kata runs a real guest kernel in a VM. Both reduce exposure of the *host kernel*. Neither is selected with `securityContext`.

**Trap:** all namespaces share cluster-scoped objects (nodes, PersistentVolumes, CRDs, ClusterRoles, admission webhooks) and, on one node, the kernel.

### 1.5 Artifact repository and image security

- **Build small:** minimal or distroless base, multi-stage builds, no package manager or shell if you can avoid them.
- **Build clean:** no secrets in any layer. A file deleted in a later layer is still in the earlier one. Use build-time secret mounts.
- **Run as non-root:** set a numeric `USER` in the image.
- **Identify exactly:** a tag is a movable pointer; a digest (`image@sha256:…`) names content.
- **Scan** for known vulnerabilities (Trivy, Grype, Clair) at build, in the registry and again later, because new CVEs appear for old images.
- **Sign** (Cosign, Notation) and verify the signature at admission.
- **Describe:** produce an SBOM (SPDX or CycloneDX).
- **Store** in a private registry with authentication, per-project permissions, immutable tags and TLS. Harbor is the CNCF registry that adds scanning, signing and replication.
- **Restrict at admission:** allow only your registries, and only signed images.

**Trap:** scanning finds *known* CVEs in packages the scanner recognises. It does not find zero-days or malicious logic, and a clean scan today says nothing about next month.

**Trap:** a signature proves who published the image and that it was not changed. It does not prove the image is free of vulnerabilities.

### 1.6 Workload and application code security

| Technique | What it examines | When |
|-----------|------------------|------|
| SAST | Source code, without running it | Commit, CI |
| SCA (dependency scanning) | Third-party libraries against CVE databases | CI, and continuously |
| Secret scanning | Credentials committed to the repository | Pre-commit, CI |
| IaC and manifest scanning | Dockerfiles, YAML, Helm charts, Terraform (Trivy config, Checkov, KubeLinter, kubesec) | CI |
| DAST | The running application from outside | Test environment |
| Fuzzing | Behaviour on malformed input | CI, dedicated runs |

**The workload itself:** its own ServiceAccount with no token mounted unless the API is needed, a restrictive `securityContext`, resource requests and limits, probes, a read-only root filesystem, Secrets mounted as files and not baked into images or ConfigMaps, and TLS for its connections.

**Trap:** SAST reads code and misses configuration and runtime problems; DAST finds what is reachable in a running system and cannot point to the line of code. They are complements.

### Check yourself

- An attacker steals a cloud access key from a developer laptop and deletes the node group. Which of the 4Cs failed, and would Pod Security Admission have helped? — **Answer:** The Cloud layer. No: controls in the Cluster layer cannot protect against someone who controls the layer outside it.
- Your company runs GKE. A pod with a privileged container is used to take over a node. Whose responsibility was it to prevent this under the shared responsibility model? — **Answer:** Yours. The provider runs the control plane; pod security settings, admission policy and RBAC belong to the customer.
- A team wants to run untrusted customer code in pods of a shared cluster. Namespaces, RBAC and NetworkPolicy are in place. What is still shared, and what closes that gap? — **Answer:** The node's kernel. Use a sandboxed runtime through a RuntimeClass (gVisor or Kata), dedicated nodes, or separate clusters.
- Classify each as preventive, detective or corrective: a Falco alert, a validating admission policy, restoring etcd from a snapshot. — **Answer:** Detective, preventive, corrective.
- A Dockerfile copies an SSH key, uses it to clone a repository, and deletes it in the next instruction. Is the key in the final image? — **Answer:** Yes. It remains in the layer that the copy created and can be extracted. Use a build secret mount or a multi-stage build.
- A Deployment references `app:1.4`. The scan of that tag was clean last week. Give two reasons the running pods may still be vulnerable. — **Answer:** The tag may have been moved to different content since, and new CVEs may have been published for the same content. Pin the digest and rescan continuously.
- Which pod setting lets root in a container be an unprivileged user on the node, and how does that differ from `runAsNonRoot`? — **Answer:** `hostUsers: false` (a user namespace). `runAsNonRoot` only refuses to start a container whose user is 0; it maps nothing.
- Why does blocking `169.254.169.254` with a NetworkPolicy not fully protect a cluster where some pods use `hostNetwork: true`? — **Answer:** Those pods use the node's network namespace, which pod network policies normally do not govern, so they can still reach the metadata API. Forbid host networking and use workload identity.

---

## Part 2 — Kubernetes Cluster Component Security (22%, 25 min)

Official topics: API server, controller manager, scheduler, kubelet, container runtime, kube-proxy, pod, etcd, container networking, client security, storage.

On a kubeadm cluster the control plane components are static pods; their flags are in `/etc/kubernetes/manifests/*.yaml`.

### 2.1 API server

Every request passes, in this order: **authentication → authorization → mutating admission → schema validation → validating admission → etcd**. A request stopped at one stage never reaches the next.

| Flag | Secure setting | Why |
|------|----------------|-----|
| `--anonymous-auth` | `false`, or leave on and make sure nothing is bound to anonymous users | Default is `true`. Unauthenticated requests become user `system:anonymous`, group `system:unauthenticated` |
| `--authorization-mode` | `Node,RBAC` | Never `AlwaysAllow` |
| `--enable-admission-plugins` | Includes `NodeRestriction` | Limits what a kubelet can change |
| `--client-ca-file` | Set | The CA that client certificates must chain to |
| `--tls-cert-file`, `--tls-private-key-file` | Set | Serving certificate; port 6443 |
| `--etcd-cafile`, `--etcd-certfile`, `--etcd-keyfile` | Set | TLS and client authentication towards etcd |
| `--kubelet-client-certificate`, `--kubelet-client-key` | Set | The API server authenticates itself to kubelets |
| `--kubelet-certificate-authority` | Set | Without it the API server does not verify the kubelet's serving certificate, so `exec` and `logs` can be intercepted |
| `--encryption-provider-config` | Set | Encryption of Secrets at rest |
| `--audit-policy-file`, `--audit-log-path` | Set | No policy file means no audit events |
| `--service-account-key-file`, `--service-account-signing-key-file`, `--service-account-issuer` | Set | Verify and sign ServiceAccount tokens |
| `--profiling` | `false` | Removes a debugging endpoint |
| `--token-auth-file` | Not set | Static tokens never expire and need a restart to change |
| `--tls-min-version`, `--tls-cipher-suites` | Modern values | No weak protocol versions |

- **Node authorizer:** lets a kubelet read only the Secrets, ConfigMaps and volumes of pods bound to its node. A kubelet's identity is user `system:node:<nodeName>` in group `system:nodes`.
- **NodeRestriction admission plugin:** lets a kubelet modify only its own Node object and pods bound to it, and forbids it to set labels with the `node-restriction.kubernetes.io/` prefix. Use that prefix for labels that isolation depends on.
- **Authorizers are asked in order.** Each answers allow, deny or no opinion; the first allow or deny ends it. RBAC never denies, it only has no opinion, and if all have no opinion the request is denied.
- The old insecure port (8080, no authentication) has been removed. Membership of group `system:masters` bypasses authorization entirely and cannot be taken away from an issued certificate.

**Trap:** Node authorization and NodeRestriction are two things. The first is an *authorization mode* (what a kubelet may read). The second is an *admission plugin* (what a kubelet may write).

**Trap:** `--authorization-mode=AlwaysAllow,RBAC` is the same as `AlwaysAllow`.

**Trap:** admission control runs after authorization and only for requests that change something (create, update, delete, connect). A `get` or `list` never reaches an admission controller.

### 2.2 etcd

etcd holds every object, including all Secrets. Read access to etcd is read access to everything; write access is cluster-admin without authentication, authorization, admission or audit.

| Flag | Secure setting |
|------|----------------|
| `--cert-file`, `--key-file` | Serving certificate for clients (port 2379) |
| `--client-cert-auth` | `true`: clients must present a certificate |
| `--trusted-ca-file` | CA for client certificates; kubeadm uses a separate etcd CA |
| `--peer-cert-file`, `--peer-key-file`, `--peer-client-cert-auth=true`, `--peer-trusted-ca-file` | The same between members (port 2380) |
| `--auto-tls`, `--peer-auto-tls` | `false`: self-signed certificates authenticate nobody |

Also: data directory (`/var/lib/etcd`) mode `700` and owned by the etcd user, etcd reachable only from the API server, and **encrypted backups**, because a snapshot contains every Secret.

**Encryption at rest** is done by the API server, not by etcd:

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources: ["secrets"]
    providers:
      - kms:
          apiVersion: v2
          name: my-kms
          endpoint: unix:///var/run/kms.sock
      - identity: {}
```

| Provider | Notes |
|----------|-------|
| `identity` | No encryption. The default |
| `aescbc`, `aesgcm`, `secretbox` | Key is in the configuration file on the control plane node |
| `kms` (v2) | Envelope encryption: a data key encrypts the object, and a key in an external KMS encrypts the data key. The main key never sits on the node |

- The **first** provider in the list encrypts new writes. **All** listed providers are tried for reading.
- Turning encryption on does not touch existing objects. Rewrite them: `kubectl get secrets -A -o json | kubectl replace -f -`.
- An encrypted value in etcd starts with `k8s:enc:<provider>:v1:` (for KMS v2, `k8s:enc:kms:v2:`).

**Trap:** `identity` listed first means nothing is encrypted, even if `aescbc` follows it. `identity` listed last is what lets old plain-text objects still be read during migration.

**Trap:** a local key (`aescbc`) protects against a stolen etcd disk or backup. It does not protect against someone on the control plane node, who can read the key file. KMS covers that case.

**Trap:** TLS for etcd protects data in transit. It does nothing for data at rest, and encryption at rest does nothing for `kubectl get secret`, which returns plain base64 to anyone RBAC allows.

### 2.3 Controller manager and scheduler

| | kube-controller-manager | kube-scheduler |
|-|-------------------------|----------------|
| Secure port | 10257 | 10259 |
| `--bind-address` | `127.0.0.1` | `127.0.0.1` |
| `--profiling` | `false` | `false` |
| Credentials | `/etc/kubernetes/controller-manager.conf` | `/etc/kubernetes/scheduler.conf` |

Controller manager flags that matter:

- `--use-service-account-credentials=true`: every controller runs with its own ServiceAccount and its own narrow role, not with the combined rights of the process.
- `--service-account-private-key-file`: the key that signs ServiceAccount tokens.
- `--root-ca-file`: the CA bundle published to pods.
- `--cluster-signing-cert-file` and `--cluster-signing-key-file`: the controller manager signs approved CertificateSigningRequests, so **it holds the cluster CA key**.
- `--terminated-pod-gc-threshold`: cleans up finished pods.

A compromised scheduler can place pods on a node the attacker controls. A compromised controller manager can mint certificates and tokens. Manifests and kubeconfig files should be owned by root with mode `600`.

**Trap:** the components that hold signing keys are the controller manager (CA key, ServiceAccount private key) and the API server (ServiceAccount keys). The scheduler holds neither.

### 2.4 Kubelet and kube-proxy

The kubelet's API can run commands in any container on its node. Its settings live in `/var/lib/kubelet/config.yaml`.

| Setting (config file) | Secure value | Notes |
|-----------------------|--------------|-------|
| `authentication.anonymous.enabled` | `false` | Flag form: `--anonymous-auth=false` |
| `authentication.webhook.enabled` | `true` | Bearer tokens are checked with the API server (TokenReview) |
| `authentication.x509.clientCAFile` | Set | Client certificates, such as the API server's |
| `authorization.mode` | `Webhook` | Asks the API server (SubjectAccessReview). The bare default is `AlwaysAllow` |
| `readOnlyPort` | `0` | Port 10255 serves pod and node data with no authentication |
| `protectKernelDefaults` | `true` | Fail if kernel settings differ from what the kubelet expects |
| `rotateCertificates` | `true` | Renews the kubelet client certificate |
| `serverTLSBootstrap` | `true` | Serving certificate from the cluster CA through a CSR, in place of a self-signed one |
| `seccompDefault` | `true` | Containers without a profile get `RuntimeDefault` |

| Port | Component | Purpose |
|------|-----------|---------|
| 6443 | API server | HTTPS API |
| 2379, 2380 | etcd | Client, peer |
| 10250 | Kubelet | HTTPS API: exec, logs, port-forward, metrics |
| 10255 | Kubelet | Read-only, unauthenticated; must be disabled |
| 10248 | Kubelet | Health, localhost |
| 10257, 10259 | Controller manager, scheduler | HTTPS health and metrics |
| 10249, 10256 | kube-proxy | Metrics (localhost), health |

- **Static pods:** the kubelet runs every manifest in `staticPodPath` (`/etc/kubernetes/manifests`). Write access to that directory starts pods that never pass admission control. They cannot reference ServiceAccounts, Secrets or ConfigMaps, but they can be privileged.
- **kube-proxy** programs Service forwarding (iptables, IPVS or nftables). It runs privileged on the host network. It does not encrypt, authenticate or filter traffic.

**Trap:** kube-proxy does not enforce NetworkPolicy; the CNI plugin does.

**Trap:** kubelet "webhook" authorization has nothing to do with admission webhooks. It means the kubelet delegates the decision to the API server.

**Trap:** access to `nodes/proxy` in RBAC reaches the kubelet API through the API server, which gives exec in every pod on that node.

### 2.5 Pod security context

| Field | Level | Effect |
|-------|-------|--------|
| `runAsUser`, `runAsGroup` | Pod and container | The UID and GID of the process |
| `runAsNonRoot: true` | Pod and container | The kubelet refuses to start a container that would run as UID 0. It changes nothing |
| `fsGroup`, `supplementalGroups`, `sysctls` | Pod only | Volume ownership, extra groups, kernel parameters |
| `seccompProfile`, `seLinuxOptions`, `appArmorProfile` | Pod and container | Kernel confinement profiles |
| `privileged: true` | Container only | All capabilities, all host devices, no seccomp or AppArmor confinement: root on the node |
| `allowPrivilegeEscalation: false` | Container only | Sets `no_new_privs`: setuid binaries cannot raise privileges |
| `capabilities.drop`, `capabilities.add` | Container only | Remove or add single root powers |
| `readOnlyRootFilesystem: true` | Container only | The image filesystem cannot be written; use `emptyDir` for scratch space |
| `procMount` | Container only | `Default` keeps parts of `/proc` masked |

`hostNetwork`, `hostPID`, `hostIPC` and `hostUsers` are fields of the **pod spec**, not of `securityContext`. A container-level value overrides the pod-level one.

```yaml
spec:
  automountServiceAccountToken: false
  securityContext:
    runAsNonRoot: true
    runAsUser: 10001
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: app
      image: registry.example.com/app@sha256:4f5a...
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: ["ALL"]
```

| Capability | Why it is dangerous |
|------------|---------------------|
| `SYS_ADMIN` | Mount filesystems and much more; close to full root |
| `NET_ADMIN` | Change interfaces, routes and firewall rules |
| `NET_RAW` | Raw packets: ARP and DNS spoofing. **In the default set** |
| `SYS_PTRACE` | Read and alter other processes |
| `SYS_MODULE` | Load kernel modules |
| `DAC_READ_SEARCH` | Bypass file read permission checks |

**Trap:** `runAsNonRoot: true` with an image whose user is root, or is a name the kubelet cannot check, fails at start with `CreateContainerConfigError`. It does not switch the user; `runAsUser` does.

**Trap:** `allowPrivilegeEscalation: false` does not stop a container that already runs as root, and it cannot be `false` when the container is privileged or has `SYS_ADMIN`.

**Trap:** `hostPID: true` shows every process on the node, including their environment variables in `/proc`. `hostNetwork: true` reaches services bound to the node's localhost.

### 2.6 Container runtime

The kubelet talks CRI to a high-level runtime (containerd, CRI-O), which calls a low-level OCI runtime (runc) to create the container. The CRI socket (`/run/containerd/containerd.sock`) is root on the node: never mount it into a pod.

| Mechanism | Kind | Configured with |
|-----------|------|-----------------|
| seccomp | System call filter | `seccompProfile.type`: `RuntimeDefault`, `Localhost` (with `localhostProfile`, a path under the kubelet's `seccomp` directory) or `Unconfined` |
| AppArmor | Mandatory access control by file path | `appArmorProfile.type`: `RuntimeDefault`, `Localhost` (with `localhostProfile`, a profile loaded on the node) or `Unconfined` |
| SELinux | Mandatory access control by label | `seLinuxOptions` (`user`, `role`, `type`, `level`) |
| Capabilities | Pieces of root's power | `capabilities.add`, `capabilities.drop` |

| | gVisor | Kata Containers |
|-|--------|-----------------|
| How | A user-space kernel (`runsc`) answers the container's system calls | Each pod runs in a lightweight VM with its own guest kernel |
| Cost | Slower system calls, some incompatibility | Memory and start-up overhead, needs virtualisation support |
| Selected by | `RuntimeClass` with the matching `handler` | The same |

```yaml
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata:
  name: gvisor
handler: runsc
```

A pod opts in with `runtimeClassName: gvisor`.

**Trap:** without `seccompProfile` (and without the kubelet's `seccompDefault`), a container runs **unconfined** by seccomp. `RuntimeDefault` is not the default.

**Trap:** seccomp filters system calls; it is not a MAC system. AppArmor and SELinux are, and a node uses one or the other, not both.

**Trap:** a `Localhost` profile must exist on every node where the pod can be scheduled, or the container fails to start.

### 2.7 Container networking

- The pod network is **flat**: every pod can reach every pod and every node, across namespaces, with no NAT.
- It is **not encrypted** unless you add encryption: WireGuard or IPsec in the CNI plugin (Cilium, Calico), or mTLS from a service mesh.
- **NetworkPolicy is enforced by the CNI plugin.** Calico, Cilium and Antrea enforce it; plain Flannel does not, and then the policies are silently ignored.
- Control plane traffic (API server, etcd, kubelets) uses TLS independently of the pod network.
- The CNI configuration (`/etc/cni/net.d`) and binaries (`/opt/cni/bin`) run as root on the node; write access to them is node compromise.
- A Service's `externalIPs` field lets anyone who can create Services attract traffic for arbitrary addresses. The `DenyServiceExternalIPs` admission plugin or a policy blocks it.

**Trap:** a NetworkPolicy object that the API server accepts proves nothing. If the plugin does not implement it, traffic still flows.

**Trap:** encryption by the CNI plugin protects packets between nodes. It gives no workload identity and no per-request authorization; a mesh does.

### 2.8 Client security

A kubeconfig file has `clusters` (server and CA), `users` (credentials) and `contexts` (a cluster, a user and a namespace).

| Credential in kubeconfig | Risk |
|--------------------------|------|
| `client-certificate-data` and `client-key-data` | Valid until expiry; cannot be revoked |
| `token` | A static bearer token, often long-lived |
| `exec` | Runs a helper program to fetch a short-lived credential (cloud CLI, OIDC login). Preferred |

- File mode `600`; never in Git, in an image or in a ticket.
- **An untrusted kubeconfig can run code on your machine** through its `exec` section. Read one before you use it.
- `insecure-skip-tls-verify: true` lets anyone impersonate the API server.
- Prefer OIDC with short-lived tokens and MFA at the identity provider. Do not use `/etc/kubernetes/admin.conf` for daily work.
- `kubectl config view` hides secrets; `--raw` prints them. `kubectl auth whoami` shows your identity; `kubectl auth can-i --list` shows your rights.
- `kubectl proxy` and `kubectl port-forward` should listen on localhost only. kubectl plugins run with your credentials.

**Trap:** a leaked client certificate cannot be cancelled by deleting a user, because Kubernetes has no user objects and no certificate revocation. You remove its RBAC bindings or replace the CA.

### 2.9 Storage

- **The main risk is** `hostPath`. A writable mount of `/`, `/etc/kubernetes/manifests`, `/var/lib/kubelet` or the runtime socket gives the node. A read-only mount still leaks kubelet credentials and other pods' tokens.
- **Kubernetes does not encrypt volume data.** The storage backend does, usually through StorageClass parameters and a KMS key.
- **Reclaim policy:** `Delete` removes the backend volume with the claim; `Retain` keeps the data, which someone must then wipe before the volume is reused.
- **Access modes:** `ReadWriteOnce` is per node, so several pods on one node can share it. `ReadWriteOncePod` limits it to a single pod.
- `fsGroup` sets group ownership of the volume; `readOnly: true` on a mount stops writes.
- `emptyDir` without a `sizeLimit`, and container logs, can fill the node disk. Set ephemeral storage limits.
- Secret volumes are held in memory (tmpfs) on the node, not written to disk.
- CSI drivers run privileged on nodes, so they are part of your trusted base. Backups and snapshots need the same encryption and access control as the volume.

**Trap:** a PersistentVolume is cluster-scoped. Whoever can create PersistentVolumes can define one of type `hostPath` and get around a ban on `hostPath` in pods.

### Check yourself

- The API server runs with `--authorization-mode=Node,RBAC` but without the `NodeRestriction` admission plugin. What can a stolen kubelet credential do that it otherwise could not? — **Answer:** Modify other Node objects and pods on other nodes, for example relabel nodes so sensitive pods are scheduled onto the attacker's node. The Node authorizer limits reads; NodeRestriction limits writes.
- An EncryptionConfiguration lists `identity` first and `aescbc` second for Secrets. What is stored for a new Secret, and what happens to Secrets written earlier with `aescbc`? — **Answer:** New Secrets are stored in plain text, because the first provider writes. The older ones can still be read, because every listed provider is tried for decryption.
- You enable `aescbc` encryption correctly. A week later an auditor finds plain-text Secrets in an etcd snapshot. Why? — **Answer:** Existing objects are not rewritten when encryption is enabled. Each Secret must be written again, for example with `kubectl get secrets -A -o json | kubectl replace -f -`.
- A pod sets `runAsNonRoot: true`, and the image has no `USER` instruction. What happens? — **Answer:** The container does not start (`CreateContainerConfigError`), because it would run as UID 0. Add `runAsUser` with a non-zero UID or fix the image.
- Which is worse to leave at its default on a hand-built node: kubelet `authorization.mode` or the API server's `--profiling`? — **Answer:** The kubelet's authorization mode. Its bare default is `AlwaysAllow`, so anyone who can authenticate (or anyone at all, with anonymous access on) can exec into every pod on the node.
- A container drops all capabilities and sets `allowPrivilegeEscalation: false`, but mounts `/var/run/containerd/containerd.sock`. Is it contained? — **Answer:** No. Through the socket it can ask the runtime to start a privileged container with the host filesystem mounted. The socket is equal to root on the node.
- A security review says "enable seccomp". The pods have no `seccompProfile`. Name two different ways to fix it. — **Answer:** Set `seccompProfile.type: RuntimeDefault` in the pod or container security context, or set `seccompDefault: true` in the kubelet configuration so it is applied to every container that does not choose a profile.
- Policies were written for every namespace, and the cluster uses Flannel. A penetration test shows that all pods can still reach each other. Why, and is anything logged? — **Answer:** Flannel does not implement NetworkPolicy, so the objects are stored and ignored. Nothing warns you; the API server accepts them either way.
- Why does `--use-service-account-credentials=true` reduce the damage of a bug in one controller? — **Answer:** Each controller then uses its own ServiceAccount with a role limited to its task, so a flaw in one does not carry the rights of all of them.
- A colleague sends you a kubeconfig "to have a look at the staging cluster". What do you check before running `kubectl` with it? — **Answer:** The `users` section for an `exec` entry, which would run an arbitrary command on your machine, and the cluster entry for `insecure-skip-tls-verify` and an unexpected server address.

---

## Part 3 — Kubernetes Security Fundamentals (22%, 25 min)

Official topics: Pod Security Standards, Pod Security Admission, authentication, authorization, Secrets, isolation and segmentation, audit logging, Network Policy.

### 3.1 Authentication

Kubernetes has **no User objects**. Humans are identified by something external; only ServiceAccounts are API objects.

| Method | Identity comes from | Notes |
|--------|---------------------|-------|
| X.509 client certificate | Subject: `CN` is the user name, each `O` is a group | Signed by the cluster CA. No revocation. Issued through the CertificateSigningRequest API |
| ServiceAccount token | A signed JWT | User name `system:serviceaccount:<namespace>:<name>` |
| OIDC | An ID token from an identity provider | `--oidc-issuer-url`, `--oidc-client-id`, `--oidc-username-claim`, `--oidc-groups-claim`. The API server only verifies the token; it does not perform the login |
| Webhook token | A remote service answers a TokenReview | For custom token systems |
| Authenticating proxy | Headers such as `X-Remote-User`, from a proxy that presents a trusted client certificate | `--requestheader-client-ca-file` |
| Bootstrap token | A short-lived token for joining nodes | Group `system:bootstrappers` |
| Static token file | A CSV file on the control plane | Avoid |
| Anonymous | Nothing | `system:anonymous`, group `system:unauthenticated` |

Several authenticators can be active. The first that succeeds wins. If none does, the answer is `401 Unauthorized` (or the request continues as anonymous, if that is enabled). `403 Forbidden` means authentication worked and authorization refused.

**ServiceAccount tokens**

- Pods get a **bound, projected token**: time-limited (one hour by default, refreshed by the kubelet), tied to the pod and its ServiceAccount, and carrying an audience. It dies with the pod.
- It is mounted at `/var/run/secrets/kubernetes.io/serviceaccount/token`, next to `ca.crt` and `namespace`.
- `automountServiceAccountToken: false`, on the ServiceAccount or the pod (the pod wins), stops the mount.
- `kubectl create token <sa>` requests a short-lived token through the TokenRequest API.
- Token Secrets of type `kubernetes.io/service-account-token` are the **legacy** form: no expiry, not bound to a pod. They are no longer created automatically; one exists only if someone creates it.

Well-known groups: `system:authenticated`, `system:unauthenticated`, `system:serviceaccounts`, `system:serviceaccounts:<namespace>`, `system:nodes`, `system:masters`.

**Trap:** OIDC tokens cannot be revoked by Kubernetes either. The control is a short token lifetime and removing the user at the identity provider.

**Trap:** every pod uses the `default` ServiceAccount of its namespace unless told otherwise, and mounts its token. Granting rights to `default` grants them to every such pod.

### 3.2 Authorization and RBAC

| Object | Scope | Holds |
|--------|-------|-------|
| Role | Namespace | Rules for namespaced resources |
| ClusterRole | Cluster | Rules for any resources, cluster-scoped resources and `nonResourceURLs` |
| RoleBinding | Namespace | Subjects → a Role, or a ClusterRole **limited to that namespace** |
| ClusterRoleBinding | Cluster | Subjects → a ClusterRole, everywhere |

Rules have `apiGroups`, `resources`, `verbs` and optionally `resourceNames`. RBAC is **additive**: there are no deny rules, and what is not granted is refused. Subresources are named with a slash: `pods/exec`, `pods/log`, `pods/portforward`, `serviceaccounts/token`, `nodes/proxy`.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  namespace: shop
  name: config-reader
rules:
  - apiGroups: [""]
    resources: ["configmaps"]
    resourceNames: ["app-settings"]
    verbs: ["get"]
```

| Permission | What it really gives |
|------------|----------------------|
| `get`, `list` or `watch` on `secrets` | The contents. `list` and `watch` return full objects, not names |
| `create` on `pods` (or on any workload) | Mount any Secret and use any ServiceAccount in that namespace; without pod security, also the node |
| `create` on `pods/exec` | A shell in existing pods, with their tokens and data |
| `create` on `serviceaccounts/token` | Tokens for other ServiceAccounts |
| `escalate` on roles | Write a role with rights you do not hold |
| `bind` on roles | Bind a role with rights you do not hold, to yourself |
| `impersonate` on users, groups, serviceaccounts | Act as someone else, such as a member of `system:masters` |
| `nodes/proxy` | The kubelet API: exec in every pod of the node, outside admission control |
| `update` on `certificatesigningrequests/approval` | Approve a client certificate for any identity |
| `create` on `persistentvolumes` | A `hostPath` volume to the node filesystem |
| Write on admission webhook configurations | Intercept or change every object |
| `update` on `namespaces` | Change Pod Security Admission labels |
| `*` in verbs, resources or apiGroups | Everything, including resource types added later |

- **Built-in escalation check:** you cannot create or change a role to contain rights you do not have, nor bind a role whose rights you do not have, unless you hold `escalate` or `bind`.
- **Default user-facing ClusterRoles:** `cluster-admin`, `admin`, `edit`, `view`. `view` cannot read Secrets. `edit` can read Secrets and run pods, so it reaches every ServiceAccount in the namespace.
- **Check:** `kubectl auth can-i <verb> <resource> --as=<user> -n <ns>`, and `kubectl auth can-i --list`.
- Other authorization modes: `Node`, `Webhook`, `ABAC` (legacy, file-based), `AlwaysAllow`, `AlwaysDeny`.

**Trap:** a RoleBinding to a ClusterRole does not grant cluster-wide rights. The binding decides the scope.

**Trap:** `resourceNames` cannot restrict `list`, `watch` or `create` in a useful way. A user with `list` on Secrets reads them all.

**Trap:** the `roleRef` of a binding cannot be changed; you delete and recreate the binding. A binding to a user who has left stays valid for whoever presents that name.

**Trap:** never bind anything to `system:unauthenticated` or `system:anonymous`, and be careful with `system:authenticated`, which is every valid identity including every ServiceAccount.

### 3.3 Pod Security Standards

Three cumulative profiles. They are definitions; Pod Security Admission or a policy engine enforces them.

| Profile | Intent |
|---------|--------|
| Privileged | No restrictions. For system and infrastructure workloads |
| Baseline | Blocks the known privilege escalations; most ordinary workloads pass unchanged |
| Restricted | Current hardening best practice; workloads usually need changes |

| Control | Baseline | Restricted |
|---------|----------|------------|
| `privileged: true` | Forbidden | Forbidden |
| `hostNetwork`, `hostPID`, `hostIPC` | Forbidden | Forbidden |
| `hostPath` volumes | Forbidden | Forbidden |
| `hostPort` | Forbidden (or a known list) | Forbidden |
| Windows `hostProcess` | Forbidden | Forbidden |
| Adding capabilities | Only from a fixed list of ordinary ones (`NET_BIND_SERVICE`, `CHOWN`, `SETUID`, `KILL` and similar); not `NET_ADMIN`, `SYS_ADMIN`, `NET_RAW` | Must `drop: ["ALL"]`; may add back only `NET_BIND_SERVICE` |
| seccomp | Must not be `Unconfined`; unset is accepted | Must be set to `RuntimeDefault` or `Localhost` |
| AppArmor | Must not be `Unconfined` | Same |
| SELinux | No custom `user` or `role`; `type` from a short allowed list | Same |
| `procMount` | Must be `Default` | Same |
| Sysctls | Only the safe set | Same |
| `allowPrivilegeEscalation` | Not checked | Must be `false` |
| `runAsNonRoot` | Not checked | Must be `true`, and `runAsUser` must not be `0` |
| Volume types | Everything except `hostPath` | Only `configMap`, `secret`, `emptyDir`, `projected`, `downwardAPI`, `persistentVolumeClaim`, `csi`, `ephemeral` |

The checks cover `containers`, `initContainers` and `ephemeralContainers`.

**Trap:** Baseline allows running as root. Only Restricted requires non-root.

**Trap:** `readOnlyRootFilesystem`, resource limits, `automountServiceAccountToken` and image rules are in **none** of the profiles.

**Trap:** under Baseline a pod without any `seccompProfile` passes, and it then runs unconfined unless the kubelet sets a default. Under Restricted the profile must be set explicitly.

**Trap:** Baseline does not make a pod drop `NET_RAW`; it only forbids *adding* capabilities outside its list, and the runtime gives `NET_RAW` by default. Restricted removes it through `drop: ["ALL"]`.

### 3.4 Pod Security Admission

The built-in `PodSecurity` admission controller applies the standards per namespace through labels. It replaced PodSecurityPolicy, which was removed in v1.25.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: shop
  labels:
    pod-security.kubernetes.io/enforce: baseline
    pod-security.kubernetes.io/enforce-version: v1.31
    pod-security.kubernetes.io/audit: restricted
    pod-security.kubernetes.io/warn: restricted
```

| Mode | On a violation | Applies to |
|------|----------------|------------|
| `enforce` | The pod is rejected | Pods only |
| `audit` | Allowed; an annotation is added to the audit log event | Pods and workload resources |
| `warn` | Allowed; the user sees a warning | Pods and workload resources |

- `<mode>-version` pins the profile to the definition of a Kubernetes minor version, or `latest` (the default). Pinning keeps an upgrade from suddenly rejecting pods.
- A namespace **without labels is not restricted** unless the admission configuration sets cluster-wide defaults.
- **Exemptions** are set in the admission controller's configuration file (`--admission-control-config-file`), not by labels: by `usernames`, `runtimeClasses` or `namespaces`.
- It only **validates**. It never changes a pod to make it comply, and it has no per-pod exceptions. For those you need Kyverno, Gatekeeper or a ValidatingAdmissionPolicy.
- Adding an `enforce` label does not remove running pods. Test first: `kubectl label --dry-run=server --overwrite ns shop pod-security.kubernetes.io/enforce=restricted` lists the pods that would violate.

**Trap:** `enforce` is not applied to Deployments. A Deployment that violates the profile is accepted; its ReplicaSet then fails to create pods, and you only see `FailedCreate` events. `warn` and `audit` do look at the Deployment's template.

**Trap:** exempting a user name covers pods that user creates directly. Pods of a Deployment are created by a controller's ServiceAccount, so the exemption does not carry over.

**Trap:** anyone who may update the Namespace object can change the labels and lower the level.

### 3.5 Secrets

- A Secret's values are **base64-encoded, not encrypted**. In etcd they are plain unless encryption at rest is configured (section 2.2).
- Anyone who can create a pod in a namespace can read every Secret in it by mounting it.
- A kubelet receives only the Secrets its pods need (Node authorizer).
- Size limit 1 MiB. `immutable: true` stops changes and reduces API server load.

| | Environment variable | Volume |
|-|----------------------|--------|
| Updated when the Secret changes | No, until restart | Yes (not with `subPath`) |
| Leaks through | Process listings, crash dumps, child processes, debug endpoints | File access only |
| Storage on node | — | tmpfs; `defaultMode` can restrict to `0400` |

| Type | For |
|------|-----|
| `Opaque` | Arbitrary data (default) |
| `kubernetes.io/tls` | `tls.crt` and `tls.key` |
| `kubernetes.io/dockerconfigjson` | Registry credentials (`imagePullSecrets`) |
| `kubernetes.io/service-account-token` | Legacy long-lived token |
| `kubernetes.io/basic-auth`, `kubernetes.io/ssh-auth` | Credentials in fixed keys |
| `bootstrap.kubernetes.io/token` | Node bootstrap tokens |

| External tool | How it works | Is a Secret object created? |
|---------------|--------------|-----------------------------|
| Secrets Store CSI Driver | Mounts values from Vault or a cloud secret manager straight into the pod as a volume | Only if sync is switched on |
| External Secrets Operator | Copies values from an external store into Secrets and keeps them in sync | Yes |
| Sealed Secrets | You commit an encrypted `SealedSecret` to Git; a controller in the cluster decrypts it | Yes |
| Vault Agent injector | A sidecar fetches and renews values into a shared volume | No |

**Trap:** Sealed Secrets and External Secrets Operator end in ordinary Secrets in etcd. They solve "secrets in Git" and "one source of truth", not encryption at rest.

**Trap:** `kubectl get secret -o yaml` returns the value to anyone allowed by RBAC, whatever encryption is configured. Encryption at rest protects the disk, not the API.

**Trap:** the `kubectl.kubernetes.io/last-applied-configuration` annotation and Helm release Secrets hold copies of the values you applied.

### 3.6 Network Policy

A pod is **non-isolated** until a policy selects it. Then, for each direction that some policy covers, only traffic allowed by at least one policy passes. Policies add up; there is no order and no deny rule.

Deny everything for every pod in a namespace:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: shop
spec:
  podSelector: {}
  policyTypes: ["Ingress", "Egress"]
```

Then allow only the `api` pods of namespace `shop` to reach the database on port 5432:

```yaml
spec:
  podSelector:
    matchLabels: {app: db}
  policyTypes: ["Ingress"]
  ingress:
    - from:
        - namespaceSelector:
            matchLabels: {kubernetes.io/metadata.name: shop}
          podSelector:
            matchLabels: {app: api}
      ports:
        - protocol: TCP
          port: 5432
```

| Syntax | Meaning |
|--------|---------|
| `podSelector: {}` | Every pod in the policy's namespace |
| `ingress` absent or `[]`, with `Ingress` in `policyTypes` | Deny all ingress |
| `ingress: [{}]` | Allow all ingress |
| One `from` item with `namespaceSelector` **and** `podSelector` | AND: those pods in those namespaces |
| Two `from` items (two dashes) | OR: either one |
| `podSelector` alone in `from` | Pods in the policy's own namespace |
| `ipBlock` with `cidr` and `except` | Addresses outside the cluster; this is how the metadata API is excluded |
| `policyTypes` omitted | `Ingress` always; `Egress` only if the policy has an `egress` section |

- **Default-deny egress also blocks DNS.** Add an egress rule to the cluster DNS on UDP and TCP port 53.
- Replies to an allowed connection are allowed automatically.
- Traffic from a node to the pods on it (kubelet probes) is always allowed.
- Policies work at layers 3 and 4: IP addresses, labels, ports. There are no HTTP paths, no Service names, no logging and no encryption.
- They are namespaced. Cluster-wide rules need the CNI plugin's own resources or the newer AdminNetworkPolicy API.

**Trap:** the dash decides. `- namespaceSelector` followed by `podSelector` at the same indentation is one rule (AND). `- namespaceSelector` and `- podSelector` are two rules (OR), and the second one means pods in the policy's own namespace.

**Trap:** an egress policy on the client does not open the server. If the server is selected by an ingress policy, both sides need a rule.

**Trap:** a policy with only `Ingress` in `policyTypes` leaves egress of the selected pods completely open.

### 3.7 Isolation and segmentation

A namespace becomes a tenant boundary only when these are attached to it:

| Control | Limits |
|---------|--------|
| RBAC (Roles and RoleBindings) | Who can do what in the namespace |
| NetworkPolicy | Which pods can talk |
| Pod Security Admission labels | How privileged pods may be |
| ResourceQuota | Totals for the namespace: CPU, memory, storage, object counts |
| LimitRange | Per container or pod: defaults, minimum, maximum |
| Dedicated nodes | Taint plus toleration plus node selector, with labels under `node-restriction.kubernetes.io/` |

- Once a ResourceQuota covers CPU or memory, pods **without** requests or limits for it are rejected. A LimitRange supplies the defaults so they pass.
- A quota can be scoped to a PriorityClass, to stop tenants from creating high-priority pods that evict others.
- Not isolated by namespaces: cluster-scoped objects, the node kernel, the DNS (Services of any namespace can be resolved), and the API server's capacity (API Priority and Fairness shares it).

| | ResourceQuota | LimitRange |
|-|---------------|------------|
| Counts | The sum over the namespace | Each container, pod or claim |
| Can set defaults | No | Yes |
| Effect when exceeded | The new object is rejected | The new object is rejected |

**Trap:** a taint alone keeps other pods off dedicated nodes; it does not keep the tenant's pods *on* them. A toleration alone lets a pod onto tainted nodes; anyone who can write a pod spec can add it. You need both, plus a rule about who may use the toleration.

### 3.8 Audit logging

The API server records requests according to an audit policy. Without `--audit-policy-file` nothing is recorded.

| Level | Recorded |
|-------|----------|
| `None` | Nothing |
| `Metadata` | Who, what, when, from where, result. No bodies |
| `Request` | Metadata and the request body |
| `RequestResponse` | Metadata, request body and response body |

| Stage | When |
|-------|------|
| `RequestReceived` | The request arrived, before processing |
| `ResponseStarted` | Headers sent; only for long-running requests such as `watch` |
| `ResponseComplete` | The response is finished |
| `Panic` | An internal error occurred |

```yaml
apiVersion: audit.k8s.io/v1
kind: Policy
omitStages: ["RequestReceived"]
rules:
  - level: Metadata
    resources:
      - group: ""
        resources: ["secrets", "configmaps"]
  - level: RequestResponse
    verbs: ["create", "update", "patch", "delete"]
    resources:
      - group: "rbac.authorization.k8s.io"
  - level: None
    users: ["system:kube-proxy"]
    verbs: ["watch"]
  - level: Metadata
```

- **The first matching rule decides.** Order rules from specific to general and end with a catch-all.
- Backends: a **log file** (`--audit-log-path`, with `--audit-log-maxage`, `--audit-log-maxbackup`, `--audit-log-maxsize`) or a **webhook** (`--audit-webhook-config-file`).
- An event holds the user, groups, any impersonated user, verb, resource, namespace, source IPs, user agent, response code, timestamps and annotations such as `authorization.k8s.io/decision`.
- Send the logs off the control plane node, so an attacker there cannot edit them.

**Trap:** log Secrets at `Metadata`. At `Request` or `RequestResponse` the audit log itself contains the secret values.

**Trap:** audit logs cover the API server only. Reads straight from etcd, calls straight to a kubelet, and anything a process does inside a container are not in them.

**Trap:** `Request` does not include the response. Only `RequestResponse` shows what the server returned.

### Check yourself

- A developer has `list` on Secrets in namespace `shop` but not `get`. Can they read the database password? — **Answer:** Yes. `list` returns the complete objects, including their data. To hide the values you must grant neither `get`, `list` nor `watch`.
- User `anna` has a RoleBinding in `dev` to the ClusterRole `admin`. Can she read Secrets in `prod`, and can she give a colleague `cluster-admin` in `dev`? — **Answer:** Neither. The RoleBinding limits the ClusterRole to `dev`, and she cannot bind a role with rights she does not hold herself unless she has the `bind` verb for it.
- A namespace has `enforce: restricted`. A Deployment whose pod template runs as root is applied. What does the user see, and where is the failure reported? — **Answer:** The Deployment is created (with a warning only if `warn` is also set). The ReplicaSet cannot create pods, and the rejection appears as `FailedCreate` events on the ReplicaSet.
- A pod has no security context at all. Which Pod Security Standard does it meet? — **Answer:** Baseline. It adds nothing forbidden. It fails Restricted because it does not set `runAsNonRoot`, `allowPrivilegeEscalation: false`, a seccomp profile or `drop: ["ALL"]`.
- A default-deny policy for ingress and egress is applied to a namespace, with a rule that lets `web` call `api` on port 8080. The calls still fail with a name resolution error. What is missing? — **Answer:** An egress rule to the cluster DNS (port 53, UDP and TCP). Default-deny egress blocks DNS lookups too.
- A policy's `from` list has `- namespaceSelector: {matchLabels: {team: a}}` and, as a separate item, `- podSelector: {matchLabels: {app: web}}`. Who may connect? — **Answer:** Every pod in namespaces labelled `team: a`, or pods labelled `app: web` in the policy's own namespace. Two list items are combined with OR.
- A cluster uses External Secrets Operator with a cloud secret manager, and encryption at rest is not configured. Are the secret values in etcd in plain text? — **Answer:** Yes. The operator writes them into normal Secret objects, which are stored unencrypted unless an EncryptionConfiguration is in place.
- The audit policy's first rule is `level: Metadata` with no selectors, followed by a rule for `RequestResponse` on RBAC objects. What is logged for a change to a ClusterRoleBinding? — **Answer:** Metadata only. The first matching rule applies, and a rule without selectors matches everything, so the second rule is never reached.
- An engineer leaves the company. She authenticated with a client certificate valid for another eight months. What are the options? — **Answer:** Remove every RBAC binding for her user name and groups, or replace the cluster CA. A client certificate cannot be revoked. This is why short-lived OIDC tokens are preferred for people.
- A ResourceQuota for `limits.memory` is added to a namespace, and new pods from an unchanged Deployment are suddenly rejected. Why, and what fixes it without editing the Deployment? — **Answer:** With a quota on memory limits, every pod must declare one. Add a LimitRange with a default memory limit for the namespace.

---

## Part 4 — Kubernetes Threat Model (16%, 18 min)

Official topics: trust boundaries and data flow, persistence, denial of service, malicious code execution and compromised applications in containers, attacker on the network, access to sensitive data, privilege escalation.

### 4.1 Trust boundaries and data flow

A **trust boundary** is a place where the level of trust changes; data that crosses it must be authenticated, authorized and validated.

| Boundary | Crossing it means | Main control |
|----------|-------------------|--------------|
| Internet → cluster edge | Outside traffic reaches a load balancer or ingress | TLS, WAF, minimal exposure |
| Client → API server | A user or pod calls the API | Authentication, RBAC, admission, audit |
| API server → etcd | State is read and written | mTLS, firewall, encryption at rest |
| Control plane ↔ node | Kubelet calls the API; the API server calls the kubelet for exec and logs | Certificates both ways, Node authorizer, NodeRestriction |
| Container → node kernel | A process makes system calls | Security context, seccomp, sandboxed runtime |
| Pod → pod, namespace → namespace | East-west traffic | NetworkPolicy, mTLS |
| Cluster → cloud API | A pod or node uses cloud credentials | Workload identity, blocked metadata API |
| Supply chain → cluster | An image or manifest is deployed | Signing, scanning, admission policy |

**STRIDE** names six kinds of threat. Each one breaks one security property.

| Threat | Property broken | Kubernetes example | Mitigation |
|--------|-----------------|--------------------|------------|
| **S**poofing | Authenticity | A stolen ServiceAccount token is used from another place; a pod answers ARP for another pod's address | Strong authentication, bound short-lived tokens, mTLS |
| **T**ampering | Integrity | An image is replaced in the registry; an object is changed in etcd | Signatures and digests, TLS, RBAC, read-only filesystem |
| **R**epudiation | Non-repudiation | Changes are made with a shared admin kubeconfig and there are no audit logs | Individual identities, audit logging kept off the cluster |
| **I**nformation disclosure | Confidentiality | Secrets readable in an etcd backup; cloud credentials from the metadata API | Encryption, least-privilege RBAC, egress policy |
| **D**enial of service | Availability | A pod without limits uses all node memory; the API is flooded | Limits, quotas, API Priority and Fairness |
| **E**levation of privilege | Authorization | A privileged pod escapes to the node; a user with `bind` gives themselves cluster-admin | Pod Security Admission, least privilege, sandboxing |

Threat modelling asks four questions: what are we building, what can go wrong, what will we do about it, and did we do a good job.

**Trap:** learn the property each letter breaks. "Which STRIDE category is missing audit logging?" is Repudiation, not Information disclosure.

**Trap:** the kubelet-to-API-server link is a boundary in both directions. A compromised node should not be able to command the control plane, which is exactly what the Node authorizer and NodeRestriction limit.

### 4.2 Persistence

After the first access, the attacker wants to survive pod restarts, node replacement and credential rotation.

| Technique | Why it survives | How to find or stop it |
|-----------|-----------------|------------------------|
| A new Deployment, DaemonSet or CronJob | The controller recreates deleted pods; a DaemonSet lands on every node | Audit log alerts on workload creation, GitOps drift detection, admission policy |
| Static pod manifest written on a node | The kubelet restarts it without the API server; deleting the mirror pod does nothing | Immutable node OS, file integrity monitoring, no writable `hostPath` |
| New ClusterRoleBinding, ServiceAccount or legacy token Secret | Credentials that outlive the stolen ones | Alerts on RBAC changes, regular RBAC review |
| Client certificate through the CSR API | Valid until it expires; cannot be revoked | Restrict `certificatesigningrequests/approval`, watch for CSR creation |
| Mutating admission webhook | Injects a container into every new pod | Restrict and alert on webhook configuration changes |
| Poisoned image or moved tag in the registry | Every new pod pulls the backdoor | Digest pinning, signature verification, immutable tags |
| Writable host path: cron job, SSH key, systemd unit on the node | Lives outside Kubernetes | Pod Security Standards, node hardening |
| Cloud IAM keys or a new cloud user | Outside the cluster altogether | Cloud audit trail, key rotation |

**Trap:** deleting the suspicious pod is not remediation. Find what recreates it (controller, static pod, webhook) and what credentials were created.

**Trap:** a static pod appears in the API as a mirror pod, but the source is the file on the node. The API cannot remove it.

### 4.3 Denial of service

| Target | Attack or accident | Defence |
|--------|--------------------|---------|
| Node CPU and memory | Pods without limits | Requests and limits, LimitRange defaults, ResourceQuota |
| Node process table | Fork bomb | Kubelet `podPidsLimit` |
| Node disk | Log flooding, large `emptyDir`, image pulls | Ephemeral storage limits, `sizeLimit`, log rotation |
| etcd | Creating many or very large objects until the storage quota (2 GiB by default) is hit and writes stop | Object-count quotas, RBAC, monitoring |
| API server | Request floods, expensive `list` calls | API Priority and Fairness (FlowSchema, PriorityLevelConfiguration), `EventRateLimit` |
| Admission | A webhook with `failurePolicy: Fail` that is unreachable blocks every matching request | High availability for the webhook, `namespaceSelector` that excludes system namespaces, short timeouts |
| Scheduling | High-priority pods that preempt everyone else | Quota scoped to PriorityClass |
| Network | Traffic floods; connection table exhaustion | Rate limiting at ingress, cloud DDoS protection, policies |
| Budget | Autoscaling driven up by attacker traffic; cryptomining | Autoscaler maximums, quotas, billing alerts |

Under memory pressure the kubelet evicts by QoS class: **BestEffort** first, then **Burstable** above their requests, **Guaranteed** last. A PodDisruptionBudget protects against voluntary disruptions only.

**Trap:** a CPU limit throttles; a memory limit kills (`OOMKilled`). A shortage of CPU never causes eviction; memory, disk and PID pressure do.

**Trap:** `failurePolicy: Ignore` avoids the outage and opens a bypass: knock out the webhook and the policy is gone. The exam expects you to see both sides.

### 4.4 Malicious code execution and compromised applications

**How code gets in:** an application flaw (remote code execution, SSRF, unsafe deserialisation), a malicious or typosquatted dependency, a backdoored base image, an exposed dashboard or kubelet port, or stolen credentials used with `kubectl exec`.

| What the attacker finds in the container | Removed by |
|------------------------------------------|------------|
| A ServiceAccount token, and an API server that answers | `automountServiceAccountToken: false`, minimal RBAC |
| Secrets in environment variables and files | Fewer secrets per pod, short-lived credentials from an external store |
| A flat network: every pod, the nodes, the metadata API | Default-deny egress and ingress policies |
| A shell, package manager, `curl`, a writable filesystem | Distroless image, `readOnlyRootFilesystem: true` |
| Root, capabilities, the full system call table | Non-root, `drop: ["ALL"]`, seccomp `RuntimeDefault` |
| The shared kernel | Patching, sandboxed runtime |

**Detection:** runtime rules for a shell started in a container, a write below `/etc` or to a binary directory, an unexpected outbound connection, a read of the token file by an unusual process.

**Response, in order:** isolate (a deny-all NetworkPolicy by label, cordon the node), preserve evidence (logs, a snapshot of the container filesystem and memory), rotate every credential the pod could reach, then redeploy from a known-good image and fix the entry point.

**Trap:** deleting the pod first destroys the evidence and tells you nothing about what was taken.

**Trap:** `kubectl debug` with an ephemeral container needs the `pods/ephemeralcontainers` subresource. It is as powerful as `exec`, and Pod Security Standards apply to ephemeral containers too.

### 4.5 Attacker on the network

| Attack | Possible because | Defence |
|--------|------------------|---------|
| Sniffing pod traffic | Traffic is plain; the attacker is on a node or in a `hostNetwork` pod | mTLS, CNI encryption |
| ARP or DNS spoofing inside the cluster | `NET_RAW` is in the default capability set | Drop `NET_RAW` (or all capabilities) |
| Scanning and lateral movement | Flat network | Default-deny policies, segmentation by namespace |
| Calling the kubelet (10250, 10255) or etcd (2379) from a pod | Pods can reach node addresses | Authentication on the kubelet, firewalls, egress policy |
| Fetching cloud credentials | Metadata API reachable | Egress `ipBlock` exception, IMDSv2 hop limit, workload identity |
| Man in the middle with Service `externalIPs` | Any Service author can claim an address | `DenyServiceExternalIPs`, admission policy |
| Intercepting API server to kubelet calls | The kubelet's certificate is not verified | `--kubelet-certificate-authority` |

**Trap:** NetworkPolicy restricts who can connect; it does not encrypt. mTLS encrypts and identifies; on its own it does not restrict. A segmented and encrypted network needs both.

**Trap:** TLS that ends at the ingress controller leaves the hop from the controller to the pod in plain text, unless it re-encrypts or a mesh does.

### 4.6 Access to sensitive data

| Where the data is | How it leaks | Defence |
|-------------------|--------------|---------|
| Secrets through the API | Broad `get`, `list` or `watch`; the right to create pods | Narrow RBAC, separate namespaces |
| etcd and its backups | Direct access, a stolen snapshot | mTLS, firewall, encryption at rest, encrypted backups |
| ServiceAccount tokens | Read from the pod filesystem, or from `/var/lib/kubelet/pods` on the node | No automount, bound tokens, minimal rights |
| Cloud metadata API | Any pod can ask for the node role's credentials | Section 1.2 |
| Environment variables | `/proc/<pid>/environ` with `hostPID`, crash reports, logs | Mount as files; do not log configuration |
| Image layers and Git | Credentials built in or committed | Secret scanning, build secrets |
| Audit logs | Bodies of Secret requests logged | `Metadata` level for Secrets |
| ConfigMaps | Used for credentials by mistake | Reviews, policy checks |
| Helm release Secrets, last-applied annotations, Terraform state | Copies of values | Protect them like the Secret |
| kubeconfig files | On laptops, CI runners, shared drives | Short-lived credentials |

**Trap:** on a node, root can read the tokens and mounted Secrets of **every pod on that node**. Where a pod with a powerful ServiceAccount runs is therefore part of the threat model.

**Trap:** read access to Secrets in `kube-system` usually leads to cluster-admin, through the tokens and credentials of system components stored there.

### 4.7 Privilege escalation

**Path 1: container → node**

| Setting | Escape |
|---------|--------|
| `privileged: true` | Mount the host disk, load modules |
| `hostPath` (writable) | Write a static pod manifest, a cron job, an SSH key |
| `hostPID: true` with privileges | Enter the namespaces of PID 1 (`nsenter`) |
| Runtime socket mounted | Start any container |
| `SYS_ADMIN`, `SYS_MODULE`, `SYS_PTRACE` | Mount, load code into the kernel, control other processes |
| Root and an unpatched kernel or runtime | An exploit (runc and kernel CVEs) |

**Path 2: inside the API**

- Create a pod that uses a more powerful ServiceAccount of the same namespace, or mounts its Secrets.
- `escalate`, `bind`, `impersonate`, `serviceaccounts/token`, `nodes/proxy`, CSR approval, webhook configuration (table in 3.2).
- Create pods in `kube-system`.

**Path 3: node → cluster.** A kubelet credential is limited by the Node authorizer and NodeRestriction, but root on the node holds the tokens of all pods there. A control plane node holds the CA key, the etcd data and `admin.conf`: that is the whole cluster.

**Inside a container**, a setuid binary can raise a non-root process to root; `allowPrivilegeEscalation: false` blocks it.

**Trap:** root in a container is the same UID 0 as root on the node. Only namespaces, capabilities and seccomp stand between them, unless a user namespace (`hostUsers: false`) or a sandbox is used.

**Trap:** "the pod has no special RBAC" does not mean it is harmless. The right to *create* a privileged pod is enough to take the node, with no RBAC rights inside the pod at all.

### Check yourself

- An investigation cannot tell who deleted a namespace, because the team shares one admin kubeconfig. Which STRIDE category is this, and which two controls address it? — **Answer:** Repudiation. Individual identities (for example OIDC) and audit logging stored outside the cluster.
- An attacker deletes their backdoor pod's Deployment during cleanup of traces, but a pod named `debug-node3` keeps coming back on one node after every delete. What is it most likely, and where is the fix? — **Answer:** A static pod. Its manifest is in the kubelet's static pod directory on that node, so it must be removed there; the API only shows a mirror pod.
- A validating webhook that checks image signatures has `failurePolicy: Ignore`. Describe an attack that uses this. — **Answer:** Make the webhook unavailable (overload it, block it with a network policy, delete its pods) and then deploy an unsigned image. With `Ignore`, requests are admitted when the webhook cannot be reached.
- A pod is compromised through an SSRF bug. It runs as non-root with all capabilities dropped. Name two things the attacker can still reach by sending HTTP requests from it. — **Answer:** The cloud metadata API (node credentials) and the Kubernetes API with the pod's mounted token, plus any other pod or node port, unless egress policies block them.
- Which QoS class is evicted first when a node runs out of memory, and how does a pod get into the class evicted last? — **Answer:** BestEffort (no requests or limits) first. Guaranteed is last: every container has requests equal to limits for both CPU and memory.
- A user can create pods in namespace `ci` and nothing else. A ServiceAccount `deployer` in `ci` has cluster-admin. Is the user effectively cluster-admin? — **Answer:** Yes. They can run a pod with `serviceAccountName: deployer`, and read or use its token from inside the pod.
- An attacker with root on a worker node wants cluster-admin. The kubelet credential is restricted by the Node authorizer. What else on the node helps them? — **Answer:** The ServiceAccount tokens and mounted Secrets of every pod running on that node. If any of those pods belongs to an over-privileged operator or controller, its token is the way up.
- Why is dropping `NET_RAW` a defence against a network attacker, and which Pod Security Standard forces it? — **Answer:** Without it a container cannot craft raw packets, which ARP and DNS spoofing need. Only Restricted forces it, through `drop: ["ALL"]`; Baseline leaves the default capabilities in place.
- A responder's first action on finding a cryptominer is `kubectl delete pod`. Give two reasons this is the wrong first step. — **Answer:** It destroys evidence of how the attacker got in and what they touched, and whatever created the pod (controller, CronJob, static pod, compromised credentials) will bring it back. Isolate and collect first.

---

## Part 5 — Platform Security (16%, 18 min)

Official topics: supply chain security, image repository, observability, service mesh, PKI, connectivity, admission control.

### 5.1 Supply chain security

The chain: **source → dependencies → build → artifact in a registry → deployment → runtime**. An attacker who gets into any link ships code into your cluster with your own pipeline.

| Link | Threat | Control |
|------|--------|---------|
| Source | Unreviewed or forged commit | Branch protection, review by a second person, signed commits |
| Dependencies | Malicious or typosquatted package, compromised upstream | Pinned versions and lock files, SCA, private mirror |
| Build | Compromised build system changes the output | Ephemeral, isolated builds; signed provenance |
| Artifact | Image replaced or tag moved | Signatures, digests, immutable tags |
| Deployment | Unverified image admitted | Admission policy that verifies signature and source |

| Artifact | Answers | Formats and tools |
|----------|---------|-------------------|
| SBOM | What is inside? | SPDX (Linux Foundation, an ISO standard), CycloneDX (OWASP). Generated by Trivy, Syft |
| Signature | Who published it, and is it unchanged? | Cosign (Sigstore), Notation (Notary Project) |
| Provenance | Where, how and from which source was it built? | SLSA provenance, as an in-toto attestation |
| VEX | Is this CVE actually exploitable in this product? | OpenVEX, CycloneDX VEX |

**Sigstore**

- **Cosign** signs and verifies images and other OCI artifacts. The signature is stored in the registry next to the image.
- **Keyless signing:** you log in with OIDC, **Fulcio** issues a certificate that lives for minutes and carries your identity, and the signature is recorded in **Rekor**, a public transparency log. There is no long-lived private key to protect.
- `cosign sign`, `cosign verify`, `cosign attest` (attach an SBOM or provenance as a signed attestation), `cosign verify-attestation`.
- In the cluster, verification is done at admission: Kyverno `verifyImages`, the Sigstore policy controller, or Gatekeeper with an external data provider such as Ratify.

**Trap:** a signature is not a statement about quality. A signed image can be full of CVEs.

**Trap:** an SBOM lists components. It does not prove they are safe, and it is only as trustworthy as whoever produced and signed it.

**Trap:** signing an image and never verifying at admission protects nothing.

### 5.2 Image repository

- **Access:** private registry over TLS, authentication for pull and push, write access only for the CI system, per-project permissions.
- **Pull credentials:** a Secret of type `kubernetes.io/dockerconfigjson` referenced by `imagePullSecrets` in the pod or on the ServiceAccount, or a kubelet credential provider for cloud registries.
- **Scanning points:** in CI (fail the build), in the registry (on push and on a schedule), at admission (reject by severity), and in the cluster (Trivy Operator on running workloads).
- **Fixing a finding:** rebuild on a patched base and redeploy. Patching inside a running container is lost on restart and breaks immutability.
- **Pin by digest** in manifests; make tags immutable in the registry.
- **Restrict sources** with an admission policy listing allowed registries.

| `imagePullPolicy` | Behaviour |
|-------------------|-----------|
| `Always` | The kubelet contacts the registry on every container start; credentials are checked each time. Default for `:latest` or no tag |
| `IfNotPresent` | Uses the copy cached on the node if there is one. Default for other tags |
| `Never` | Only the cached copy |

The `AlwaysPullImages` **admission plugin** forces `Always` on every pod. Without it, an image that one tenant pulled with credentials is cached on the node and can be started by another tenant's pod with `IfNotPresent` and no credentials.

**Trap:** digest pinning guarantees the same bytes every time. It does not make those bytes safe, and it also means you do not receive fixes until you change the digest.

**Trap:** a vulnerability's CVSS score describes the flaw in general. Whether it matters for you depends on whether the component is reachable in your image, which is what VEX documents.

### 5.3 Admission control

Order: **mutating admission → schema validation → validating admission**. Mutating plugins and webhooks run one after another and may change the object; validating ones run in parallel and may only accept or reject. One rejection rejects the request.

| Built-in plugin | Does |
|-----------------|------|
| `NamespaceLifecycle` | No new objects in a terminating or missing namespace; protects system namespaces |
| `ServiceAccount` | Adds the default ServiceAccount and token volume |
| `LimitRanger`, `ResourceQuota` | Apply LimitRange defaults; enforce quotas |
| `PodSecurity` | Pod Security Admission |
| `NodeRestriction` | Limits kubelets to their own node and pods |
| `AlwaysPullImages` | Forces `imagePullPolicy: Always` |
| `DenyServiceExternalIPs` | Rejects new use of Service `externalIPs` |
| `EventRateLimit` | Limits event floods |
| `ImagePolicyWebhook` | Asks an external service whether an image may run |
| `MutatingAdmissionWebhook`, `ValidatingAdmissionWebhook` | Call your webhooks |

**Webhook configuration fields** (`MutatingWebhookConfiguration`, `ValidatingWebhookConfiguration`):

| Field | Meaning |
|-------|---------|
| `rules` | Which operations, API groups and resources are sent |
| `namespaceSelector`, `objectSelector`, `matchConditions` | Narrow the scope; `matchConditions` are CEL expressions |
| `failurePolicy` | `Fail` (default): reject when the webhook errors or times out. `Ignore`: admit |
| `timeoutSeconds` | Default 10, maximum 30 |
| `sideEffects` | Must be `None` or `NoneOnDryRun` |
| `clientConfig.caBundle` | The CA the API server uses to verify the webhook; the call is always HTTPS |
| `reinvocationPolicy` | Mutating only: run again if a later plugin changed the object |

**ValidatingAdmissionPolicy** is validation inside the API server, written in **CEL**, with no webhook to run. A `ValidatingAdmissionPolicy` holds the expressions; a `ValidatingAdmissionPolicyBinding` says where it applies and with which `validationActions` (`Deny`, `Warn`, `Audit`); parameters can come from another resource.

| | Kyverno | OPA Gatekeeper |
|-|---------|----------------|
| Policy language | YAML patterns and CEL; no new language | Rego (and CEL) |
| Objects | `ClusterPolicy`, `Policy` | `ConstraintTemplate` (the logic) and a Constraint (where and with which parameters) |
| Can do | Validate, mutate, generate resources, verify image signatures, clean up | Validate, mutate, use external data |
| Non-blocking mode | Audit | `enforcementAction: dryrun` or `warn` |
| Existing objects | Background scans, policy reports | Periodic audit, violations in the Constraint status |

OPA is a general policy engine; Gatekeeper is its Kubernetes admission controller.

**Trap:** admission control sees writes only, and only at the moment of the request. Objects that existed before a policy was added are not rejected; background scans or audits report them.

**Trap:** a webhook that matches pods in `kube-system` with `failurePolicy: Fail` can stop the cluster from repairing itself when the webhook is down, including the webhook's own pods.

**Trap:** Pod Security Admission, ValidatingAdmissionPolicy and validating webhooks cannot change objects. Setting a default value needs a mutating step.

### 5.4 Observability and runtime detection

| Question | Source |
|----------|--------|
| Who changed this object, and from where? | API server audit log |
| What did a process inside a container do? | Runtime detection on system calls: Falco, Tetragon, Tracee |
| Which pod talked to which address? | Network flow logs from the CNI plugin (for example Hubble) |
| What did the application report? | Container logs |
| Is something using unusual resources? Are 401 and 403 responses rising? | Metrics (Prometheus) |
| What happened in the cloud account? | The provider's audit trail |

**Falco** (CNCF graduated)

- Reads system calls through a kernel driver (an eBPF probe or a kernel module) and can take other event streams through plugins, such as Kubernetes audit events.
- Runs as a DaemonSet, because it must see every node's kernel.
- A rule has `rule`, `desc`, `condition`, `output`, `priority` and `tags`; **macros** and **lists** are reusable parts of conditions.
- It **detects and alerts**. It does not block. Falcosidekick forwards alerts to chat, a SIEM or a response function.

```yaml
- rule: Terminal shell in container
  desc: A shell was started inside a container with a terminal attached
  condition: spawned_process and container and shell_procs and proc.tty != 0
  output: Shell in container (user=%user.name container=%container.name cmd=%proc.cmdline)
  priority: NOTICE
```

Tetragon and KubeArmor can also **enforce** (kill a process, deny an action) from the kernel.

Send logs and alerts to a central system outside the cluster, with retention and protection against change.

**Trap:** "prevent" in a question rules out Falco. "Detect at runtime" rules out image scanners and admission controllers.

**Trap:** the audit log shows the `exec` request (who opened a shell in which pod), not the commands typed afterwards. Those are system calls, which runtime detection sees.

### 5.5 Service mesh

A mesh puts a proxy in front of every workload (a sidecar, or a shared per-node proxy in sidecar-less modes) and a control plane that configures the proxies and issues their certificates.

- **mTLS:** both sides present certificates. This gives encryption **and** identity for both ends, with no change to application code.
- **Identity** comes from the ServiceAccount, as a **SPIFFE ID**: `spiffe://<trust-domain>/ns/<namespace>/sa/<serviceaccount>`. The certificate that carries it is an **SVID**. SPIRE is the reference implementation of SPIFFE.
- Certificates are short-lived and rotated automatically by the mesh's CA.
- **Authorization policies** decide which identity may call which service, down to HTTP method and path.

| Istio resource | Purpose | Values to know |
|----------------|---------|----------------|
| `PeerAuthentication` | Whether workloads accept mTLS | `STRICT` (mTLS only), `PERMISSIVE` (mTLS and plain text), `DISABLE` |
| `AuthorizationPolicy` | Who may call what | Actions `ALLOW`, `DENY`, `CUSTOM` |
| `RequestAuthentication` | Validates end-user JWTs | — |

Linkerd enables mTLS between meshed pods by default and has its own authorization policy resources.

| | NetworkPolicy | Mesh authorization |
|-|---------------|--------------------|
| Layer | 3 and 4 | 7 |
| Identity | Pod labels and IP addresses | Cryptographic workload identity |
| Enforced by | The CNI plugin, outside the pod | The proxy, usually inside the pod |
| Encrypts | No | Yes (mTLS) |

**Trap:** `PERMISSIVE` still accepts plain text. It is for migration; only `STRICT` guarantees encryption.

**Trap:** mTLS without authorization policies means every meshed workload can still call every other, now encrypted. Authentication is not authorization.

**Trap:** a mesh does not replace NetworkPolicy. A compromised container may bypass its sidecar; a policy enforced on the node still holds. Use both.

### 5.6 PKI

A kubeadm cluster has **three CAs** and one key pair, all under `/etc/kubernetes/pki`:

| File | Purpose |
|------|---------|
| `ca.crt`, `ca.key` | Cluster CA: signs API server, kubelet and user certificates |
| `apiserver.crt` | API server serving certificate; its SANs must contain every name and address clients use |
| `apiserver-kubelet-client.crt` | The API server's client certificate towards kubelets |
| `apiserver-etcd-client.crt` | The API server's client certificate towards etcd |
| `etcd/ca.crt`, `etcd/server.crt`, `etcd/peer.crt` | The separate etcd CA and etcd's certificates |
| `front-proxy-ca.crt`, `front-proxy-client.crt` | For the aggregation layer (extension API servers) |
| `sa.key`, `sa.pub` | Key pair that signs and verifies ServiceAccount tokens. **Not a certificate** |

- **Lifetimes (kubeadm):** CA certificates 10 years, all others 1 year.
- `kubeadm certs check-expiration` lists them; `kubeadm certs renew all` renews them (then restart the control plane static pods). An upgrade with kubeadm also renews them.
- The **kubelet client certificate** rotates by itself (`rotateCertificates: true`) and lives in `/var/lib/kubelet/pki/`.
- In a client certificate, `CN` is the user and `O` the groups. A certificate with `O=system:masters` is unrestricted and irrevocable.
- **CertificateSigningRequest API:** a `signerName` says which signer is asked, for example `kubernetes.io/kube-apiserver-client` (users), `kubernetes.io/kube-apiserver-client-kubelet` (kubelet client, approved automatically) and `kubernetes.io/kubelet-serving` (not approved automatically). `kubectl certificate approve` or `deny`.
- **No revocation:** Kubernetes checks neither CRLs nor OCSP. The answers are short lifetimes, removing RBAC bindings, or replacing the CA.
- **cert-manager** issues and renews certificates for workloads and ingress (`Issuer`, `ClusterIssuer`, `Certificate`), for example from Let's Encrypt through ACME.

**Trap:** whoever reads `ca.key` can create any identity, including a cluster-admin, and nothing in the audit log shows the certificate being made.

**Trap:** an expired API server certificate breaks `kubectl`; expired kubelet certificates make nodes `NotReady`. Clusters that are never upgraded hit this after one year.

### 5.7 Connectivity

| Way in | Exposure | Notes |
|--------|----------|-------|
| `ClusterIP` | Inside the cluster only | The default |
| `NodePort` | A port (30000–32767) on **every** node | Needs node firewalling |
| `LoadBalancer` | A cloud load balancer, often public | `loadBalancerSourceRanges` restricts client addresses; an annotation makes it internal |
| Ingress | HTTP and HTTPS through an ingress controller | TLS from a `kubernetes.io/tls` Secret in the Ingress's namespace |
| Gateway API | Like Ingress, with roles | `GatewayClass` (infrastructure provider), `Gateway` (cluster operator), `HTTPRoute` (application team); `ReferenceGrant` permits cross-namespace references |

| TLS at the edge | Where it is decrypted | In-cluster hop |
|-----------------|-----------------------|----------------|
| Termination (edge) | At the ingress controller | Plain text |
| Re-encryption | At the controller, then encrypted again | TLS |
| Passthrough | At the pod | TLS end to end; no layer 7 routing or WAF |

- An **ingress controller** is a high-value target: it faces the internet, and it can usually read TLS Secrets in all namespaces. Keep it patched and restrict risky annotations.
- **Egress:** default-deny egress policies, then allow by destination; an egress gateway or NAT gives outbound traffic a fixed, auditable path; DNS-name rules need the CNI plugin's own policy types.
- **The API server:** private endpoint or source address allow-list; node ports 10250 and 2379 never reachable from outside.
- `kubectl port-forward` and `kubectl proxy` tunnel through the API server and bypass NetworkPolicy from the user's side; they are controlled by RBAC (`pods/portforward`).

**Trap:** an Ingress routes HTTP and HTTPS only. It is not a firewall, and it does not restrict traffic between pods.

**Trap:** a NodePort is open on all nodes, including nodes that run no pod of that Service.

### Check yourself

- An image is signed with Cosign in CI. A developer pushes an unsigned image with the same repository name and deploys it. Nothing stops it. What is missing? — **Answer:** Verification at admission. A policy (Kyverno `verifyImages`, the Sigstore policy controller, Gatekeeper with Ratify) must reject images without a valid signature from the expected identity.
- What do Fulcio and Rekor each contribute to keyless signing? — **Answer:** Fulcio is the certificate authority that issues a short-lived signing certificate bound to an OIDC identity. Rekor is the transparency log that records the signature, so it can be verified after the certificate has expired.
- Two teams share nodes. Team A's private image is cached on a node. How can team B run it without credentials, and which admission plugin prevents that? — **Answer:** A pod with that image name and `imagePullPolicy: IfNotPresent` starts from the node's cache without contacting the registry. `AlwaysPullImages` forces a registry check with the pod's own credentials.
- A Kyverno policy in enforce mode requiring non-root is installed today. Fifty existing Deployments violate it. What happens to their running pods, and how do you find them? — **Answer:** Nothing happens to them; admission only checks new requests. Background scanning lists them in policy reports. They will be rejected the next time their pods are recreated.
- A request is refused by RBAC. Does a validating webhook see it? Does the audit log? — **Answer:** The webhook does not, because authorization comes before admission. The audit log does: the event records the user and the `403` response.
- Istio is installed with `PeerAuthentication` in `PERMISSIVE` mode and no AuthorizationPolicy. A pod outside the mesh calls a meshed service over plain HTTP. Does it work? — **Answer:** Yes. Permissive mode accepts plain text, and without an authorization policy nothing restricts callers. `STRICT` plus an `ALLOW` policy is needed.
- Which request does Falco see and the audit log not: `kubectl exec` into a pod, or `curl` being run inside that shell? — **Answer:** The `curl`. The exec request goes through the API server and is audited; the commands run afterwards are system calls on the node, visible only to runtime detection.
- A cluster installed with kubeadm thirteen months ago, never upgraded, stops answering `kubectl`. What is the likely cause, and which two commands deal with it? — **Answer:** The one-year control plane certificates expired. `kubeadm certs check-expiration` confirms it and `kubeadm certs renew all` renews them, followed by a restart of the control plane pods.
- An Ingress terminates TLS with a certificate from cert-manager. An auditor requires encryption "in transit everywhere". Is the requirement met? — **Answer:** No. Traffic from the ingress controller to the pods is plain text. Use re-encryption to a TLS backend, passthrough, a service mesh with strict mTLS, or encryption in the CNI plugin.

---

## Part 6 — Compliance and Security Frameworks (10%, 12 min)

Official topics: compliance frameworks, threat modelling frameworks, supply chain compliance, automation and tooling.

### 6.1 Compliance frameworks

| Name | Kind | What to remember |
|------|------|------------------|
| CIS Benchmarks | Prescriptive configuration benchmark, from the Center for Internet Security | A CIS Kubernetes Benchmark and separate ones for EKS, GKE, AKS and others. **Level 1**: sensible, low impact. **Level 2**: stricter, may reduce functionality. Checks are automated or manual |
| NSA/CISA Kubernetes Hardening Guide | Government guidance | Pod security, network separation, authentication and authorization, audit logging, upgrades |
| NIST SP 800-190 | Guidance | *Application Container Security Guide*: risks and countermeasures for images, registries, orchestrators, containers and host OS |
| NIST SP 800-53 | Control catalogue | The base for US federal systems; FedRAMP builds on it |
| NIST Cybersecurity Framework | Risk framework | Functions: Govern, Identify, Protect, Detect, Respond, Recover |
| PCI DSS | Industry standard (contractual) | For anyone handling payment card data: segmentation, encryption, access control, logging |
| SOC 2 | Audit report by an independent auditor (AICPA) | Trust Services Criteria: security, availability, processing integrity, confidentiality, privacy. **Type I**: design at a point in time. **Type II**: operation over a period |
| ISO/IEC 27001 | Certifiable standard | An information security management system |
| HIPAA | US law | Health information |
| GDPR | EU law | Personal data of people in the EU, wherever the company is. Breach notification within 72 hours; fines up to 4% of worldwide annual turnover or €20 million |
| OWASP Kubernetes Top 10 | Awareness list | Insecure workload configuration, supply chain, overly permissive RBAC, missing policy enforcement, inadequate logging, broken authentication, missing network segmentation, secrets management failures, misconfigured components, outdated components |

**Trap:** CIS Benchmarks and the NSA/CISA guide tell you *how to configure*. PCI DSS, SOC 2, HIPAA and GDPR tell you *what you must achieve* and leave the how to you. A question about "which flag" points to CIS.

**Trap:** SOC 2 is a report, not a certificate. GDPR and HIPAA are laws; PCI DSS is not a law.

**Trap:** a provider's compliance covers the provider's part. Running on a PCI-compliant managed service does not make your workloads compliant. And compliant does not mean secure: a benchmark is a minimum.

### 6.2 Threat modelling frameworks

| Framework | What it is | Use it to |
|-----------|------------|-----------|
| STRIDE | Six categories of threat (section 4.1) | Find what can go wrong in a design, per component and data flow |
| MITRE ATT&CK | A knowledge base of tactics and techniques seen in real attacks, with a Containers matrix | Check detection coverage, describe incidents, plan red-team work |
| Microsoft Threat Matrix for Kubernetes | The same style, written specifically for Kubernetes | The same, with Kubernetes technique names |
| DREAD | Risk scoring: Damage, Reproducibility, Exploitability, Affected users, Discoverability | Rank threats |
| PASTA | A seven-stage, risk-centred process | Tie threats to business impact |
| Attack trees | A goal at the root, ways to reach it as branches | Reason about paths and where one control cuts many |

In ATT&CK a **tactic** is the attacker's goal (the why), a **technique** is how it is done, and a **procedure** is one concrete implementation.

| Tactic | Kubernetes example |
|--------|--------------------|
| Initial Access | Exposed dashboard, vulnerable public application, stolen kubeconfig, compromised image in a registry |
| Execution | `kubectl exec`, a new container, an application exploit |
| Persistence | Backdoor container, CronJob, static pod, writable `hostPath` |
| Privilege Escalation | Privileged container, `hostPath` mount, cluster-admin binding |
| Defense Evasion | Deleting events and logs, a pod name that imitates a system pod |
| Credential Access | Listing Secrets, reading ServiceAccount tokens, the metadata API |
| Discovery | Querying the API server, scanning the pod network, the kubelet API |
| Lateral Movement | Using a stolen token against other namespaces, moving from pod to node to cloud |
| Impact | Cryptomining (resource hijacking), data destruction, denial of service |

Recent ATT&CK versions rename Defense Evasion and split it into Stealth and Defense Impairment; older material and most exam questions still say Defense Evasion.

| Term | Meaning |
|------|---------|
| CVE | An identifier for one publicly known vulnerability |
| CVSS | A severity score from 0 to 10: Low 0.1–3.9, Medium 4.0–6.9, High 7.0–8.9, Critical 9.0–10.0 |
| CWE | A type of weakness (for example "improper input validation") |
| EPSS | An estimate of the probability that a CVE will be exploited |
| KEV | CISA's list of vulnerabilities known to be exploited |

**Trap:** STRIDE is used at design time on *your* system; ATT&CK describes what attackers *have done*. STRIDE has categories; ATT&CK has tactics and techniques.

**Trap:** CVSS says how bad a flaw is, not how likely it is to be used. Prioritise with exploitation data (EPSS, KEV) and reachability as well.

### 6.3 Supply chain compliance

**SLSA** (Supply-chain Levels for Software Artifacts, "salsa") grades how much you can trust the way an artifact was built.

| Build level | Requires | Protects against |
|-------------|----------|------------------|
| L0 | Nothing | — |
| L1 | Provenance exists: a record of how the artifact was built | Mistakes, missing documentation |
| L2 | A hosted build platform that generates and **signs** the provenance | Tampering after the build |
| L3 | A hardened build platform: builds isolated from each other, signing keys out of reach of build steps | Tampering during the build, forged provenance |

The original draft (v0.1) had four levels; the current specification has a Build track from L0 to L3 and, in newer versions, a separate Source track.

**in-toto** makes the whole chain verifiable:

- A **layout**, signed by the project owner, lists the steps of the supply chain and who (which **functionary**) may perform each.
- Each step produces signed **link** metadata: what went in (materials) and what came out (products).
- Verification checks the final product against the layout and the links.
- The **in-toto attestation format** is the common envelope for supply chain statements: a *subject* (the artifact and its digest), a *predicate type* and a *predicate*. SLSA provenance, SBOMs and vulnerability scan results are all predicates.

Related names: **Sigstore** (signing), **TUF** (secure update distribution), **NIST SSDF** (SP 800-218, secure development practices), **US Executive Order 14028** (pushed SBOMs for software sold to the US government), **OpenSSF Scorecard** (automated checks on open-source projects).

**Trap:** a SLSA level describes the integrity of the *build process*. It says nothing about vulnerabilities or code quality.

**Trap:** provenance is *how and where it was built*; an SBOM is *what it contains*. SLSA requires provenance, not an SBOM.

**Trap:** SLSA is a framework of requirements, in-toto is a framework for producing and verifying the evidence, Sigstore is tooling for signatures. They work together and are not alternatives.

### 6.4 Automation and tooling

| Tool | Checks | Against | Runs |
|------|--------|---------|------|
| kube-bench | Node and control plane configuration: flags, file permissions | CIS Kubernetes Benchmark | On each node, as a Job or binary. Reports `PASS`, `FAIL`, `WARN`, `INFO` |
| kubescape | Cluster, manifests, Helm charts, images | NSA/CISA, MITRE ATT&CK, CIS frameworks | CLI, CI, or an in-cluster operator; gives a risk score |
| Trivy | Images, filesystems, repositories, IaC and manifests, secrets, licences, clusters | CVE databases and misconfiguration rules | CLI and CI; also generates SBOMs |
| Trivy Operator | Running workloads, continuously | The same | In the cluster; writes reports as custom resources such as `VulnerabilityReport`, `ConfigAuditReport`, `RbacAssessmentReport`, `ExposedSecretReport`, `ClusterComplianceReport` |
| Checkov, KubeLinter, kubesec, Polaris | Manifests and IaC | Best-practice rules | CI |
| Kyverno, Gatekeeper | Objects at admission and in the background | Your policies | In the cluster |
| Falco | Runtime behaviour | Rules on system calls and events | DaemonSet |
| Cosign | Signatures and attestations | Your trust policy | CI and admission |

**Policy as code:** policies are files in Git, reviewed and tested like code, and applied at three points: in CI against manifests (`kyverno apply`, `conftest`, `gator test`), at admission, and in background audits. The same policy at all three gives early feedback, enforcement and evidence.

**Continuous compliance:** scan on a schedule, store the reports, alert on drift, and keep the evidence for auditors. A one-off scan before an audit is not compliance.

**Trap:** kube-bench does not look at images or CVEs, and it does not fix anything. On a managed cluster it can check worker nodes only, because you cannot reach the control plane.

**Trap:** match the tool to the phase: Trivy and Checkov before deployment, Kyverno and Gatekeeper at admission, Trivy Operator and kubescape for what is running, Falco for behaviour.

### Check yourself

- An auditor asks whether the API server runs with `--anonymous-auth=false` and whether `/etc/kubernetes/manifests` files have mode `600`. Which framework contains checks like these, and which tool automates them? — **Answer:** The CIS Kubernetes Benchmark, automated by kube-bench.
- A company based in the United States stores names and addresses of customers in France in a Kubernetes cluster in Virginia. Does GDPR apply? — **Answer:** Yes. It applies to the personal data of people in the EU, wherever the company and the servers are.
- What is the difference between a SOC 2 Type I and a Type II report? — **Answer:** Type I assesses whether controls are suitably designed at a point in time. Type II assesses whether they operated effectively over a period, usually several months.
- An attacker lists Secrets with a stolen token and then uses a database password found there against another namespace. Name the two ATT&CK tactics. — **Answer:** Credential Access, then Lateral Movement.
- A build pipeline on a hosted CI service produces signed provenance, but build jobs can read the signing key from the runner. Which SLSA Build level is reached at most? — **Answer:** L2. L3 requires that the signing material is not accessible to the build steps and that builds are isolated from each other.
- Which document tells a consumer that a CVE reported by their scanner does not affect the product, and which tells them what packages are inside? — **Answer:** A VEX document, and an SBOM.
- A team wants every running workload rescanned daily for new CVEs, with results visible through `kubectl`. Which tool, and in what form are results stored? — **Answer:** Trivy Operator. It writes `VulnerabilityReport` custom resources (and others for configuration and RBAC) next to the workloads.
- In an in-toto supply chain, what does the layout contain and who signs it, as opposed to link metadata? — **Answer:** The layout defines the expected steps and the keys of the functionaries allowed to perform them, and is signed by the project owner. Link metadata is the signed evidence of one step (its materials and products), produced by the functionary who ran it.

---

## Part 7 — Last-minute sheet (7 min)

### Which control for which problem

- Who are you: **authentication** (certificates, tokens, OIDC). What may you do: **RBAC**. Is this object acceptable: **admission**. What happened: **audit log**.
- How privileged a pod may be: **Pod Security Admission** (labels on the namespace).
- Who may talk to whom: **NetworkPolicy** (layers 3 and 4, by the CNI plugin). With identity and encryption: **service mesh** (mTLS, layer 7).
- Secrets on the etcd disk: **EncryptionConfiguration**, best with **KMS**. Secrets out of Git: **Sealed Secrets** or an external store.
- What is in the image: **SBOM**. Who published it: **signature** (Cosign). How it was built: **provenance** (SLSA). Known flaws: **scanner** (Trivy).
- Node configuration against CIS: **kube-bench**. Cluster against NSA or MITRE: **kubescape**. Behaviour at runtime: **Falco**.
- Kernel isolation for untrusted code: **RuntimeClass** with gVisor or Kata.
- Noisy or hostile neighbour: **limits, LimitRange, ResourceQuota, API Priority and Fairness**.

### Pairs that get confused

| This | Not that |
|------|----------|
| Authentication fails → `401` | Authorization fails → `403` |
| Node authorizer → what a kubelet may read | NodeRestriction → what a kubelet may write |
| Mutating admission → first, may change | Validating admission → last, accept or reject |
| `failurePolicy: Fail` → safe, can block the cluster | `Ignore` → available, can be bypassed |
| Baseline → blocks known escalations, root allowed | Restricted → non-root, drop ALL, seccomp set |
| PSA `enforce` → pods only | `audit` and `warn` → workload resources too |
| Role + RoleBinding → namespace | ClusterRole + RoleBinding → still that namespace only |
| `escalate` → write a stronger role | `bind` → bind a stronger role |
| `runAsNonRoot` → checks | `runAsUser` → sets |
| seccomp → system call filter | AppArmor, SELinux → mandatory access control |
| gVisor → user-space kernel | Kata → VM with guest kernel |
| Encryption at rest → the etcd disk | TLS → the wire; RBAC → the API |
| `identity` first → nothing encrypted | `identity` last → old plain data still readable |
| `Metadata` → no bodies | `Request` → request body; `RequestResponse` → both |
| NetworkPolicy → restricts, no encryption | mTLS → encrypts and identifies, no restriction by itself |
| `PERMISSIVE` → plain text still accepted | `STRICT` → mTLS only |
| Sealed Secrets → safe in Git | Encryption at rest → safe in etcd |
| CSI driver for secrets → mounted, no Secret object | External Secrets Operator → creates Secret objects |
| SBOM → contents | Provenance → how it was built |
| Signature → origin and integrity | Scan → known vulnerabilities |
| SLSA → requirements and levels | in-toto → attestations and verification |
| STRIDE → threat categories at design time | ATT&CK → observed tactics and techniques |
| CVE → identifier | CVSS → severity score |
| CIS Benchmark → how to configure | PCI DSS, SOC 2, GDPR → what to achieve |
| kube-bench → CIS, node configuration | Trivy → CVEs and misconfigurations |
| Falco → detects at runtime | Kyverno, Gatekeeper → prevent at admission |
| Kyverno → YAML policies, can generate and verify images | Gatekeeper → Rego, ConstraintTemplate and Constraint |
| ResourceQuota → namespace totals | LimitRange → per container, with defaults |
| Tag → can move | Digest → fixed content |

### Numbers and names

- Ports: API server 6443; etcd 2379 (client), 2380 (peer); kubelet 10250, read-only 10255; controller manager 10257; scheduler 10259; NodePort 30000–32767.
- Metadata API: `169.254.169.254`.
- kubeadm certificates: CA 10 years, others 1 year. Projected ServiceAccount token: 1 hour by default.
- Webhook timeout: default 10 seconds, maximum 30. Secret size: 1 MiB. etcd default storage quota: 2 GiB.
- Paths: `/etc/kubernetes/manifests` (static pods), `/etc/kubernetes/pki` (certificates), `/var/lib/etcd`, `/var/lib/kubelet/config.yaml`, `/var/run/secrets/kubernetes.io/serviceaccount/token`.
- PSA labels: `pod-security.kubernetes.io/<enforce, audit or warn>` and `…-version`. Exemptions: usernames, runtime classes, namespaces.
- Audit levels: None, Metadata, Request, RequestResponse. Stages: RequestReceived, ResponseStarted, ResponseComplete, Panic.
- Encryption providers: identity, aescbc, aesgcm, secretbox, kms.
- STRIDE: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege.
- 4Cs: Cloud, Cluster, Container, Code. Lifecycle: Develop, Distribute, Deploy, Runtime.
- SLSA Build levels: L0 to L3. SBOM formats: SPDX, CycloneDX. Sigstore: Cosign, Fulcio, Rekor.
- CVSS: Low under 4, Medium 4.0–6.9, High 7.0–8.9, Critical 9.0 and above.
- GDPR: 72 hours to report a breach. SOC 2: five Trust Services Criteria.

### In the exam

- Read the last sentence first, then look for the word that narrows it: "prevent" or "detect", "at rest" or "in transit", "namespace" or "cluster", "first", "best", "NOT".
- When two options are both true statements, choose the one that acts at the layer the question names.
- Remove options that belong to another phase: a runtime tool for a build problem, an admission control for a read request.
- An option that says a setting "encrypts", "revokes" or "blocks" is wrong more often than right. Kubernetes cannot revoke certificates, base64 is not encryption, and detection tools do not block.
- No penalty for a wrong answer. Flag, guess, and come back. 90 seconds per question on average.

After this page, take a timed mock test in the dashboard and reread the parts where you lost marks.
