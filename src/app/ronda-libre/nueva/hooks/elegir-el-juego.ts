import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'

/** Lo que toca elegir un juego, en cada hook dueño de su estado. */
export interface PiezasDelJuego {
  repetir: { descartar: () => void }
  form: { elegirFormato: (formato: FormatoJuego) => void; elegirQuienAnota: (porTodos: boolean) => void }
  club: { elegirModo: (modo: ModoJuego) => void }
  timba: { elegir: () => void; soltar: () => void }
  skins: { skins: unknown; elegir: () => void; soltar: () => void }
}

/** Elegir un formato suelta la Timba, el Skins y el Skins repetido que esperaba el permiso. No toca el modo. */
export function elegirFormatoDeLaRonda({ repetir, form, timba, skins }: PiezasDelJuego, formato: FormatoJuego): void {
  repetir.descartar()
  timba.soltar()
  skins.soltar()
  form.elegirFormato(formato)
}

/** Timba libre se arma sobre la ronda individual base, anotada en un solo celular. */
export function elegirTimbaDeLaRonda({ repetir, form, timba, skins }: PiezasDelJuego): void {
  repetir.descartar()
  skins.soltar()
  form.elegirFormato('stroke_play')
  form.elegirQuienAnota(true)
  timba.elegir()
}

/** Como la Timba: sobre la ronda individual base, un solo celular. Abre en neto (default del spec). */
export function elegirSkinsDeLaRonda({ repetir, form, club, timba, skins }: PiezasDelJuego): void {
  if (skins.skins) return
  repetir.descartar()
  timba.soltar()
  form.elegirFormato('stroke_play')
  form.elegirQuienAnota(true)
  club.elegirModo('neto')
  skins.elegir()
}
