// Unit tests for src/app/api/wallet/route.ts — TENANT-scoped privilege
// TASK: I1-TRAFFICKER-TENANT-001 (closes AUDIT-CYCLE-4 Info finding I1)
//
// Before: wallet/route.ts:121-129 `isPrivileged = role === 'admin' || role
// === 'finance'` let a tenant-bound admin read ANY trafficker's balance /
// transactions, and :148 served the platform-wide FIRST trafficker as the
// "demo view" for any admin/finance.
//
// Now (real `isPrivilegedForTenant` from src/lib/authorization.ts — NOT
// mocked, the route exercises the real predicate):
//   - platform-level admin/finance (session.tenantId = null) → all tenants
//   - tenant-bound admin/finance → own tenant only (fail-closed on targets
//     without tenantId)
//   - self (email match) → always allowed
//
// Mock strategy mirrors tests/unit/trafficker-route-authorization.test.ts
// plus `@/lib/db` and `capture-error` (wallet route dependencies).

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { NextRequest } from 'next/server'

// ── Mock: auth-helpers ───────────────────────────────────────────────────
const { authMock } = vi.hoisted(() => ({
  authMock: {
    requireAuth: vi.fn(),
    requireTenantAccess: vi.fn(),
  },
}))
vi.mock('@/lib/auth-helpers', () => authMock)

// ── Mock: @/lib/db (resolveWalletCurrency dependency — not exercised) ───
const { dbMock } = vi.hoisted(() => ({
  dbMock: {
    walletAccount: { findUnique: vi.fn() },
    tenant: { findUnique: vi.fn() },
  },
}))
vi.mock('@/lib/db', () => ({ db: dbMock }))

// ── Mock: services (wallet + trafficker) ────────────────────────────────
const { walletServiceMock, traffickerServiceMock } = vi.hoisted(() => ({
  walletServiceMock: {
    getWalletDashboard: vi.fn(),
    getWalletAccount: vi.fn(),
    getTwoFactorConfig: vi.fn(),
  },
  traffickerServiceMock: {
    getTraffickerById: vi.fn(),
    getTraffickerByEmail: vi.fn(),
    getFirstTrafficker: vi.fn(),
  },
}))
vi.mock('@/lib/services', () => ({
  walletService: walletServiceMock,
  traffickerService: traffickerServiceMock,
}))

// ── Mock: rate-limit (bypass in-memory state) ───────────────────────────
vi.mock('@/lib/middleware/rate-limit', () => ({
  rateLimit: vi.fn(() => null),
}))

// ── Mock: totp (wallet route imports 3 named exports) ───────────────────
vi.mock('@/lib/totp', () => ({
  generateTOTPSecret: vi.fn(),
  verifyTOTP: vi.fn(() => true),
  hashBackupCodes: vi.fn(),
}))

// ── Mock: capture-error ─────────────────────────────────────────────────
vi.mock('@/lib/capture-error', () => ({
  captureError: vi.fn(),
}))

// ── Mock: logger ────────────────────────────────────────────────────────
const { loggerMock } = vi.hoisted(() => {
  const m: {
    info: ReturnType<typeof vi.fn>
    warn: ReturnType<typeof vi.fn>
    error: ReturnType<typeof vi.fn>
    debug: ReturnType<typeof vi.fn>
    child: () => unknown
  } = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: () => m,
  }
  return { loggerMock: m }
})
vi.mock('@/lib/logger', () => ({
  getLogger: () => loggerMock,
  logger: loggerMock,
  default: loggerMock,
}))

// ── Mock: Sentry (withErrorHandling imports it) ─────────────────────────
vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

// ── Import the route handler AFTER all mocks are in place ───────────────
import { GET } from '@/app/api/wallet/route'
import type { Session } from 'next-auth'

// ── Helpers ──────────────────────────────────────────────────────────────
const OWN_TENANT = 'saramantha'
const OTHER_TENANT = 'majestic'
const TRAFFICKER_EMAIL = 'sebastian@trafficker.co'

function get(url: string) {
  const req = new NextRequest(url, { method: 'GET' })
  return GET(req, undefined as never)
}

interface SessionOverrides {
  email?: string | null
  role: string
  tenantId?: string | null
}

function setSession(overrides: SessionOverrides) {
  authMock.requireAuth.mockResolvedValue({
    session: {
      user: {
        id: 'user-1',
        email: overrides.email ?? null,
        role: overrides.role,
        tenantId: overrides.tenantId ?? null,
      },
    } as unknown as Session,
    error: null,
  })
}

function mockTrafficker(overrides: Record<string, unknown> = {}) {
  return {
    id: 'traf-1',
    email: TRAFFICKER_EMAIL,
    name: 'Sebastián Marín',
    phone: null,
    tenantId: OWN_TENANT,
    walletBalance: 100_000,
    status: 'active',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  walletServiceMock.getWalletDashboard.mockResolvedValue({
    transactions: [],
    accounts: [],
    withdrawals: [],
    twoFactor: null,
  })
})

describe('GET /api/wallet?traffickerId= — tenant-scoped read', () => {
  it('403 for a tenant-bound admin reading another tenant wallet', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OTHER_TENANT }))

    const res = await get(`http://localhost/api/wallet?traffickerId=traf-1`)
    expect(res.status).toBe(403)
    expect(walletServiceMock.getWalletDashboard).not.toHaveBeenCalled()
  })

  it('403 fail-closed for a tenant-bound admin on a legacy trafficker (tenantId null)', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: null }))

    const res = await get(`http://localhost/api/wallet?traffickerId=traf-1`)
    expect(res.status).toBe(403)
  })

  it('200 for a tenant-bound admin reading own-tenant wallet', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OWN_TENANT }))

    const res = await get(`http://localhost/api/wallet?traffickerId=traf-1`)
    expect(res.status).toBe(200)
    expect(walletServiceMock.getWalletDashboard).toHaveBeenCalledWith('traf-1')
  })

  it('200 for a platform-level admin reading any wallet (unchanged behavior)', async () => {
    setSession({ role: 'admin', tenantId: null, email: 'admin@commerceflow.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OTHER_TENANT }))

    const res = await get(`http://localhost/api/wallet?traffickerId=traf-1`)
    expect(res.status).toBe(200)
  })

  it('200 for the trafficker themselves (self bypass)', async () => {
    setSession({ role: 'trafficker', tenantId: null, email: TRAFFICKER_EMAIL })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OTHER_TENANT }))

    const res = await get(`http://localhost/api/wallet?traffickerId=traf-1`)
    expect(res.status).toBe(200)
  })
})

describe('GET /api/wallet — demo view resolution', () => {
  it('tenant-bound admin (not a trafficker) gets the first trafficker of THEIR tenant', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerByEmail.mockResolvedValue(null)
    traffickerServiceMock.getFirstTrafficker.mockResolvedValue(
      mockTrafficker({ tenantId: OWN_TENANT }),
    )

    const res = await get('http://localhost/api/wallet')
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.getFirstTrafficker).toHaveBeenCalledWith(OWN_TENANT)
  })

  it('platform-level admin (not a trafficker) gets the platform-wide first trafficker', async () => {
    setSession({ role: 'admin', tenantId: null, email: 'admin@commerceflow.co' })
    traffickerServiceMock.getTraffickerByEmail.mockResolvedValue(null)
    traffickerServiceMock.getFirstTrafficker.mockResolvedValue(
      mockTrafficker({ tenantId: OTHER_TENANT }),
    )

    const res = await get('http://localhost/api/wallet')
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.getFirstTrafficker).toHaveBeenCalledWith(undefined)
  })
})
