import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * QA design 11-dic-2026 (crear el torneo del LB Open): DESIGN.md fija 13 px como piso y colores por token.
 * - La portada («Cambiar foto», la pista «JPG, PNG o WebP», el error de subida) iba en 12 px, el botón medía ~31 px
 *   de alto (bajo los 44 px de un toque en cancha) y el error usaba rojo fijo #b91c1c: en tema oscuro quedaba
 *   ilegible sobre el fondo oscuro (el token --error-fg cambia a #fca5a5 en oscuro).
 * - «Por confirmar» del asistente y el «Back 9» bajo el HCP del inscrito iban en 12 px.
 */
const RAIZ = join(__dirname, '..', '..')
const ARCHIVOS = [
  'components/tournament-draft/CoverUploader.tsx',
  'components/tournament-draft/AssistantMessages.tsx',
  'app/organizador/[slug]/jugadores/components/FilaDeInscrito.tsx',
]
const BAJO_EL_PISO = /fontSize:\s*['"]?(?:[0-9]|1[0-2])(?:\.\d+)?(?:px)?['"]?\s*[,}]/g

describe('crear torneo e inscritos: nada bajo 13 px', () => {
  for (const archivo of ARCHIVOS) {
    it(archivo, () => {
      expect(readFileSync(join(RAIZ, archivo), 'utf8').match(BAJO_EL_PISO) ?? []).toEqual([])
    })
  }
})

describe('portada del torneo', () => {
  const fuente = readFileSync(join(RAIZ, 'components/tournament-draft/CoverUploader.tsx'), 'utf8')

  it('el error de subida usa los tokens de error (se lee en claro y en oscuro)', () => {
    expect(fuente).not.toMatch(/#b91c1c/i)
    expect(fuente).toMatch(/color: 'var\(--error-fg\)'/)
  })

  it('«Cambiar foto» mide al menos 44 px de alto', () => {
    const boton = fuente.slice(fuente.indexOf('const changeBtnStyle'), fuente.indexOf('function dropzoneStyle'))
    expect(boton).toMatch(/minHeight: 44/)
  })
})
