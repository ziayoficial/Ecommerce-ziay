# ZIAY · Revenue Operations para Comercio Agéntico

[![Status: v0.4.4](https://img.shields.io/badge/status-v0.4.4-22c55e.svg)](RELEASE-NOTES.md)
[![Fintech Audit: 8.8/10](https://img.shields.io/badge/fintech%20audit-8.8%2F10-brightgreen.svg)](public/presentaciones/AUDITORIA-FINTECH-V3-FINAL.md)
[![Tests: 1169/1169 ✓](https://img.shields.io/badge/tests-1169%2F1169%20%E2%9C%93-blue.svg)](CHANGELOG.md)
[![Agents: 24](https://img.shields.io/badge/agents-24-9333ea.svg)](docs/adr/README.md)
[![Security: Hardened](https://img.shields.io/badge/security-hardened-success.svg)](public/presentaciones/AUDITORIA-FULL-SECURITY-CODE-TEST.md)
[![Lint: 0 errors](https://img.shields.io/badge/lint-0%20errors-success.svg)](PRODUCTION-CHECKLIST.md)

Plataforma de comercio agéntico para LATAM. WhatsApp, Messenger, Instagram con atribución de pauta, **24 agentes IA** (20 consolidados + 4 control-plane: governor, qa_reviewer, memory_curator, sentiment) y compliance regulatorio LATAM (DIAN, Ley 1581, Ley 1480, LGPD, LFPDPPP).

**Versión:** v0.4.4 "Security Closure" · **Next.js:** 16.2.10 · **Tests:** 1169/1169 ✓ · **Agents:** 24 · **ADRs:** 22

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Set up environment (v0.4.3 — 137 vars, see .env.example)
cp .env.example .env
# Edit .env with your values (at minimum: NEXTAUTH_SECRET, ENCRYPTION_KEY, ALERT_WEBHOOK_URL)

# 3. Set up database (PostgreSQL prod / SQLite dev)
bun run db:push
bun run db:seed

# 4. Start dev server
bun run dev
```

Open http://localhost:3000/login and use the demo credentials:
- **Admin:** valentina@saramantha.co / demo123
- **Agent:** camila@saramantha.co / demo123
- **Trafficker:** sebastian@trafficker.co / demo123

> v0.4.4 "Security Closure" ships 81 Prisma models, 126 API routes, **1169 tests** (72 files), 22 ADRs, 5 agentic commerce protocols (AP2/UCP/ACP/MCP/A2A), 7 currencies, 4 locales, 8 payment methods, **24 AI agents** (20 consolidated + 4 control-plane), **10 registered agent tools**, 35 RLS policies, anti-fraud service (velocity/blocklist/OFAC/3DS/CVV-AVS), **alerts with 4 channels (log+Sentry+socket+Slack webhook)**, **circuit breaker dashboard**, **handoff humano** (manual + pipeline-failure escalation), **4 cron jobs auto-started on boot** (DIAN retry, retention cleanup, refund retry, escrow placeholder), **local fonts** (no Google Fonts dependency). 0 lint/tsc errors. Fintech audit: 8.8/10. Full audit: 7 dimensions remediated. Latest security cycle: AUDIT-CYCLE-4 (Critical = 0, 10/11 findings fixed).

## Security & Audit

This project has undergone 3 iterations of audit → fix → re-audit across 7 dimensions:

| Dimension | Score | Report |
|-----------|-------|--------|
| Fintech | 8.8/10 | [`AUDITORIA-FINTECH-V3-FINAL.md`](public/presentaciones/AUDITORIA-FINTECH-V3-FINAL.md) |
| Security (non-fintech) | ~8.5/10 | [`AUDITORIA-FULL-SECURITY-CODE-TEST.md`](public/presentaciones/AUDITORIA-FULL-SECURITY-CODE-TEST.md) |
| UX / A11y | ~7.0/10 | [`AUDITORIA-FULL-UX-SEO-DOCS-DEPLOY.md`](public/presentaciones/AUDITORIA-FULL-UX-SEO-DOCS-DEPLOY.md) |
| Testing | 9.5/10 (1098/1098) | — |

**Key security features:**
- 35 RLS policies on PostgreSQL (multi-tenant isolation at DB level)
- Anti-fraud service: velocity checks, blocklist, OFAC screening, 3DS/SCA, CVV/AVS verification, chargeback feedback loop
- AES-256-GCM encryption at-rest for credentials + TOTP secrets
- HMAC-SHA256 webhook verification with idempotency (2-layer) + signature rotation grace period
- Fail-closed secret resolution in production (no hardcoded fallbacks)
- `payment_mismatch` defense (amount + CVV/AVS validation before marking `paid`)
- Cold-storage export for AuditLog before 7-year deletion (JSONL + SHA-256 checksum)
- 9 cross-tenant bypass routes closed (all API routes enforce `requireTenantAccess`)

**Operational features (v0.4.3):**
- **Alerts** (`src/lib/alerts.ts`): `sendAlert(level, title, msg, ctx)` fans out to 4 channels — pino log + Sentry + socket.io dashboard + Slack/Discord webhook (`ALERT_WEBHOOK_URL`). Triggers: circuit breaker open, Governor veto, pipeline failure, refund retry exhausted.
- **Circuit breaker dashboard**: at `/dashboard?view=gobernanza` → "Circuit Breakers" tab. Per-agent state (closed/open/half-open), failure count, last error, manual reset (admin only), 30-day history.
- **Handoff humano**: agents can pause the bot from the Messenger conversation header (`HandoffButton`). Auto-escalates on pipeline failure (`botEnabled=false` + `pausedReason='pipeline_failure'`). ACK 200 always returned to Meta so no retries.
- **Cron jobs** (auto-start on boot via `instrumentation.ts`): DIAN retry 10min, retention cleanup 24h, refund retry 5min, escrow placeholder 30min. `setInterval` + `enqueue` workaround until BullMQ repeatable jobs are available.
- **Local fonts** (`next/font/local`): no build-time dependency on `fonts.googleapis.com`. Inter + Inter Tight loaded from `public/fonts/*.woff2`. Build is deterministic and offline-capable.
- **Meta hybrid routing**: `classifyIntentKeywords` (exported shared function) + `shouldEscalateToOwnAgent` wired into the Meta webhook. `META_AGENT_STRATEGY=own_stack|hybrid|meta_native` controls routing (default: `own_stack`).

## Prerequisites

- Node.js 20+ or Bun 1.0+
- SQLite (dev) or PostgreSQL 16+ (prod)
- Meta Business account (for WhatsApp/Messenger/Instagram)
- Payment gateway account (MercadoPago, Wompi, Stripe, PayU, PSE, PIX, OXXO, or SPEI)

## Tech Stack

- **Framework:** Next.js 16.2.10 (App Router, Turbopack, SSR shell + client islands)
- **Language:** TypeScript 5 (strict, 0 errors)
- **Database:** Prisma 6 + SQLite/PostgreSQL 16 (78 models, 35 RLS policies on tenant-scoped tables)
- **UI:** Tailwind CSS 4 + shadcn/ui (48 components, WCAG 2.1 AA)
- **Auth:** NextAuth.js v4 + JWT + RBAC (6 roles) + TOTP 2FA (AES-256-GCM at rest)
- **AI:** z-ai-web-dev-sdk (glm-4.6) + multi-provider LLM adapter (Zai/OpenAI/xAI/Ollama)
- **Real-time:** Socket.io (port 3003, tenant rooms, Redis adapter for multi-instance)
- **Queue:** BullMQ (CAPI auto-fire, catalog sync, remarketing)
- **Monitoring:** Prometheus + Grafana + Loki + Alertmanager + status page (16 Docker services)
- **Protocols:** AP2 (Intent→Cart→Payment mandates, ed25519 signed W3C VC), UCP (`/.well-known/ucp`), ACP (ChatGPT/Copilot interop), MCP (JSON-RPC, 4 tools), A2A (`/.well-known/agent-card`)
- **Compliance:** 6 modules — KYC (Ley 2573), Consent/DSR (Ley 1581), Retention (Ley 1581), Age-gate (Ley 1098), Retracto (Ley 1480 art. 47), DIAN (Decreto 745 via Alegra)
- **Payments:** 8 methods — 4 card (MercadoPago, Wompi, Stripe, PayU) + 4 local LATAM (PSE, PIX, OXXO, SPEI) with HMAC + idempotency + signature rotation
- **Currencies:** 7 (COP, MXN, BRL, USD, PEN, CLP, ARS) with live FX feed (cold-start DB persistence)
- **Locales:** 4 (es-CO, es-MX, en-US, pt-BR)

## Documentation

- [Final Report](docs/FINAL-REPORT.md) — v0.3.0 scorecard + journey
- [Release Notes](RELEASE-NOTES.md) — v0.3.0 highlights + migration guide
- [Changelog](CHANGELOG.md) — Keep-a-Changelog format (v0.1.0 → v0.3.0)
- [Architecture](upload/MAESTRO-arquitectura.md)
- [Technical Summary](upload/RESUMEN-TECNICO-COMPLETO.md)
- [Enterprise Plan](upload/PLAN-ENTERPRISE-COMERCIO-AGENTICO.md)
- [Lessons Learned](upload/LECCIONES-APRENDIDAS.md)
- [ERD (Mermaid)](docs/ERD.md) · [ERD (SVG)](docs/erd.svg)
- [ADRs (21)](docs/adr/README.md) — architectural decisions
- [API Cookbook](docs/API-COOKBOOK.md) · [OpenAPI 3.1 spec](docs/openapi.yaml)
- [Deployment Guide](upload/GUIA-DEPLOY-PRODUCCION.md)
- [Production Checklist](PRODUCTION-CHECKLIST.md)
- [DR Runbook](docs/DR-RUNBOOK.md) (RTO 4h / RPO 24h)
- [API Docs](/api-docs) (when running) · [ReDoc](/docs)
- [Docs Index](docs/INDEX.md)

## Scripts

| Command | Description |
|---------|-------------|
| `bun run dev` | Start dev server (port 3000) |
| `bun run build` | Production build (32.4s, standalone) |
| `bun run start` | Start production server |
| `bun run lint` | ESLint check (0 warnings) |
| `bun run test` | Run unit + integration tests (1098/1098 ✓) |
| `bun run test:e2e` | Run E2E tests (Playwright) |
| `bun run db:push` | Push schema to database |
| `bun run db:seed` | Seed demo data |
| `bun run db:migrate` | Run migrations |
| `bun run eval` | Live LLM eval harness (golden cases) |
| `bun run eval:vlm` | VLM pipeline eval |

## License

Proprietary — ZIAY SAS © 2026
