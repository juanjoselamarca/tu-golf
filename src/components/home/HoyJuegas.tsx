'use client'

import Link from 'next/link'
import { HOME } from '@/content/home'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { useHoyJuegas } from '@/hooks/useHoyJuegas'
import type { EntradaDeHoy } from '@/golf/torneo/hoy-juegas'

function detalle(e: EntradaDeHoy): string | null {
  if (e.enJuego) return HOME.hoyJuegas.enJuego
  const hora = horaDeSalidaEnChile(e.salida?.hora ?? null)
  if (!hora) return null
  return `${e.salida?.propia ? HOME.hoyJuegas.tuSalida : HOME.hoyJuegas.primeraSalida} ${hora}`
}

/**
 * «Hoy juegas»: arriba del Inicio, la entrada directa al torneo (o al evento) que el usuario juega hoy. Solo con sesión
 * y con un torneo hoy; si no, no pinta nada (el visitante sin sesión nunca lo ve ni ve un hueco).
 */
export default function HoyJuegas() {
  const entradas = useHoyJuegas()
  if (entradas.length === 0) return null
  return (
    <section className="hoy" aria-labelledby="hoy-juegas-titulo">
      {/* Rótulo, no encabezado: va antes del h1 de la portada y no debe romper el orden de títulos. */}
      <p id="hoy-juegas-titulo" className="hoy-titulo">{HOME.hoyJuegas.titulo}</p>
      <ul>
        {entradas.map((e) => {
          const d = detalle(e)
          return (
            <li key={e.clave}>
              <div className="hoy-texto">
                <p className="hoy-nombre">{e.nombre}</p>
                {d && <p className={e.enJuego ? 'hoy-detalle vivo' : 'hoy-detalle'}>{d}</p>}
              </div>
              <Link className="commit hoy-cta" href={e.href}>
                {e.etiqueta}
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
