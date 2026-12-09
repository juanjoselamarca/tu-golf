import { describe, it, expect, vi } from 'vitest'
import { canchaCanonica, fichaDelJugador, fichaVigenteParaGuardar } from './courses'

const captureError = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('@/lib/error-tracking', () => ({ captureError }))

interface Fila {
  id: string; nombre: string; par_total: number | null; fuente: string | null
  fedegolf_club_id: number | null; activa: boolean | null; canonical_course_id: string | null
}

// Estado de Los Leones tras «FedeGolf manda» (LB-21): la manual archivada redirige a la VARONES.
const CATALOGO: Fila[] = [
  { id: 'c-manual', nombre: 'Club de Golf Los Leones', par_total: 72, fuente: 'manual', fedegolf_club_id: null, activa: false, canonical_course_id: 'c-v' },
  { id: 'c-v', nombre: 'C.G. Los Leones - Los Leones (VARONES)', par_total: 72, fuente: 'fedegolf', fedegolf_club_id: 30, activa: true, canonical_course_id: null },
  { id: 'c-d', nombre: 'C.G. Los Leones - Los Leones (DAMAS)', par_total: 74, fuente: 'fedegolf', fedegolf_club_id: 30, activa: true, canonical_course_id: null },
  { id: 'c-archivada', nombre: 'Cancha Vieja', par_total: 70, fuente: 'manual', fedegolf_club_id: null, activa: false, canonical_course_id: null },
  { id: 'c-ciclo-1', nombre: 'Ciclo 1', par_total: 72, fuente: 'manual', fedegolf_club_id: null, activa: false, canonical_course_id: 'c-ciclo-2' },
  { id: 'c-ciclo-2', nombre: 'Ciclo 2', par_total: 72, fuente: 'manual', fedegolf_club_id: null, activa: false, canonical_course_id: 'c-ciclo-1' },
  { id: 'c-libre', nombre: 'Club de Golf Otra', par_total: 72, fuente: 'manual', fedegolf_club_id: null, activa: true, canonical_course_id: null },
]

/** Cliente mínimo: .from('courses').select().in(col, vals)[.eq(col, v)][.is(col, null)] sobre CATALOGO. */
function cliente(opts: { falla?: boolean } = {}) {
  return {
    from: () => ({
      select: () => {
        const filtros: Array<(f: Fila) => boolean> = []
        const q = {
          in: (col: keyof Fila, vals: unknown[]) => { filtros.push(f => vals.includes(f[col])); return q },
          eq: (col: keyof Fila, v: unknown) => { filtros.push(f => f[col] === v); return q },
          is: (col: keyof Fila, v: unknown) => { filtros.push(f => f[col] === v); return q },
          then: (ok: (r: unknown) => unknown) => Promise.resolve(
            opts.falla
              ? { data: null, error: { message: 'boom' } }
              : { data: CATALOGO.filter(f => filtros.every(p => p(f))), error: null },
          ).then(ok),
        }
        return q
      },
    }),
  }
}

describe('canchaCanonica', () => {
  it('la manual archivada lleva a la VARONES, con la DAMAS como hermana', async () => {
    const r = (await canchaCanonica(cliente() as never, ['c-manual']))!
    expect(r.get('c-manual')).toMatchObject({ canonica: { id: 'c-v' }, hermana: { id: 'c-d' }, redirigida: true })
  })

  it('una ficha vigente se devuelve a sí misma, con su hermana', async () => {
    const r = (await canchaCanonica(cliente() as never, ['c-d', 'c-libre']))!
    expect(r.get('c-d')).toMatchObject({ canonica: { id: 'c-d' }, hermana: { id: 'c-v' }, redirigida: false })
    expect(r.get('c-libre')).toMatchObject({ canonica: { id: 'c-libre' }, hermana: null, redirigida: false })
  })

  it('archivada sin destino, ciclo o id inexistente: no aparece en el mapa', async () => {
    const r = (await canchaCanonica(cliente() as never, ['c-archivada', 'c-ciclo-1', 'c-nada']))!
    expect([...r.keys()]).toEqual([])
  })

  it('sin ids no consulta la base', async () => {
    const sinBase = { from: () => { throw new Error('no debía consultar') } }
    expect((await canchaCanonica(sinBase as never, []))!.size).toBe(0)
  })

  it('si la base falla, lo reporta y devuelve null (quien llama no toca sus ids)', async () => {
    expect(await canchaCanonica(cliente({ falla: true }) as never, ['c-manual'])).toBeNull()
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'courses.canchaCanonica' }))
  })
})

describe('fichaVigenteParaGuardar (crear ronda / publicar torneo, LB-21)', () => {
  it('una ficha redirigida devuelve la vigente', async () => {
    expect(await fichaVigenteParaGuardar(cliente() as never, 'c-manual')).toMatchObject({ id: 'c-v', nombre: 'C.G. Los Leones - Los Leones (VARONES)' })
  })
  it('una ficha vigente, sin id, archivada sin destino o con la base caída: null (se guarda el id recibido)', async () => {
    expect(await fichaVigenteParaGuardar(cliente() as never, 'c-v')).toBeNull()
    expect(await fichaVigenteParaGuardar(cliente() as never, null)).toBeNull()
    expect(await fichaVigenteParaGuardar(cliente() as never, 'c-archivada')).toBeNull()
    expect(await fichaVigenteParaGuardar(cliente({ falla: true }) as never, 'c-manual')).toBeNull()
  })
})

describe('fichaDelJugador — cada uno con la ficha de su género (#1055)', () => {
  /** El catálogo de arriba y los tees de cada ficha; `falla` hace fallar la lectura de tees. */
  function conTees(tees: Record<string, string[]>, opts: { fallaTees?: boolean } = {}) {
    const base = cliente()
    return {
      from: (tabla: string) => {
        if (tabla !== 'course_tees') return base.from()
        return {
          select: () => ({
            eq: (_col: string, courseId: string) => Promise.resolve(
              opts.fallaTees
                ? { data: null, error: { message: 'boom' } }
                : { data: (tees[courseId] ?? []).map(nombre => ({ nombre })), error: null },
            ),
          }),
        }
      },
    }
  }
  const TEES = { 'c-v': ['Azul', 'Blanco', 'Rojo'], 'c-d': ['Rojo'] }

  it('un varón en una ronda sobre la ficha DAMAS se mide con la VARONES (el caso del issue)', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-d', 'M', 'rojo')).toBe('c-v')
  })

  it('una dama en una ronda sobre la VARONES se mide con la DAMAS', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-v', 'F', 'rojo')).toBe('c-d')
  })

  it('con la ficha ya de su género no consulta tees', async () => {
    const sinTees = conTees({}, { fallaTees: true })
    expect(await fichaDelJugador(sinTees as never, 'c-v', 'M', 'azul')).toBe('c-v')
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'courses.fichaDelJugador' }))
  })

  it('si la hermana no tiene el tee que se jugó, sigue la ficha de la ronda (sus ratings saldrían de la cancha)', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-v', 'F', 'azul')).toBe('c-v')
  })

  it('sin género, sin ficha o sin hermana: la de la ronda, sin adivinar', async () => {
    const nada = { from: () => { throw new Error('no debía consultar') } }
    expect(await fichaDelJugador(nada as never, 'c-d', null, 'rojo')).toBe('c-d')
    expect(await fichaDelJugador(nada as never, null, 'M', 'rojo')).toBeNull()
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-libre', 'F', 'rojo')).toBe('c-libre')
  })

  it('una ficha redirigida no se toca acá (la ronda guarda la que jugó)', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-manual', 'F', 'rojo')).toBe('c-manual')
  })

  it('si falla la lectura de tees, lo reporta y sigue con la ficha de la ronda', async () => {
    expect(await fichaDelJugador(conTees(TEES, { fallaTees: true }) as never, 'c-d', 'M', 'rojo')).toBe('c-d')
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'courses.fichaDelJugador' }))
  })
})
