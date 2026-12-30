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
  type Tee = { nombre: string; genero?: string; rating: number | null; slope: number | null; front_course_rating?: number | null }
  /** El catálogo de arriba y los tees de cada ficha; `fallaTees` hace fallar la lectura de tees. */
  function conTees(tees: Record<string, Tee[]>, opts: { fallaTees?: boolean; fallaCursos?: boolean } = {}) {
    const base = cliente({ falla: opts.fallaCursos })
    return {
      from: (tabla: string) => {
        if (tabla !== 'course_tees') return base.from()
        return {
          select: () => ({
            eq: (_col: string, courseId: string) => Promise.resolve(
              opts.fallaTees ? { data: null, error: { message: 'boom' } } : { data: tees[courseId] ?? [], error: null },
            ),
          }),
        }
      },
    }
  }
  const rojo = (rating: number | null, slope: number | null): Tee => ({ nombre: 'Rojo', rating, slope, front_course_rating: 36.1 })
  const TEES = { 'c-v': [{ nombre: 'Azul', rating: 72.1, slope: 131 }, rojo(70.1, 124)], 'c-d': [rojo(74.9, 134)] }

  it('un varón en una ronda sobre la ficha DAMAS se mide con la VARONES y su rojo exacto (el caso del issue)', async () => {
    const r = await fichaDelJugador(conTees(TEES) as never, 'c-d', 'M', 'rojo')
    expect(r?.ficha.id).toBe('c-v')
    expect(r?.tee).toMatchObject({ nombre: 'Rojo', rating: 70.1, slope: 124, front_course_rating: 36.1, back_course_rating: null })
  })

  it('la fila rojo/M de la VARONES no existe: un varón que eligió rojo en la DAMAS se queda en ella (rating de damas)', async () => {
    const conRojoM = { ...TEES, 'c-v': [{ nombre: 'Azul', genero: 'M', rating: 72.1, slope: 131 }, { ...rojo(70.1, 124), genero: 'M' }] }
    expect(await fichaDelJugador(conTees(conRojoM) as never, 'c-d', 'M', 'rojo')).toBeNull()
    // El azul de varones sí lo cambia de ficha, como siempre.
    expect((await fichaDelJugador(conTees(conRojoM) as never, 'c-d', 'M', 'azul'))?.tee).toMatchObject({ nombre: 'Azul', rating: 72.1 })
  })

  it('una dama en una ronda sobre la VARONES se mide con la DAMAS', async () => {
    expect((await fichaDelJugador(conTees(TEES) as never, 'c-v', 'F', ' ROJO '))?.ficha.id).toBe('c-d')
  })

  it('con la ficha ya de su género: null (se queda la de la ronda) sin consultar tees', async () => {
    expect(await fichaDelJugador(conTees({}, { fallaTees: true }) as never, 'c-v', 'M', 'azul')).toBeNull()
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'courses.fichaDelJugador' }))
  })

  it('si la hermana no tiene el tee jugado (ni uno que solo empiece igual), se queda la de la ronda', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-v', 'F', 'azul')).toBeNull()
    const soloPrefijo = { ...TEES, 'c-d': [{ nombre: 'Rojo Damas', rating: 74.9, slope: 134 }] }
    expect(await fichaDelJugador(conTees(soloPrefijo) as never, 'c-v', 'F', 'rojo')).toBeNull()
  })

  it('P1-1: si el tee de la hermana no publica rating o slope, se queda la de la ronda (no cae a los de la cancha)', async () => {
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(null, 124)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(70.1, null)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
    // P2-c: un 0 o un valor no numérico tampoco es un rating publicado.
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(0, 124)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(70.1, 0)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(Number.NaN, 124)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
  })

  it('dos filas con el mismo nombre en la hermana: no se elige ninguna', async () => {
    expect(await fichaDelJugador(conTees({ ...TEES, 'c-v': [rojo(70.1, 124), rojo(71, 125)] }) as never, 'c-d', 'M', 'rojo')).toBeNull()
  })

  it('sin género, sin tee, sin ficha o sin hermana: null, sin adivinar', async () => {
    const nada = { from: () => { throw new Error('no debía consultar') } }
    expect(await fichaDelJugador(nada as never, 'c-d', null, 'rojo')).toBeNull()
    expect(await fichaDelJugador(nada as never, 'c-d', 'M', '')).toBeNull()
    expect(await fichaDelJugador(nada as never, null, 'M', 'rojo')).toBeNull()
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-libre', 'F', 'rojo')).toBeNull()
  })

  it('una ficha redirigida no se toca acá (la ronda guarda la que jugó)', async () => {
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-manual', 'F', 'rojo')).toBeNull()
  })

  it('una lectura que falla porque el plazo del que llama la abortó no se reporta (lo reporta él, una vez)', async () => {
    const control = new AbortController()
    control.abort()
    expect(await fichaDelJugador(conTees(TEES, { fallaTees: true }) as never, 'c-d', 'M', 'rojo', { senal: control.signal })).toBeNull()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('#1236: con lanzarSiFalla, una lectura que falla LANZA (no se lee como «su carta no tiene el tee»)', async () => {
    await expect(fichaDelJugador(conTees(TEES, { fallaTees: true }) as never, 'c-v', 'F', 'rojo', { lanzarSiFalla: true })).rejects.toThrow()
    await expect(fichaDelJugador(conTees(TEES, { fallaCursos: true }) as never, 'c-v', 'F', 'rojo', { lanzarSiFalla: true })).rejects.toThrow()
    // Sin falla, «no hay» sigue siendo null: la hermana no tiene el azul.
    expect(await fichaDelJugador(conTees(TEES) as never, 'c-v', 'F', 'azul', { lanzarSiFalla: true })).toBeNull()
  })

  it('si falla la lectura de tees, lo reporta y se queda la de la ronda', async () => {
    expect(await fichaDelJugador(conTees(TEES, { fallaTees: true }) as never, 'c-d', 'M', 'rojo')).toBeNull()
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'courses.fichaDelJugador' }))
  })
})
