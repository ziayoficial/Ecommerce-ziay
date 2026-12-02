#!/usr/bin/env bun
/**
 * scripts/backfill-trafficker-tenant.ts — stamp Trafficker.tenantId from
 * the trafficker's campaigns.
 *
 * I1-TRAFFICKER-TENANT-001 — closes the AUDIT-CYCLE-4 Info finding: the
 * `Trafficker` model had no tenant scoping, so `isPrivileged` (role-only)
 * let a tenant-bound admin operate trafficker wallets platform-wide.
 * With the new `Trafficker.tenantId` column, existing rows need a value
 * for the tenant gate to be meaningful.
 *
 * Backfill rule (idempotent — running twice is a no-op):
 *   - Rows with tenantId already set are skipped.
 *   - Rows with campaigns on exactly one tenant → stamped with it.
 *   - Rows with campaigns on multiple tenants → stamped with the MOST
 *     RECENT campaign's tenant (warned — needs human review).
 *   - Rows with no campaigns → left null (platform-level; tenant-bound
 *     admins cannot reach them — fail-closed by design).
 *
 * Usage:
 *   bun run scripts/backfill-trafficker-tenant.ts
 */

import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function main() {
  const traffickers = await db.trafficker.findMany({
    where: { tenantId: null },
    select: {
      id: true,
      email: true,
      campaigns: {
        select: { tenantId: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  })

  let stamped = 0
  let multiTenant = 0
  let noCampaigns = 0

  for (const t of traffickers) {
    const distinctTenants = [...new Set(t.campaigns.map((c) => c.tenantId))]
    if (distinctTenants.length === 0) {
      noCampaigns++
      console.log(`[backfill] ${t.email}: no campaigns → left null (platform-level)`)
      continue
    }
    if (distinctTenants.length > 1) {
      multiTenant++
      console.warn(
        `[backfill] ${t.email}: campaigns on ${distinctTenants.length} tenants — stamping with the most recent (${distinctTenants[0]}); REVIEW`,
      )
    }
    await db.trafficker.update({
      where: { id: t.id },
      data: { tenantId: distinctTenants[0] },
    })
    stamped++
  }

  console.log(
    `[backfill] done — scanned: ${traffickers.length}, stamped: ${stamped}, ` +
      `no-campaigns: ${noCampaigns}, multi-tenant (warn): ${multiTenant}`,
  )
  await db.$disconnect()
}

main().catch(async (err) => {
  console.error('[backfill] failed:', err)
  await db.$disconnect()
  process.exit(1)
})
