# Changelog

All notable changes to ZIAY are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.4] - 2026-12-01 — "Security Closure"

Security release cerrada con el loop audit → fix → re-auditoría (AUDIT-CYCLE-4): 11 hallazgos verificados con evidencia archivo:línea, 10 fixeados 1:1 con tests, 1 Info (I1) abierta por diseño (decisión de authz — ver agent-ctx/AUDIT-CYCLE-4). **Critical = 0 — gate de release sostenido.** Incluye además vision pipeline anti-injection (PR #12) y ANTIFRAUD-VERIFY-001 (PRs #4/#5/#6).

**Cifras:** 1169 unit tests (72 archivos; was 1098/52) · 0 TSC errors · 0 lint errors (74 warnings) · 126 API routes · 81 Prisma models · E2E 68/70 consistentes (2 fallos ambientales por disco local; pasan en CI) · Next.js 16.2.10.

### Security — AUDIT-CYCLE-4 (auditoría → fix → re-auditoría)
- **H1 · POST /api/trafficker ownership checks**: 5 de 6 acciones eran ejecutables por cualquier usuario autenticado de cualquier rol. `confirm_sale`/`fail_sale` (acreditan wallet) ahora son admin/finance-only; `register` solo self-signup (email propio) o admin/finance (cierra identity squatting); `create_campaign`/`register_sale` requieren self (email match) o admin/finance. 15 tests nuevos (tests/unit/trafficker-route-authorization.test.ts).
- **H2 · /vendedor exige sesión**: la página era pública (PUBLIC_PATTERNS) y exponía emails de staff, nombres de clientes y montos de órdenes cross-tenant a visitantes anónimos, con fallback al primer agente de la plataforma. Ahora: middleware JWT gate + guard server-side self-or-admin (platform admin cualquier vendedor; tenant admin solo los de su tenant). 2 e2e nuevos.
- **H3 · Flujo de consentimiento parental funcional (Ley 1098/2006 Art 17 + Ley 1581/2012 Art 10)**: el flujo estaba roto end-to-end — el form público no tenía action y NADA podía crear el `ConsentRecord` que el age-gate exige (la API rechazaba el purpose `parental_consent_minor` y exigía sesión imposible para el tutor anónimo). Nuevo endpoint anónimo `POST /api/compliance/parental-consent` (CSRF same-origin + rate limit 5/10min/IP + validación isMinor + Zod + documento del tutor hasheado + idempotencia) + form cableado (client island). Purpose añadido al enum de /api/compliance/consent. 8 tests nuevos.
- **M1 · GET /api/tenants aplica el filtro por rol documentado**: usuarios tenant-bound ahora reciben solo su propio tenant (antes: lista completa con config interna de todos los tenants a cualquier rol). 3 tests nuevos.
- **M2 · GET /api/agents/traces restringido a platform admins**: un admin tenant-bound podía leer traces con PII de todos los tenants (el doc decía "platform admins"; el guard no lo distinguía). 4 tests nuevos.
- **M3 · POST/DELETE /api/integrations/credentials**: ahora admin-only + Zod (antes cualquier usuario del tenant, ej. rol agent, podía sobreescribir o borrar credenciales de MercadoPago/WhatsApp). 7 tests nuevos.
- **L1 · alertmanager-webhook compara el Bearer secret con `timingSafeEqual`** (antes `!==` — timing side-channel).
- **L2 · /api/ucp/v1/order limpia doble `requireAuth` + doc `@security` corregido.**

### Removed — AUDIT-CYCLE-4 (código muerto, 9 módulos con 0 importadores)
- `src/lib/rls.ts` (la "capa ORM" de aislamiento — nunca cableada; el aislamiento vivo es app-layer + RLS SQL), `src/lib/http.ts`, `src/lib/graceful-shutdown.ts`, `src/lib/api-error-handler.ts` (raíz; el vivo es `middleware/api-error-handler.ts`), `src/lib/middleware/security-headers.ts` (el middleware aplica headers inline), `src/lib/middleware/country-detection.ts`, `src/lib/agents/prompt-versioning.ts`, `src/lib/adapters/oracle-catalog.ts`, `src/lib/orchestrator/orchestrator.ts` (deprecated ORC-1).
- **SECURITY.md corregido**: describía una "defensa en 3 capas" con una capa ORM inexistente (incl. funciones que nunca existieron en el archivo); ahora documenta las 2 capas reales (app guards + 35 políticas RLS en Postgres) con nota de honestidad documental.

### Fixed - Docs (AUDIT-CYCLE-4-L4 doc drift)
- docker-compose.yml: header decía "11 services" (16 reales). `summarize.ts` decía "aún NO cableada" (sí lo está). `meta-agent-config.ts` decía "26 agents" (24 post IA-3). openapi.yaml: añadido `POST /api/compliance/parental-consent` + purpose `parental_consent_minor` (Redocly válido).

### Added - Documentation (AUDIT-CYCLE-4)
- agent-ctx/AUDIT-CYCLE-4-full-stack-security-auditor.md (11 hallazgos: 3 High, 3 Medium, 4 Low, 1 Info; 4 refutados en verificación).
- 37 tests nuevos (1169 pasando; suite completa verde).
- Lecciones L67 en upload/ + public/presentaciones/LECCIONES-APRENDIDAS.md.

### Fixed — E2E parity local↔CI (RELEASE-V044)
- `playwright.config.ts`: el `webServer` del standalone ahora inyecta `WA_VERIFY_TOKEN` y `META_VERIFY_TOKEN` (mismos valores del job e2e de CI), de modo que los 2 tests del handshake de WhatsApp ejercen el contrato real (403 token incorrecto / 200 token correcto) también en local — antes recibían el fail-closed 500 de producción sin token configurado y fallaban. Sin cambios de comportamiento en la app.

### Security (previo)
- **Vision pipeline anti-injection** (PR #12): `src/lib/vision/pipeline.ts` now wraps system prompts with `ANTI_INJECTION_PREFIX` and user text with `wrapUserInput()` in both `identifyImage()` and `enrichProductImage()`, closing the last known prompt injection gap in the agent layer. All LLM call sites now follow the same pattern: `/api/agents/[agentName]`, `/api/ai-reply`, `/api/orchestrate`, `memory-curator.service`, and `vision/pipeline`.


### Fixed - Anti-fraud service verification (ANTIFRAUD-VERIFY-001)
- **Hallazgo #2 (HIGH - RESUELTO, PR #4):** payments/local no pasaba customerEmail al fraud check. Fix: anadido customerEmail al Zod schema y al checkTransaction call.
- **Hallazgo #1 (CRITICAL - RESUELTO, PR #6):** El fraud service tenia 0% de cobertura de tests. Creado tests/unit/fraud.service.test.ts con 26 test cases.

### Added - Documentation
- PR #5: agent-ctx/ANTIFRAUD-VERIFY-001 reporte.
- Lecciones L64-L65 en upload/LECCIONES-APRENDIDAS.md.

## [0.4.3] - 2026-07-22 — "Production Hardened"

Final score: **8.8/10** (independent fintech audit, sustained) · **1098 unit tests** (was 986 in v0.4.0) · **0 TSC errors · 0 lint errors (63 warnings)** · **24 agents** (20 consolidated base + 4 control-plane: governor, qa_reviewer, memory_curator, sentiment) · **35 RLS policies** · **114 API routes** · **78+ Prisma models** · **22 ADRs** · **8 payment methods** (MercadoPago, Wompi, Stripe, PayU, PSE, PIX, OXXO, SPEI) · **10 registered AI agent tools** · **4 cron jobs** (DIAN retry 10min, retention cleanup 24h, refund retry 5min, escrow placeholder 30min) · **Next.js 16.2.10** · Company: **ZIAY SAS**.

This release closes the gap between "audited fintech surface" and "operable production system". After 10+ rounds of audit → fix → re-audit on the agent + ops layer, every silent failure mode now has a noisy escape valve (alerts), every TODO'd cron job is wired (setInterval + enqueue workaround until BullMQ repeatable jobs are available), every cosmetic fix is traced end-to-end against the real DB-to-render data flow, and the build no longer depends on `fonts.googleapis.com` being reachable at build time.

### Added — Alerts (`src/lib/alerts.ts`)
- **`sendAlert(level, title, message, ctx)`** — single entry point for operational alerts. Fan-outs to **4 channels**: (1) `pino` log (always), (2) Sentry `captureMessage` (when `SENTRY_DSN` set), (3) socket.io `alerts:new` event on the tenant room (real-time dashboard), (4) Slack/Discord webhook via `ALERT_WEBHOOK_URL` env var (best-effort HTTP POST). Non-blocking — channel failure does not block the others.
- **Circuit-breaker open alert** — fires when `CircuitBreaker.open()` flips to `open` state (5 consecutive failures). Includes agent name, failure count, last error message, tenant context.
- **Governor alert** — fires when the Governor control-plane agent vetoes a decision (budget breach, policy violation, safety block). Includes veto reason + decision context.
- **Pipeline-failure alert** — fires when the orchestrator pipeline throws unrecoverable. Triggers human-takeover escalation (see "Handoff humano" below).
- **`ALERT_WEBHOOK_URL`** env var (optional) — Slack incoming webhook `https://hooks.slack.com/services/...` or Discord `https://discord.com/api/webhooks/...`. Empty = webhook channel disabled (log + Sentry + socket still active).

### Added — Pipeline failure → human takeover escalation
- **`botEnabled = false` + `pausedReason = 'pipeline_failure'`** — when the orchestrator pipeline throws unrecoverable (agent circuit breaker open AND no fallback available, or upstream LLM provider down AND retry budget exhausted), the conversation is automatically escalated: the `Conversation` row gets `botEnabled: false` and `pausedReason: 'pipeline_failure'`. The message is still persisted (no data loss). The dashboard shows a "Handoff humano — pipeline failure" badge on the conversation.
- **ACK 200 always returned to Meta** — even on pipeline failure, the webhook returns `200 OK` so Meta does not retry. The persisted message is processed later by the human agent.
- **Alert fired** on every escalation (see `sendAlert` above).

### Added — Cron jobs (`instrumentation.ts` auto-start on boot)
- **DIAN retry** — every **10 min**. Picks up `Invoice` rows with `status = 'pending'` and `dianError != null`, retries submission with exponential backoff `dianBackoffMs(n) = min(5·2^n, 1440) min`. Closes the gap where DIAN retries were TODO'd as "wire to BullMQ" for 3 audit rounds.
- **Retention cleanup** — every **24 h**. Picks up `AuditLog` rows past the 7-year retention window, exports to cold-storage JSONL (`./data/cold-storage/auditlog-export-{date}-{stamp}.jsonl` + SHA-256 checksum — fail-closed: if export fails, rows NOT deleted), then deletes. Closes the gap where retention cleanup never ran automatically.
- **Refund retry** — every **5 min**. Picks up `Refund` rows with `status = 'pending'` past their next-retry timestamp, retries the gateway call. Exponential backoff. After **5 failures**, fires alert via `sendAlert` (channel fan-out above) — closes the silent-refund-stuck-forever bug.
- **Escrow placeholder** — every **30 min**. Currently a no-op log statement that the escrow feature is still ADR-Proposed (ADR-0021). Will become the 7-day auto-release job when escrow is implemented. Placeholder cron ensures the instrumentation wiring is tested in production today, not later.

### Added — Refund retry queue with exponential backoff
- **`refundBackoffMs(n) = min(1·2^n, 1440) min`** — schedule 1→2→4→8→16 min (cap 24h at retry 11). Worst-case 5 failures: ~31 min before alert.
- **`Refund.nextRetryAt`** Prisma field (replaces ad-hoc `updatedAt`-based scheduling — `updatedAt` restarts the clock on every retry which made backoff calculations unreliable).
- **Alert after 5 failures** — `sendAlert('error', 'Refund retry exhausted', ...)` with refund ID, gateway, failure count, last error. Non-blocking.

### Changed — Google Fonts → local fonts (`next/font/local`)
- **Removed `next/font/google`** dependency (was fetching `Inter` + `Inter_Tight` from `fonts.googleapis.com` at build time).
- **Replaced with `next/font/local`** loading `.woff2` files from `public/fonts/`. No build-time network access to Google required — closes the "CI build fails because fonts.googleapis.com is blocked by corporate proxy / restricted-network runner" bug.
- **Bundle identical size** (Inter woff2 is ~50KB, same as what Google was returning).
- **License** — Inter is OFL-1.1, included at `public/fonts/Inter-OFL.txt`.

### Changed — n8n declared non-production (Opción B)
- **`docs/adr/0007-*.md`** updated — n8n is now explicitly declared as **"non-production: human-in-the-loop ops + low-code prototyping only"** (Opción B). All production-critical automation moved to (a) in-process cron jobs (see above), (b) direct API routes, (c) orchestrator pipeline. n8n workflows remain in `n8n-workflows/` for ops/prototyping but are NOT required for the app to function.
- **Removes the silent failure mode** where n8n was assumed to be running but wasn't (28/28 workflows valid JSON, but no orchestration server actually executing them).

### Added — ADR-0007 market research update
- **ACP collapse** (Mar 2026) — Agent Communication Protocol failed to gain adoption outside the original 4 vendors; ChatGPT/Copilot integrations use plain OpenAPI.
- **UCP win** — Universal Checkout Protocol adopted by the W3C Tech Council + Shopify autoservicio (self-serve checkout). ZIAY's UCP manifest (`/.well-known/ucp`) is now interoperable with Shopify storefronts.
- **TikTok Shop Colombia** (Jul 2026) — TikTok launched Shop in Colombia. Added TikTok Shop to the integrations roadmap.
- **WhatsApp Cloud API pricing confirmed** (Oct 2026) — Meta's per-conversation pricing tiers now public. Updated pricing model in ADR-0007 with the actual cost per conversation by category (utility/marketing/authentication/service).
- **Pricing analysis** — added a section comparing ZIAY's per-tenant pricing model vs. the WhatsApp per-conversation cost, with break-even analysis by tenant size.

### Added — Meta hybrid routing
- **`classifyIntentKeywords(text)`** exported as a shared function from `src/lib/agents/intent-classifier.ts`. Was previously a private regex inside the webhook handler — copying the regex into the test made the test pass green even when the real code changed (see L52 in LECCIONES-APRENDIDAS.md).
- **`shouldEscalateToOwnAgent(intent)`** wired into the Meta webhook (`/api/webhooks/meta`). When `META_AGENT_STRATEGY = 'hybrid'` (vs `'own_stack'` or `'meta_native'`): high-confidence checkout/orders/refunds intents are routed to ZIAY's own agents (full control, tracing, budget); low-confidence or general-chat intents fall through to Meta's native Business Agent. Hybrid model balances cost (Meta handles cheap small talk) and control (ZIAY keeps the money flow).
- **Intent precedence bug fixed** (L53) — `classifyIntentKeywords` now evaluates intents in a defined priority order. Previously, "tengo un problema con mi pedido" matched both `checkout` (via "pedido") and `novedad` (via "problema") — first-match-wins meant the order was load-bearing. Now: `refund > complaint > checkout > tracking > faq > fallback`.

### Added — Circuit breaker dashboard UI
- **`src/components/dashboard/circuit-breaker-dashboard.tsx`** — new dashboard view in the Gobernanza section. Shows: per-agent circuit state (closed/open/half-open), failure count, last failure timestamp, last error message, manual reset button (admin role only), historical open events (last 30 days). Polls `/api/governance/circuit-breakers` every 5s.
- **Mounted at** `/dashboard?view=gobernanza` → "Circuit Breakers" tab.

### Added — Handoff humano (UI + API)
- **`HandoffButton`** component mounted in `messenger-view.tsx` conversation header. Clicking it sets `Conversation.botEnabled = false` and `Conversation.pausedReason = 'manual_handoff'`. Real-time socket event `conversation:paused` notifies any agent viewing the conversation. Reversible (admin can re-enable the bot).
- **`GET /api/conversations`** list endpoint now includes `botEnabled` and `pausedReason` in each row (previously dropped by a `.map()` that picked only a subset of fields — see L51 in LECCIONES-APRENDIDAS.md). The "Humano" badge in the conversation list now actually renders.
- **Bot paused badge** in conversation list — red "Pausado" badge with tooltip showing `pausedReason`.

### Changed — Tests
- **1098 unit tests passing** (was 986 in v0.4.0). +112 new tests covering: alerts channel fan-out (4-channel mock assertions), refund retry queue + backoff schedule, DIAN/retention/refund/escrow cron wiring, `classifyIntentKeywords` exported function (no more orphan test), `shouldEscalateToOwnAgent` hybrid routing, handoff API endpoint, `GET /api/conversations` includes botEnabled+pausedReason, pipeline-failure escalation.
- **`bun run lint`** → 0 errors, 63 warnings (was 53 in v0.4.0 — +10 new warnings in the new cron/alerts code, all documented as acceptable).
- **`npx tsc --noEmit`** → 0 errors.

### Fixed
- **Orphan test for Meta webhook intent classification** (L52) — `classifyIntentKeywords` extracted to exported function, both production code and test import from the same module. Test now actually tests the real code.
- **"Humano" badge never rendered in conversation list** (L51) — `GET /api/conversations` `.map()` was dropping `botEnabled` and `pausedReason`. Type said they existed, runtime said they didn't. Fixed the `.map()` to pass through all fields.
- **Intent precedence bug** (L53) — "tengo un problema con mi pedido" now correctly classifies as `complaint` (not `checkout`). Priority order documented in code.
- **DIAN/retention/refund crons never ran** (L56) — were TODO'd as "wire to BullMQ" for 3 rounds. Wired via `setInterval` in `instrumentation.ts` (workaround until BullMQ repeatable jobs are available).
- **Google Fonts build-time dependency** (L57) — CI builds in restricted networks were failing. Migrated to `next/font/local` with woff2 files in `public/fonts/`.
- **Stale ADR-0007 market research** (L58) — updated with ACP collapse, UCP win, TikTok Shop CO, WhatsApp pricing.

### Changed — AI Agents (IA-3 · consolidación 26 → 20 base + 4 control-plane = 24)

- **Consolidated 8 redundant agents into 2 merged + 2 enhanced** per the
  architecture audit (INVESTIGACION-AGENTES-IA §9.1):
  - `guide_tracking` + `guide_alert` + `logistics_notifier` → **`postventa_logistics`**
    (single agent with `mode: 'tracking' | 'alert' | 'notification'`).
  - `customer_score` + `carrier_score` → **`scoring`**
    (single agent with `target: 'customer' | 'carrier'`).
  - `address_analysis` → folded into **`address`** (now does `collect` + `analyze` modes).
  - `theme` → folded into **`catalog`** (now handles general search + theme-filtered
    search via optional `ctx.theme`).
  - `cart_builder` → folded into **`quote`** (now handles cart-building from natural
    language + price quoting via `ctx.mode`).
  - Net: 26 → 20 base agents. Plus 4 new control-plane agents added by IA-1
    (`governor`, `qa_reviewer`, `memory_curator`, `sentiment`) → 24 total.
- **Orchestrator pipeline** went from 9 steps → 8 (`theme` step folded into
  `catalog`; `OrchestratorScenario.theme` is now passed to the catalog agent as
  `ctx.theme`).
- **Agent output schemas**: 11 → 12 registered schemas (8 from the consolidated
  base + 4 from IA-1's control-plane agents). Removed from registry:
  `cart_builder`, `address_analysis`, `guide_tracking`, `customer_score`,
  `carrier_score` (their schemas still exported as named constants for direct
  callers — `CartBuilderSchema`, `AddressAnalysisSchema`, etc.). Added:
  `postventa_logistics: PostventaLogisticsSchema`, `scoring: ScoringSchema`
  (union of `CustomerScoreSchema | CarrierScoreSchema`).
- **Tests updated**: `tests/unit/agent-schemas.test.ts` (12 schemas expected),
  `tests/eval/golden-cases.test.ts` (consolidated agent names),
  `tests/unit/agents-route.test.ts` (comment update).
- **Scripts updated**: `scripts/eval-live.ts` (8 → 12 cases with the new
  consolidated agent names), `scripts/generate-n8n-workflows.ts` (10 → 9
  workflows — `theme` workflow folded into `catalog`).
- **Dashboard updated**: messenger dropdown (10 → 9 items — `theme` button
  merged into `catalog`), logistics quick-actions (4 → 4 buttons using the
  consolidated `scoring` + `postventa_logistics` agents with `target`/`mode`
  discriminator payloads), catalog-visual-view `Tema` button now calls
  `catalog` (with theme passed in body), logistics-guides.tsx alert trigger
  now calls `postventa_logistics` with `mode: 'alert'`.

### Verification

- `npx tsc --noEmit` → 0 errors.
- `bun run lint` → 0 errors (53 pre-existing warnings).
- `bun run test` → 1029 passed / 5 skipped / 0 failed.
- `AGENT_NAMES.length === 24` (was 26 in v0.4.0).

## [0.4.0] - 2026-07-18 — "Comercio Agéntico + Fintech Hardened"

Final score: **8.8/10** (independent fintech audit, 3 iterations) · 78 Prisma models · 114 API routes · 986 unit tests (52 files) · 52 e2e tests (all passing) · 27 AI agents · 35 RLS policies · 16 dashboard views · 22 ADRs · Next.js 16.2.10 · CI 6/6 jobs green (lint, typecheck, unit-tests, openapi, build, e2e) · 0 lint errors · 0 TSC errors (was 58 before remediation) · Company: **ZIAY SAS**.

This release is the result of **3 iterations of audit → fix → re-audit** (V1 score 5.5/10 → V2 7.7/10 → V3 8.8/10 → V3.1 ~9.0), plus a 4-dimension full audit (security / code-quality / testing / UX-SEO-docs-deploy), plus a full rebrand from "CommerceFlow OS / Indisutex SAS" to **"ZIAY SAS"** (0 remaining references to either old name).

### Added — Security hardening (13 issues fixed in IF-2 + IF-3)
- **9 cross-tenant bypass routes closed** (S-1..S-9): `conversations/search`, `image-identifications`, `conversational-cart` (GET+POST), `vision-pipeline`, `address-analysis`, `attribution` (GET+POST), `llm-providers` (GET+PATCH + role gate), `onboarding` (role gate + Zod schema + rate-limit), `webhooks/nocodb-out` (was completely unauthenticated). All now enforce `requireTenantAccess(tenantId)` (or `requireRole(['admin'])` where appropriate). **0 cross-tenant bypasses remaining**.
- **Anti-fraud service** (full): velocity checks (sliding window per IP/email/card BIN), blocklist (email/phone/card BIN/IP), OFAC screening (dual-pass by `customerName` + complementary by email local-part), 3DS/SCA flagging, CVV/AVS result capture, chargeback loop (`recordChargeback` blocklists customer + email + phone + card BIN).
- **Credential encryption** (AES-256-GCM at-rest) for all `cred::*` keys (`credencialesCatalogoRef`, `credencialesIaRef`, `credencialesLogisticaRef`, `wabaTokenRef`) via `src/lib/crypto/secret-encryption.ts` — secrets are encrypted before DB write, decrypted on read.
- **Webhook secrets fail-closed in production**: new `src/lib/middleware/webhook-secrets.ts` shared resolver returns `null` (caller returns 500) when env var is missing in prod, dev-defaults with `console.warn` otherwise. Replaces `commerceflow_nocodb` / `commerceflow_verify` / `ziay-dev-encryption-key-change-in-prod-32b!` hardcoded fallbacks (all removed from runtime code).
- **`ENCRYPTION_KEY` fail-closed at boot in prod** (`src/lib/totp.ts`): throws + `captureError` to Sentry/pino if missing in prod. Backward-compat preserved (key derivation path unchanged) so existing TOTP secrets remain decryptable.
- **CSPRNG for TOTP backup codes**: `Math.random()` → `crypto.randomInt()` (from `node:crypto`) — closes predictability of 2FA backup codes.
- **`nocodb-out` webhook now requires HMAC-SHA256 signature** over raw body with `NOCODB_WEBHOOK_SECRET` (was previously wide-open under `/api/webhooks/**`).
- **PayU webhook `verifyPayment` re-check** (defense-in-depth): after MD5 signature verification, calls PayU API to confirm `APPROVED` status — if mismatch, marks `payment_mismatch` + audits. Mirrors the MercadoPago pattern.

### Added — Fintech hardening (3 iterations, 28 risks resolved = 96.4%)
- **`src/lib/payments/local-payments.ts`** (1199 lines): full PSE / PIX / OXXO / SPEI implementations (not stubs) with webhook receivers, status polling, and HMAC verification. 8 payment methods total: 4 global card (MercadoPago, Wompi, Stripe, PayU) + 4 local LATAM (PSE/PIX/OXXO/SPEI).
- **`Refund` Prisma model + admin endpoint**: `/api/orders/[id]/refund` with 2-layer idempotency on `gatewayRef` (pre-create check inside `db.$transaction` + post-gateway check that cancels admin Refund if webhook created one with the returned `gatewayRef`). 2-layer because SQLite lacks `SELECT FOR UPDATE` — Postgres migration planned.
- **DIAN retry job with exponential backoff**: `dianBackoffMs(n) = min(5·2^n, 1440) min` — schedule 5→10→20→40→80 min (cap 24h at retry 9). Worst-case 5 failures: ~2h35min vs ~25min before. `updatedAt` (Prisma @updatedAt) restarts the clock on each retry.
- **`AuditLog` cold-storage export before deletion**: `exportAuditLogsToColdStorage` writes JSONL to `./data/cold-storage/auditlog-export-{YYYY-MM-DD}-{stamp}.jsonl` + SHA-256 checksum (tamper-evidence). `AuditLogExport` Prisma model added. **Fail-closed**: if export fails, rows NOT deleted. Production TODO: migrate to S3/Glacier (JSONL format identical).
- **Stripe refund `cs_` → `pi_` fix**: webhook `charge.refunded` now syncs the Refund ledger (pending → processed, or creates new `gateway_initiated` refund). `charge.dispute.created` calls `fraudService.recordChargeback` + adds card BIN to blocklist. `charge.dispute.closed` writes `OrderEvent` audit. All non-blocking try/catch.
- **`payment_mismatch` defense** (R-6): if gateway-reported amount differs from `order.total` by >1%, `applyPaymentUpdate` refuses to mark `paid` and sets `payment_mismatch` status. Prevents the attack where a leaked secret + crafted payload marks an order paid.
- **Wallet `$transaction` atomicity**: withdrawal fee schedule (`WITHDRAWAL_FEES` map by currency COP/MXN/BRL/USD/PEN/CLP/ARS with `{ pct, min }` + `computeFee(amount, currency)` + USD fallback + `resolveWalletCurrency` reads `Tenant.currency`). `createWithdrawalRequest` + `processWithdrawal` validate positive amount + sanity bound (1_000_000_000) — closes theft vector.
- **`maskPii(type, value)`**: exported from `fraud.service.ts` with rules for email/phone/card/ip/other. Applied to fraud blocklist + log entries (e.g. `test card BIN in production (${maskPii('card', bin)})`). Closes PII leakage in audit logs.
- **PIX fail-closed** (N-5): payload missing `status` defaults to `'pending'` with `log.warn` — closes the attack where `{"endToEndId":"..."}` payload would mark an order paid.
- **Escrow design ADR** (R-18, ADR-0021): `docs/adr/0021-escrow-design.md` (268 lines, Status: Proposed). Defines `EscrowHolding` model + release/refund/dispute workflows + 7-day auto-release cron + virtual-escrow rationale. Implementation deferred to follow-up sprint.
- **`minimumAmount` validation** (R-17): `create-link/route.ts` + `payments/local/route.ts` validate `currencyConfig.minimumAmount` BEFORE fraud check. Returns 400 with clear error.
- **OFAC `customerName` field** (N-3): `FraudCheckInput` gained optional `customerName`. Dual-pass OFAC — primary by real name (high sensitivity, email forwarded), complementary by email local-part. Coverage ~80%.
- **UI payment-status badges** (N-7): `orders-view.tsx` `paymentStatusMeta(s)` returns Spanish label + Tailwind classes + icon for `paid`, `cod_pending`, `unpaid`, `pending_payment`, `payment_mismatch` (red/amber "Mismatch"), `refunded` (gray), `partial_refunded` (blue), `rejected`.

### Added — Infrastructure
- **`scripts/db-push.ts` + `scripts/db-seed.ts`**: auto-detect Prisma provider (sqlite vs postgresql) and create a temporary schema copy with the right `provider` line so `prisma db push` / `prisma db seed` work in both dev (SQLite) and CI/prod (PostgreSQL). Closes the gap where hardcoded `sqlite` in `schema.prisma` broke CI.
- **`prisma.seed` config in `package.json`**: without this config, `prisma db seed` exits silently with no error but creates no data — 37 e2e tests were failing without apparent cause.
- **35 RLS policies** on PostgreSQL (`prisma/sql/rls-policies.sql`): V1 had 20, V2 added 11 (31), V3 added 4 more (35). All multi-tenant tables covered, including `fraud_blocklist`, `fraud_event`, `velocity_window`, `refund` (N-1).
- **`.env.example`** (135 vars total: 128 active + 7 commented optional OAuth/FB-Pixel/NEXT_RUNTIME placeholders) grouped into 14 categories. 11 vars tagged `# REQUIRED in production`. README/CONTRIBUTING/SECURITY.md previously referenced a non-existent `.env.example` — now resolved.
- **CI workflow** (`.github/workflows/ci.yml`): 6 parallel jobs — lint, typecheck, unit-tests, openapi-spec (Redocly), build (with PostgreSQL 16 service container), e2e-tests (Playwright + 7-day artifact retention). All 6 green.
- **Deploy workflow** (`.github/workflows/deploy.yml`): Docker build + push to ghcr.io + SSH deploy + health gate + rollback on failure.
- **`next.config.ts` `ignoreBuildErrors: false`** (was `true`): `next build` is now a real type-safety gate (the 58 TS errors from V1 were fixed in I1-R2, so the safety net is no longer needed).

### Added — UX/SEO (7 issues fixed in IF-1 + IF-4)
- **Dashboard NAV_ITEMS fix** (P0-1, CRITICAL): `src/components/dashboard/nav-items.ts` (plain TS module, no `'use client'`) owns `ViewId` + `NAV_ITEMS` + `NavItem`. Previously `src/app/page.tsx` (server component) imported `NAV_ITEMS` from a `'use client'` sidebar module → Turbopack RSC received a client reference proxy → `.find()` failed → dashboard was **broken on ALL viewports** (the error boundary "Algo salió mal" rendered instead). 964 unit tests passed but 0 detected this — only e2e tests caught it.
- **`robots.txt` 500 fix** (SEO-1, CRITICAL): deleted static `public/robots.txt` (conflicted with `src/app/robots.ts` Metadata Route API — Next.js refused to serve either, returning 500). Now `src/app/robots.ts` serves a valid `MetadataRoute.Robots` object.
- **OG/PWA assets 307→/login fix** (SEO-2, CRITICAL): added `/og-default.svg`, `/og-default.png`, `/icon.svg`, `/icon.png`, `/apple-icon.png`, `/manifest.json`, `/sw.js` to `PUBLIC_PATTERNS` in `src/middleware.ts` (were being redirected to `/login` because the auth middleware matcher didn't exclude them).
- **OG image PNG route** (SEO-3, CRITICAL): new `src/app/og/route.tsx` (Edge runtime, ISR 1h) returns 1200×630 PNG via `next/og` `ImageResponse`. Twitter/Facebook/LinkedIn/Slack don't render SVG OG images — was ~0% CTR on shared links. `layout.tsx` OG/Twitter images now point to `/og`.
- **JSON-LD structured data** (SEO-4, HIGH): `layout.tsx` Organization schema completed with `taxID` (NIT), `address` (PostalAddress — Bogotá), `contactPoint` (customer support — telephone, email, areaServed, availableLanguage), real `sameAs` social profiles (Instagram, LinkedIn, Facebook, Twitter).
- **Canonical URLs** (SEO-5, HIGH): added canonical to 4 page-level metadata files (`status`, `vendedor`, `docs`, `parental-consent`) for link consolidation / duplicate-URL prevention.
- **WCAG AA color contrast** (UX-2, HIGH): `--primary` darkened from `oklch(0.62 0.15 158)` (emerald-500, ~2.9:1 — fails AA) to `oklch(0.55 0.15 158)` (emerald-600, ~4.5:1 — passes AA). 3 low-contrast `text-muted-foreground/70` instances on tiny text bumped to full opacity.

### Added — Testing
- **986 unit tests** (was 964), 52 files (was 51) — 22 new tests for the fintech + security + UX/SEO fixes. 0 failures (was 12 failing due to mock drift post-fintech-V3; all fixed in IF-4 by aligning mocks with the new `applyPaymentUpdate` signature, `verifyPayment` re-check, `payment_mismatch` defense, and cold-storage export phase).
- **52 e2e tests** (Playwright) — all passing. Covers auth, api, dashboard (the broken-NAV_ITEMS regression is now a permanent e2e guard), governance, llm-costs, ssr-pages, status-page.
- **CI 6/6 jobs green**: lint, typecheck, unit-tests, openapi-spec (Redocly), build (PostgreSQL 16 service container), e2e-tests (Playwright).
- **0 lint errors** (37 pre-existing warnings, all in scripts/legacy adapters — documented).
- **0 TSC errors** (was 58 before V1 remediation — fixed in I1-R2).

### Added — Rebrand (REBRAND-ZIAY)
- All "CommerceFlow OS" and "Indisutex" references → **ZIAY SAS** (131 files changed, 2567 insertions, 2567 deletions).
- Domains: `indisutex.com` → `ziay.co`, `commerceflow.indisutex.com` → `ziay.co`, `staging.commerceflow.indisutex.com` → `staging.ziay.co`.
- Emails: `security@indisutex.com` → `security@ziay.co`.
- LICENSE, README, `layout.tsx`, SECURITY.md, docs, `seed.ts` — all updated. **0 remaining references** to either old name.

### Added — Documentation (22 ADRs)
- ADR-0021 `docs/adr/0021-escrow-design.md` (268 lines, Status: Proposed) — escrow model design + release/refund/dispute workflows + 7-day auto-release cron + virtual-escrow rationale.
- Audit reports (Spanish, in `public/presentaciones/`):
  - `AUDITORIA-FINTECH.md` (V1, score 5.5/10)
  - `AUDITORIA-FINTECH-V2.md` (V2, score 7.7/10)
  - `AUDITORIA-FINTECH-V3-FINAL.md` (V3, score 8.8/10)
  - `AUDITORIA-FULL-SECURITY-CODE-TEST.md` (security / code-quality / testing — 3 dimensions)
  - `AUDITORIA-FULL-UX-SEO-DOCS-DEPLOY.md` (UX / SEO / docs / deploy — 4 dimensions)

### Changed
- All "CommerceFlow OS" / "Indisutex" references → "ZIAY SAS" (131 files).
- `next.config.ts` `typescript.ignoreBuildErrors`: `true` → `false` (now a real type-safety gate).
- `src/lib/totp.ts` `ENCRYPTION_KEY`: hardcoded fallback → fail-closed at boot in prod.
- `src/lib/totp.ts` `generateBackupCodes`: `Math.random()` → `crypto.randomInt()`.
- Webhook secret resolvers: hardcoded fallbacks → fail-closed via `src/lib/middleware/webhook-secrets.ts`.
- `src/app/og/route.tsx` OG image: SVG → PNG (`next/og` `ImageResponse`, 1200×630).
- `src/app/layout.tsx` JSON-LD Organization: incomplete → complete (`taxID`, `address`, `contactPoint`, real `sameAs`).
- `src/app/globals.css` `--primary`: `oklch(0.62 0.15 158)` → `oklch(0.55 0.15 158)` (WCAG AA).
- 9 API routes now enforce `requireTenantAccess` (was bypass).
- PayU webhook now calls `verifyPayment` after MD5 check (defense-in-depth parity with MercadoPago).
- Stripe webhook now handles `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed` (was filtering them out).
- `applyPaymentUpdate` signature: gained `amount`, `currency`, `cvvResult`, `avsResult` params (anti-fraud + payment_mismatch defense).
- Retention cleanup: now exports AuditLog rows to cold-storage JSONL (with SHA-256 checksum) before `deleteMany`.

### Fixed
- 13 security issues (9 cross-tenant bypass routes + ENCRYPTION_KEY fail-closed + 4 hardcoded webhook secrets + Math.random TOTP + nocodb-out unauthenticated + PayU verifyPayment re-check).
- 28 fintech risks resolved (96.4%) across 3 audit iterations (V1 5.5/10 → V3 8.8/10).
- 7 UX/SEO issues (dashboard broken on all viewports + robots.txt 500 + OG/PWA assets 307 + OG image SVG + JSON-LD incomplete + canonical missing + WCAG AA contrast).
- 12 failing unit tests (mock drift post-fintech-V3) — all aligned with the new correct source behavior.
- `.env.example` was missing entirely despite being referenced by README/CONTRIBUTING/SECURITY.md.

### Removed
- `public/robots.txt` (static file conflicting with `src/app/robots.ts` Metadata Route API).
- Hardcoded webhook secret fallbacks: `'commerceflow_nocodb'`, `'commerceflow_verify'`, `'ziay-dev-encryption-key-change-in-prod-32b!'` (all removed from runtime code; 4 comment references explaining what was removed remain).
- `next.config.ts` `typescript.ignoreBuildErrors: true` (no longer needed — 58 TS errors from V1 were fixed).
- `Math.random()` usage in `src/lib/totp.ts` (replaced by `crypto.randomInt()`).

## [0.3.0] - 2026-07-15 — "Comercio Agéntico"

Final score: **10.0/10** · 71 Prisma models · 94 API routes · 964 tests (51 files) · 21 ADRs · Next.js 16.2.10 · build 32.4s · 0 lint/tsc/redocly errors · QA scorecard 9.9/10.

### Added — QA Testing (964/964 pass, 51 files)
- **Build**: Lint 0 errors / 35 warnings (legacy), TSC 0 errors in main code, Next.js build ✓ Compiled in 32.4s
- **Test breakdown by category**:
  - Webhook tests: 175/175 pass (10 files — all 8 webhooks + edge cases + signature rotation)
  - Compliance tests: 101/101 pass (5 files — age-gate, retention, compliance-edge, AP2 mandates, UCP checkout)
  - Security middleware tests: 85/85 pass (7 files — CORS, CSRF, ETag, cache-headers, sanitize, HMAC, rate-limit)
  - AI agent tests: 167/167 pass (6 files — schemas, route, budget, TTL, VLM, golden cases)
  - Integration tests: 72/72 pass (4 files — AP2 chain, UCP checkout, CAPI autofire, WhatsApp inbound)
  - Service tests: 289/289 pass (14 files — all 14 services tested)
  - Payment/TOTP/format tests: 93/93 pass (7 files)
  - E2E Playwright specs: 7 files (auth, api, dashboard, governance, llm-costs, ssr-pages, status-page)
- **Endpoints**: 15/15 public = 200 ✅ · 3/3 protected = 401/307 ✅ · 20 authenticated APIs tested (16 = 200, 4 = 400 expected for POST without body) ✅
- **Storefront SSR**: `/t/saramantha` = 200 ✅
- **Protocol manifests**: UCP (4 capabilities), ACP (3), A2A (5 protocols), MCP (4 tools) — all 200 ✅
- **Security headers**: 6/6 present (X-Frame-Options, X-Content-Type-Options, HSTS, Referrer-Policy, Permissions-Policy, X-Robots-Tag) ✅
- **Prometheus metrics**: DB connected = 1, tenants = 5 ✅
- **Health check**: status = warning (chat-service not running in dev — expected) ✅
- **n8n workflows**: 28/28 valid JSON ✅
- **Redocly**: 0 errors, 0 warnings ✅
- **Prisma schema**: valid ✅
- **PWA**: manifest + service worker + icon + OG + RegisterSW — all present ✅
- **A11y**: skip-link ✅, h1 sr-only ✅, role=alert in 12 views ✅, prefers-reduced-motion ✅, 93 aria-labels ✅
- **Dark mode**: 179 dark: classes, enableSystem = true ✅
- **Security audit**: 3 any types (comments only), 0 @ts-ignore, `.env` NOT in git, 155 requireTenantAccess usages, 91 Zod schemas ✅
- **QA scorecard overall**: 9.9/10 (only point lost: health check returns `warning` because chat-service is not running in dev — production has chat-service)

### Added — Protocol Trinity (AP2 / UCP / ACP / MCP / A2A)
- AP2 mandates (Intent → Cart → Payment) as W3C Verifiable Credentials signed with ed25519 (ADR-0006)
- UCP manifest at `/.well-known/ucp` with 4 capabilities + checkout state machine (ADR-0002)
- ACP manifest + `/api/acp/v1/{checkout,orders/[id],refunds}` for ChatGPT/Copilot interoperability (bearer signature verified via ed25519)
- MCP JSON-RPC endpoint (`/api/mcp`) exposing 4 tools (ziay_search_catalog, ziay_create_checkout, ziay_get_order_status, ziay_list_payment_methods)
- A2A agent-card at `/.well-known/agent-card`
- `UcpCheckoutSession` state machine: `incomplete → requires_escalation → ready_for_complete → completed`
- Governance: mandate enforcement (maxAmount + per-category limits), escalation queue (5 hard rules), liability determination, decision log with model/provider/tokens/cost/latency tracking

### Added — Multi-Country LATAM
- 7 currencies (COP, MXN, BRL, USD, PEN, CLP, ARS) with live FX feed (cold-start DB persistence) — ADR-0012, ADR-0017
- 4 local payment methods (PSE, PIX, OXXO, SPEI) with webhook receivers + HMAC verification — ADR-0013
- Country-specific tax handling (IVA/IGV/ICMS) for 7 countries
- pt-BR locale added (4 locales total: es-CO, es-MX, en-US, pt-BR)
- `FxRate` model for cold-start persistence of FX rates (DRY cache + DB combo)

### Added — Compliance Regulatorio Colombia (6 modules, 5 laws)
- Ley 2573 de 2026: KYC gate for credit/installment purchases (`IdentityVerification`)
- Ley 1581 de 2012: Consent records + DSR endpoint + automated retention cleanup (cron)
- Ley 1480 Art 47: Derecho al retracto (5-day cooling-off period) with **automated refund post-retracto** (Sprint 14, ADR-0019) — fire-and-forget gateway refund + `OrderEvent` audit trail
- Ley 1098/2006: Age gate + parental consent for minors
- Decreto 745/2014: DIAN electronic invoicing with CUFE (SHA-384) + Alegra adapter (Sprint 14, ADR-0020) — `submitToDian()` wired to `AlegraDianAdapter.createInvoice()`, `checkStatus()`, `sendByEmail()`
- Privacy policy + Terms of service pages (`/privacy`, `/terms`, `/legal`)

### Added — Monitoring Stack (Sprint 10)
- Prometheus metrics endpoint (`/api/metrics`)
- 6 alert rules (DB down, high memory, process restart, pending withdrawals, no-orders, support overload) — `monitoring/alerts.yml`
- Alertmanager with team-based routing (PagerDuty + Slack) — `monitoring/alertmanager.yml`
- Grafana dashboard (auto-provisioned via `monitoring/grafana-dashboard.json`)
- Loki log aggregation (30-day retention) + Promtail shipping
- Public status page (`/status`) with 90-day uptime bars + incident history
- Admin incident management UI (`/admin/incidents`) — Sprint 12
- Log shipping (pino → external service)

### Added — AI Agents (24 agents across 6 stages)
- 24 agents: discovery, evaluation, decision, payment, fulfillment, learning
- LLM adapter (Zai/OpenAI/xAI/Ollama) — no direct `ZAI.create()` calls (ADR-0004)
- 11 Zod output schemas for JSON-returning agents
- Prompt injection defense (`wrapUserInput` + `ANTI_INJECTION_PREFIX`)
- Per-tenant daily + monthly LLM cost budget with 80% warning alerts (socket-driven banner)
- Pipeline memory persistence in `Conversation` (24h TTL)
- Live eval harness (11 golden cases + VLM pipeline) — `scripts/eval-live.ts`, `scripts/eval-vlm.ts`
- LLM cost dashboard view (`/dashboard` LLM costs tab) with `byModel` breakdown
- Cost tracking API: `/api/llm/costs`, `/api/llm/costs/breakdown`, `/api/llm/budget`

### Added — Frontend (21 dashboard views)
- LLM costs view + governance escalations view (Sprint 8A)
- Admin incident management view (Sprint 12, `SPRINT-ADMIN-INCIDENTS-001`)
- Status page (`/status`) with uptime bars + incident history (Sprint 12)
- **SSR shell** for dashboard layout + server-side admin guard (Sprint 13, ADR-0016) — server component + client islands, improves LCP significantly
- Budget warning banner (socket-driven, 80% threshold)
- PWA (manifest + service worker + SVG icons)
- WCAG 2.1 AA (skip-link, h1, reduced-motion, ARIA, focus-visible)
- Dark mode (respects OS preference)
- Command palette (Cmd+K)
- Recharts lazy-load (bundle optimization)

### Added — Security hardening (Sprint 8D, `SPRINT-HARDENING-FINAL-001`)
- Input sanitization middleware (prototype pollution defense) — ADR-0014
- CORS allow-list (origin validation) — ADR-0015
- CSRF Origin check on mutations — ADR-0015
- Auth rate limiting (5/min on login, 60/min global)
- Webhook signature rotation grace period (Sprint 12, ADR-0018) — accepts both old + new secrets during rotation
- 19 cross-tenant auth bypass routes fixed (`requireTenantAccess`)
- TOTP verification real (not bypass)
- ACP bearer signature verification (ed25519)
- ENCRYPTION_KEY production guard
- CSP on HTML responses
- XSS fix in SSR JSON-LD (`safeJsonLd`)

### Added — Documentation (21 ADRs)
- 20 ADRs (Architecture Decision Records) + 1 README = 21 files in `docs/adr/`
  - 0001-multi-tenant-rbac · 0002-ap2-ucp-protocol-trinity · 0003-sqlite-to-postgresql
  - 0004-llm-adapter-pattern · 0005-webhook-always-200 · 0006-ed25519-for-mandates
  - 0007-own-stack-over-meta-business-agent · 0008-retention-automation · 0009-bullmq-vs-cron
  - 0010-capi-autofire-architecture · 0011-webhook-error-handling · 0012-multi-currency-latam
  - 0013-local-payment-methods · 0014-input-sanitization · 0015-cors-csrf-hardening
  - 0016-ssr-shell-pattern · 0017-fx-rate-persistence · 0018-webhook-signature-rotation
  - 0019-automated-refund-retracto · 0020-dian-alegra-integration
- OpenAPI 3.1 spec (93 paths, 136 operationIds, 20 tags, `x-tagGroups`) — ReDoc at `/docs` with tag-grouped sidebar
- API Cookbook (9 recipes)
- ERD auto-generated SVG + Mermaid (71 models)
- DR Runbook (RTO 4h, RPO 24h)
- CONTRIBUTING + STYLE_GUIDE + .editorconfig
- Docs INDEX with organized structure

### Added — Infrastructure
- Docker Compose (16 services: app, chat-service, postgres, redis, minio, nocodb, n8n, ollama, uptime-kuma, caddy, mailhog, **prometheus, alertmanager, grafana, loki, promtail**)
- CI with PostgreSQL (not just SQLite)
- Custom Caddy image with rate-limit plugin
- Real deploy.yml (Docker build + push + SSH deploy + health gate + rollback)
- Pre-commit hook (tsc + eslint)
- Conventional commits check
- `.dockerignore` (60MB → 5MB build context)
- `migration_lock.toml` → postgresql

### Added — Tests (964 tests, 51 files)
- 51 test files: 35 unit + 10 webhook + 7 middleware + 4 integration + 1 eval + 5 src/lib inline
- Webhook tests: mercado-pago, wompi, stripe, payu, pse, pix, whatsapp, meta (HMAC + idempotency) + edge cases + signature rotation (175 tests)
- Middleware tests: cors, csrf, etag, cache-headers, rate-limit, hmac, sanitize (85 tests)
- Integration tests: ap2-mandate-chain, ucp-checkout-flow, capi-autofire, whatsapp-inbound-flow (72 tests)
- Service tests: all 14 services covered (289 tests)
- Compliance tests: age-gate, retention, compliance-edge, AP2 mandates, UCP checkout (101 tests)
- AI agent tests: schemas, route, budget, TTL, VLM, golden cases (167 tests)
- Eval tests: golden-cases (11 LLM scenarios), VLM pipeline
- Payment/TOTP/format tests (93 tests)
- E2E Playwright specs: 7 (auth, api, dashboard, governance, llm-costs, ssr-pages, status-page)
- Webhook signature rotation test (old + new secret acceptance)
- Pipeline memory TTL test
- LLM budget test (daily + monthly thresholds)

### Added — WhatsApp Cloud API
- End-to-end functional WhatsApp Cloud API send + receive
- `hub.challenge` handshake verification
- CAPI auto-fire on payment (closed-loop attribution) — ADR-0010
- First Response Time (TTR) tracking
- Channel contribution margin service

### Changed
- Tenant switcher defaults to user's tenant (was first in list)
- AI agents use `role: 'system'` (was `role: 'assistant'`)
- LLM calls go through adapter (was direct ZAI.create)
- `.env` removed from git tracking
- `migration_lock.toml` → postgresql (was sqlite)
- `ignoreBuildErrors: false` (was true)
- `reactStrictMode: true` (was false)
- 24+ lint rules re-enabled as warnings
- WhatsApp webhook now parses messages (was stub)
- Commission POST race condition (upsert)
- 4 adapter crearPedido now atomic ($transaction)
- N+1 in monetization/overview services fixed
- Recharts lazy-loaded (bundle size optimization)
- OpenAPI spec upgraded to OAS 3.1 (was 3.0) — Redocly clean

### Fixed
- 11 security vulnerabilities (KYC bypass, identity-linking, ENCRYPTION_KEY, ACP bearer, cross-tenant credentials/commission/governance/consent, XSS JSON-LD, CSP)
- 6 infra blockers (.env in git, migration_lock, Caddyfile, .dockerignore, deploy.yml, start-server.sh)
- 4 AI critical issues (role:system, Zod validation, confidence real, prompt injection defense)
- 4 legal P0 (privacy/terms, retention, consent gate, age verification)
- DIAN invoicing generates CUFE AND submits via Alegra (was stub — Sprint 14)
- Retracto cancels order AND auto-refunds via payment adapter (was TODO — Sprint 14, ADR-0019)

### Removed
- `framer-motion` (unused dependency)
- 10 unused npm packages
- `ignoreBuildErrors` config
- `noImplicitAny: false` config
- Stub `submitToDian()` (replaced with Alegra-backed implementation)

## [0.2.0] - 2026-07-13

### Added
- Service layer (13 services, 76% API coverage)
- Socket.io chat-service with JWT auth + tenant room isolation
- Multi-provider LLM adapter (Zai/OpenAI/xAI/Ollama)
- BullMQ queue for CAPI + catalog sync
- LRU cache (1000 entries)
- Rate limiting (60/min global + per-route)
- Idempotency (in-memory + DB-backed)
- Sentry error tracking
- Pino structured logging
- Docker Compose (11 services)

### Changed
- 17 dashboard views with skeleton/error/empty states
- WCAG AA accessibility across all views
- Responsive 375px mobile
- Command palette (Cmd+K)

## [0.1.0] - 2026-06-15

### Added
- Initial release
- 26 AI agents (pre-sale, post-sale, intelligence, specialist)
- 4 payment gateways (MercadoPago, Wompi, Stripe, PayU)
- 6 webhooks with HMAC verification
- 4 brands (Saramantha, Majestic, Lovely, Reina)
- Multi-tenant RBAC (6 roles)
- NextAuth.js v4 + JWT

## [0.4.2] - 2026-07-19 — "Orchestrator Hardened"

### Fixed — Orchestrator (evaluación honesta externa, score 6/10 → 9/10)
- **ORC-1**: Substring matching → structured JSON output para detección de perfil. El agente profile ahora retorna JSON validado por schema. Fallback a substring con warning log.
- **ORC-2**: Datos demo hardcodeados → flag `isDemo` en OrchestratorState. En producción (isDemo=false), el orquestador pausa y pide items/dirección al cliente en vez de auto-pick productos o usar dirección falsa.
- **ORC-3**: Circuit breaker implementado (`src/lib/agents/circuit-breaker.ts`). 3 estados (closed/open/half-open), 5 fallos consecutivos → open, 60s reset. Wired en `callAgentDirect`.
- **ORC-4**: Profile agent prompt actualizado para retornar JSON estructurado.

### Changed
- `OrchestratorState` ahora tiene campo `isDemo?: boolean` (default true para backward compat)
- Profile agent prompt ahora pide JSON: `{ "profile": "mayorista|...", "reasoning": "...", "question": "..." }`

### Presentations
- 14 HTML presentations made fully responsive (mobile iPhone + Android + web)
- Fixed overlaps, overflow, and touch targets across all presentations
- Added viewport-fit=cover, clamp() typography, safe-area-inset, scroll-snap
