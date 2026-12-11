'use client'

/**
 * src/hooks/en-vivo/useTransicionesDelPadreHijo.ts
 *
 * Las transiciones del Padre-Hijo en el en vivo (diseño cerrado 10-dic, SPEC §1): la foto que se pinta, el GWI de
 * ahora y el de antes (flechas y cifras que corren), qué parejas se marcan y la tira de nuevo líder. La puerta
 * (abrir / volver / recuperar la señal = quieto) es `useActualizacionEnVivo`. Todo es presentación: las funciones de
 * `transiciones-del-padre-hijo` nunca lanzan y, si algo de acá revienta, `PadreHijoEnVivo` muestra la tabla sola.
 *
 * `dato` lleva la competencia (para GWI, marcas y tira) y lo que se muestra (filas filtradas por grupo y sus
 * posiciones): se pintan juntos, en el mismo cuadro que la versión que los anima (las filas se deslizan desde
 * donde estaban). La huella es solo de la competencia: cambiar el filtro de grupo no anima nada.
 */

import { useEffect, useMemo, useState } from 'react'
import type { LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'
import type { PosicionesPorId } from '@/app/torneo/[slug]/en-vivo/posiciones-en-vivo'
import { INTERVALO_TORNEO_S } from '@/app/torneo/[slug]/en-vivo/use-live-scores'
import {
  campeonDelPadreHijo, flechasDelGwi, gwiDelPadreHijoEnVivo, huellaDelPadreHijo, mismasParejas, SIN_TRANSICION,
  terminoConUnaJugada, transicionDelPadreHijo,
} from '@/app/torneo/[slug]/en-vivo/formats/transiciones-del-padre-hijo'
import type { LiderDeEquipos } from '@/app/torneo/[slug]/en-vivo/posiciones-en-vivo'
import { DURACION_DESTELLO_MS, type Sentido } from '@/lib/en-vivo/transiciones'
import type { JugadaDeLaTira } from '@/components/en-vivo/TiraDeLaJugada'
import { useActualizacionEnVivo } from './useActualizacionEnVivo'
import { useMovimientoReducido } from './useMovimientoReducido'

export interface FotoDelPadreHijo {
  /** Parejas de la competencia (categoría), en el orden del motor. */
  competencia: LiveTeam[]
  /** Filas que se muestran (competencia filtrada por grupo de salida). */
  teams: LiveTeam[]
  posiciones?: PosicionesPorId
}

/** Lo que la tabla pinta además de los datos (todo opcional: sin esto, la tabla de siempre). */
export interface PresentacionDelPadreHijo {
  /** GWI (%) por pareja; null = sin columna (todas terminadas o sin cálculo). */
  gwi: Record<string, number> | null
  /** GWI de la foto anterior (de dónde corre la cifra); null = no corre. */
  gwiAnterior: Record<string, number> | null
  flechas: Record<string, Sentido>
  /** Parejas marcadas en esta versión (fila dorada, neto enmarcado, nombre en 700) mientras dura el destello. */
  marcadas: ReadonlySet<string>
  /** Las cifras del GWI corren (actualización animada, no corrección, sin movimiento reducido). */
  cifrasCorren: boolean
  /** Las filas que cambian de puesto se deslizan. */
  deslizar: boolean
  version: number
}

const huella = (f: FotoDelPadreHijo) => huellaDelPadreHijo(f.competencia)
const NINGUNA: ReadonlySet<string> = new Set()

/** `cerrado`: el torneo terminó (status finalizado): sin GWI aunque alguna tarjeta haya quedado incompleta. */
export function useTransicionesDelPadreHijo(dato: FotoDelPadreHijo, holeCount: number, cerrado = false): {
  foto: FotoDelPadreHijo
  presentacion: PresentacionDelPadreHijo
  jugadas: JugadaDeLaTira[]
  /** Las campeonas (todas terminadas o torneo cerrado): la franja fija sobre la tabla. null mientras se juega. */
  campeon: LiderDeEquipos | null
  /**
   * La celebración en curso: su version (key) y las campeonas de ese momento (fijas: cambiar de categoría a mitad no
   * cambia el nombre ni la desmonta sin terminar). null = ninguna.
   */
  celebracion: { version: number; campeon: LiderDeEquipos } | null
  terminarCelebracion: () => void
} {
  const reducido = useMovimientoReducido()
  const { actual, anterior, animar, version } = useActualizacionEnVivo(dato, huella, { intervaloMs: INTERVALO_TORNEO_S * 1000 })
  const comparable = anterior != null && mismasParejas(anterior.competencia, actual.competencia)

  const gwi = useMemo(() => gwiDelPadreHijoEnVivo(actual.competencia, holeCount, cerrado), [actual.competencia, holeCount, cerrado])
  const gwiAnterior = useMemo(
    () => (comparable && anterior ? gwiDelPadreHijoEnVivo(anterior.competencia, holeCount, cerrado) : null),
    [comparable, anterior, holeCount, cerrado],
  )
  const flechas = useMemo(() => (comparable ? flechasDelGwi(gwiAnterior, gwi) : {}), [comparable, gwiAnterior, gwi])
  const transicion = useMemo(
    () => (animar && comparable && anterior ? transicionDelPadreHijo(anterior.competencia, actual.competencia) : SIN_TRANSICION),
    [animar, comparable, anterior, actual.competencia],
  )

  const campeon = useMemo(() => campeonDelPadreHijo(actual.competencia, holeCount, cerrado), [actual.competencia, holeCount, cerrado])
  // El campeón se celebra una vez, cuando la última pareja termina con una jugada en vivo (como la copa Ryder): nunca al
  // abrir con el torneo ya terminado, ni al volver a la app, ni por una corrección, ni con movimiento reducido. Se
  // guarda al renderizar (derivar de la actualización; converge porque `celebradaEn` queda en `version`).
  const termino = animar && comparable && anterior != null && campeon != null
    && terminoConUnaJugada(anterior.competencia, actual.competencia, holeCount)
  const [celebradaEn, setCelebradaEn] = useState(-1)
  const [celebracion, setCelebracion] = useState<{ version: number; campeon: LiderDeEquipos } | null>(null)
  if (termino && campeon && celebradaEn !== version) {
    setCelebradaEn(version)
    if (!reducido) setCelebracion({ version, campeon })
  }

  // La marca dura lo que el destello (5 s); después el nombre vuelve a su peso y la clase se va.
  const [apagada, setApagada] = useState<number | null>(null)
  const hayMarca = transicion.marcadas.size > 0
  useEffect(() => {
    if (!hayMarca) return
    const t = setTimeout(() => setApagada(version), DURACION_DESTELLO_MS)
    return () => clearTimeout(t)
  }, [hayMarca, version])

  return {
    foto: actual,
    presentacion: {
      gwi,
      gwiAnterior,
      flechas,
      marcadas: hayMarca && apagada !== version ? transicion.marcadas : NINGUNA,
      cifrasCorren: animar && !transicion.correccion && !reducido,
      // Solo entre fotos de la misma competencia: con otra categoría o un alta/baja no hay «de dónde» venir.
      deslizar: animar && comparable && !reducido,
      version,
    },
    // La celebración reemplaza a la tira de nuevo líder (la copa Ryder hace lo mismo con la tira del punto).
    jugadas: termino ? [] : transicion.jugadas,
    campeon,
    celebracion,
    terminarCelebracion: () => setCelebracion(null),
  }
}
