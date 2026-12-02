// Unit tests for scripts/fix-windows-bin-shims.mjs
// TASK: WIN-SHIMS-001
//
// bun on Windows installs bin entries as `<name>.exe` (no extensionless
// shim), so prisma-erd-generator's existsSync(`node_modules/.bin/mmdc`)
// fails and it crashes `prisma generate` with a Unix `find` on cmd.exe.
// The script copies the real .exe to the extensionless path, idempotently,
// and is a no-op on non-win32 platforms.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ensureWindowsBinShims, SHIM_TARGETS } from '../../scripts/fix-windows-bin-shims.mjs'

let binDir: string

beforeEach(() => {
  binDir = join(mkdtempSync(join(tmpdir(), 'win-shims-')), 'node_modules', '.bin')
  mkdirSync(binDir, { recursive: true })
})

afterEach(() => {
  rmSync(binDir, { recursive: true, force: true })
})

describe('ensureWindowsBinShims', () => {
  it('no-op on non-win32 platforms', () => {
    writeFileSync(join(binDir, 'mmdc.exe'), 'fake-exe')
    const created = ensureWindowsBinShims(binDir, 'linux')
    expect(created).toEqual([])
    expect(existsSync(join(binDir, 'mmdc'))).toBe(false)
  })

  it('copies mmdc.exe to the extensionless shim on win32', () => {
    writeFileSync(join(binDir, 'mmdc.exe'), 'fake-exe')
    const created = ensureWindowsBinShims(binDir, 'win32')
    expect(created).toEqual([join(binDir, 'mmdc')])
    expect(existsSync(join(binDir, 'mmdc'))).toBe(true)
    expect(readFileSync(join(binDir, 'mmdc'), 'utf8')).toBe('fake-exe')
  })

  it('is idempotent — existing shim is not overwritten', () => {
    writeFileSync(join(binDir, 'mmdc.exe'), 'fake-exe')
    ensureWindowsBinShims(binDir, 'win32')
    writeFileSync(join(binDir, 'mmdc'), 'modified')
    const created = ensureWindowsBinShims(binDir, 'win32')
    expect(created).toEqual([])
    expect(readFileSync(join(binDir, 'mmdc'), 'utf8')).toBe('modified')
  })

  it('skips targets without an .exe source (nothing to copy from)', () => {
    const created = ensureWindowsBinShims(binDir, 'win32')
    expect(created).toEqual([])
    expect(existsSync(join(binDir, 'mmdc'))).toBe(false)
  })

  it('declares mmdc as the known shim target', () => {
    expect(SHIM_TARGETS).toContain('mmdc')
  })
})
