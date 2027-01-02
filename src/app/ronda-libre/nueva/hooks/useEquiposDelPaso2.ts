'use client'

import { hcpDelEquipoParaMostrar, type HcpDelEquipo } from '@/golf/ronda-libre/hcp-del-equipo'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { isSharedBallFormat } from '@/golf/formats'
import { jugadoresPorEquipo, puedeSumarEquipo } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { EQUIPOS_INCOMPLETOS, FALTA_UN_COMPANERO } from '@/golf/ronda-libre/validar-nueva-ronda'
import { sePuedeRepartir, sePuedenJuntar } from './equipos-del-formulario'
import type { EstadoDelCta } from './texto-del-cta'
import { useCanchaDeLosEquipos } from './useCanchaDeLosEquipos'
import { useEstadoAlDia } from './useEstadoAlDia'
import { FALTA_UN_NOMBRE } from './useFormularioDeRonda'
import type { NuevaRonda } from './useNuevaRonda'
import type { JugadorDelPaso2 } from './usePasoDeJugadores'

/** Un equipo como lo dibuja el paso 2. */
export interface EquipoDelPaso2 {
  nombre: string
  jugadores: JugadorDelPaso2[]
  /** Lugares por llenar para que el equipo esté completo. */
  huecos: number
  /** `null`: el formato no lo tiene, en gross, o falta algo para calcularlo. */
  hcp: HcpDelEquipo | null
}

const LE_FALTA_GENTE: readonly string[] = [FALTA_UN_NOMBRE, FALTA_UN_COMPANERO, EQUIPOS_INCOMPLETOS]

/** El botón con lo que falta dicho como se resuelve en el paso 2: agregando a alguien, no escribiendo un nombre. */
export function ctaConHuecos(cta: EstadoDelCta, equipos: readonly Pick<EquipoDelPaso2, 'huecos'>[]): EstadoDelCta {
  const faltan = equipos.reduce((n, e) => n + e.huecos, 0)
  if (faltan === 0 || !cta.problema || !LE_FALTA_GENTE.includes(cta.problema.titulo)) return cta
  const titulo = faltan === 1 ? 'Falta un jugador' : `Faltan ${faltan} jugadores`
  return { ...cta, texto: titulo, problema: { titulo, detalle: equipos.length === 1 ? 'Completa el equipo.' : 'Completa los equipos.' } }
}

/** Los equipos del paso 2: quién va en cada uno, qué falta y su HCP. No reparte a nadie: eso es del formulario. */
export function useEquiposDelPaso2(nueva: NuevaRonda, lista: readonly JugadorDelPaso2[]) {
  const { form, forma, jugadores } = nueva
  const [enHoja, setEnHoja, leerEnHoja] = useEstadoAlDia<number | null>(null)
  /** En «Solo equipos» los jugadores no van a la ronda. */
  const hay = form.esFormatoDeEquipo && !nueva.club.soloEquipos
  const datosDelTee = useCanchaDeLosEquipos({
    activo: hay && form.modo === 'neto' && isSharedBallFormat(form.formato),
    courseId: form.courseId, holes: forma.holes, hoyoInicio: forma.hoyoInicio, recorridos: nueva.recorridos, tees: jugadores.map(j => j.tees),
  })
  const minimo = jugadoresPorEquipo(form.formato)?.min ?? 0

  const equipos: EquipoDelPaso2[] = !hay ? [] : form.equipos.map((e, i) => {
    const suyos = e.miembros.flatMap(id => lista.find(j => j.id === id) ?? [])
    const enJuego = e.miembros.flatMap(id => jugadores.find(j => j.id === id) ?? [])
    const huecos = Math.max(minimo, e.miembros.length) - suyos.length
    const hcp = form.modo === 'neto' && huecos === 0
      ? hcpDelEquipoParaMostrar(form.formato, enJuego.map(j => ({ indice: j.indice, datos: datosDelTee(j.tees) })), forma.holes)
      : null
    return {
      nombre: nombreVisibleDeEquipo(e.nombre, i),
      // En un solo nueve de una cancha de recorridos, el HCP individual y el del equipo salen de ratings distintos: acá cada fila
      // dice el número del que sale su parte. Uno puesto a mano se respeta.
      jugadores: suyos.map((j): JugadorDelPaso2 => {
        const suyo = j.hcpManual == null ? hcp?.hcps[enJuego.findIndex(x => x.id === j.id)] : undefined
        return suyo == null ? j : { ...j, hcp: suyo }
      }),
      huecos,
      hcp,
    }
  })
  const completos = equipos.every(e => e.huecos === 0)

  return {
    hay, equipos,
    puedeAgregarRival: hay && puedeSumarEquipo(form.formato, form.equipos.length, 1 + form.rivales.length),
    /** Los cuatro en un equipo contra el par, o de vuelta en dos. Con gente por agregar todavía no se ofrece. */
    reparto: !hay || !completos ? null
      : sePuedenJuntar(form.formato, form.equipos) ? 'juntar' as const
        : sePuedeRepartir(form.formato, form.equipos) ? 'repartir' as const : null,
    /** El equipo de la hoja «HCP del equipo» abierta. */
    enHoja: enHoja == null ? null : equipos[enHoja] ?? null,
    elegirHoja: setEnHoja,
    /** Para la navegación, que pregunta en el mismo toque en que se eligió el equipo. */
    hayHcp: () => equipos[leerEnHoja() ?? -1]?.hcp != null,
  }
}

export type EquiposDelPaso2 = ReturnType<typeof useEquiposDelPaso2>
