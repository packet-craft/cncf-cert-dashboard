/*
 * Dockerfile Lab: a "spot the flaw" game about Dockerfile and image security.
 *
 * { intro, ranks, levels }
 *   ranks  — [share of the maximum XP in percent, title], lowest first.
 *   levels — played in order; a level opens when the one before it has at least one star.
 *     key    — used in the URL and for saved results, so do not change it once published.
 *     stage  — heading the level is listed under.
 *     kind   — what the file is: "Dockerfile" or "CI script".
 *     story  — one or two sentences of context. Put facts here that the file cannot show
 *              (for example that the repository has no .dockerignore).
 *     lines  — the file, one string per line. "" is an empty line and cannot be clicked.
 *     flaws  — [{ at, title, why, fix, hint }]
 *              at is a line index (from 0), a list of indexes that all count as this flaw, or
 *              "missing" for something the file lacks. At most one flaw per level is "missing".
 *     notes  — { lineIndex: text } shown when the player flags a line that is fine. Optional;
 *              use it where a clean line looks suspicious.
 *     fixed  — the hardened file, shown after the level.
 *     q      — bonus question: [question, [four options, the FIRST is correct], explanation].
 *
 * Everything is shown as plain text: no Markdown.
 */
DATA.lab = {
  intro: "Each level is a Dockerfile, or a build script, with security problems. Click the lines that are a problem. A wrong click costs a heart, a hint costs XP, and a bonus question follows each level.",
  ranks: [
    [0, "Image Tourist"],
    [20, "Layer Inspector"],
    [45, "Dockerfile Doctor"],
    [70, "Supply Chain Sentinel"],
    [95, "Rootless Legend"]
  ],
  levels: [
    // ---------------------------------------------------------------- Stage 1
    {
      key: "hello-root",
      stage: "Stage 1 · First builds",
      kind: "Dockerfile",
      title: "Hello, root",
      story: "A small Node.js service. It works, it ships, and nobody has looked at the Dockerfile since.",
      lines: [
        "FROM node:latest",
        "WORKDIR /app",
        "COPY package.json package-lock.json ./",
        "RUN npm ci --omit=dev",
        "COPY src ./src",
        "EXPOSE 3000",
        "CMD [\"node\", \"src/server.js\"]"
      ],
      flaws: [
        { at: 0, title: "Base image by the tag latest",
          why: "latest is a moving pointer. Every build may pull a different image, so you cannot say what you shipped, cannot reproduce a build, and pick up whatever lands in that tag.",
          fix: "Pin a specific version, and for production pin the digest: node:22-slim@sha256:<digest>.",
          hint: "Look at how the base image is named." },
        { at: "missing", title: "No USER instruction: the container runs as root",
          why: "Without USER the process runs as UID 0. If the application is compromised, the attacker is root inside the container, which makes every escape and every writable mount worse.",
          fix: "Add USER with a non-root user before CMD. The official Node images ship a user called node; a numeric UID works everywhere.",
          hint: "Something every production Dockerfile should contain is not here at all." }
      ],
      notes: {
        3: "npm ci installs exactly what the lockfile says, and --omit=dev leaves development packages out. This is the careful way.",
        5: "EXPOSE is documentation only, and 3000 is an unprivileged port. Nothing wrong here."
      },
      fixed: [
        "FROM node:22-slim@sha256:<digest>",
        "WORKDIR /app",
        "COPY package.json package-lock.json ./",
        "RUN npm ci --omit=dev",
        "COPY src ./src",
        "EXPOSE 3000",
        "USER node",
        "CMD [\"node\", \"src/server.js\"]"
      ],
      q: ["Which reference pins a base image most strongly?",
        ["node@sha256:<digest>", "node:22", "node:22.11.0-slim", "node:lts"],
        "Every tag can be moved to other content, even a full version tag. Only a digest names exact bytes. Keeping the tag next to it, as in node:22-slim@sha256:<digest>, is for human readers."]
    },
    {
      key: "password-in-the-file",
      stage: "Stage 1 · First builds",
      kind: "Dockerfile",
      title: "The password in the file",
      story: "The service needs a database password at run time and a token for the private package index at build time.",
      lines: [
        "FROM python:3.12-slim",
        "ENV DB_PASSWORD=S3cr3t-Pa55",
        "ARG PIP_TOKEN",
        "WORKDIR /app",
        "COPY requirements.txt .",
        "RUN pip install --no-cache-dir \\",
        "    --index-url https://ci:${PIP_TOKEN}@pypi.example.com/simple \\",
        "    -r requirements.txt",
        "COPY app/ ./app/",
        "USER 10001",
        "CMD [\"python\", \"-m\", \"app\"]"
      ],
      flaws: [
        { at: 1, title: "Secret in ENV",
          why: "ENV values are stored in the image configuration. Anyone who can pull the image reads them with docker inspect or docker history, and every process in the container gets them.",
          fix: "Give run-time secrets to the container when it starts: a Kubernetes Secret mounted as a file, or an external secret store.",
          hint: "One line bakes a credential into the image for good." },
        { at: [2, 5, 6, 7], title: "Build secret passed as a build argument",
          why: "Build arguments are not secret. The value is recorded in the image history for the RUN step that uses it, and it ends up in build logs and caches.",
          fix: "Use a BuildKit secret mount: RUN --mount=type=secret,id=pip_token ... The secret is available to that one command and is never written to a layer.",
          hint: "How does the token for the package index reach the build?" }
      ],
      notes: {
        0: "A version tag on a slim image is a reasonable start. A digest would be stronger, but it is not the problem in this level.",
        9: "A numeric non-root user. Good: Kubernetes can verify a numeric UID against runAsNonRoot."
      },
      fixed: [
        "# syntax=docker/dockerfile:1",
        "FROM python:3.12-slim",
        "WORKDIR /app",
        "COPY requirements.txt .",
        "RUN --mount=type=secret,id=pip_token \\",
        "    pip install --no-cache-dir \\",
        "    --index-url \"https://ci:$(cat /run/secrets/pip_token)@pypi.example.com/simple\" \\",
        "    -r requirements.txt",
        "COPY app/ ./app/",
        "USER 10001",
        "CMD [\"python\", \"-m\", \"app\"]",
        "# DB_PASSWORD comes from a mounted Secret at run time"
      ],
      q: ["A build needs a token to download private packages. How should it get it?",
        ["Through a BuildKit secret mount on the RUN step that needs it", "Through ARG, passed with --build-arg at build time", "Through ENV, removed again with a later ENV instruction", "Through a file that is copied in and deleted in the same Dockerfile"],
        "A secret mount exists only while that one command runs. ARG values show up in the image history, ENV is stored in the image configuration, and a copied file stays in its layer even when a later instruction deletes it."]
    },
    {
      key: "delete-is-not-delete",
      stage: "Stage 1 · First builds",
      kind: "Dockerfile",
      title: "Delete is not delete",
      story: "The build clones a private repository. The author was careful to clean up afterwards.",
      lines: [
        "FROM alpine:3.20",
        "RUN apk add --no-cache git openssh-client",
        "COPY id_ed25519 /root/.ssh/id_ed25519",
        "RUN git clone git@git.example.com:acme/billing.git /src",
        "RUN rm -f /root/.ssh/id_ed25519",
        "RUN adduser -D -u 10001 app",
        "USER 10001",
        "CMD [\"/src/run.sh\"]"
      ],
      flaws: [
        { at: [2, 4], title: "Private key copied into a layer",
          why: "Each instruction makes a layer, and layers are only added, never changed. The rm in a later layer hides the key, but the layer that holds it is still in the image, and anyone who pulls the image can unpack it.",
          fix: "Forward the SSH agent for one step with RUN --mount=type=ssh git clone ..., or clone outside the build. If such an image was ever pushed, treat the key as leaked and replace it.",
          hint: "Removing a file in a later step does not undo an earlier one." }
      ],
      notes: {
        1: "git and an SSH client are needed for the clone, and --no-cache keeps the package index out of the image. Fine for this level.",
        5: "Creating a dedicated user with a fixed UID is what you want.",
        6: "The container runs as a non-root user. Good."
      },
      fixed: [
        "# syntax=docker/dockerfile:1",
        "FROM alpine:3.20",
        "RUN apk add --no-cache git openssh-client",
        "RUN --mount=type=ssh git clone git@git.example.com:acme/billing.git /src",
        "RUN adduser -D -u 10001 app",
        "USER 10001",
        "CMD [\"/src/run.sh\"]",
        "# build with: docker build --ssh default ."
      ],
      q: ["An image with a deleted-but-still-present private key was pushed to a shared registry last month. What is the right reaction?",
        ["Replace the key everywhere it is trusted, then rebuild without it", "Delete the tag from the registry, so the image can no longer be pulled", "Rebuild with the layers squashed and push to the same tag", "Make the repository private and keep using the key"],
        "Once a secret has left your hands you cannot prove who copied it, so it has to be replaced. Deleting, squashing or hiding the image afterwards does not reach the copies that were already pulled."]
    },
    {
      key: "add-venture",
      stage: "Stage 1 · First builds",
      kind: "Dockerfile",
      title: "ADD-venture",
      story: "A base image for internal tools. It installs a monitoring agent and unpacks a release archive that the pipeline built.",
      lines: [
        "FROM debian:12-slim",
        "RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \\",
        "    && rm -rf /var/lib/apt/lists/*",
        "ADD https://downloads.example.com/tools/setup.sh /tmp/setup.sh",
        "RUN sh /tmp/setup.sh",
        "RUN curl -k -fsSL https://get.example.net/agent | sh",
        "ADD release.tar.gz /opt/app/",
        "COPY config/ /opt/app/config/",
        "USER 65532",
        "ENTRYPOINT [\"/opt/app/bin/start\"]"
      ],
      flaws: [
        { at: [3, 4], title: "Remote file added and run without verification",
          why: "ADD with a URL downloads whatever the server returns at build time. Nothing checks that it is the file you reviewed, and it is then executed as root.",
          fix: "Verify what you download: ADD --checksum=sha256:<hash> <url> <dest>, or download with curl and compare against a known checksum before running it.",
          hint: "One file comes from the internet and is trusted blindly." },
        { at: 5, title: "curl piped into a shell, with certificate checks off",
          why: "Piping a download into sh runs unreviewed code as root during the build. The -k flag also turns off TLS verification, so anyone on the network path can swap the script.",
          fix: "Never use -k. Download a pinned version, verify its checksum or signature, then run it; better still, install from a package repository that is signed.",
          hint: "A single flag removes the protection that HTTPS gives." }
      ],
      notes: {
        1: "Update and install in one layer, no recommended extras, and the package lists are removed. This is the tidy pattern.",
        6: "Unpacking a local archive from the build context is the one use ADD is meant for. The archive was built by your own pipeline.",
        8: "65532 is the conventional nonroot UID. Good."
      },
      fixed: [
        "FROM debian:12-slim",
        "RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \\",
        "    && rm -rf /var/lib/apt/lists/*",
        "ADD --checksum=sha256:<hash of the reviewed script> \\",
        "    https://downloads.example.com/tools/setup.sh /tmp/setup.sh",
        "RUN sh /tmp/setup.sh",
        "RUN curl -fsSLo /tmp/agent.deb https://get.example.net/agent_2.4.1_amd64.deb \\",
        "    && echo \"<sha256>  /tmp/agent.deb\" | sha256sum -c - \\",
        "    && dpkg -i /tmp/agent.deb && rm /tmp/agent.deb",
        "ADD release.tar.gz /opt/app/",
        "COPY config/ /opt/app/config/",
        "USER 65532",
        "ENTRYPOINT [\"/opt/app/bin/start\"]"
      ],
      q: ["Why is COPY preferred over ADD for ordinary files?",
        ["COPY only copies from the build context; ADD can also fetch URLs and unpack archives, which is easy to do by accident", "COPY verifies a checksum of each file; ADD does not", "COPY creates no layer; ADD creates one layer per file", "COPY keeps file ownership as root; ADD always makes files world-writable"],
        "ADD has extra behaviour: remote downloads and automatic unpacking of local tar archives. COPY does one predictable thing. Use ADD only when you want exactly that extra behaviour."]
    },

    // ---------------------------------------------------------------- Stage 2
    {
      key: "kitchen-sink",
      stage: "Stage 2 · Leaks and bloat",
      kind: "Dockerfile",
      title: "Everything and the kitchen sink",
      story: "A Go service. The repository has no .dockerignore file, and its root holds a .git directory and a .env file with staging credentials.",
      lines: [
        "FROM golang:1.23",
        "WORKDIR /src",
        "COPY . .",
        "RUN go build -o /usr/local/bin/server ./cmd/server",
        "EXPOSE 8080",
        "USER 10001",
        "ENTRYPOINT [\"/usr/local/bin/server\"]"
      ],
      flaws: [
        { at: 2, title: "The whole build context is copied in",
          why: "With no .dockerignore, COPY . . takes everything: the .git history, the .env file with credentials, local keys and editor files. All of it ships in the image.",
          fix: "Add a .dockerignore that excludes .git, .env and everything the build does not need, and copy only what is required.",
          hint: "Read the story again: what is in the repository?" },
        { at: 0, title: "The build image is also the final image",
          why: "The shipped image holds the Go toolchain, a shell, a package manager and the full source code. That is hundreds of megabytes of tools for an attacker and of packages to patch.",
          fix: "Use a multi-stage build: compile in the golang image, then copy only the binary into a minimal final image such as distroless or scratch.",
          hint: "Does a compiled Go binary need a compiler next to it in production?" }
      ],
      notes: {
        5: "A numeric non-root user. Good.",
        4: "8080 is an unprivileged port, which suits a non-root process."
      },
      fixed: [
        "FROM golang:1.23 AS build",
        "WORKDIR /src",
        "COPY go.mod go.sum ./",
        "RUN go mod download",
        "COPY cmd/ ./cmd/",
        "COPY internal/ ./internal/",
        "RUN CGO_ENABLED=0 go build -o /out/server ./cmd/server",
        "",
        "FROM gcr.io/distroless/static-debian12:nonroot",
        "COPY --from=build /out/server /server",
        "EXPOSE 8080",
        "USER 65532",
        "ENTRYPOINT [\"/server\"]",
        "# plus a .dockerignore with .git, .env and friends"
      ],
      q: ["What does a multi-stage build achieve for security?",
        ["Only what is copied out of the build stage reaches the final image, so compilers, sources and build secrets stay behind", "Each stage is scanned for vulnerabilities before the next one starts", "The stages run in separate user namespaces, so the build cannot run as root", "The final image is signed with the digest of every earlier stage"],
        "Earlier stages are thrown away unless something is copied from them. The final image contains its own base plus the files you chose. Scanning and signing are separate steps that you still have to add."]
    },
    {
      key: "permission-party",
      stage: "Stage 2 · Leaks and bloat",
      kind: "Dockerfile",
      title: "Permission party",
      story: "A static site behind nginx. There were permission errors once, and this Dockerfile made them go away.",
      lines: [
        "FROM nginxinc/nginx-unprivileged:1.27-alpine",
        "USER root",
        "COPY --chown=nginx:nginx site/ /usr/share/nginx/html/",
        "RUN chmod -R 777 /usr/share/nginx/html /etc/nginx",
        "RUN apk add --no-cache sudo \\",
        "    && echo 'nginx ALL=(ALL) NOPASSWD:ALL' >> /etc/sudoers",
        "EXPOSE 8080",
        "USER nginx"
      ],
      flaws: [
        { at: 3, title: "World-writable files and configuration",
          why: "Mode 777 lets any user in the container rewrite the site content and the nginx configuration. A small bug in any process becomes a way to change what the server does.",
          fix: "Leave files owned by root with mode 644 and directories 755. Grant write access only to the few directories that really need it.",
          hint: "A classic way to make permission errors disappear." },
        { at: [4, 5], title: "sudo without a password",
          why: "The image carefully runs as nginx, and then gives nginx a free way back to root. Any code execution as nginx is root in one command.",
          fix: "Do not install sudo in an image. If something needs root, do it at build time, before the final USER.",
          hint: "The non-root user is not as limited as it looks." },
        { at: 2, title: "Content owned by the user the server runs as",
          why: "The process that serves the files can also change them. An attacker who gets code execution in nginx can deface the site or plant scripts that survive until the next deployment.",
          fix: "Copy application files without --chown, so root owns them and the runtime user can only read. This also works with a read-only root filesystem.",
          hint: "Who owns the site files, and who serves them?" }
      ],
      notes: {
        0: "An image that is built to run without root, with a version tag. A good choice of base.",
        1: "Switching to root for build steps is normal, as long as the file switches back before the end.",
        7: "The last USER wins, and it is non-root. Good."
      },
      fixed: [
        "FROM nginxinc/nginx-unprivileged:1.27-alpine",
        "COPY site/ /usr/share/nginx/html/",
        "EXPOSE 8080",
        "USER nginx",
        "# files stay owned by root and readable; nothing is world-writable"
      ],
      q: ["How should application files in an image be owned?",
        ["By root and read-only for the runtime user, with separate writable directories only where needed", "By the runtime user, so the application can update itself", "By root with mode 777, so that every user can use them", "By nobody, with the setuid bit set on the binaries"],
        "The runtime user should be able to read and run the application, not change it. Writable paths should be few and known, ideally volumes, which also lets you run with readOnlyRootFilesystem."]
    },
    {
      key: "package-day",
      stage: "Stage 2 · Leaks and bloat",
      kind: "Dockerfile",
      title: "Package day",
      story: "A Flask application. The team likes to log in to containers to see what is going on.",
      lines: [
        "FROM ubuntu:24.04",
        "RUN apt-get update",
        "RUN apt-get install -y python3 python3-pip vim net-tools tcpdump openssh-server",
        "RUN pip install --break-system-packages --trusted-host pypi.example.com \\",
        "    --index-url http://pypi.example.com/simple flask gunicorn",
        "COPY app.py /app/app.py",
        "EXPOSE 22 8000",
        "USER 10001",
        "CMD [\"gunicorn\", \"--chdir\", \"/app\", \"-b\", \"0.0.0.0:8000\", \"app:app\"]"
      ],
      flaws: [
        { at: 2, title: "Debugging tools and an SSH server in the image",
          why: "tcpdump, net-tools, an editor and sshd are a ready-made toolkit for an attacker, and each package adds vulnerabilities that you have to patch. Containers are debugged from outside, not by logging in.",
          fix: "Install only what the application needs at run time. For debugging use kubectl debug with an ephemeral container, which brings its tools with it.",
          hint: "Which of these packages does a web application need to serve requests?" },
        { at: [3, 4], title: "Packages over plain HTTP, unpinned",
          why: "With http and --trusted-host, pip accepts packages from anyone who can intercept the connection. With no versions or hashes, each build may install different code.",
          fix: "Use an https index, and install from a requirements file with pinned versions and --require-hashes.",
          hint: "Follow the packages: where do they come from, and how is that checked?" },
        { at: 6, title: "SSH port exposed",
          why: "Port 22 advertises a remote login service in an application container. It is a second way in that nothing in the platform manages or audits.",
          fix: "Expose only the application port. Access goes through the orchestrator: kubectl exec and kubectl debug are authenticated, authorised and audited.",
          hint: "One of the published ports does not belong to the application." }
      ],
      notes: {
        1: "A habit worth fixing, though not a hole by itself: update in its own layer gets cached, so later installs may use an old package list. Combine update and install in one RUN.",
        7: "A numeric non-root user. Good.",
        8: "Exec form, unprivileged port, one process. Nothing wrong here."
      },
      fixed: [
        "FROM python:3.12-slim",
        "WORKDIR /app",
        "COPY requirements.txt .",
        "RUN pip install --no-cache-dir --require-hashes -r requirements.txt",
        "COPY app.py .",
        "EXPOSE 8000",
        "USER 10001",
        "CMD [\"gunicorn\", \"-b\", \"0.0.0.0:8000\", \"app:app\"]"
      ],
      q: ["A minimal image has no shell and no tools. How do you debug a pod that runs it?",
        ["With kubectl debug, which adds an ephemeral container that has its own tools", "By adding a shell and tools to the production image, in case they are needed", "By running an SSH server in the image and logging in", "By setting privileged: true on the pod and using kubectl exec"],
        "An ephemeral container shares the pod's namespaces and brings its own image, so the application image can stay minimal. Shipping tools just in case gives them to an attacker as well."]
    },
    {
      key: "trust-issues",
      stage: "Stage 2 · Leaks and bloat",
      kind: "Dockerfile",
      title: "Trust issues",
      story: "Someone found a base image on Docker Hub that makes the build faster. The upstream API had a certificate problem once, and remote debugging is handy.",
      lines: [
        "FROM docker.io/c00ldev99/node-fast:latest",
        "WORKDIR /app",
        "ENV NODE_ENV=production",
        "ENV NODE_TLS_REJECT_UNAUTHORIZED=0",
        "COPY package.json package-lock.json ./",
        "RUN npm install",
        "COPY src ./src",
        "EXPOSE 3000 9229",
        "USER node",
        "CMD [\"node\", \"--inspect=0.0.0.0:9229\", \"src/server.js\"]"
      ],
      flaws: [
        { at: 0, title: "Base image from an unknown publisher",
          why: "Everything in your image sits on top of this one. An unknown account can publish anything under that name, and with latest it can change tomorrow. This is how supply chain attacks get in.",
          fix: "Use official or verified-publisher images, or a base your organisation builds, pinned by digest and scanned.",
          hint: "Who built the first layer of this image?" },
        { at: 3, title: "TLS certificate checks turned off",
          why: "With NODE_TLS_REJECT_UNAUTHORIZED=0 the application accepts any certificate for every outgoing HTTPS call. Anyone on the network path can read and change its traffic.",
          fix: "Remove it. If an internal CA is involved, add its certificate to the image and point NODE_EXTRA_CA_CERTS at it.",
          hint: "An environment variable quietly switches a protection off." },
        { at: 5, title: "npm install where npm ci belongs",
          why: "npm install may resolve newer versions than the lockfile and rewrite it, so the build is not reproducible. npm ci installs exactly the locked, integrity-checked versions and fails when they do not match.",
          fix: "RUN npm ci --omit=dev",
          hint: "One command treats the lockfile as a suggestion." },
        { at: [7, 9], title: "Debugger open to the network",
          why: "The Node inspector lets whoever connects run any code in the process. Bound to 0.0.0.0, every pod that can reach port 9229 owns this container.",
          fix: "Do not start the inspector in production images. When you need it, bind it to 127.0.0.1 and use kubectl port-forward.",
          hint: "One of the ports is not for users." }
      ],
      notes: {
        2: "NODE_ENV=production is a normal setting and no secret.",
        8: "The container runs as the non-root node user. Good."
      },
      fixed: [
        "FROM node:22-slim@sha256:<digest>",
        "WORKDIR /app",
        "ENV NODE_ENV=production",
        "COPY package.json package-lock.json ./",
        "RUN npm ci --omit=dev",
        "COPY src ./src",
        "EXPOSE 3000",
        "USER node",
        "CMD [\"node\", \"src/server.js\"]"
      ],
      q: ["Which base image policy protects a team best?",
        ["Bases come from official or internal sources, are pinned by digest, and are scanned and updated on a schedule", "Bases may come from anywhere, as long as they have many downloads", "Bases always use the latest tag, so that fixes arrive automatically", "Bases are pinned by digest once and then never changed"],
        "Trust the source, pin the content, and keep it current. Popularity is not review, latest gives up control, and a digest that is never updated collects known vulnerabilities."]
    },

    // ---------------------------------------------------------------- Stage 3
    {
      key: "almost-good",
      stage: "Stage 3 · Hardening",
      kind: "Dockerfile",
      title: "Almost good",
      story: "A multi-stage build on a distroless base. It looks like the textbook. Three details are not.",
      lines: [
        "FROM golang:1.23@sha256:9f2c...e1 AS build",
        "WORKDIR /src",
        "COPY go.mod go.sum ./",
        "RUN go mod download",
        "COPY . .",
        "RUN CGO_ENABLED=0 go build -trimpath -o /out/server ./cmd/server",
        "",
        "FROM gcr.io/distroless/static-debian12",
        "COPY --from=build /out/server /server",
        "COPY --from=build /src/.env /.env",
        "USER root",
        "ENTRYPOINT [\"/server\"]"
      ],
      flaws: [
        { at: 9, title: "The .env file is copied into the final image",
          why: "The multi-stage build kept the secrets out, and this line brings them back in. Whoever pulls the image gets the credentials.",
          fix: "Remove the line. Configuration and secrets come from the environment at run time: ConfigMaps and Secrets.",
          hint: "One file crosses from the build stage that should have stayed there." },
        { at: 10, title: "USER root on a base that offers a non-root user",
          why: "Distroless images come with a nonroot user, UID 65532. Choosing root throws that away, and the pod then fails runAsNonRoot or runs with more power than it needs.",
          fix: "USER 65532, or use the :nonroot tag of the image.",
          hint: "The final stage makes one explicit choice that is worse than the default would need to be." },
        { at: 7, title: "Final base image without tag or digest",
          why: "No tag means latest. The build stage is pinned by digest, but the image that actually ships is not, and that is the one that matters most.",
          fix: "gcr.io/distroless/static-debian12:nonroot@sha256:<digest>",
          hint: "Compare how the two FROM lines name their images." }
      ],
      notes: {
        0: "Pinned by digest. This is how it should look.",
        4: "In a build stage this is acceptable, because the stage is thrown away. A .dockerignore is still wise, since everything copied here is one COPY --from away from shipping.",
        5: "A static binary with -trimpath, which also keeps local paths out of it. Good."
      },
      fixed: [
        "FROM golang:1.23@sha256:<digest> AS build",
        "WORKDIR /src",
        "COPY go.mod go.sum ./",
        "RUN go mod download",
        "COPY . .",
        "RUN CGO_ENABLED=0 go build -trimpath -o /out/server ./cmd/server",
        "",
        "FROM gcr.io/distroless/static-debian12:nonroot@sha256:<digest>",
        "COPY --from=build /out/server /server",
        "USER 65532",
        "ENTRYPOINT [\"/server\"]"
      ],
      q: ["Why is a numeric USER, such as USER 65532, better than a user name for Kubernetes?",
        ["With runAsNonRoot the kubelet can verify a numeric UID, but it refuses to start a container whose user is only a name", "A numeric UID gives the process fewer Linux capabilities than a name does", "A user name makes the image larger, because /etc/passwd has to be copied in", "A numeric UID is required by the OCI image specification"],
        "The kubelet cannot tell whether a name maps to UID 0 without reading the image's passwd file, so with runAsNonRoot: true and a named user it reports an error and does not start the container."]
    },
    {
      key: "sneaky-user",
      stage: "Stage 3 · Hardening",
      kind: "Dockerfile",
      title: "The sneaky USER",
      story: "A Python service. A non-root user was added in a review last year, and the file has grown since.",
      lines: [
        "FROM python:3.12-slim@sha256:71b3...0c",
        "RUN useradd --uid 10001 --create-home app",
        "USER 10001",
        "WORKDIR /home/app",
        "COPY requirements.txt .",
        "RUN pip install --user --no-cache-dir --require-hashes -r requirements.txt",
        "USER root",
        "RUN apt-get update && apt-get install -y --no-install-recommends libpq5 \\",
        "    && rm -rf /var/lib/apt/lists/*",
        "COPY app/ ./app/",
        "ENV FLASK_DEBUG=1",
        "EXPOSE 8000",
        "CMD [\"python\", \"-m\", \"flask\", \"--app\", \"app\", \"run\", \"--host\", \"0.0.0.0\", \"--port\", \"8000\"]"
      ],
      flaws: [
        { at: 6, title: "Switches to root and never switches back",
          why: "The last USER instruction decides who the container runs as. The earlier USER 10001 no longer counts, so this image runs as root while everyone believes otherwise.",
          fix: "Do the steps that need root first, or add USER 10001 again after them. Check the result with docker inspect, which shows Config.User.",
          hint: "Which USER instruction is the last one?" },
        { at: 10, title: "Debug mode in a production image",
          why: "Flask debug mode serves an interactive debugger on errors. It runs Python code typed into the browser, so it is remote code execution for anyone who can reach the service.",
          fix: "Remove FLASK_DEBUG and run a production server such as gunicorn.",
          hint: "One setting is meant for a developer's laptop." }
      ],
      notes: {
        0: "Version and digest. Good.",
        5: "Hashes are required, nothing is cached, and it installs as the non-root user. Careful work.",
        7: "A run-time library, installed without extras and with the package lists removed. The step needs root; the problem is what happens afterwards.",
        9: "Copied as root, so the application user can read the code but not change it."
      },
      fixed: [
        "FROM python:3.12-slim@sha256:<digest>",
        "RUN apt-get update && apt-get install -y --no-install-recommends libpq5 \\",
        "    && rm -rf /var/lib/apt/lists/* \\",
        "    && useradd --uid 10001 --create-home app",
        "WORKDIR /home/app",
        "COPY app/ ./app/",
        "COPY requirements.txt .",
        "USER 10001",
        "RUN pip install --user --no-cache-dir --require-hashes -r requirements.txt",
        "EXPOSE 8000",
        "CMD [\"python\", \"-m\", \"gunicorn\", \"-b\", \"0.0.0.0:8000\", \"app:app\"]"
      ],
      q: ["An image ends with USER 10001. The pod that runs it sets runAsUser: 0. As which user does the container run?",
        ["As root: the pod's securityContext overrides the image", "As 10001: the image setting cannot be overridden", "As 10001: Kubernetes takes the more restrictive of the two", "The pod is rejected, because the two settings conflict"],
        "USER in the image is only a default. That is why clusters enforce runAsNonRoot with Pod Security Admission or a policy engine, and do not rely on images being well built."]
    },
    {
      key: "pipeline",
      stage: "Stage 3 · Hardening",
      kind: "CI script",
      title: "Beyond the Dockerfile",
      story: "The Dockerfile is fine now. This is the pipeline script that builds, checks and deploys the image.",
      lines: [
        "set -euo pipefail",
        "IMAGE=registry.example.com/shop/api",
        "docker build --build-arg NPM_TOKEN=\"$NPM_TOKEN\" -t \"$IMAGE:latest\" .",
        "trivy image --severity HIGH,CRITICAL --exit-code 0 \"$IMAGE:latest\"",
        "syft \"$IMAGE:latest\" -o spdx-json > sbom.spdx.json",
        "docker push \"$IMAGE:latest\"",
        "kubectl set image deployment/api api=\"$IMAGE:latest\""
      ],
      flaws: [
        { at: 2, title: "Token passed as a build argument",
          why: "Even with a clean Dockerfile, --build-arg puts the value into the image history and the build logs.",
          fix: "docker build --secret id=npm_token,env=NPM_TOKEN ..., with a matching RUN --mount=type=secret in the Dockerfile.",
          hint: "A secret travels into the build in a way that leaves traces." },
        { at: 3, title: "The scan can never fail the pipeline",
          why: "With --exit-code 0, Trivy prints its findings and reports success. Critical vulnerabilities go straight to production, and the scan is decoration.",
          fix: "Use --exit-code 1 so that findings stop the pipeline, and --ignore-unfixed if findings without a fix should not block.",
          hint: "A check that cannot say no is not a gate." },
        { at: [5, 6], title: "Pushed and deployed by a mutable tag",
          why: "latest names whatever was pushed last, by anyone. The cluster may run a different image than the one that was scanned, and a rollback has nothing to point at.",
          fix: "Tag with the commit, and deploy by the digest that the push returns: \"$IMAGE@sha256:<digest>\".",
          hint: "Can you be sure the cluster runs the image that was just scanned?" },
        { at: "missing", title: "The image is never signed",
          why: "Without a signature, the cluster has no way to tell an image that came through this pipeline from one pushed by somebody with registry access.",
          fix: "cosign sign \"$IMAGE@sha256:<digest>\" after the push, and an admission policy that admits only signed images.",
          hint: "One supply chain step is absent from the script." }
      ],
      notes: {
        0: "Stopping on errors, unset variables and failed pipes is exactly right for a build script.",
        4: "Generating an SBOM is good practice. It would be even better attached to the image as an attestation."
      },
      fixed: [
        "set -euo pipefail",
        "IMAGE=registry.example.com/shop/api",
        "TAG=\"$IMAGE:$GIT_COMMIT\"",
        "docker build --secret id=npm_token,env=NPM_TOKEN -t \"$TAG\" .",
        "trivy image --severity HIGH,CRITICAL --exit-code 1 \"$TAG\"",
        "docker push \"$TAG\"",
        "DIGEST=$(docker inspect --format '{{index .RepoDigests 0}}' \"$TAG\")",
        "syft \"$DIGEST\" -o spdx-json > sbom.spdx.json",
        "cosign sign \"$DIGEST\"",
        "cosign attest --predicate sbom.spdx.json --type spdxjson \"$DIGEST\"",
        "kubectl set image deployment/api api=\"$DIGEST\""
      ],
      q: ["An image had no findings when it was scanned at build time, six months ago. What does that say about it today?",
        ["Little: new vulnerabilities are published all the time, so stored and running images have to be scanned again", "It is still clean, because the content of an image never changes", "It is clean as long as it is deployed by digest", "It is clean as long as its signature still verifies"],
        "The image does not change, but what is known about its packages does. Scan the registry and the running workloads continuously, and rebuild on fresh base images."]
    },
    {
      key: "legacy-boss",
      stage: "Stage 3 · Hardening",
      kind: "Dockerfile",
      title: "Boss level: the legacy monolith",
      story: "Written in 2017, still in production. Nobody dares to touch it. Find all five problems.",
      lines: [
        "FROM centos:7",
        "LABEL maintainer=\"ops@example.com\"",
        "ENV AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE",
        "ENV AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        "RUN yum install -y httpd php php-mysqlnd && yum clean all",
        "ADD http://files.example.com/releases/portal-latest.tar.gz /var/www/",
        "RUN tar -xzf /var/www/portal-latest.tar.gz -C /var/www/html \\",
        "    && chmod -R 777 /var/www",
        "COPY httpd.conf /etc/httpd/conf/httpd.conf",
        "VOLUME /var/www/html/uploads",
        "EXPOSE 80",
        "CMD [\"httpd\", \"-DFOREGROUND\"]"
      ],
      flaws: [
        { at: 0, title: "End-of-life base image",
          why: "CentOS 7 reached end of life in June 2024 and gets no security updates. Every vulnerability found in its packages since then stays open for ever.",
          fix: "Move to a maintained base, for example a current official httpd or php image, pinned by digest.",
          hint: "How old is the ground this image stands on?" },
        { at: [2, 3], title: "Cloud credentials in ENV",
          why: "Long-lived access keys are stored in the image configuration, readable by anyone who can pull it, and present in every container started from it.",
          fix: "Remove them and replace the leaked keys. Use workload identity so that pods get short-lived cloud credentials with no stored key.",
          hint: "Two lines would make a cloud bill very expensive." },
        { at: 5, title: "Release fetched over plain HTTP, unpinned and unverified",
          why: "The archive comes over an unencrypted connection, under a name that changes content, and nothing checks it. Anyone on the path, or on that server, decides what runs in production.",
          fix: "Build the release in the pipeline and COPY it from the build context, or fetch over HTTPS with ADD --checksum.",
          hint: "The application itself arrives in a way nobody can vouch for." },
        { at: 7, title: "chmod -R 777 on the web root",
          why: "The web server can rewrite its own PHP code. An upload bug becomes a web shell, because an attacker can write a script where the server will run it.",
          fix: "Code owned by root and read-only; only the uploads directory writable, and PHP execution switched off there.",
          hint: "Permissions that allow everything to everyone." },
        { at: "missing", title: "No USER: httpd runs as root",
          why: "Nothing drops privileges, so the server process and every script it runs start as root in the container.",
          fix: "Listen on an unprivileged port such as 8080 and add a non-root USER.",
          hint: "The file never says who the server runs as." }
      ],
      notes: {
        4: "Installing only what the application needs and cleaning the cache is fine. The trouble is that this repository no longer receives fixes, which is the base image's flaw.",
        9: "A volume for uploads keeps writable data out of the image layers. Reasonable.",
        10: "Port 80 needs root or the NET_BIND_SERVICE capability. Move to 8080 when you drop root; it is a consequence of the missing USER, not a separate flaw.",
        1: "A label is metadata. An e-mail address of a team is no secret."
      },
      fixed: [
        "FROM php:8.3-apache@sha256:<digest>",
        "RUN docker-php-ext-install mysqli \\",
        "    && sed -i 's/Listen 80/Listen 8080/' /etc/apache2/ports.conf",
        "COPY portal/ /var/www/html/",
        "COPY apache-site.conf /etc/apache2/sites-available/000-default.conf",
        "VOLUME /var/www/html/uploads",
        "EXPOSE 8080",
        "USER 33",
        "# credentials come from workload identity, not from the image"
      ],
      q: ["Where can someone read a secret that was set with ENV in a Dockerfile?",
        ["In the image configuration, shown by docker inspect and docker history, for anyone who can pull the image", "Only inside a running container, by a process that runs as root", "Only in the build log of the machine that built the image", "Nowhere after the build, because ENV values are encrypted in the registry"],
        "ENV becomes part of the image's configuration, which travels with the image and is shown in plain text. Registries do not encrypt it, and every container started from the image inherits it."]
    }
  ]
};
