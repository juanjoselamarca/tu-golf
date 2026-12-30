'use client'

import { Toggle } from '@/components/ui/Toggle'
import type { ModoJuego } from '@/golf/core/rules'
import {
  PUNTITOS_DEL_CATALOGO_SKINS, alternarPuntitoSkins, esCantidadDeHoyosDelSkins, type ConfigSkins,
} from '@/golf/formats/skins'
import { MENSAJE_SKINS_HOYOS } from '@/golf/ronda-libre/skins-de-ronda-nueva'
import { avisoQueFrena, colores } from '../estilos'
import { Fila, MasReglas, Opciones, SelectorPuntosEspeciales, TituloDePerilla } from '../juego/controles'
import { NOMBRE_PUNTITO } from '../timba/catalogo'
import { NOTA_SKINS } from './catalogo'
import { PozoPorJugador } from './PozoPorJugador'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  skins: ConfigSkins
  onSkins: (c: ConfigSkins) => void
  /** El modo de la ronda (lo elige «Hándicap»): cambia la explicación de la validación. */
  modo: ModoJuego
  /** Los hoyos los manda la ronda. */
  holes: number
}

const nota = { fontSize: FONT_SIZE.caption, color: colores.texto2, lineHeight: 1.4 }

/**
 * Skins en «Nueva ronda»: a la vista solo el pozo, lo único que casi todos fijan. Lo demás (empate del último hoyo,
 * validación, puntos especiales) va plegado en «Más reglas». El % de hándicap no se ofrece: es 100 % siempre (decisión
 * de Juanjo del 30-dic; la página lo fija al armar el juego). El modo lo elige la sección «Hándicap» de la ronda.
 */
export function ArmarSkins({ skins, onSkins, modo, holes }: Props) {
  const neto = modo === 'neto'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {!esCantidadDeHoyosDelSkins(holes) && (
        <div role="alert" style={{ ...avisoQueFrena, fontWeight: 600 }}>{MENSAJE_SKINS_HOYOS}</div>
      )}

      <PozoPorJugador skins={skins} onSkins={onSkins} />

      <MasReglas resumen="empate del último hoyo, validación, puntos especiales">
        <span style={nota}>{neto ? NOTA_SKINS.neto : NOTA_SKINS.gross}</span>

        <Opciones
          titulo="Si empatan el último hoyo"
          nota={NOTA_SKINS.empate}
          valor={skins.empateUltimoHoyo}
          opciones={[
            { valor: 'repartir', etiqueta: 'Repartir' },
            { valor: 'se_pierde', etiqueta: 'Se pierde' },
          ]}
          onCambiar={e => onSkins({ ...skins, empateUltimoHoyo: e })}
        />

        <Fila etiqueta="Validación" nota={NOTA_SKINS.validacion(neto)}>
          <Toggle
            checked={skins.validacion}
            onChange={v => onSkins({ ...skins, validacion: v })}
            ariaLabel="Validación"
          />
        </Fila>

        <section aria-label="Puntos especiales" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <TituloDePerilla>Puntos especiales</TituloDePerilla>
          <span style={nota}>{NOTA_SKINS.puntos(skins.pozoPorJugador > 0)}</span>
          <SelectorPuntosEspeciales
            tipos={PUNTITOS_DEL_CATALOGO_SKINS}
            nombre={t => NOMBRE_PUNTITO[t]}
            activo={t => skins.puntitos.some(p => p.tipo === t)}
            onAlternar={t => onSkins(alternarPuntitoSkins(skins, t))}
          />
        </section>
      </MasReglas>
    </div>
  )
}
