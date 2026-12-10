'use client'

import Link from 'next/link'
import { buttonClassName } from '@/components/ui/button-classes'
import type { ResumenDelTorneoEnElEvento } from '../resumen-del-torneo'

interface Props {
  /** 1 o 2: el orden de la portada (el primero arriba). */
  orden: number
  resumen: ResumenDelTorneoEnElEvento
}

/**
 * Un torneo dentro del panel del evento: nombre, estado, formato y hoyos, lo armado y UN botón principal (Juanjo 9-dic):
 * «Preparar» mientras falte algo (dice qué), «Iniciar torneo» con todo listo, «Ver en vivo» ya empezado. Listo o en
 * juego, el panel del torneo sigue a mano en un link chico, para revisar o corregir.
 */
export function TorneoDelEventoCard({ orden, resumen: r }: Props) {
  const principal = r.accion
  return (
    <section
      aria-label={r.nombre}
      data-testid="panel-evento-torneo"
      className="rounded-2xl border p-4"
      style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
    >
      <p className="text-[13px] font-semibold" style={{ color: 'var(--text-2)' }}>
        Torneo {orden} de 2
      </p>
      <div className="mt-1 flex items-start justify-between gap-3">
        <h2 className="min-w-0 text-lg font-semibold leading-snug" style={{ color: 'var(--text)', overflowWrap: 'anywhere' }}>
          {r.nombre}
        </h2>
        <span
          className="shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold"
          style={{ background: r.estado.bg, color: r.estado.fg }}
          data-testid="panel-evento-estado"
        >
          {r.estado.label}
        </span>
      </div>
      <p className="mt-1 text-sm" style={{ color: 'var(--text-2)' }}>
        {r.bajada}
      </p>

      {!r.sinDatos && (
        <dl className="mt-3 border-t" style={{ borderColor: 'var(--border)' }}>
          {r.filas.map((f) => (
            <div key={f.etiqueta} className="flex items-center justify-between gap-3 border-b py-2.5" style={{ borderColor: 'var(--border)' }}>
              <dt className="text-[15px]" style={{ color: 'var(--text-2)' }}>{f.etiqueta}</dt>
              <dd className="num text-[15px] font-semibold" style={{ color: 'var(--text)' }}>{f.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      {r.falta && (
        <p className="mt-3 text-[15px]" style={{ color: 'var(--text-2)' }} data-testid="panel-evento-falta">
          Falta: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{r.falta}</span>
        </p>
      )}

      <Link
        href={principal.href}
        className={`${buttonClassName({ variant: principal.tipo === 'preparar' ? 'nav' : 'commit', fullWidth: true })} mt-4`}
        data-testid={`panel-evento-${principal.tipo}`}
      >
        {principal.etiqueta}
      </Link>
      {principal.tipo !== 'preparar' && (
        <Link
          href={r.preparar}
          className={`${buttonClassName({ variant: 'ghost', fullWidth: true })} mt-2`}
          data-testid="panel-evento-revisar"
        >
          {principal.tipo === 'iniciar' ? 'Revisar la preparación' : 'Panel del torneo'}
        </Link>
      )}
    </section>
  )
}
