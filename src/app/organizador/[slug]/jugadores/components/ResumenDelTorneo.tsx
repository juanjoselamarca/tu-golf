import Link from 'next/link'
import { isMatchPlayFormat, resolveFormatoJuego } from '@/golf/formats'
import { formatLabel, modoDeJuego, nombreDelModo } from '@/golf/core/rules'
import { ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { formatDate } from '@/lib/format'
import type { Category, Tournament } from '../types'
import { FONT_SIZE } from '@/lib/font-size'

interface Fila {
  etiqueta: string
  valor: string
  /** Los dos lados de la copa con su color (diseño v26: «● Junior · ● Senior»); el valor queda para el lector. */
  lados?: Array<{ nombre: string; color: string }>
}

/** Las filas del resumen de Preparar (diseño v26). Pura para testearla. */
export function filasDelResumen(tournament: Tournament, categories: ReadonlyArray<Pick<Category, 'id' | 'name'>>): Fila[] {
  const formato = resolveFormatoJuego(tournament)
  const filas: Fila[] = [
    { etiqueta: 'Formato', valor: formatLabel(formato) },
    { etiqueta: 'Modalidad', valor: nombreDelModo(modoDeJuego(tournament.modo_juego)) },
  ]
  if (categories.length > 0) {
    // Dos categorías en match play son los dos lados de la copa (Junior y Senior del Ryder).
    const lados = isMatchPlayFormat(formato) ? ladosDeLaCopa(categories) : null
    filas.push({
      etiqueta: lados ? 'Equipos' : 'Categorías',
      valor: lados ? `${lados.A.nombre} · ${lados.B.nombre}` : categories.map((c) => c.name).join(' · '),
      ...(lados ? { lados: (['A', 'B'] as const).map((l) => ({ nombre: lados[l].nombre, color: EQUIPO_DE_COPA[l].relleno })) } : {}),
    })
  }
  filas.push({ etiqueta: 'Fecha', valor: tournament.date_start ? formatDate(tournament.date_start) : 'Sin fecha' })
  return filas
}

/** Resumen del torneo en Preparar: cada fila lleva a «Editar torneo», donde se cambia. */
export function ResumenDelTorneo({ tournament, categories }: { tournament: Tournament; categories: Category[] }) {
  const href = `/organizador/${tournament.slug}/editar`
  return (
    <ul aria-label="Resumen del torneo" style={{ listStyle: 'none', margin: '16px 0 0', padding: 0, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
      {filasDelResumen(tournament, categories).map((f, k) => (
        <li key={f.etiqueta} style={{ borderTop: k ? '1px solid var(--border)' : 'none' }}>
          <Link
            href={href}
            aria-label={`${f.etiqueta}: ${f.valor}. Editar`}
            style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '0 16px', textDecoration: 'none', color: 'var(--text)' }}
          >
            <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.body }}>{f.etiqueta}</span>
            <span style={{ flex: 1, textAlign: 'right', fontWeight: 600, fontSize: FONT_SIZE.body, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {f.lados ? f.lados.map((l, i) => (
                <span key={l.nombre}>
                  {i > 0 && ' · '}
                  <span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: l.color, marginRight: 6, verticalAlign: 'middle' }} />
                  {l.nombre}
                </span>
              )) : f.valor}
            </span>
            <span aria-hidden="true" style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.h2 }}>›</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
