# KCSA Study Guide

**Kubernetes and Cloud Native Security Associate** — 60 multiple-choice questions, 90 minutes,
online proctored, pass mark 75%. Conceptual, not hands-on, but questions assume you can read
manifests and recognise security-relevant flags.

> Domains and weights follow the current official outline. Confirm at
> <https://github.com/cncf/curriculum> before the exam.

| Domain | Weight | Covered in this guide | Suggested weeks |
|--------|-------:|-----------------------|-----------------|
| Overview of Cloud Native Security | 14% | §1 | 1 |
| Kubernetes Cluster Component Security | 22% | §2, §6, §9 | 1–2 |
| Kubernetes Security Fundamentals | 22% | §2 (authentication), §3, §4, §5, §6 (secrets), §7 | 2–3 |
| Kubernetes Threat Model | 16% | §8 | 3–4 |
| Platform Security | 16% | §6 (images), §9 | 4 |
| Compliance and Security Frameworks | 10% | §7 (tooling), §8 | 4 |

The sections below are organised by topic rather than by domain, because several topics (RBAC,
admission, images) are examined from more than one angle.

## 1. Cloud native security standards and principles

- **The 4Cs:** Cloud → Cluster → Container → Code. Each layer depends on the ones outside it; you
  cannot fix a compromised cloud account with good application code.
- **Shared responsibility:** with a managed service (EKS, GKE, AKS) the provider secures the control
  plane; you still own workloads, RBAC, network policy and, usually, node configuration.
- **Principles:** defense in depth, least privilege, zero trust (authenticate and authorize every
  request; network location grants nothing), separation of duties.
- **Isolation levels:** namespace (soft), node pools, sandboxed runtimes (gVisor, Kata), separate
  clusters (hard).

## 2. Cluster protection

### API request flow

```
Request → Authentication → Authorization → Mutating admission → Schema validation → Validating admission → etcd
```

- **Authentication:** X.509 client certificates, ServiceAccount tokens (bound, short-lived,
  projected), OIDC. Kubernetes has no user objects. Anonymous access is **on by default**: a
  request with no credentials becomes `system:anonymous` and normally gets a `403`; a request
  with invalid credentials gets a `401` and is never treated as anonymous.
- **Authorization modes:** `Node`, `RBAC` (standard), `Webhook`, ABAC (legacy). Never
  `AlwaysAllow`. The first authorizer that allows or denies decides; RBAC never denies, and
  `system:masters` bypasses authorization altogether.
- **Admission:** built-in controllers (`PodSecurity` is on by default, `NodeRestriction` is
  not), webhooks, `ValidatingAdmissionPolicy` (CEL, in-process). Admission never sees read
  requests and does not re-check existing objects.
- **Outside the API server:** static pod manifests, the kubelet API (10250), etcd and the
  container runtime socket are not covered by authentication, authorization, admission or the
  audit log of the API server.

### Component hardening

| Component | Key settings |
|-----------|--------------|
| kube-apiserver | `--anonymous-auth=false`, `--authorization-mode=Node,RBAC`, audit logging on, `--encryption-provider-config` set, `NodeRestriction` enabled |
| etcd | Client and peer TLS, reachable only from the API server, encryption at rest (configured on the API server; first provider encrypts; prefer KMS v2), backed-up and access-controlled data dir |
| kubelet | `--anonymous-auth=false`, `--authorization-mode=Webhook` (its own defaults are anonymous access and `AlwaysAllow`), read-only port (10255) disabled, certificate rotation |
| controller-manager / scheduler | Bind to localhost, profiling off; controller-manager: `--use-service-account-credentials=true` |
| kube-proxy / CNI | Keep patched; the CNI must actually enforce NetworkPolicy |

## 3. RBAC

Four objects: **Role** and **ClusterRole** hold rules (apiGroups, resources, verbs);
**RoleBinding** and **ClusterRoleBinding** attach them to users, groups or ServiceAccounts. RBAC is
additive only — there are no deny rules.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: { name: pod-reader, namespace: dev }
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list", "watch"]
```

**Permissions that amount to privilege escalation:**

| Permission | Why it is dangerous |
|------------|---------------------|
| `*` on verbs or resources | Grants everything, including future resource types |
| `escalate`, `bind` on roles | Grant yourself permissions you do not hold |
| `impersonate` | Act as any user, group or ServiceAccount |
| `create` pods | Mount any Secret or ServiceAccount in the namespace |
| `get`/`list`/`watch` secrets | `list` returns Secret contents too |
| `create` on `serviceaccounts/token` | Mint tokens for more-privileged accounts |
| `nodes/proxy`, `pods/exec` | Run commands in other workloads; even `get` on `nodes/proxy` is not read-only |
| Approve CertificateSigningRequests | Issue a client certificate for any user or group |
| `patch` namespaces | Change or remove Pod Security Admission labels |

The built-in `view` role excludes Secrets (but includes ConfigMaps); `edit` includes Secrets,
`pods/exec` and running pods as any ServiceAccount in the namespace. A RoleBinding that
references a ClusterRole grants it only in the binding's namespace.

Audit with:

```bash
kubectl auth can-i --list --as=system:serviceaccount:dev:ci -n dev
kubectl auth can-i create pods --as=jane -n dev
```

## 4. Pod Security Standards

| Level | Meaning |
|-------|---------|
| **Privileged** | Unrestricted. For trusted system workloads only. |
| **Baseline** | Blocks known privilege escalations: no `privileged`, no host namespaces, no `hostPath`, no host ports, no added capabilities beyond a default list. Still allows root, the default capabilities (including `NET_RAW`) and an unset seccomp profile. |
| **Restricted** | Hardening best practice: adds `runAsNonRoot`, `allowPrivilegeEscalation: false`, drop `ALL` capabilities (only `NET_BIND_SERVICE` may be added), an explicit seccomp profile (`RuntimeDefault` or `Localhost`), a short list of volume types. Does **not** require a read-only root filesystem or resource limits. |

Enforced by **Pod Security Admission** through namespace labels (PodSecurityPolicy was removed in
v1.25):

```bash
kubectl label ns dev \
  pod-security.kubernetes.io/enforce=baseline \
  pod-security.kubernetes.io/warn=restricted \
  pod-security.kubernetes.io/audit=restricted
```

`enforce` rejects pods, `warn` shows a client warning, `audit` annotates the audit log.
`enforce` applies to Pod objects only: a violating Deployment is accepted and its ReplicaSet then
fails to create pods. Pods that already run are not removed when a label is tightened. Anyone
who can `patch` the namespace can change the labels. Pod Security Admission never mutates.

A pod that passes **Restricted**:

```yaml
securityContext:              # pod level
  runAsNonRoot: true
  seccompProfile: { type: RuntimeDefault }
containers:
  - name: app
    image: registry.example.com/app@sha256:…
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true      # not required by Restricted, but recommended
      capabilities: { drop: ["ALL"] }
```

For rules PSA cannot express, use a policy engine: **Kyverno** (YAML policies) or
**OPA Gatekeeper** (Rego).

## 5. Network policies

- Pods are **non-isolated by default** — all traffic is allowed.
- A pod becomes isolated for ingress (or egress) once any policy selecting it lists that direction.
- Policies are additive allow-lists; there is no deny rule and no ordering.
- They only work if the CNI plugin enforces them (Calico, Cilium — not plain Flannel).

Default deny for a namespace, then allow what is needed:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: default-deny, namespace: dev }
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: { name: api-from-web, namespace: dev }
spec:
  podSelector: { matchLabels: { app: api } }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector: { matchLabels: { app: web } }
      ports: [{ protocol: TCP, port: 8080 }]
```

Remember to allow DNS egress (UDP/TCP 53) after a default-deny egress policy. Two selectors in one
`from` entry are ANDed; separate entries are ORed. A policy without `policyTypes` covers ingress
only, unless it has an `egress` section. A connection must be allowed at both ends: the client's
egress and the server's ingress. Traffic from a pod's own node is always allowed, policies
cannot deny, name a Service or a DNS name, or apply cluster-wide, and they do not encrypt.

## 6. Container and workload security

- **Kernel primitives:** namespaces (isolation), cgroups (resource limits), capabilities (split-up
  root privileges), **seccomp** (syscall filtering), **AppArmor / SELinux** (mandatory access
  control).
- **Images:** minimal or distroless base, multi-stage builds, non-root `USER`, pin by digest, scan
  in CI (Trivy, Grype), generate an SBOM (SPDX, CycloneDX), sign and verify (Cosign).
- **Sandboxing:** gVisor (user-space kernel), Kata Containers (lightweight VMs), selected with
  `RuntimeClass`.
- **Secrets:** base64 only by default. Enable encryption at rest (prefer a KMS provider), restrict
  RBAC, prefer mounted files over environment variables, consider an external store. Encryption
  at rest does not stop a reader with RBAC rights or the kubelet of a node that runs the pod.
  Sealed Secrets and the External Secrets Operator still create ordinary Secrets in etcd; the
  Secrets Store CSI Driver mounts values without creating one.
- **ServiceAccounts:** one per workload, `automountServiceAccountToken: false` when the API is not
  needed.
- **Resource controls:** requests/limits, `LimitRange`, `ResourceQuota` to contain denial of service.

## 7. Auditing guide

### API audit logging

Enable on the API server with `--audit-policy-file` and `--audit-log-path` (or a webhook backend).

| Level | Records |
|-------|---------|
| `None` | Nothing |
| `Metadata` | Who, what, when — no bodies |
| `Request` | Metadata + request body |
| `RequestResponse` | Metadata + request and response bodies |

Stages: `RequestReceived`, `ResponseStarted`, `ResponseComplete`, `Panic`. Rules are evaluated top
to bottom; the first match wins. A request that matches no rule is not logged, and without a
policy file nothing is logged. An `exec` appears as one event; the commands typed in the session
do not. Kubernetes Events are not an audit trail (kept for about an hour).

```yaml
apiVersion: audit.k8s.io/v1
kind: Policy
omitStages: ["RequestReceived"]
rules:
  - level: Metadata              # never log Secret contents
    resources: [{ group: "", resources: ["secrets", "configmaps"] }]
  - level: RequestResponse
    verbs: ["create", "update", "patch", "delete"]
    resources: [{ group: "rbac.authorization.k8s.io" }]
  - level: Metadata
```

### Audit tooling

| Tool | Checks |
|------|--------|
| `kube-bench` | Node and control plane config against the CIS Kubernetes Benchmark |
| `kubescape` | Cluster and manifests against NSA-CISA, MITRE ATT&CK, CIS |
| `trivy` | Image vulnerabilities, IaC misconfigurations, cluster scanning, SBOMs |
| `kube-hunter` | Penetration-test style probing (no longer actively developed) |
| `falco` | Runtime detection from syscalls and audit events |
| `cosign` | Image signatures and attestations |

## 8. Threat modelling, operations and compliance

- **STRIDE:** Spoofing, Tampering, Repudiation, Information disclosure, Denial of service,
  Elevation of privilege. Map each to trust boundaries: internet → ingress, pod → API server,
  pod → node, API server → etcd.
- **MITRE ATT&CK for Containers / Kubernetes threat matrix:** initial access → execution →
  persistence → privilege escalation → defense evasion → credential access → discovery → lateral
  movement → impact.
- **Typical attack paths:** exposed dashboard or kubelet; stolen ServiceAccount token; privileged
  pod or `hostPath` mount to escape to the node; reading Secrets from etcd; crypto-mining for impact.
- **Supply chain:** SLSA (build provenance levels: L1 provenance exists, L2 signed by a hosted
  build platform, L3 hardened and isolated builds), SBOM (what is inside), in-toto attestations,
  admission-time signature verification. A signature proves origin and integrity, not the
  absence of vulnerabilities, and a keyless signature is only meaningful when the expected
  signer identity is checked.
- **Compliance frameworks:**

  | Framework | Scope |
  |-----------|-------|
  | CIS Benchmarks | Prescriptive configuration checks |
  | NIST SP 800-190 | Container security guidance |
  | NIST CSF | Identify, Protect, Detect, Respond, Recover (+ Govern in 2.0) |
  | NSA/CISA Kubernetes Hardening Guide | Kubernetes-specific hardening |
  | PCI DSS, SOC 2, HIPAA, GDPR | Industry and regulatory requirements |

- **Incident response:** isolate the workload (NetworkPolicy, cordon the node), preserve evidence
  before deleting pods, rotate exposed credentials, review audit logs, fix the root cause.

## 9. Platform, client and storage security

- **Client security:** a kubeconfig can hold client certificates, keys or tokens. Restrict its file
  permissions, prefer short-lived credentials (OIDC or exec plugins) over static tokens, and never
  commit it. `kubectl create token` issues time-bound ServiceAccount tokens. Client certificates
  cannot be revoked. kubeadm's `super-admin.conf` is in `system:masters`; `admin.conf` gets
  `cluster-admin` through an RBAC binding for the group `kubeadm:cluster-admins`.
- **Storage:** `hostPath` exposes the node filesystem and is forbidden by the Baseline profile.
  Use `fsGroup` and read-only mounts to limit what a pod can do with a volume, and encrypt
  persistent data at the storage layer.
- **PKI:** kubeadm creates three CAs (cluster, etcd, front proxy); the key of any of them gives
  full control. `sa.key` and `sa.pub` are a key pair for signing and verifying ServiceAccount
  tokens, not certificates. CA certificates last 10 years, other certificates 1 year. Rotate
  before expiry (`kubeadm certs check-expiration`, `kubeadm certs renew`). Kubelet client
  certificate requests are approved automatically; serving certificate requests are not.
- **Service mesh:** mutual TLS between workloads gives encryption in transit and a verifiable
  workload identity; authorization policies then say which identity may call which service.
  Strict mTLS without authorization policies still lets every meshed workload call every other.
- **Connectivity:** terminate TLS at the ingress or gateway, expose as little as possible
  (ClusterIP by default), and control egress — including the cloud metadata API at
  `169.254.169.254`, which can hand node credentials to a compromised pod.
- **Observability:** audit logs, runtime detection (Falco) and metrics feed alerting and a SIEM.
- **Admission control** is the enforcement point for all of the above: Pod Security Admission,
  `ValidatingAdmissionPolicy`, Kyverno or OPA Gatekeeper, and image-signature verification.

## Four-week plan

| Week | Focus |
|------|-------|
| 1 | Overview: 4Cs, shared responsibility, principles, isolation. API request flow. |
| 2 | Component security: etcd, kubelet, runtime, pod settings, client and storage. Authentication and RBAC. |
| 3 | Pod Security Standards and Admission, secrets, network policy, audit logging. Threat model: trust boundaries, persistence, DoS, network attackers. |
| 4 | Privilege escalation and data access. Platform security: supply chain, admission, mesh, PKI. Compliance frameworks and tooling. Practice questions. |

## Study resources

- Official curriculum: <https://github.com/cncf/curriculum>
- Exam page: <https://training.linuxfoundation.org/certification/kubernetes-and-cloud-native-security-associate-kcsa/>
- Kubernetes security docs: <https://kubernetes.io/docs/concepts/security/>
- Pod Security Standards: <https://kubernetes.io/docs/concepts/security/pod-security-standards/>
- RBAC good practices: <https://kubernetes.io/docs/concepts/security/rbac-good-practices/>
- CIS Kubernetes Benchmark: <https://www.cisecurity.org/benchmark/kubernetes>
- NSA/CISA Kubernetes Hardening Guide
- CNCF TAG Security — Cloud Native Security Whitepaper: <https://github.com/cncf/tag-security> (repository now archived)
