// ─── Interruptores de runtime: claves y valores ──────────────────────────────
//
// Fuente única: la importan la API, el hook de la pantalla y el panel de admin. Su espejo en la base es el CHECK de la
// tabla `interruptores` (migración 20270101120000); `src/lib/interruptores.test.ts` verifica que digan lo mismo.

/**
 * Qué pantalla abre `/ronda-libre/nueva`. `apagado` = la clásica para todos; `a_pedido` = la de dos pasos solo con
 * `?pantalla=dos-pasos`; `todos` = la de dos pasos, salvo `?pantalla=clasica`.
 */
export const VALORES_DE_LA_PANTALLA = ['apagado', 'a_pedido', 'todos'] as const
export type PantallaDeNuevaRonda = (typeof VALORES_DE_LA_PANTALLA)[number]

export const CLAVE_PANTALLA_NUEVA_RONDA = 'pantalla_nueva_ronda'

/** Cada interruptor que existe, con los valores que acepta. */
export const INTERRUPTORES = { [CLAVE_PANTALLA_NUEVA_RONDA]: VALORES_DE_LA_PANTALLA } as const
export type ClaveDeInterruptor = keyof typeof INTERRUPTORES
export type ValorDeInterruptor<C extends ClaveDeInterruptor = ClaveDeInterruptor> = (typeof INTERRUPTORES)[C][number]

export function esClaveDeInterruptor(clave: unknown): clave is ClaveDeInterruptor {
  return typeof clave === 'string' && Object.hasOwn(INTERRUPTORES, clave)
}

export function esValorDeInterruptor<C extends ClaveDeInterruptor>(clave: C, valor: unknown): valor is ValorDeInterruptor<C> {
  return (INTERRUPTORES[clave] as readonly unknown[]).includes(valor)
}

/**
 * Si la pantalla de dos pasos ya sirve para crear una ronda completa. Mientras sea `false`, `todos` no opera: el servidor
 * lo trata como `a_pedido` y el panel no deja elegirlo. La pone en `true` la etapa que complete la pantalla.
 */
export const DOS_PASOS_COMPLETA: boolean = false

/** Si ese valor puede operar hoy. Única guarda de `todos`: la usan la lectura del servidor, la API de admin y el panel. */
export function pantallaHabilitada(valor: PantallaDeNuevaRonda, completa = DOS_PASOS_COMPLETA): boolean {
  return completa || valor !== 'todos'
}

/** Falla cerrado: lo que no sea un valor conocido (sin fila, otro tipo, un valor viejo) es `apagado`. */
export function pantallaOApagado(valor: unknown): PantallaDeNuevaRonda {
  return esValorDeInterruptor(CLAVE_PANTALLA_NUEVA_RONDA, valor) ? valor : 'apagado'
}
