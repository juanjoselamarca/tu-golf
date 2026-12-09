'use client'

import Link from 'next/link'
import { buttonClassName } from '@/components/ui/button-classes'
import type { ResumenDelTorneoEnElEvento } from '../resumen-del-torneo'

interface Props {
  /** 1 o 2: el orden de la portada (el primero arriba). */
  orden: number
  resumen: ResumenDelTorneoEnElEvento
  /** Este torneo está abriendo inscripciones (el botón dice «Abriendo...»). */
  abriendo: boolean
  /** Otro torneo del evento está abriendo: un toque a la vez. */
  ocupado: boolean
  onAbrirInscripciones: () => void
}

/**
 * Un torneo dentro del panel del evento: nombre, estado, formato y hoyos, lo armado y sus acciones. «Preparar» lleva al
 * panel del torneo; «Iniciar» abre la hoja «Revisar e iniciar» de ese panel (el mismo flujo, que pide confirmar).
 */
export function TorneoDelEventoCard({ orden, resumen: r, abriendo, ocupado, onAbrirInscripciones }: Props) {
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

      {r.sinDatos ? (
        <p role="status" className="mt-3 text-sm" style={{ color: 'var(--text-2)' }}>
          No pudimos leer cómo va. Ábrelo con «Preparar» para verlo.
        </p>
      ) : (
        <dl className="mt-3 border-t" style={{ borderColor: 'var(--border)' }}>
          {r.filas.map((f) => (
            <div key={f.etiqueta} className="flex items-center justify-between gap-3 border-b py-2.5" style={{ borderColor: 'var(--border)' }}>
              <dt className="text-[15px]" style={{ color: 'var(--text-2)' }}>{f.etiqueta}</dt>
              <dd className="num text-[15px] font-semibold" style={{ color: 'var(--text)' }}>{f.valor}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link href={r.preparar} className={buttonClassName({ variant: 'nav', fullWidth: true })} data-testid="panel-evento-preparar">
          Preparar
        </Link>
        {r.iniciar ? (
          <Link href={r.iniciar} className={buttonClassName({ variant: 'nav', fullWidth: true })} data-testid="panel-evento-iniciar">
            Iniciar
          </Link>
        ) : r.verEnVivo ? (
          <Link href={r.verEnVivo.href} className={buttonClassName({ variant: 'nav', fullWidth: true })}>
            {r.verEnVivo.etiqueta}
          </Link>
        ) : null}
      </div>
      {r.abrirInscripciones && (
        <button
          type="button"
          onClick={onAbrirInscripciones}
          disabled={ocupado}
          className={`${buttonClassName({ variant: 'ghost', fullWidth: true })} mt-2`}
          data-testid="panel-evento-abrir"
        >
          {abriendo ? 'Abriendo...' : 'Abrir inscripciones'}
        </button>
      )}
    </section>
  )
}
