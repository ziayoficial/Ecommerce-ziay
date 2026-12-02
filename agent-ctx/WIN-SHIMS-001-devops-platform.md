# Task WIN-SHIMS-001 — DevOps/Platform (scripts y toolchain cross-platform Windows)

**Fecha:** 2026-12-02
**Tarea:** cerrar el backlog de scripts Windows-broken detectado en I1-TRAFFICKER-TENANT-001 (clase L63): `scripts/db-push.ts` / `db-seed.ts` no ejecutaban prisma en cmd.exe y el generador ERD crasheaba `prisma generate`.

## Root cause (evidencia, no suposición)

Bun en Windows instala los bin entries como `<name>.exe` + `<name>.bunx` — **sin shim sin extensión ni `.cmd`**:

1. `scripts/db-push.ts` / `db-seed.ts` ejecutaban `execSync('./node_modules/.bin/prisma ...')` → cmd.exe no puede ejecutar ese path Unix-style → `"." no se reconoce como un comando interno`.
2. `prisma-erd-generator` (decodificado de su bundle minificado): `a = resolve(join(config.mmdcPath || "node_modules/.bin", "mmdc"))`; si `existsSync(a)` falla → `execSync("find ../.. -name mmdc")` (Unix) → en Windows `FIND.EXE` con sintaxis incorrecta → crash fatal de `prisma generate` completo (el cliente no se genera).
   - Descubrimiento clave: el generador **no** tiene bypass por env; su `find` corre ANTES de cualquier fallback a `.mmd`.

## Cambios hechos

1. **`scripts/db-push.ts` + `scripts/db-seed.ts`** — `./node_modules/.bin/prisma` → `bunx prisma` (con comentario WIN-SHIMS-001). Cross-platform: bunx resuelve el install local dondequiera que corra el script (bun está garantizado — son scripts con shebang bun); CI (ubuntu) usa `bun run db:push`/`db:seed` y sigue funcionando igual.
2. **`scripts/fix-windows-bin-shims.mjs`** (nuevo, Node puro — patrón `post-build.mjs`/L63) — `ensureWindowsBinShims(binDir, platform)`: en win32 copia `node_modules/.bin/mmdc.exe` → `node_modules/.bin/mmdc` (idempotente, skip si falta el .exe fuente). Una copia PE sin extensión ejecuta tanto por CreateProcess directo como por resolución PATHEXT de cmd.exe — cubre el probe `existsSync` Y la ejecución `"${a}" -i ...` del generador.
3. **`package.json`** — hook `postinstall: node scripts/fix-windows-bin-shims.mjs` → se auto-repara tras cada install (no-op en ubuntu/CI gracias al guard de plataforma). Node puro para no romper installs npm-sin-bun.
4. **`docs/erd.svg`** — regenerado al verificar `db:generate`; ahora documenta `Trafficker.tenantId` + relación (actualización legítima del diagrama, no artefacto).
5. **No se tocó** el paquete de terceros ni el schema para el ERD (el `generator erd` restaurado en I1 quedó como está; el fix es a nivel de entorno, no de config).

## Verificación corrida

- `node scripts/fix-windows-bin-shims.mjs` → `created: node_modules\.bin\mmdc` ✓
- `bun run db:generate` → **end-to-end en Windows**: Prisma Client + `Generated Entity-relationship-diagram to docs/erd.svg in 10.53s` ✓ (antes: crash fatal)
- `bun run db:push` → end-to-end en Windows (`[db-push] ✅ Done` + ERD) ✓
- `tests/unit/fix-windows-bin-shims.test.ts` (nuevo, 5 tests): no-op en linux, copia en win32, idempotencia (no sobreescribe), skip sin .exe fuente, target declarado ✓
- Suite completa: **1202 passed | 15 skipped (75 archivos)** — 0 regresiones (1ª corrida tuvo 1 flake de la clase conocida de vitest en esta máquina; 2ª corrida íntegra en verde)
- lint: 0 errores · tsc: 0 errores ✓
- CI ubuntu: postinstall no-op (guard win32) + `bunx` disponible donde corre bun ✓

## Open (accepted)

1. `mmdc` local requiere chromium (puppeteer); si no está, el generador cae a su fallback `docs/erd.mmd` (mismo comportamiento que CI con `PUPPETEER_SKIP_DOWNLOAD`).
2. El shim se recrea en cada `bun install` vía postinstall — si bun cambia su esquema de shims (`<name>.exe` → otro), revisar `SHIM_TARGETS`.
