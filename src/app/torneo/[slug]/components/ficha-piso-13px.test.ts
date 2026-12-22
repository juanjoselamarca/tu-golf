import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * DESIGN.md §4: piso absoluto 13 px. La ficha del torneo (/torneo/<slug>) es lo primero que abre quien recibe el
 * link. QA design 9-dic (LB-44/LB-45): la tabla iba con encabezados de 10 px; el podio, los resultados, los
 * retirados, los equipos y los grupos, con rótulos mono de 10–12 px en mayúsculas. Rescate de #1050 (22-dic).
 */
/** Todos los componentes de la ficha, no una lista: un archivo nuevo en `components/` queda cubierto solo. */
function componentes(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(dir, e.name)
    if (e.isDirectory()) return componentes(ruta)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [ruta] : []
  })
}

const FICHA = join(__dirname, '..')
const SRC = join(FICHA, '..', '..', '..')
const ARCHIVOS = [
  join(FICHA, 'page.tsx'),
  ...componentes(join(FICHA, 'components')),
  // Fuera de la ruta pero pintados por la ficha: la tabla, la pestaña de grupos, la de probabilidades (GWI) y la
  // cabecera (también la del en vivo y la portada de dos formatos, que así quedan cubiertas).
  join(SRC, 'components', 'TournamentTabs.tsx'),
  join(SRC, 'components', 'torneo', 'GruposDelTorneo.tsx'),
  join(SRC, 'components', 'GWILeaderboard.tsx'),
  join(SRC, 'components', 'torneo', 'TorneoHeader.tsx'),
  // El resto de lo que la página importa y pinta.
  join(SRC, 'components', 'TournamentBottomSheet.tsx'),
  join(SRC, 'components', 'ShareResultsButton.tsx'),
  join(SRC, 'components', 'AvisoHcpPct.tsx'),
  join(SRC, 'components', 'billing', 'ProGate.tsx'),
  join(SRC, 'components', 'torneo', 'tablero-torneo.ts'),
  // La copa y la tabla por equipos que la ficha monta desde el en vivo (las cubre también en-vivo-piso-13px.test.ts).
  join(FICHA, 'en-vivo', 'formats', 'TeamLeaderboard.tsx'),
  join(FICHA, 'en-vivo', 'formats', 'CopaRyder.tsx'),
  join(FICHA, 'en-vivo', 'formats', 'FilaDelMatchDeLaCopa.tsx'),
]

/**
 * Lo que la ficha pinta y este piso todavía NO cubre, con su motivo. Agregar aquí exige motivo; sacarlo de aquí y
 * sumarlo a `ARCHIVOS` es la forma de cerrarlo.
 */
export const FUERA_DE_ALCANCE: Record<string, string> = {
  'components/Scorecard.tsx':
    'La tarjeta hoyo a hoyo de la fila expandida (7–10 px en la grilla de 18 columnas). La comparten el historial, ' +
    'la tarjeta pública, la ronda libre y Mi Golf: subirla a 13 px rearma la grilla en siete pantallas y va en su propio PR.',
}

/**
 * Bajo 13 px en cualquier notación: número o 'Npx' en `fontSize` (con decimales), `text-[N(.N)px]`, `text-xs` y rem/em
 * bajo 0,8125 (= 13 px), tanto en `fontSize` como en `text-[…]`.
 */
const BAJO_EL_PISO = new RegExp(
  [
    String.raw`fontSize:\s*['"\x60]?(?:[0-9]|1[0-2])(?:\.\d+)?(?:px)?['"\x60]?[,}\s]`,
    String.raw`text-\[(?:[0-9]|1[0-2])(?:\.\d+)?px\]`,
    String.raw`\btext-xs\b`,
    String.raw`(?:fontSize:\s*['"\x60]|text-\[)0?\.(?:[0-7]\d*|8(?:0\d*|1(?:[01]\d*|2)?)?)r?em\b`,
  ].join('|'),
  'g',
)

describe('ficha del torneo: nada bajo 13 px en lo que cubre este piso (ver FUERA_DE_ALCANCE)', () => {
  it('la regla caza tamaños chicos en todas sus notaciones y deja pasar 13 px', () => {
    const malos = ["fontSize: 12,", "fontSize: '11.5px' ", "fontSize: '0.75rem'}", 'text-[11.5px]', 'text-[0.7rem]', "fontSize: '0.8rem'}", "fontSize: '.8em'}", "fontSize: '0.812rem'", 'text-xs', 'fontSize: `10px`,']
    const buenos = ["fontSize: '13px',", "fontSize: '0.8125rem'}", "fontSize: '1.4rem'}", "fontSize: '0.85rem'}", 'text-[13px]', 'text-sm']
    for (const m of malos) expect(m.match(BAJO_EL_PISO), m).not.toBeNull()
    for (const b of buenos) expect(b.match(new RegExp(BAJO_EL_PISO.source)), b).toBeNull()
  })
  it('FUERA_DE_ALCANCE no se cuela en ARCHIVOS y cada entrada tiene motivo', () => {
    for (const [ruta, motivo] of Object.entries(FUERA_DE_ALCANCE)) {
      expect(ARCHIVOS.map((a) => relative(SRC, a).replace(/\\/g, '/'))).not.toContain(ruta)
      expect(motivo.length).toBeGreaterThan(40)
    }
  })
  it('encuentra los componentes de la ficha', () => {
    expect(ARCHIVOS.length).toBeGreaterThan(15)
  })
  for (const archivo of ARCHIVOS) {
    it(relative(SRC, archivo), () => {
      expect(readFileSync(archivo, 'utf8').match(BAJO_EL_PISO) ?? []).toEqual([])
    })
  }
})
