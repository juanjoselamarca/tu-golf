import type { FUERA_DEL_HOYO } from '@/golf/formats/skins/motor'

/**
 * ¿El scorer de grupo deja de aceptar golpes? Mientras se finaliza (un toque tardío llegaría después del cierre, P0002)
 * y mientras va en vuelo un cambio de quién anota un equipo (`useAnotadorDeEquipo.enCurso`: reclamar, liberar o
 * «Dejar este equipo»): un golpe anotado justo antes de soltar el equipo quedaría pendiente, el servidor lo rechaza
 * (P0003, ya no es tuyo) y se descarta sin aviso. Congelada tampoco se ofrece «Descartar ronda» (`DiscardRoundModal`):
 * descartar con «Finalizando…» borraba la ronda en pleno cierre (P0 24-nov). Y al revés: con «Descartando…» la ronda
 * se está borrando, así que tampoco se finaliza (`GrupoNavBar`) ni se anotan golpes. «Terminar mi equipo» en curso
 * (`terminando`) congela igual que finalizar. Y mientras se repinta una tarjeta de torneo que volvió a este teléfono
 * (`repintando`): lo de pantalla es de antes y «Siguiente» lo reenviaría encima de lo que anotó el otro.
 */
export function tarjetaCongelada(estado: { finalizing: boolean; discarding: boolean; anotadorEnCurso: string | null; terminando?: boolean; repintando?: boolean }): boolean {
  return estado.finalizing || estado.discarding || estado.anotadorEnCurso != null || estado.terminando === true
    || estado.repintando === true
}

/**
 * Lo que el scorer de grupo hace con un toque: anotar a un jugador, anotar a un equipo o «Siguiente» (que rellena con
 * par los vacíos del hoyo y avanza). Con la tarjeta congelada (`tarjetaCongelada`) los tres no hacen nada: un par
 * del relleno con «Dejar este equipo» en vuelo quedaría pendiente y el servidor lo rechazaría (P0003) sin aviso.
 * Deslizar entre hoyos no pasa por aquí: solo cambia el hoyo en pantalla, no anota ni rellena.
 */
export function accionesDeLaTarjeta(a: {
  congelada: boolean
  marcarInteraccion: () => void
  /** `delta` ±1, o `'X'` («Fuera del hoyo», solo skins). */
  anotarJugador: (jugadorId: string, delta: number | typeof FUERA_DEL_HOYO) => void
  anotarEquipo: (equipoId: string, delta: number) => void
  pasarAlSiguienteHoyo: () => Promise<void>
}): {
  anotar: (jugadorId: string, delta: number | typeof FUERA_DEL_HOYO) => void
  anotarEquipo: (equipoId: string, delta: number) => void
  siguiente: () => Promise<void>
} {
  return {
    anotar: (jugadorId, delta) => { if (!a.congelada) { a.marcarInteraccion(); a.anotarJugador(jugadorId, delta) } },
    anotarEquipo: (equipoId, delta) => { if (!a.congelada) { a.marcarInteraccion(); a.anotarEquipo(equipoId, delta) } },
    siguiente: async () => { if (!a.congelada) await a.pasarAlSiguienteHoyo() },
  }
}

/**
 * Cierre de la tarjeta (Finalizar / «Terminar mi equipo», el botón Y la hoja de confirmación): corre los frenos en
 * orden (`usePasoDeHoyo.frenaAlCerrar`, el de los drives) y cierra solo si ninguno frena. El primero que frena ya avisó
 * y llevó al hoyo; el resto no se evalúa. La hoja re-chequea al confirmar (vuelta 2 Fable): entre abrirla y tocar
 * «Finalizar» un hoyo puede quedar vacío (se borró un golpe, llegó un equipo de otro celular); `alFrenar` la cierra.
 */
export function cerrarSinFrenos(frenos: ReadonlyArray<() => boolean>, cerrar: () => void, alFrenar?: () => void): void {
  if (frenos.some(frena => frena())) { alFrenar?.(); return }
  cerrar()
}
