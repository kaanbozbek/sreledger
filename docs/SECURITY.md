# Security model

An unconfigured installation is a local evaluation tool, not a production service. The steps under [Shared deployments](#shared-deployments) are required before other people use it.

## What is enforced today

- **Read-only by default.** `own` mode has no fault-injection controller. The portal answers `403` on `/api/reliability/run`, `/stop`, `/reset` and `/config`, and reports `enabled: false` on `/chaos`. A demo `controlUrl` in an own-mode `platform.yaml` is a configuration error.
- **Catalog entries grant nothing.** Adding a Component or a `reliability.yaml` only lets the collector issue GET requests to destinations the operator allowed. It never grants load, fault or restart rights.
- **Demo experiments are scoped.** The Chaos Lab only targets the six packaged demo services through their own fault endpoints, inside the demo Compose network.
- **Network policy.** The collector calls only `spec.network.allow` destinations. Metadata and link-local ranges, multicast and unspecified addresses are always blocked, loopback only when named, and every resolved address of a hostname must pass. Redirects are not followed and responses are size-capped. Static checks run when the config loads, and DNS checks before each request.
- **Secrets.** YAML holds only `${NAME}` references. Values are read from the environment, redacted from validation messages, and never written to evidence, logs or API responses. URLs in evidence lose their query string and credentials. The acceptance test asserts that a configured Prometheus token is absent from API responses and container logs.
- **Service form.** The UI's Add service form writes only `catalog-info.yaml`, `reliability.yaml`, `RUNBOOK.md`, `catalog/team-<name>.yaml` and `network.managed.yaml` inside the environment directory, after the draft passes the same validation as a hand-written file. New network destinations are added only when the user ticks them, one `host:port` at a time, and metadata or link-local addresses can never be approved. Removing a service moves its folder to `.trash/`. Saving grants no fault, load or restart rights. The collector container runs as your user (POSIX) or `nobody`, and only the environment directory is writable.
- **Ports.** Compose publishes the portal and UI on 127.0.0.1 only.
- **UI headers.** The nginx image sends a Content-Security-Policy with `default-src 'self'`, `X-Content-Type-Options` and `Referrer-Policy`.

## Known limits

- **Guest sign-in.** The local demo and own mode use Backstage's guest provider with `dangerouslyAllowOutsideDevelopment`. Anyone who can reach the port is a guest.
- **No per-team authorization.** The permission backend uses allow-all. Every signed-in user sees every service and, while `spec.management.enabled` is true, can add, edit or remove services and approve network destinations through the form.
- **DNS rebinding.** The collector resolves a hostname to check it, then the HTTP client resolves it again. A hostile DNS server could answer differently the second time. Prefer CIDR rules or names your own DNS controls.
- **Plain HTTP between containers.** Traffic inside the Compose network is not encrypted.

## Shared deployments

Before other people use an installation:

1. **Authentication.** Replace the guest provider with your identity provider (OIDC, GitHub, Okta and others) in `app-config.own.yaml`, and remove `dangerouslyAllowOutsideDevelopment`. See the [Backstage authentication guide](https://backstage.io/docs/auth/).
2. **Authorization.** Replace the allow-all permission policy with a policy that limits who can trigger reassessment. Keep the experiment routes disabled; own mode never enables them. Set `spec.management.enabled: false` (or mount the environment read-only) and manage services through reviewed pull requests instead of the form.
3. **Network.** Put the portal and UI behind a TLS-terminating reverse proxy. Do not publish the collector or PostgreSQL. Keep `spec.network.allow` as narrow as possible and egress-filter the collector container if your platform supports it.
4. **Secrets.** Pass `.env` values from your secret manager instead of a file, and use a dedicated read-only Prometheus token.
5. **Database.** Use a managed PostgreSQL with backups. The portal user needs `CREATEDB` because Backstage creates one database per plugin.
6. **Updates.** Pin and update the Backstage, Python and nginx base images.

## Reporting a vulnerability

Open a private security advisory on the repository instead of a public issue.
