// Canary: `tournament_watchers` is touched only from src/lib/push/ (service role). The table has RLS without policies and
// no grants to anon/authenticated: a session client gets nothing, and every follow, unfollow, fan-out and endpoint
// rotation has to go through the one module that knows its identities and the cap per tournament.
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative, sep } from 'path'

const ROOT = process.cwd()
const ALLOWED_DIR = 'src/lib/push/'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return f === '__tests__' || f === 'node_modules' ? [] : sourceFiles(p)
    return /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : []
  })
}

const rel = (p: string) => relative(ROOT, p).split(sep).join('/')
const withoutComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('tournament_watchers only from src/lib/push/', () => {
  const users = sourceFiles(join(ROOT, 'src'))
    .filter((p) => withoutComments(readFileSync(p, 'utf8')).includes('tournament_watchers'))
    .map(rel)

  it('no code outside src/lib/push/ names the table', () => {
    expect(users.filter((r) => !r.startsWith(ALLOWED_DIR))).toEqual([])
  })

  it('the canary is alive: src/lib/push/ does use it', () => {
    expect(users.some((r) => r.startsWith(ALLOWED_DIR))).toBe(true)
  })
})
