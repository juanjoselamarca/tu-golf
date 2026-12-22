/**
 * Canary: TOURNAMENT_PERMISSIONS (src/golf/torneo/permissions.ts) is the TS mirror of the `tournament_permission`
 * enum in supabase/schema.sql, and every permission literal used by a SQL function or policy exists in the enum.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { TOURNAMENT_PERMISSIONS } from '@/golf/torneo/permissions'

const schema = readFileSync(path.resolve(process.cwd(), 'supabase/schema.sql'), 'utf8')

function enumLabels(): string[] {
  const match = schema.match(/create type\s+(?:public\.)?"?tournament_permission"?\s+as enum\s*\(([^)]*)\)/i)
  if (!match) return []
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
}

function sqlPermissionLiterals(): string[] {
  const literals = new Set<string>()
  for (const m of schema.matchAll(/has_tournament_permission\s*\([^,()]+,\s*'([^']+)'/gi)) literals.add(m[1])
  for (const m of schema.matchAll(/'([^']+)'::(?:public\.)?"?tournament_permission"?/gi)) literals.add(m[1])
  return [...literals]
}

describe('canary: tournament permissions', () => {
  it('the TS list equals the enum values, in order', () => {
    expect(enumLabels()).toEqual([...TOURNAMENT_PERMISSIONS])
  })

  it('every permission literal in SQL exists in the enum', () => {
    const labels = new Set(enumLabels())
    const used = sqlPermissionLiterals()
    expect(used.length).toBeGreaterThan(0)
    expect(used.filter((p) => !labels.has(p))).toEqual([])
  })
})
