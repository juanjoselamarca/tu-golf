'use client'

import Link from 'next/link'
import { buttonClassName } from '@/components/ui/button-classes'
import type { ResumenDelTorneoEnElEvento } from '../resumen-del-torneo'

/**
 * Lo del organizador bajo la tarjeta de cada torneo en el panel del evento, que es la misma portada (variante B, Juanjo
 * 10-dic): lo armado en una línea y UN botón principal (Juanjo 9-dic): «Preparar» mientras falte algo (dice qué),
 * «Iniciar torneo» con todo listo, «Ver en vivo» ya empezado. Listo o en juego, el panel del torneo sigue a mano en un
 * link chico, para revisar o corregir.
 */
export function AccionDelTorneoEnElEvento({ resumen: r }: { resumen: ResumenDelTorneoEnElEvento }) {
  const principal = r.accion
  return (
    <section aria-label={`Preparación de ${r.nombre}`} data-testid="panel-evento-torneo" className="flex flex-col px-1 pt-1">
      <p className="num text-[15px]" style={{ color: r.sinDatos ? 'var(--text-2)' : 'var(--text)' }} data-testid="panel-evento-linea">
        {r.linea ?? 'No pudimos leer lo armado de este torneo.'}
      </p>
      {r.falta && (
        <p className="mt-1 text-[15px]" style={{ color: 'var(--text-2)' }} data-testid="panel-evento-falta">
          Falta: <span style={{ color: 'var(--text)', fontWeight: 600 }}>{r.falta}</span>
        </p>
      )}
      <Link
        href={principal.href}
        className={`${buttonClassName({ variant: principal.tipo === 'preparar' ? 'nav' : 'commit', fullWidth: true })} mt-3`}
        data-testid={`panel-evento-${principal.tipo}`}
      >
        {principal.etiqueta}
      </Link>
      {principal.tipo !== 'preparar' && (
        <Link
          href={r.preparar}
          className={`${buttonClassName({ variant: 'ghost', fullWidth: true })} mt-1`}
          data-testid="panel-evento-revisar"
        >
          {principal.tipo === 'iniciar' ? 'Revisar la preparación' : 'Panel del torneo'}
        </Link>
      )}
    </section>
  )
}

/** La pastilla de estado del organizador en la tarjeta («Listo para iniciar», «Armando lista», «Borrador»). */
export function PastillaDelOrganizador({ resumen: r }: { resumen: ResumenDelTorneoEnElEvento }) {
  return (
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold"
      style={{ background: r.estado.bg, color: r.estado.fg }}
      data-testid="panel-evento-estado"
    >
      {r.estado.label}
    </span>
  )
}
