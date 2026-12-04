import type { Browser } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, nuevoContexto, type Evento } from './base'
import { esperado } from './esperado'
import { nombreMatch, nombrePareja } from './comun'

/** Compara el oráculo con la API en vivo y con el texto del tablero de cada torneo. */
export async function compararConOraculo(browser: Browser, b: Bitacora, admin: SupabaseClient, ev: Evento, comites: Record<string, number | null>) {
  const e = esperado(comites)
  const dir = evidenciaDir()
  writeFileSync(join(dir, 'oraculo.json'), JSON.stringify(e, null, 2))
  const ctx = await nuevoContexto(browser, b, 'oraculo-anonimo')
  const p = await ctx.newPage()
  const api: Record<string, unknown> = {}
  for (const [k, slug] of [['ryder', ev.slugRyder], ['ph', ev.slugPh]] as const) {
    const r = await ctx.request.get(`/api/torneo/${slug}/live`)
    api[k] = await r.json().catch(() => null)
    writeFileSync(join(dir, `api-final-${k}.json`), JSON.stringify(api[k], null, 2))
    await p.goto(`/torneo/${slug}/en-vivo`)
    await p.waitForTimeout(4000)
    await foto(p, `80-final-en-vivo-${k}`)
    writeFileSync(join(dir, `ui-final-${k}.txt`), await p.locator('body').innerText())
  }
  verificar(b, e, api as { ryder: ApiRyder | null; ph: ApiPh | null }, comites)
  // Base: los golpes que quedaron guardados (control de que lo anotado llegó).
  const { data: gs } = await admin.from('tournament_groups').select('name, handicap_comite, ronda_libre_id, tournaments!inner(slug)').in('tournaments.slug', [ev.slugRyder, ev.slugPh])
  writeFileSync(join(dir, 'grupos-final.json'), JSON.stringify(gs, null, 2))
  await ctx.close()
}

type ApiMatch = { grupo: string; a: { nombre: string; lado: 'A' | 'B' }; b: { nombre: string; lado: 'A' | 'B' }; estado: string; marcador: string; lider: 'a' | 'b' | null; jugados: number; hoyos: Array<{ recibeA: number; recibeB: number }> }
type ApiRyder = { copa?: { lados: Record<'A' | 'B', { nombre: string }>; marcador: { oficial: Record<'A' | 'B', number>; proyectado: Record<'A' | 'B', number> }; matches: ApiMatch[] } }
type ApiPh = { teams?: Array<{ name: string; team_total: number; team_scores_per_hole: number[]; thru: number }> }
const normMarcador = (x: string) => x.replace(/\s+/g, '').replace(/^A\/?S$|^All ?Square$|^Empatado$/i, 'AS').toUpperCase()

/** Oráculo vs API en vivo: cada diferencia es un P0. Devuelve las coincidencias para el informe. */
function verificar(b: Bitacora, e: ReturnType<typeof esperado>, api: { ryder: ApiRyder | null; ph: ApiPh | null }, comites: Record<string, number | null>) {
  const ok: string[] = []
  const p0 = (que: string) => b.hallazgo({ sev: 'P0', rol: 'oráculo', que, evidencia: 'api-final-ryder.json / api-final-ph.json', donde: 'src/golf/' })
  const copa = api.ryder?.copa
  if (!copa) p0('La API en vivo del Ryder no trae la copa')
  else {
    const ladoDe = (l: 'A' | 'B') => copa.lados[l].nombre
    for (const [k, m] of e.matches.entries()) {
      const am = copa.matches.find((x) => x.grupo === nombreMatch(k))
      if (!am) { p0(`${m.id}: el match no está en la copa`); continue }
      const recibe = am.hoyos.reduce((s, h) => s + h.recibeA + h.recibeB, 0)
      const dif = Math.abs(m.ch[0] - m.ch[1])
      const ganadorApi = am.lider ? ladoDe(am[am.lider].lado) : null
      const marcadorOk = normMarcador(am.marcador) === normMarcador(m.r.texto)
      const linea = `${m.id} oráculo ${m.ganadorLado ?? 'AS'} ${m.r.texto} (golpes ${dif}) · API ${ganadorApi ?? 'AS'} ${am.marcador} (golpes ${recibe}, ${am.estado})`
      if (recibe !== dif) p0(`${m.id}: golpes de ventaja ${recibe} en la app, ${dif} según WHS 9h (CH ${m.ch.join(' vs ')}). ${linea}`)
      if (!marcadorOk || ganadorApi !== m.ganadorLado) p0(`${m.id}: resultado distinto. ${linea}`)
      else ok.push(linea)
      if (am.estado !== 'cerrado') b.hallazgo({ sev: 'P1', rol: 'oráculo', que: `${m.id}: terminado pero en estado «${am.estado}» en la copa (no suma al oficial)`, evidencia: 'api-final-ryder.json' })
    }
    const j = copa.lados.A.nombre === 'Junior' ? 'A' : 'B', sn = j === 'A' ? 'B' : 'A'
    const lin = `copa oráculo J ${e.copa.junior}–S ${e.copa.senior} · API oficial J ${copa.marcador.oficial[j]}–S ${copa.marcador.oficial[sn]} (proyectado ${copa.marcador.proyectado[j]}–${copa.marcador.proyectado[sn]})`
    if (copa.marcador.oficial[j] !== e.copa.junior || copa.marcador.oficial[sn] !== e.copa.senior) p0(`Copa distinta: ${lin}`)
    else ok.push(lin)
  }
  // Padre-Hijo: el HCP del comité es de 18 y se convierte a la vuelta jugada (PR #964, mergeado 02-dic).
  for (const pa of e.parejas) {
    const t = api.ph?.teams?.find((x) => x.name === nombrePareja(pa.id))
    const gross = pa.gross.reduce((s: number, x: number) => s + x, 0)
    const hcpMain = pa.juego
    const lin = `${pa.id} gross ${gross} − ${hcpMain} = ${gross - hcpMain} · API ${t?.team_total} (thru ${t?.thru}) (HCP comité de 18: ${comites[pa.id] ?? '—'})`
    if (!t) { p0(`${pa.id}: la pareja no está en la API`); continue }
    if (t.team_scores_per_hole.join(',') !== pa.gross.join(',')) p0(`${pa.id}: golpes por hoyo distintos: app ${t.team_scores_per_hole.join(',')} vs ${pa.gross.join(',')}`)
    if (t.team_total !== gross - hcpMain) p0(`${pa.id}: neto distinto. ${lin}`)
    else ok.push(lin)
  }
  const SALTO = String.fromCharCode(10)
  b.log(`oráculo: ${ok.length} coincidencias: ${ok.join(' | ')}`)
  writeFileSync(join(evidenciaDir(), 'oraculo-coincidencias.txt'), ok.join(SALTO))
}
