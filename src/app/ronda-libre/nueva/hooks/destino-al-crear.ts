/**
 * Adónde lleva «Ir al hoyo N» al crear la ronda (plan `docs/plans/2026-12-30-crear-ronda-una-pantalla.md` §9).
 * Si uno anota por todos, o se juega solo, va directo al scorer: compartir la ronda está ahí («Compartir» del
 * scorer). `null` = «Ronda creada», que hace falta cuando otros tienen que abrir el link para anotar: cada uno en su
 * celular, o un celular por equipo.
 */
export function destinoAlCrear(
  codigo: string,
  ronda: { llevaElScoreDelGrupo: boolean; unCelularPorEquipo: boolean; hayGente: boolean },
): string | null {
  if (ronda.unCelularPorEquipo) return null
  if (ronda.llevaElScoreDelGrupo) return `/ronda-libre/${codigo}/score-grupo`
  if (!ronda.hayGente) return `/ronda-libre/${codigo}/score`
  return null
}
