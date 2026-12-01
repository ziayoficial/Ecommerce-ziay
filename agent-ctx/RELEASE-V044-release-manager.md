# Task RELEASE-V044 — Release Manager (corte de release v0.4.4 "Security Closure")

**Fecha:** 2026-12-01
**Alcance:** cerrar el ciclo `[Unreleased]` del CHANGELOG como release v0.4.4, con pre-flight de los 6 jobs de CI, actualización de docs del release (patrón v0.4.3), commit y tag.

## Contexto cargado

- `CHANGELOG.md` `[Unreleased]` — contenía 3 lotes sin release: AUDIT-CYCLE-4 (H1-H3, M1-M3, L1-L2, 9 módulos muertos), vision pipeline anti-injection (PR #12), ANTIFRAUD-VERIFY-001 (PRs #4/#5/#6).
- `RELEASE-NOTES.md` — patrón: sección nueva arriba (H1 por release), releases previos preservados debajo separados por `---`.
- `worklog.md` (cola) — estado AUDIT-CYCLE-4: 1169 passed | 18 skipped, lint 0 errores, tsc 0 errores, 2 fallos E2E declarados ambientales por disco.
- `AGENTS.md` — pre-flight obligatorio replicando los 6 jobs de `.github/workflows/ci.yml`.
- Sin git tags previos en el repo (releases anteriores solo por commit/docs).

## Cambios hechos

1. **Diagnóstico E2E antes de aceptar "ambiental"** (regla: fixes cosméticos no):
   - `GET /api/webhooks/whatsapp` → 500 en el standalone de producción sin `WA_VERIFY_TOKEN`. Verificado que es fail-closed **intencional** (`src/app/api/webhooks/whatsapp/route.ts:50-58`, IF-2 · S-12) y que CI inyecta los tokens en el job e2e (`ci.yml:154-155`). Era un gap de parity local↔CI, no un bug de app.
   - `/api/health` 503 × 2: check `disk_space` con umbral `<10%` (`src/app/api/health/route.ts:241`) reporta 2.5% libre (5.92 GB de 237.8 GB). Ambiental real: los cachés del repo suman ~0.42 GB — insuficiente para llegar al 10%.
2. **FIX E2E-PARITY-001** — `playwright.config.ts` `webServer.env` ahora inyecta `WA_VERIFY_TOKEN` y `META_VERIFY_TOKEN` (mismos valores de `ci.yml`). Sin cambios de comportamiento en la app. Re-corrida E2E completa: los 2 tests de whatsapp pasan.
3. **Version bump** — `package.json` 0.4.3 → 0.4.4; `package-lock.json` (campos raíz líneas 3/9, sin tocar versiones de dependencias).
4. **CHANGELOG.md** — `[Unreleased]` → `[0.4.4] - 2026-12-01 "Security Closure"` + resumen (11 hallazgos, Critical = 0, cifras verificadas) + subsección "Fixed — E2E parity local↔CI".
5. **RELEASE-NOTES.md** — sección v0.4.4 arriba: Highlights (H1-H3, M1-M3, L1-L4, vision anti-injection, anti-fraude, E2E-PARITY-001), Migration Guide (Required: None; Recommended: verificar tokens de webhook en prod), What's Next (I1, BullMQ, escrow, cold-storage). v0.4.3 y v0.4.0 intactos debajo.
6. **README.md** — badge status v0.4.4, badge tests 1169/1169, línea de versión, párrafo de cifras (81 models / 126 routes / 1169 tests / 72 files) + nota AUDIT-CYCLE-4 Critical = 0.
7. **worklog.md** — entrada RELEASE-V044 con las cifras medidas en esta sesión.

## Verificación corrida (6/6 jobs de CI, local)

| Job | Resultado |
|---|---|
| lint | 0 errores, 74 warnings (was 63; +11 de tests nuevos) |
| typecheck | 0 errores (`bunx tsc --noEmit`) |
| unit-tests | **1169 passed \| 18 skipped** (72 archivos, 24.07s) |
| openapi | Redocly válido |
| build | OK (standalone + post-build) |
| e2e | **67 passed + 1 flaky recuperado; 2 failed = disk-environmental** (mismo criterio que AUDIT-CYCLE-4; pasan en CI con disco sano) |

Cifras verificadas contra el disco real (no heredadas del worklog): 126 `route.ts` bajo `src/app/`, 81 modelos en `prisma/schema.prisma`.

## Open (accepted)

1. **I1 (Info)** — admins tenant-bound operan wallets de toda la plataforma; restringirlo requiere diseño (`Trafficker` no tiene `tenantId` en el schema). Pendiente de decisión — ver `agent-ctx/AUDIT-CYCLE-4-full-stack-security-auditor.md` § Open.
2. **2 fallos E2E ambientales** (`/api/health` × disk_space) — el volumen C: local está al 2.5% libre; en CI pasan.
3. **SEGURIDAD reportada al usuario** — `Token Contents.txt` (sin trackear, raíz del repo) contiene un PAT de GitHub en texto plano; expuesto también en sesión de chat → **rotación requerida** en github.com/settings/tokens. Excluido del commit por staging explícito.
