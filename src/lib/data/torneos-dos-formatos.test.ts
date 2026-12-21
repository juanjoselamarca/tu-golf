import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { etiquetaDeLosHoyos } from '@/golf/torneo/dos-formatos'
import {
  actualizarVinculo,
  borrarVinculo,
  canchaDelTorneo,
  comiteQueInscribe,
  esParteDeUnEvento,
  eventoDeLaFicha,
  crearVinculo,
  fetchEventoDelTorneo,
  fetchEventosDelOrganizador,
  vinculoParaElPanel,
  fetchPortadaPorSlug,
  listarTorneosVinculables,
  ambosSinEmpezar,
} from './torneos-dos-formatos'

type Resp = { data?: unknown; error?: { code?: string; message?: string; hint?: string } | null }
type Llamada = { tabla: string; op: string; args: unknown[] }

/** Cliente falso: cada `from(tabla)` devuelve una cadena que registra las llamadas y resuelve con `respuestas[tabla]`. */
function cliente(respuestas: Record<string, Resp | Resp[]>) {
  const llamadas: Llamada[] = []
  const usadas: Record<string, number> = {}
  const client = {
    from(tabla: string) {
      const cadena: Record<string, unknown> = {}
      const resolver = () => {
        const r = respuestas[tabla]
        const i = usadas[tabla] ?? 0
        usadas[tabla] = i + 1
        const v = Array.isArray(r) ? r[Math.min(i, r.length - 1)] : r
        return { data: v?.data ?? null, error: v?.error ?? null }
      }
      for (const op of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit', 'insert', 'update', 'delete']) {
        cadena[op] = (...args: unknown[]) => { llamadas.push({ tabla, op, args }); return cadena }
      }
      cadena.maybeSingle = () => Promise.resolve(resolver())
      cadena.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko)
      return cadena
    },
  }
  return { client: client as unknown as SupabaseClient, llamadas }
}

const FILA = { id: 'e1', slug: 'lb-open-abc', nombre: 'LB Open', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2' }
const T1 = { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: 'match_play', modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1, date_start: '2026-12-10', course_name: null, organizer_id: 'u1', courses: { nombre: 'Los Leones' } }
const T2 = { ...T1, id: 't2', slug: 'padre-hijo', name: 'Padre-Hijo', formato_juego: 'scramble', hoyo_inicio: 10 }

describe('fetchPortadaPorSlug', () => {
  it('arma el evento respetando el orden guardado (no el de la consulta)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T2, T1] } })
    const e = await fetchPortadaPorSlug(client, 'lb-open-abc')
    expect(e?.primero.id).toBe('t1')
    expect(e?.segundo.id).toBe('t2')
    expect(e?.nombre).toBe('LB Open')
  })
  it('copa con formato_juego null y format match_play: igual trae sus lados (acorta el nombre)', async () => {
    const copa = { ...T1, formato_juego: null, format: 'match_play' }
    const categorias = [{ id: 'c2', name: 'Senior', tournament_id: 't1' }, { id: 'c1', name: 'Junior', tournament_id: 't1' }]
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [copa, T2] }, categories: { data: categorias } })
    const e = await fetchPortadaPorSlug(client, 'lb-open-abc')
    expect(e?.primero.lados).toEqual(['Junior', 'Senior'])
  })
  it('sin fila (no existe o la RLS no la deja ver al anónimo) → null', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: null } })
    expect(await fetchPortadaPorSlug(client, 'x')).toBeNull()
  })
  it('si uno de los dos torneos no llega (carrera con un cambio de estado) → null', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1] } })
    expect(await fetchPortadaPorSlug(client, 'lb-open-abc')).toBeNull()
  })
  it('tabla todavía sin migrar → null, sin lanzar', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: 'PGRST205', message: 'no table' } } })
    expect(await fetchPortadaPorSlug(client, 'x')).toBeNull()
  })
  it('otro error de la base lanza (no se disfraza de «no existe»)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: '57014', message: 'timeout' } } })
    await expect(fetchPortadaPorSlug(client, 'x')).rejects.toThrow('timeout')
  })
})

describe('fetchEventoDelTorneo', () => {
  it('busca el torneo arriba o abajo', async () => {
    const { client, llamadas } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1, T2] } })
    const e = await fetchEventoDelTorneo(client, 't2')
    expect(e?.slug).toBe('lb-open-abc')
    expect(llamadas.find(l => l.op === 'or')?.args[0]).toBe('torneo_primero.eq.t2,torneo_segundo.eq.t2')
  })
  it('tabla ausente → sin vínculo', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: '42P01', message: 'x' } } })
    expect(await fetchEventoDelTorneo(client, 't1')).toBeNull()
  })
})

describe('esParteDeUnEvento', () => {
  it('torneo suelto → false', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: null } })
    expect(await esParteDeUnEvento(client, 't9')).toBe(false)
  })
  it('torneo de un evento (inscribe el comité) → true', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1, T2] } })
    expect(await esParteDeUnEvento(client, 't1')).toBe(true)
  })
  it('no se puede saber si está en un evento → null (cada pantalla decide hacia dónde caer)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: '500', message: 'caída' } } })
    expect(await esParteDeUnEvento(client, 't9')).toBeNull()
  })
})

describe('comiteQueInscribe', () => {
  it('torneo suelto → null (se inscribe solo)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: null } })
    expect(await comiteQueInscribe(client, 't9')).toBeNull()
  })
  it('sin poder leer el evento → sinLectura (pide reintentar; no afirma «te inscribe el comité»)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: '500', message: 'caída' } } })
    expect(await comiteQueInscribe(client, 't9')).toEqual({ portada: null, sinLectura: true })
  })
  it('torneo de un evento → sin sinLectura', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1, T2] } })
    const r = await comiteQueInscribe(client, 't1')
    expect(r).not.toBeNull()
    expect(r?.sinLectura).toBeUndefined()
  })
})

describe('listarTorneosVinculables', () => {
  it('saca los ya vinculados y pone primero los de la misma fecha', async () => {
    const { client, llamadas } = cliente({
      tournaments: { data: [
        { id: 'a', slug: 'a', name: 'A', status: 'open', date_start: '2026-12-20' },
        { id: 'b', slug: 'b', name: 'B', status: 'draft', date_start: '2026-12-10' },
        { id: 'c', slug: 'c', name: 'C', status: 'open', date_start: '2026-12-10' },
      ] },
      torneos_dos_formatos: { data: [{ torneo_primero: 'c', torneo_segundo: 'z' }] },
    })
    const lista = await listarTorneosVinculables(client, 'u1', { id: 't1', date_start: '2026-12-10' })
    expect(lista.map(t => [t.id, t.mismaFecha])).toEqual([['b', true], ['a', false]])
    expect(llamadas.some(l => l.tabla === 'tournaments' && l.op === 'eq' && l.args[0] === 'organizer_id' && l.args[1] === 'u1')).toBe(true)
    expect(llamadas.some(l => l.tabla === 'tournaments' && l.op === 'neq' && l.args[1] === 't1')).toBe(true)
    // Solo los sin empezar: unir uno empezado o cerrado no se podría separar después.
    expect(llamadas.some(l => l.tabla === 'tournaments' && l.op === 'in' && l.args[0] === 'status' && JSON.stringify(l.args[1]) === JSON.stringify(['draft', 'open']))).toBe(true)
  })
  it('sin la tabla igual lista los torneos', async () => {
    const { client } = cliente({
      tournaments: { data: [{ id: 'a', slug: 'a', name: 'A', status: 'open', date_start: null }] },
      torneos_dos_formatos: { error: { code: 'PGRST205' } },
    })
    expect(await listarTorneosVinculables(client, 'u1', { id: 't1', date_start: null })).toHaveLength(1)
  })
  it('con soloIds filtra a esos torneos; con la lista vacía no consulta', async () => {
    const { client, llamadas } = cliente({ tournaments: { data: [] }, torneos_dos_formatos: { data: [] } })
    await listarTorneosVinculables(client, 'u1', { id: 't1', date_start: null }, ['a'])
    expect(llamadas.some(l => l.tabla === 'tournaments' && l.op === 'in' && l.args[0] === 'id' && (l.args[1] as string[])[0] === 'a')).toBe(true)
    const vacio = cliente({})
    expect(await listarTorneosVinculables(vacio.client, 'u1', { id: 't1', date_start: null }, [])).toEqual([])
    expect(vacio.llamadas).toEqual([])
  })
})

describe('crearVinculo / actualizarVinculo / borrarVinculo', () => {
  it('inserta con el orden pedido y un slug válido', async () => {
    const { client, llamadas } = cliente({ torneos_dos_formatos: { data: null } })
    const r = await crearVinculo(client, { organizerId: 'u1', nombre: '  LB Open ', primeroId: 't1', segundoId: 't2', ahora: 0 })
    expect(r).toEqual({ ok: true, slug: 'lb-open' })
    expect(llamadas.find(l => l.op === 'insert')?.args[0]).toEqual({
      slug: 'lb-open', nombre: 'LB Open', organizer_id: 'u1', torneo_primero: 't1', torneo_segundo: 't2',
    })
  })
  it('traduce los errores del trigger', async () => {
    const ya = cliente({ torneos_dos_formatos: { error: { code: '23505', message: 'Ese torneo ya se juega junto a otro', hint: 'torneo_ya_vinculado' } } })
    expect(await crearVinculo(ya.client, { organizerId: 'u1', nombre: 'X', primeroId: 't1', segundoId: 't2' })).toMatchObject({ ok: false, motivo: 'ya_vinculado' })
    const ajeno = cliente({ torneos_dos_formatos: { error: { code: '42501', message: 'x', hint: 'torneo_ajeno' } } })
    expect(await crearVinculo(ajeno.client, { organizerId: 'u1', nombre: 'X', primeroId: 't1', segundoId: 't2' })).toMatchObject({ ok: false, motivo: 'torneo_ajeno' })
    const lleno = cliente({ torneos_dos_formatos: { error: { code: '23514', message: 'TOPE_ADMINS', hint: 'tope_admins' } } })
    expect(await crearVinculo(lleno.client, { organizerId: 'u1', nombre: 'X', primeroId: 't1', segundoId: 't2' })).toMatchObject({ ok: false, motivo: 'tope_admins' })
    const sinTabla = cliente({ torneos_dos_formatos: { error: { code: 'PGRST205', message: 'x' } } })
    expect(await crearVinculo(sinTabla.client, { organizerId: 'u1', nombre: 'X', primeroId: 't1', segundoId: 't2' })).toMatchObject({ ok: false, motivo: 'no_disponible' })
  })
  it('actualizar conserva el slug; sin fila (RLS) es ajeno', async () => {
    const ok = cliente({ torneos_dos_formatos: { data: { slug: 'lb-open-abc' } } })
    expect(await actualizarVinculo(ok.client, { id: 'e1', nombre: 'LB', primeroId: 't2', segundoId: 't1' })).toEqual({ ok: true, slug: 'lb-open-abc' })
    const nada = cliente({ torneos_dos_formatos: { data: null } })
    expect(await actualizarVinculo(nada.client, { id: 'e1', nombre: 'LB', primeroId: 't2', segundoId: 't1' })).toMatchObject({ ok: false, motivo: 'torneo_ajeno' })
    const lleno = cliente({ torneos_dos_formatos: { error: { code: '23514', message: 'TOPE_ADMINS', hint: 'tope_admins' } } })
    expect(await actualizarVinculo(lleno.client, { id: 'e1', nombre: 'LB', primeroId: 't2', segundoId: 't1' })).toMatchObject({ ok: false, motivo: 'tope_admins' })
  })
  it('borrar', async () => {
    const { client, llamadas } = cliente({ torneos_dos_formatos: { data: null } })
    expect(await borrarVinculo(client, 'e1')).toEqual({ ok: true })
    expect(llamadas.map(l => l.op)).toEqual(['delete', 'eq'])
  })
})

describe('canchaDelTorneo', () => {
  it('catálogo, si no texto libre, si no null', () => {
    expect(canchaDelTorneo({ courses: { nombre: 'Los Leones' }, course_name: 'x' })).toBe('Los Leones')
    expect(canchaDelTorneo({ courses: null, course_name: 'Club' })).toBe('Club')
    expect(canchaDelTorneo({ courses: null, course_name: null })).toBeNull()
  })
})

describe('fetchEventosDelOrganizador', () => {
  it('lee los eventos del organizador (solo los suyos)', async () => {
    const { client, llamadas } = cliente({ torneos_dos_formatos: { data: [FILA] }, tournament_members: { data: [] } })
    expect(await fetchEventosDelOrganizador(client, 'u1')).toEqual([FILA])
    expect(llamadas).toContainEqual({ tabla: 'torneos_dos_formatos', op: 'or', args: ['organizer_id.eq.u1'] })
  })
  it('an admin also gets the events of the tournaments they are a member of', async () => {
    const { client, llamadas } = cliente({
      torneos_dos_formatos: { data: [FILA] },
      tournament_members: { data: [{ tournament_id: 't1' }, { tournament_id: 't9' }] },
    })
    expect(await fetchEventosDelOrganizador(client, 'u-admin')).toEqual([FILA])
    expect(llamadas).toContainEqual({
      tabla: 'torneos_dos_formatos',
      op: 'or',
      args: ['organizer_id.eq.u-admin,torneo_primero.in.(t1,t9),torneo_segundo.in.(t1,t9)'],
    })
  })
  it('without the members table yet, only the owned events', async () => {
    const { client, llamadas } = cliente({ torneos_dos_formatos: { data: [FILA] }, tournament_members: { error: { code: 'PGRST205', message: 'x' } } })
    expect(await fetchEventosDelOrganizador(client, 'u1')).toEqual([FILA])
    expect(llamadas).toContainEqual({ tabla: 'torneos_dos_formatos', op: 'or', args: ['organizer_id.eq.u1'] })
  })
  it('sin la tabla, ninguno', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: 'PGRST205', message: 'x' } } })
    expect(await fetchEventosDelOrganizador(client, 'u1')).toEqual([])
  })
  it('con la base caída, ninguno: la lista se muestra igual con los torneos sueltos', async () => {
    const { client } = cliente({ torneos_dos_formatos: { error: { code: '57014', message: 'timeout' } } })
    expect(await fetchEventosDelOrganizador(client, 'u1')).toEqual([])
  })
})

describe('eventoDeLaFicha (acceso a la portada desde el link suelto de un torneo)', () => {
  it('torneo de un evento con los dos torneos públicos → la portada, con el nombre del evento', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1, T2] } })
    expect(await eventoDeLaFicha(client, 't1')).toEqual({ enEvento: true, portada: { href: '/evento/lb-open-abc', nombre: 'LB Open' } })
  })
  it('un torneo del evento todavía en borrador: es del evento, pero la portada no se ofrece (no es pública)', async () => {
    const { client } = cliente({ torneos_dos_formatos: { data: FILA }, tournaments: { data: [T1, { ...T2, status: 'draft' }] } })
    expect(await eventoDeLaFicha(client, 't1')).toEqual({ enEvento: true, portada: null })
  })
  it('torneo suelto → sin portada; sin lectura → null y sin portada', async () => {
    expect(await eventoDeLaFicha(cliente({ torneos_dos_formatos: { data: null } }).client, 't9')).toEqual({ enEvento: false, portada: null })
    expect(await eventoDeLaFicha(cliente({ torneos_dos_formatos: { error: { code: '500', message: 'caída' } } }).client, 't9')).toEqual({ enEvento: null, portada: null })
  })
})

describe('ambosSinEmpezar', () => {
  it('true con los dos sin empezar; false si uno empezó o cerró; null si no se ven los dos', async () => {
    const con = (data: unknown[]) => cliente({ tournaments: { data } }).client
    expect(await ambosSinEmpezar(con([{ id: 'a', status: 'draft' }, { id: 'b', status: 'open' }]), ['a', 'b'])).toBe(true)
    expect(await ambosSinEmpezar(con([{ id: 'a', status: 'open' }, { id: 'b', status: 'in_progress' }]), ['a', 'b'])).toBe(false)
    expect(await ambosSinEmpezar(con([{ id: 'a', status: 'open' }, { id: 'b', status: 'closed' }]), ['a', 'b'])).toBe(false)
    expect(await ambosSinEmpezar(con([{ id: 'a', status: 'open' }]), ['a', 'b'])).toBeNull()
    expect(await ambosSinEmpezar(con([{ id: 'a', status: 'in_progress' }]), ['a', 'b'])).toBe(false)
  })
})

describe('vinculoParaElPanel', () => {
  it('lleva `format`: un scramble de 9 por el 10 con formato_juego null se rotula «Hoyos 10-18»', () => {
    const base = {
      id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: 'match_play', format: null, modo_juego: 'neto',
      hole_count: 9, hoyo_inicio: 1, date_start: null, date_end: null, course_name: null, organizer_id: 'u1',
    }
    const segundo = { ...base, id: 't2', slug: 'ph', name: 'Padre-Hijo', formato_juego: null, format: 'scramble', hoyo_inicio: 10 }
    const v = vinculoParaElPanel({ id: 'e1', slug: 'lb', nombre: 'LB', organizer_id: 'u1', primero: base, segundo })
    expect(v.segundo.format).toBe('scramble')
    expect(etiquetaDeLosHoyos(v.segundo)).toBe('Hoyos 10-18')
  })
})
