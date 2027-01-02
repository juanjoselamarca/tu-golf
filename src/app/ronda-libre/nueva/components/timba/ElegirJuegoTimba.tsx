'use client'

import { Toggle } from '@/components/ui/Toggle'
import type { ModoJuego } from '@/golf/core/rules'
import {
  JUGADORES_POR_PLANTILLA, NOMBRE_PLANTILLA, PUNTITOS_DEL_CATALOGO, alternarPuntito, cambiarDestinoPuntitos, cambiarPerdedorResta,
  cambiarRepartoPareja, type ConfigJuego, type PlantillaJuego,
} from '@/golf/formats/personalizado'
import { conConfig, timbaDePlantilla, type TimbaDelFormulario } from '../../hooks/timba-del-formulario'
import { colores } from '../estilos'
import { Fila, MasReglas, Opciones, SelectorPuntosEspeciales, caption } from '../juego/controles'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { NOMBRE_PUNTITO, PLANTILLAS_DEL_CATALOGO, bajadaDePlantilla, rotuloDeJugadores } from './catalogo'
import { ejemploDelHoyo } from './ejemplo-del-hoyo'
import { FraseDelJuego, type HojaDelValor } from './FraseDelJuego'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  timba: TimbaDelFormulario
  onTimba: (t: TimbaDelFormulario) => void
  /** El modo de la ronda (lo elige «Hándicap»): el ejemplo aclara que no cuenta hándicap. */
  modo: ModoJuego
  holes: number
  /** En la vista propia de la Timba: sin la bajada, que repite la frase, y con la frase en renglones corridos. */
  compacta?: boolean
  hojaDelValor?: HojaDelValor
}

const PLANTILLAS: readonly PlantillaJuego[] = [...PLANTILLAS_DEL_CATALOGO, 'personalizado_total']

/**
 * Timba libre en «Nueva ronda»: el juego (fichas de las plantillas), la frase con los valores tocables y, plegado en
 * «Más reglas», el ejemplo con el motor, los puntos especiales y las reglas finas. El modo lo elige «Hándicap».
 */
export function ElegirJuegoTimba({ timba, onTimba, modo, holes, compacta, hojaDelValor }: Props) {
  const { config } = timba
  const cambiar = (c: ConfigJuego) => onTimba(conConfig(timba, c))
  const ejemplo = ejemploDelHoyo(config)
  const esParejas = config.unidad !== 'individual'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <span id="timba-juego" style={caption}>Juego</span>
      <OpcionesEnFila
        tituloId="timba-juego"
        columnas={2}
        opciones={PLANTILLAS.map(p => ({ valor: p, texto: NOMBRE_PLANTILLA[p], detalle: rotuloDeJugadores(JUGADORES_POR_PLANTILLA[p].min, JUGADORES_POR_PLANTILLA[p].max) }))}
        valor={config.plantilla}
        onElegir={p => { if (p !== config.plantilla) onTimba(timbaDePlantilla(p)) }}
      />

      <section aria-label="Así se juega" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <span style={caption}>
          {compacta ? 'Toca lo subrayado para cambiarlo' : `${bajadaDePlantilla(config.plantilla, holes)} · toca lo subrayado para cambiarlo`}
        </span>
        <FraseDelJuego config={config} holes={holes} compacta={compacta} hoja={hojaDelValor} onConfig={cambiar} />
      </section>

      {/* El hándicap de la Timba solo existe en neto: en gross ni se nombra (lo elegido queda por si vuelve a neto). */}
      <MasReglas resumen={['ejemplo', 'puntos especiales', ...(modo === 'neto' ? ['hándicap'] : []), ...(esParejas ? ['parejas'] : [])].join(', ')}>
        <div style={{ background: colores.fondo, borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 600, color: colores.texto2 }}>
            Ejemplo{modo === 'neto' ? ' (sin contar hándicap)' : ''}
          </span>
          <span style={{ fontSize: FONT_SIZE.small, lineHeight: 1.5, color: colores.texto }}>{ejemplo.golpes}</span>
          {ejemplo.duelos.map(d => (
            <span key={d} style={{ fontSize: FONT_SIZE.caption, lineHeight: 1.5, color: colores.texto2 }}>{d}</span>
          ))}
          <span style={{ fontSize: FONT_SIZE.small, lineHeight: 1.5, fontWeight: 600, color: colores.texto }}>
            Puntos: {ejemplo.puntos}
          </span>
        </div>

        <section aria-label="Puntos especiales" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={caption}>Puntos especiales</span>
          <SelectorPuntosEspeciales
            tipos={PUNTITOS_DEL_CATALOGO}
            nombre={t => NOMBRE_PUNTITO[t]}
            activo={t => config.puntitos.some(p => p.tipo === t)}
            onAlternar={t => cambiar(alternarPuntito(config, t))}
          />
        </section>

        {modo === 'neto' && (
          <Opciones
            titulo="Hándicap en neto"
            valor={config.handicap}
            opciones={[
              { valor: 'diferencia_mas_bajo', etiqueta: 'Diferencia del más bajo' },
              { valor: 'completo', etiqueta: 'Completo' },
            ]}
            onCambiar={h => cambiar({ ...config, handicap: h })}
          />
        )}
        {esParejas && (
          <Opciones
            titulo="Puntos de la pareja"
            valor={config.repartoPareja}
            opciones={[
              { valor: 'total_a_cada_uno', etiqueta: 'Cada uno suma el total' },
              { valor: 'dividir', etiqueta: 'Se dividen entre los dos' },
            ]}
            onCambiar={r => cambiar(cambiarRepartoPareja(config, r))}
          />
        )}
        {esParejas && (
          <Fila etiqueta="La pareja que pierde un duelo resta lo mismo">
            <Toggle
              checked={config.duelos.some(d => d.tipo !== 'por_puesto' && d.perdedorResta)}
              onChange={v => cambiar(cambiarPerdedorResta(config, v))}
              ariaLabel="La pareja que pierde un duelo resta lo mismo"
            />
          </Fila>
        )}
        {esParejas && config.puntitos.length > 0 && (
          <Opciones
            titulo="Los puntos especiales suman"
            valor={config.puntitos[0].destino}
            opciones={[
              { valor: 'individual', etiqueta: 'Al jugador' },
              { valor: 'pareja', etiqueta: 'A la pareja' },
            ]}
            onCambiar={d => cambiar(cambiarDestinoPuntitos(config, d))}
          />
        )}
      </MasReglas>
    </div>
  )
}
