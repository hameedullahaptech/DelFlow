# Phase 5 TLS / Reverse-Proxy Static Checklist

## Scope

This checklist is **static configuration guidance only**. It does not create certificates, start a
reverse proxy, expose a service, terminate TLS, change DNS, deploy anything, or produce runtime
TLS evidence. The inherited blockers `BLK-10` (deployment/runtime evidence) and `BLK-11`
(TLS/reverse-proxy evidence) remain open and unchanged.

Phase 5 added the opt-in `TRUSTED_PROXIES` allow-list. When it is empty, Express ignores forwarded
client headers and uses `request.ip`. When it is populated with explicit proxy IPs/CIDRs, only
those proxies may contribute client identity.

## Required checks before any separately authorized deployment

1. Certificates and private keys are supplied by the environment; no private key is committed.
2. The edge listener uses TLS 1.2 or newer and explicitly disables older protocol versions.
3. Plain HTTP on port 80 redirects to HTTPS; no application endpoint relies on plain HTTP.
4. HSTS is emitted only over HTTPS and only after certificate validity is confirmed.
5. `X-Forwarded-For` and `X-Forwarded-Proto` are set by the trusted proxy itself, never accepted
   directly from an untrusted client.
6. `TRUSTED_PROXIES` contains only the proxy IP/CIDR, not `0.0.0.0/0` or a broad public range.
7. The backend HTTP port is not published directly; applications are reached through the proxy.
8. Health/readiness checks through the proxy are HTTPS and preserve the backend `503` status.
9. The active `x-request-id` observed at the browser, BFF, backend and structured logs matches.
10. Runtime proof (TLS handshake, redirect, header inspection and proxy log evidence) is captured
    separately. Until then this checklist is **not** acceptance evidence.

## Explicit non-claims

- No TLS termination has been performed.
- No production deployment has been performed.
- No certificate, DNS, firewall, container or network change has been performed.
- No blocker has been closed, downgraded, renamed or upgraded by this checklist.
