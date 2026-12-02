#!/usr/bin/env node
/**
 * scripts/fix-windows-bin-shims.mjs — create extensionless .bin shims on Windows.
 *
 * WIN-SHIMS-001 — bun on Windows installs bin entries as `<name>.exe` +
 * `<name>.bunx` (no extensionless shim, no `.cmd`). Tools that probe
 * `node_modules/.bin/<name>` via fs.existsSync and then execute it
 * (prisma-erd-generator probes `mmdc` and crashes `prisma generate` with a
 * Unix `find` on cmd.exe before its own fallback — see prisma/schema.prisma
 * comment) break on Windows-only setups.
 *
 * Fix: copy the real `<name>.exe` to `<name>` (idempotent — skipped when the
 * extensionless file already exists or the .exe source is missing). A PE
 * copy executes via CreateProcess directly AND via cmd.exe PATHEXT
 * resolution, so both probe styles work.
 *
 * Wired as the `postinstall` npm script so it self-heals after every
 * `bun install` / `npm install`. No-op on non-win32 platforms (CI/ubuntu).
 *
 * Usage:
 *   node scripts/fix-windows-bin-shims.mjs   # via postinstall
 */

import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Tools known to probe `node_modules/.bin/<name>` without extension.
export const SHIM_TARGETS = ['mmdc']

/**
 * Create extensionless shims for Windows. Returns the list of shims created
 * (empty on non-win32 platforms or when everything already exists).
 *
 * @param {string} binDir absolute path to node_modules/.bin
 * @param {string} [platform] injectable for tests (defaults to process.platform)
 */
export function ensureWindowsBinShims(binDir, platform = process.platform) {
  if (platform !== 'win32') return []
  const created = []
  for (const name of SHIM_TARGETS) {
    const shimPath = join(binDir, name)
    const exePath = `${shimPath}.exe`
    if (!existsSync(shimPath) && existsSync(exePath)) {
      copyFileSync(exePath, shimPath)
      created.push(shimPath)
    }
  }
  return created
}

// ── main ────────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href) {
  const binDir = join(process.cwd(), 'node_modules', '.bin')
  const created = ensureWindowsBinShims(binDir)
  if (created.length > 0) {
    console.log(`[fix-windows-bin-shims] created: ${created.join(', ')}`)
  }
}
