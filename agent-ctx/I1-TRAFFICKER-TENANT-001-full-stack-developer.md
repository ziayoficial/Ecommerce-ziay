# Task I1-TRAFFICKER-TENANT-001 — Senior Full-Stack Developer (wallet/trafficker tenant scoping)

**Fecha:** 2026-12-02
**Tarea:** cerrar el hallazgo **I1 (Info)** de AUDIT-CYCLE-4 — "admin tenant-bound opera wallets de toda la plataforma" — con la **Opción A** elegida por el usuario (fix raíz con migración, no aceptación documental).

## Contexto cargado

- `agent-ctx/AUDIT-CYCLE-4-full-stack-security-auditor.md` § Open — I1: `isPrivileged` por rol permite a admin tenant-bound operar wallets de traffickers cross-tenant; `Trafficker` no tenía `tenantId` en schema.
- `src/lib/auth-helpers.ts` — `User.tenantId` YA existe (nullable, plataforma = null) y viaja en la sesión (augment de next-auth).
- `wallet/route.ts:122` (lectura explícita), `:148` (demo view global), `trafficker/route.ts:28,48` (role-only) — evidencia archivo:línea.
- Módulo crítico (wallet/payouts) → segunda pasada del diff obligatoria (AGENTS.md).

## Decisión de diseño (aprobada por el usuario)

**Opción A — fix raíz**: `Trafficker.tenantId` nullable + backfill desde campañas + predicado compartido `isPrivilegedForTenant`. Regla: plataforma (tenantId null) opera todo; tenant-bound solo su tenant; targets legacy sin tenantId → **fail-closed**; self (email match) siempre pasa.

## Cambios hechos

1. **`prisma/schema.prisma`** — `Trafficker.tenantId String?` + relación `tenant` + `@@index([tenantId])` + reversa `Tenant.traffickers`. Nota Windows: el generador ERD (`find ../.. -name mmdc`) crashea en cmd.exe → se deshabilitó TEMPORALMENTE para `prisma generate` y se restauró (CI en ubuntu lo ejecuta). `scripts/db-push.ts` falla en Windows (`./node_modules/.bin/prisma` no resuelve en cmd.exe — L63); workaround: `bunx prisma db push` directo. **Reportado como backlog, no fixeado (fuera de alcance).**
2. **`src/lib/authorization.ts`** (nuevo) — `isPrivilegedRole` + `isPrivilegedForTenant(session, targetTenantId)`. Módulo plano sin imports de next/server → los tests ejercen el predicado REAL (no mockeado).
3. **`src/lib/services/trafficker.service.ts`** — `getFirstTrafficker(tenantId?)` (demo view por tenant) y `createTrafficker({tenantId?})` (stamping al crear). Firmas retrocompatibles; único caller de producción en cada caso.
4. **`src/app/api/trafficker/route.ts`** — `authorizeTraffickerAccess` ahora recibe `targetTenantId`; GET/withdraw/confirm/fail usan el tenant del trafficker/campaña; `create_campaign`/`register_sale` usan `body.tenantId` (+ integridad: trafficker stampado no puede colgarse de campaña de otro tenant → 400); `register` stamping con el tenant del caller. Gate de tenant en confirm/fail DESPUÉS del fetch del sale (role gate primero → sin oracle de existencia para no-privilegiados, se conserva el patrón de AUDIT-CYCLE-4).
5. **`src/app/api/wallet/route.ts`** — `resolveTrafficker` explicitId gateado por `t.tenantId`; demo view → `getFirstTrafficker(session.tenantId)`. Todas las acciones POST (process_withdrawal, record_transaction, request_withdrawal) pasan por el resolver → cubiertas transitoriamente. Shapes de respuesta sin cambios.
6. **`scripts/backfill-trafficker-tenant.ts`** (nuevo, idempotente) — deriva tenantId de `TraffickerCampaign.tenantId` (más reciente si multi-tenant, con warn); sin campañas → null (fail-closed). Corrido: 0 filas en dev.
7. **`eslint.config.mjs`** — `playwright-report/**` + `test-results/**` en ignores (artefactos generados; un trace asset minificado rompía `bun run lint` local post-E2E; CI hace checkout limpio y nunca lo ve).

## Segunda pasada del diff financiero (checklist AGENTS.md)

- Guards ANTES de side-effects: tenant gate corre antes de `confirmSale`/`failSale`/`requestWithdrawal`/`processWithdrawal`. ✓
- Oracle de existencia: role gate sigue primero en confirm/fail (403 sin DB read para no-privilegiados). El 404-vs-403 en `getTraffickerById` previo a authorize es comportamiento pre-existente (sin cambios). ✓
- Firmas/shapes: `getFirstTrafficker`/`createTrafficker` opcionales; respuestas HTTP sin cambios (trafficker.tenantId no se expone en responses). UI wallet sin impacto. ✓
- Caminos residuales de dinero cross-tenant: ninguno — todas las acciones de wallet pasan por `resolveTrafficker` (gateado) o por el sale gate (confirm/fail). ✓
- Nota (no regresión, diseño pre-existente): `isSelf` bypasea el tenant gate en create_campaign/register_sale — consistente con ROLES (trafficker = rol de plataforma); register_sale no mueve dinero (crea venta pending). Documentado, sin cambio.

## Verificación corrida (6/6 jobs de CI, local, con código actual)

| Job | Resultado |
|---|---|
| lint | 0 errores, 76 warnings (+2 tests nuevos) |
| typecheck | 0 errores (bunx tsc --noEmit) |
| unit-tests | **1197 passed \| 15 skipped** (74 archivos; baseline 1169/18 — +28 tests nuevos, 0 regresiones) |
| openapi | Redocly válido |
| build | OK (standalone con los cambios) |
| e2e | 65 passed + 3 flaky recuperados en retry + **2 failed ambientales (disk_space <10%)** — mismo baseline documentado en RELEASE-V044 |

Tests nuevos: `tests/unit/trafficker-tenant-scoping.test.ts` (18) + `tests/unit/wallet-tenant-scoping.test.ts` (9) — predicado real ejercitado vía handlers; +1 ajuste de contrato en `trafficker.service.test.ts` (payload de create incluye `tenantId: null`).

Flakiness E2E observada (clase conocida en esta máquina): governance/llm-costs/logistics fallan con `signIn` timeout y snapshot vacío bajo workers paralelos; 2/2 passed en re-corrida aislada de governance. No relacionado con este diff (falla en helpers.ts:22, antes de tocar rutas nuevas).

## Open (accepted)

1. `scripts/db-push.ts` Windows-broken (Unix path en execSync) + generador ERD Windows-broken (`find` Unix) — backlog (L63); workaround documentado arriba.
2. `register_account` en wallet route toma `tenantId` del query param sin validación (línea ~266/314) — sin movimiento de dinero (solo resuelve moneda), pero reportar como posible hallazgo futuro.
3. Los 2 fallos E2E ambientales por disco local (umbral <10% en `disk_space`).
