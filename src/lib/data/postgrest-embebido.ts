/**
 * Una relación embebida a uno (`tabla!fk(columnas)`) como la entrega PostgREST: un objeto, `null`, o (según cómo infiera
 * la cardinalidad el cliente y los tipos generados) una lista de un elemento. Se lee siempre con esto, nunca con un cast:
 * castear a objeto una lista deja el dato en `undefined` sin error.
 */
export const unoODeLista = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null)
