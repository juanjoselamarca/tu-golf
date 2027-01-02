import type { VarianteDeNuevaRonda } from './usePantallaDeNuevaRonda'

/**
 * El embudo de «Nueva ronda»: qué pasos dio una visita a la pantalla y cuánto demoró. Parte pura: recibe lo que la
 * pantalla sabe en cada momento y dice qué eventos tocan. Solo mide: nada de la pantalla depende de esto.
 *
 * Nunca lleva datos personales: ni nombres, ni índices, ni la cancha.
 */
export const EVENTOS_DEL_EMBUDO = {
  abierta: 'nueva_ronda_abierta',
  canchaElegida: 'nueva_ronda_cancha_elegida',
  jugadorAgregado: 'nueva_ronda_jugador_agregado',
  /** Solo en la pantalla de dos pasos: la primera vez que se ve el paso de los jugadores. */
  paso2Abierto: 'nueva_ronda_paso_2_abierto',
  /** El de siempre (`useCrearRonda`): el admin lo lee por este nombre. */
  creada: 'ronda_creada',
} as const

export interface EventoDelEmbudo {
  nombre: (typeof EVENTOS_DEL_EMBUDO)[keyof typeof EVENTOS_DEL_EMBUDO]
  datos: Record<string, unknown>
}

export interface EstadoDelEmbudo {
  visitaId: string | null
  /** Cuándo se montó la pantalla (ms): desde acá se cuenta la carga. */
  montadaEn: number
  /** Cuándo la pantalla quedó usable (ms). `null` = todavía cargando. */
  listaEn: number | null
  /** Lo mismo, una vez anotada la visita (`nueva_ronda_abierta`); `null` = falta cargar o saber qué pantalla le tocó. */
  abiertaEn: number | null
  canchaElegida: boolean
  jugadorAgregado: boolean
  paso2Abierto: boolean
}

/** Lo que la pantalla sabe ahora. */
export interface FotoDeLaPantalla {
  /** Qué pantalla le tocó; `null` = todavía se decide, y la visita no se da por abierta: saldría anotada en la que no es. */
  variante: VarianteDeNuevaRonda | null
  /** Ya se vio el paso 2. */
  enPaso2: boolean
  /** Ya se puede usar (`CreadorDeRonda.cargado`). */
  lista: boolean
  /** `null` = las rondas no se leyeron (plazo vencido o lectura fallida): no se sabe. */
  tieneRecientes: boolean | null
  hayCancha: boolean
  /** La cancha la puso la pantalla al abrir, no el usuario. */
  canchaPrecargada: boolean
  /** Hay al menos un jugador con nombre además del creador. */
  hayOtroJugador: boolean
}

export function embudoNuevo(visitaId: string | null, ahora: number): EstadoDelEmbudo {
  return { visitaId, montadaEn: ahora, listaEn: null, abiertaEn: null, canchaElegida: false, jugadorAgregado: false, paso2Abierto: false }
}

/** Segundos enteros desde que abrió. Nunca negativos: el reloj del teléfono puede corregirse hacia atrás. */
function segundosDesde(abiertaEn: number, ahora: number): number {
  return Math.max(0, Math.round((ahora - abiertaEn) / 1000))
}

/**
 * El estado que sigue y los eventos que se cumplieron recién. Cada uno sale una sola vez por visita.
 *
 * Qué NO mide: quien se va mientras la pantalla carga no deja evento (todavía no se sabe quién es). Lo que sí queda
 * es cuánto esperó el que se quedó: `segundos_de_carga`. Si llega al plazo de carga de la pantalla
 * (`PLAZO_PARA_CARGAR_MS`, 5 s), abrió por plazo. `tiene_recientes` va en `null` cuando las rondas no se leyeron (no
 * alcanzaron a llegar, o la lectura falló): `false` es solo «se leyeron y no tiene». Los demás segundos se cuentan desde que quedó usable, sin la carga.
 */
export function avanzarEmbudo(
  estado: EstadoDelEmbudo,
  foto: FotoDeLaPantalla,
  ahora: number,
): { estado: EstadoDelEmbudo; eventos: EventoDelEmbudo[] } {
  // `listaEn`: cuándo quedó usable de verdad. Lo que después demore en saberse la variante no cuenta como carga.
  const listaEn = estado.listaEn ?? (foto.lista ? ahora : null)
  if (estado.abiertaEn === null && (listaEn === null || foto.variante === null)) {
    return { estado: listaEn === estado.listaEn ? estado : { ...estado, listaEn }, eventos: [] }
  }

  const abiertaEn = estado.abiertaEn ?? listaEn ?? ahora
  const visita_id = estado.visitaId
  const segundos = segundosDesde(abiertaEn, ahora)
  const eventos: EventoDelEmbudo[] = []

  if (estado.abiertaEn === null) {
    eventos.push({ nombre: EVENTOS_DEL_EMBUDO.abierta, datos: {
      visita_id, variante: foto.variante, tiene_recientes: foto.tieneRecientes, segundos_de_carga: segundosDesde(estado.montadaEn, abiertaEn),
    } })
  }
  if (!estado.canchaElegida && foto.hayCancha) {
    eventos.push({ nombre: EVENTOS_DEL_EMBUDO.canchaElegida, datos: { visita_id, precargada: foto.canchaPrecargada, segundos } })
  }
  if (!estado.jugadorAgregado && foto.hayOtroJugador) {
    eventos.push({ nombre: EVENTOS_DEL_EMBUDO.jugadorAgregado, datos: { visita_id, segundos } })
  }

  if (!estado.paso2Abierto && foto.enPaso2) {
    eventos.push({ nombre: EVENTOS_DEL_EMBUDO.paso2Abierto, datos: { visita_id, segundos } })
  }

  return {
    estado: {
      visitaId: visita_id,
      montadaEn: estado.montadaEn,
      listaEn,
      abiertaEn,
      paso2Abierto: estado.paso2Abierto || foto.enPaso2,
      canchaElegida: estado.canchaElegida || foto.hayCancha,
      jugadorAgregado: estado.jugadorAgregado || foto.hayOtroJugador,
    },
    eventos,
  }
}

export interface DatosDelEmbudo {
  visita_id: string | null
  segundos_desde_abrir: number | null
}

/** Lo que se suma a `ronda_creada` para unirla con su visita. */
export function datosParaRondaCreada(estado: EstadoDelEmbudo, ahora: number): DatosDelEmbudo {
  const abiertaEn = estado.abiertaEn ?? estado.listaEn
  return {
    visita_id: estado.visitaId,
    segundos_desde_abrir: abiertaEn === null ? null : segundosDesde(abiertaEn, ahora),
  }
}
