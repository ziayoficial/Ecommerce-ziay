// Unit tests for src/app/api/trafficker/route.ts — TENANT-scoped privilege
// TASK: I1-TRAFFICKER-TENANT-001 (closes AUDIT-CYCLE-4 Info finding I1)
//
// Before: `isPrivileged = role === 'admin' || role === 'finance'` let a
// tenant-bound admin operate ANY trafficker's wallet platform-wide
// (wallet/route.ts:121-129, trafficker/route.ts:25-36 — AUDIT-CYCLE-4 I1).
//
// Now: privileged operators are tenant-scoped via the REAL
// `isPrivilegedForTenant` (src/lib/authorization.ts — intentionally NOT
// mocked here, so these tests exercise the actual predicate through the
// route handlers):
//   - platform-level admin/finance (session.tenantId = null) → all tenants
//   - tenant-bound admin/finance → own tenant only (fail-closed on targets
//     without tenantId)
//   - self (email match) → always allowed
//
// Mock strategy mirrors tests/unit/trafficker-route-authorization.test.ts
// (AUDIT-CYCLE-4-H1): auth-helpers (configurable session), services,
// rate-limit bypass, logger, Sentry.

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

// ── Mock: services (wallet + trafficker) ────────────────────────────────
const { walletServiceMock, traffickerServiceMock } = vi.hoisted(() => ({
  walletServiceMock: {
    getWalletAccount: vi.fn(),
    getTwoFactorConfig: vi.fn(),
  },
  traffickerServiceMock: {
    getTraffickerProfile: vi.fn(),
    getSalesStats: vi.fn(),
    getTraffickerByEmail: vi.fn(),
    getTraffickerById: vi.fn(),
    createTrafficker: vi.fn(),
    createCampaign: vi.fn(),
    getCampaignForTrafficker: vi.fn(),
    registerSale: vi.fn(),
    getSaleWithCampaign: vi.fn(),
    confirmSale: vi.fn(),
    failSale: vi.fn(),
    requestWithdrawal: vi.fn(),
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

// ── Mock: totp (withdraw path dependency — not exercised here) ──────────
vi.mock('@/lib/totp', () => ({
  verifyTOTP: vi.fn(() => true),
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

// ── Import the REAL predicate (never mocked) + route AFTER mocks ────────
import { isPrivilegedForTenant } from '@/lib/authorization'
import { GET, POST } from '@/app/api/trafficker/route'
import type { Session } from 'next-auth'

// ── Helpers ──────────────────────────────────────────────────────────────
const OWN_TENANT = 'saramantha'
const OTHER_TENANT = 'majestic'
const TRAFFICKER_EMAIL = 'sebastian@trafficker.co'

function buildReq(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost/api/trafficker', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function buildGetReq(url: string): NextRequest {
  return new NextRequest(url, { method: 'GET' })
}

function post(body: Record<string, unknown>) {
  return POST(buildReq(body), undefined as never)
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
})

// ── The real predicate (defense in depth — unit-level) ───────────────────
describe('isPrivilegedForTenant (real predicate)', () => {
  it('platform-level admin (tenantId null) operates across tenants', () => {
    const session = { user: { role: 'admin', tenantId: null } } as unknown as Session
    expect(isPrivilegedForTenant(session, OWN_TENANT)).toBe(true)
    expect(isPrivilegedForTenant(session, OTHER_TENANT)).toBe(true)
    expect(isPrivilegedForTenant(session, null)).toBe(true)
  })

  it('tenant-bound admin is scoped to own tenant and fail-closed on null targets', () => {
    const session = { user: { role: 'admin', tenantId: OWN_TENANT } } as unknown as Session
    expect(isPrivilegedForTenant(session, OWN_TENANT)).toBe(true)
    expect(isPrivilegedForTenant(session, OTHER_TENANT)).toBe(false)
    expect(isPrivilegedForTenant(session, null)).toBe(false)
    expect(isPrivilegedForTenant(session, undefined)).toBe(false)
  })

  it('non-privileged roles are never privileged', () => {
    const agent = { user: { role: 'agent', tenantId: OWN_TENANT } } as unknown as Session
    const trafficker = { user: { role: 'trafficker', tenantId: null } } as unknown as Session
    expect(isPrivilegedForTenant(agent, OWN_TENANT)).toBe(false)
    expect(isPrivilegedForTenant(trafficker, OWN_TENANT)).toBe(false)
    expect(isPrivilegedForTenant(null, OWN_TENANT)).toBe(false)
  })
})

// ── confirm_sale / fail_sale — wallet-crediting actions ─────────────────
describe('POST /api/trafficker confirm_sale — tenant gate', () => {
  const saleBody = { action: 'confirm_sale', saleId: 'sale-1' }

  it('403 for a tenant-bound admin confirming another tenant sale — wallet NOT credited', async () => {
    setSession({ role: 'admin', tenantId: OTHER_TENANT, email: 'admin@majestic.co' })
    traffickerServiceMock.getSaleWithCampaign.mockResolvedValue({
      id: 'sale-1',
      status: 'pending',
      traffickerId: 'traf-1',
      commission: 50_000,
      campaign: { id: 'camp-1', tenantId: OWN_TENANT },
    })

    const res = await post(saleBody)
    expect(res.status).toBe(403)
    expect(traffickerServiceMock.confirmSale).not.toHaveBeenCalled()
  })

  it('200 for a tenant-bound admin confirming own-tenant sale', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getSaleWithCampaign.mockResolvedValue({
      id: 'sale-1',
      status: 'pending',
      traffickerId: 'traf-1',
      commission: 50_000,
      campaign: { id: 'camp-1', tenantId: OWN_TENANT },
    })
    traffickerServiceMock.confirmSale.mockResolvedValue({ sale: { id: 'sale-1' }, transaction: { id: 'txn-1' } })

    const res = await post(saleBody)
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.confirmSale).toHaveBeenCalledWith('sale-1')
  })

  it('200 for a platform-level admin (no tenantId) — unchanged behavior', async () => {
    setSession({ role: 'admin', tenantId: null, email: 'admin@commerceflow.co' })
    traffickerServiceMock.getSaleWithCampaign.mockResolvedValue({
      id: 'sale-1',
      status: 'pending',
      traffickerId: 'traf-1',
      commission: 50_000,
      campaign: { id: 'camp-1', tenantId: OTHER_TENANT },
    })
    traffickerServiceMock.confirmSale.mockResolvedValue({ sale: { id: 'sale-1' }, transaction: { id: 'txn-1' } })

    const res = await post(saleBody)
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.confirmSale).toHaveBeenCalledWith('sale-1')
  })

  it('403 fail-closed for a tenant-bound admin on a legacy sale (campaign tenantId null)', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getSaleWithCampaign.mockResolvedValue({
      id: 'sale-1',
      status: 'pending',
      traffickerId: 'traf-1',
      commission: 50_000,
      campaign: { id: 'camp-1', tenantId: null },
    })

    const res = await post(saleBody)
    expect(res.status).toBe(403)
    expect(traffickerServiceMock.confirmSale).not.toHaveBeenCalled()
  })
})

describe('POST /api/trafficker fail_sale — tenant gate', () => {
  it('403 for a tenant-bound admin failing another tenant sale', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getSaleWithCampaign.mockResolvedValue({
      id: 'sale-2',
      status: 'pending',
      traffickerId: 'traf-2',
      commission: 20_000,
      campaign: { id: 'camp-2', tenantId: OTHER_TENANT },
    })

    const res = await post({ action: 'fail_sale', saleId: 'sale-2', reason: 'seller_no_ship' })
    expect(res.status).toBe(403)
    expect(traffickerServiceMock.failSale).not.toHaveBeenCalled()
  })
})

// ── GET /api/trafficker — profile read ───────────────────────────────────
describe('GET /api/trafficker — tenant-scoped profile read', () => {
  function get(traffickerId: string) {
    return GET(buildGetReq(`http://localhost/api/trafficker?traffickerId=${traffickerId}`), undefined as never)
  }

  it('403 for a tenant-bound admin reading another tenant trafficker', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerProfile.mockResolvedValue(mockTrafficker({ tenantId: OTHER_TENANT }))

    const res = await get('traf-1')
    expect(res.status).toBe(403)
    expect(traffickerServiceMock.getSalesStats).not.toHaveBeenCalled()
  })

  it('403 fail-closed for a tenant-bound admin on a legacy trafficker (tenantId null)', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerProfile.mockResolvedValue(mockTrafficker({ tenantId: null }))

    const res = await get('traf-1')
    expect(res.status).toBe(403)
  })

  it('200 for a tenant-bound admin reading own-tenant trafficker', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerProfile.mockResolvedValue(mockTrafficker())
    traffickerServiceMock.getSalesStats.mockResolvedValue({ sales: [], stats: { total: 0 } })

    const res = await get('traf-1')
    expect(res.status).toBe(200)
  })

  it('200 for a platform-level admin reading any trafficker', async () => {
    setSession({ role: 'admin', tenantId: null, email: 'admin@commerceflow.co' })
    traffickerServiceMock.getTraffickerProfile.mockResolvedValue(mockTrafficker({ tenantId: OTHER_TENANT }))
    traffickerServiceMock.getSalesStats.mockResolvedValue({ sales: [], stats: { total: 0 } })

    const res = await get('traf-1')
    expect(res.status).toBe(200)
  })

  it('200 for the trafficker themselves (self bypass, any tenant)', async () => {
    setSession({ role: 'trafficker', tenantId: OTHER_TENANT, email: TRAFFICKER_EMAIL })
    traffickerServiceMock.getTraffickerProfile.mockResolvedValue(mockTrafficker({ tenantId: OWN_TENANT }))
    traffickerServiceMock.getSalesStats.mockResolvedValue({ sales: [], stats: { total: 0 } })

    const res = await get('traf-1')
    expect(res.status).toBe(200)
  })
})

// ── create_campaign — campaign tenant is the target tenant ──────────────
describe('POST /api/trafficker create_campaign — tenant gate', () => {
  const campaignBody = {
    action: 'create_campaign',
    traffickerId: 'traf-1',
    tenantId: OTHER_TENANT,
    name: 'Meta pijamas Q4',
    platform: 'meta',
    budget: 500_000,
  }

  it('403 for a tenant-bound admin creating a campaign on another tenant', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OWN_TENANT }))

    const res = await post(campaignBody)
    expect(res.status).toBe(403)
    expect(traffickerServiceMock.createCampaign).not.toHaveBeenCalled()
  })

  it('400 when the stamped trafficker belongs to a different tenant than the campaign', async () => {
    setSession({ role: 'admin', tenantId: null, email: 'admin@commerceflow.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OWN_TENANT }))

    const res = await post(campaignBody)
    expect(res.status).toBe(400)
    expect(traffickerServiceMock.createCampaign).not.toHaveBeenCalled()
  })

  it('200 for a tenant-bound admin creating a campaign on own tenant', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerById.mockResolvedValue(mockTrafficker({ tenantId: OWN_TENANT }))
    traffickerServiceMock.createCampaign.mockResolvedValue({ id: 'camp-1', tenantId: OWN_TENANT })

    const res = await post({ ...campaignBody, tenantId: OWN_TENANT })
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.createCampaign).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: OWN_TENANT }),
    )
  })
})

// ── register — tenant stamping on creation ───────────────────────────────
describe('POST /api/trafficker register — tenant stamping', () => {
  it('tenant-bound admin registers a trafficker stamped with THEIR tenant', async () => {
    setSession({ role: 'admin', tenantId: OWN_TENANT, email: 'admin@saramantha.co' })
    traffickerServiceMock.getTraffickerByEmail.mockResolvedValue(null)
    traffickerServiceMock.createTrafficker.mockResolvedValue(
      mockTrafficker({ email: 'nuevo@otro.co', tenantId: OWN_TENANT }),
    )

    const res = await post({ action: 'register', email: 'nuevo@otro.co', name: 'Nuevo' })
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.createTrafficker).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: OWN_TENANT }),
    )
  })

  it('self-signup (trafficker role) stays platform-level (tenantId null)', async () => {
    setSession({ role: 'trafficker', tenantId: null, email: 'yo@trafficker.co' })
    traffickerServiceMock.getTraffickerByEmail.mockResolvedValue(null)
    traffickerServiceMock.createTrafficker.mockResolvedValue(
      mockTrafficker({ email: 'yo@trafficker.co', tenantId: null }),
    )

    const res = await post({ action: 'register', email: 'yo@trafficker.co', name: 'Yo' })
    expect(res.status).toBe(200)
    expect(traffickerServiceMock.createTrafficker).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: null }),
    )
  })
})
