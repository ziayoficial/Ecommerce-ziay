// ZIAY — shared authorization predicates.
//
// I1-TRAFFICKER-TENANT-001 — closes the Info finding from AUDIT-CYCLE-4:
// `isPrivileged = role === 'admin' || role === 'finance'` allowed a
// tenant-bound admin to operate trafficker wallets platform-wide.
//
// Model:
//   - Privileged roles: `admin`, `finance` (ROLES hierarchy in auth-helpers).
//   - A privileged user with `session.user.tenantId == null` is a
//     platform-level operator (User.tenantId is optional — schema line ~175)
//     and operates across tenants by design.
//   - A privileged user BOUND to a tenant is scoped to that tenant only.
//   - Targets without a tenantId (legacy rows) are NOT reachable by
//     tenant-bound operators (fail-closed); platform operators still can.
//
// This module is intentionally free of next/server imports so unit tests
// exercise the real predicate without mocking it.

import type { Session } from 'next-auth'

export function isPrivilegedRole(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'finance'
}

/**
 * Whether `session` (privileged role) may operate on a resource that
 * belongs to `targetTenantId`.
 *
 *   caller tenantId      target tenantId      result
 *   null (platform)      anything             true
 *   't1'                 't1'                 true
 *   't1'                 't2'                 false
 *   't1'                 null (legacy)        false (fail-closed)
 */
export function isPrivilegedForTenant(
  session: Session | null,
  targetTenantId: string | null | undefined,
): boolean {
  if (!isPrivilegedRole(session?.user?.role)) return false
  const callerTenantId = session?.user?.tenantId ?? null
  if (!callerTenantId) return true
  return callerTenantId === targetTenantId
}
