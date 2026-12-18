'use client'

import { useState } from 'react'
import { numerosEnPantalla } from '../hooks/equipos-del-formulario'
import { nombreOJugadorN } from '@/lib/nombre-de-jugador'
import { mensajeIndiceQueBloquea } from '@/golf/handicap-index-range'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { isMatchPlayFormat } from '@/golf/formats'
import { maxRivales, puedeSumarCompanero } from '@/golf/ronda-libre/plantilla-de-jugadores'
import type { CourseTee, JugadorReciente, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import {
  esRivalEnBlanco,
  ID_DEL_CREADOR,
  type DatosDeRival,
  type EquipoDeLaRonda,
  type RivalDelCreador,
  teeDelRival,
} from '../hooks/useFormularioDeRonda'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { DiferenciaDeHandicap } from './DiferenciaDeHandicap'
import { EquiposDeLaRonda } from './EquiposDeLaRonda'
import { SelectorQuienAnota } from './SelectorQuienAnota'
import { nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { BotonReintentar } from './BotonReintentar'
import { EquiposDeClub, SelectorQuienAnotaEquipos, SelectorSoloEquipos } from './EquiposDeClub'
import type { EquiposDeClubDelFormulario } from '../hooks/useEquiposDeClub'
import { TarjetaDelCreador } from './TarjetaDelCreador'
import { TarjetaDeRival } from './TarjetaDeRival'
import { estiloDeAviso, colores, etiqueta, primario, secundario, tarjeta } from './estilos'

interface Props {
  creador: { nombre: string; indice: number | null }
  onIndiceCreador: (indice: number | null) => void
  teeGlobal: string
  onTeeGlobal: (tee: string) => void
  tees: CourseTee[]
  formato: FormatoJuego
  /** Modo efectivo de la ronda: la diferencia de handicap sólo existe en neto. */
  modo: ModoJuego
  esFormatoDeEquipo: boolean
  /** El formato no decide solo quién anota: se le pregunta al usuario. */
  preguntaQuienAnota: boolean
  anotaPorTodos: boolean
  onQuienAnota: (porTodos: boolean) => void
  /** Modo de score efectivo (el que va a la ronda). */
  llevaElScoreDelGrupo: boolean
  rivales: RivalDelCreador[]
  onCampoRival: <K extends keyof RivalDelCreador>(idx: number, campo: K, valor: RivalDelCreador[K]) => void
  onQuitarRival: (idx: number) => void
  onAgregarRival: (base?: DatosDeRival, equipoIdx?: number) => void
  equipos: EquipoDeLaRonda[]
  onAgregarEquipo: () => void
  onQuitarEquipo: (equipoIdx: number) => void
  onRenombrarEquipo: (equipoIdx: number, nombre: string) => void
  onMoverAlEquipo: (id: string) => void
  /** Golpes de la ronda (en 9 hoyos, los de 9): solo para calcular la ventaja del match. */
  golpesDe: (indice: number | null | undefined, tee: string | null | undefined) => number | null
  /** HCP que se muestra: siempre el de 18 hoyos. */
  hcpVisibleDe: (indice: number | null | undefined, tee: string | null | undefined) => number | null
  /** Hoyos de la ronda: la ventaja del match se anuncia para esos hoyos. */
  hoyos: number
  rondasRecientes: RondaReciente[]
  /** Problema que impide crear la ronda, si lo hay. */
  problema: ProblemaDeLaRonda | null
  /**
   * Scramble rápido: «Con jugadores» | «Solo equipos» (`useEquiposDeClub`). `null` en los formatos que no lo
   * admiten: el paso queda como siempre.
   */
  club?: EquiposDeClubDelFormulario | null
  onAtras: () => void
  onSiguiente: () => void
  /** El aviso viene de una lectura que falló: se muestra «Reintentar» bajo él. */
  onReintentar?: () => void
}

/** Paso 3: quiénes juegan, con qué índice y desde qué tee. */
export function PasoJugadores(props: Props) {
  // Ids de los jugadores cuyo índice va a medio escribir ("+") o no es número ("1O"): el campo le manda `null`
  // al formulario, que no distingue eso de "sin índice". Mientras haya alguno, el paso no avanza y el aviso
  // bajo el botón nombra al primero (aquí hay varias tarjetas: un aviso al enviar no sabría a cuál enfocar,
  // a diferencia de los formularios de un solo campo, que avisan al enviar con `useAvisoIndiceAlEnviar`).
  // Si no se bloqueara, la ronda se creaba con ese jugador sin índice.
  const [camposQueBloquean, setCamposQueBloquean] = useState<ReadonlySet<string>>(() => new Set())
  const onBloqueoDe = (id: string) => (bloquea: boolean) =>
    setCamposQueBloquean(prev => {
      if (prev.has(id) === bloquea) return prev
      const otro = new Set(prev)
      if (bloquea) otro.add(id)
      else otro.delete(id)
      return otro
    })
  // Un solo número por jugador: su posición en pantalla (con equipos, el orden de los equipos). El aviso
  // nombra al primero que bloquea en ese orden, con el mismo número que su tarjeta.
  const numeroEnPantalla = numerosEnPantalla(props.esFormatoDeEquipo ? props.equipos : null, props.rivales.map(r => r.id))
  const numeroDe = (id: string) => numeroEnPantalla.get(id) ?? 0
  const primeroQueBloquea = [...numeroEnPantalla.keys()].find(id => camposQueBloquean.has(id))
  const rivalQueBloquea = props.rivales.find(r => r.id === primeroQueBloquea)
  const soloEquipos = props.club?.soloEquipos ?? false
  // En «Solo equipos» las tarjetas de jugador no están a la vista: un índice a medio escribir en ellas no frena.
  const avisoDeIndice = primeroQueBloquea == null || soloEquipos
    ? null
    : mensajeIndiceQueBloquea(rivalQueBloquea ? nombreOJugadorN(rivalQueBloquea.nombre, numeroDe(rivalQueBloquea.id)) : null)
  const noAvanza = avisoDeIndice != null || props.problema != null
  const detalleDelBoton = avisoDeIndice ?? props.problema?.detalle ?? null

  const totalJugadores = 1 + props.rivales.length
  // Hay dónde poner a un jugador más: una tarjeta en blanco que ocupar, o cupo
  // en algún equipo (formatos por equipo) / bajo el tope de rivales (el resto).
  const hayCupo = props.llevaElScoreDelGrupo && (
    props.rivales.some(esRivalEnBlanco) ||
    (props.esFormatoDeEquipo
      ? props.equipos.some(e => puedeSumarCompanero(props.formato, e.miembros.length, totalJugadores))
      : props.rivales.length < maxRivales(props.formato))
  )
  const golpesCreador = props.golpesDe(props.creador.indice, props.teeGlobal)

  // Nombres ya usados, para no proponer a alguien que ya está en la ronda.
  const yaEnLaRonda = new Set(
    [props.creador.nombre, ...props.rivales.map(r => r.nombre)].map(n => n.toLowerCase().trim()),
  )
  // Un jugador por nombre, con los datos de la ronda MÁS reciente en que jugó
  // (las rondas llegan ordenadas de la más nueva a la más vieja).
  const porNombre = new Map<string, JugadorReciente>()
  for (const j of props.rondasRecientes.flatMap(r => r.jugadores)) {
    const clave = j.nombre.toLowerCase().trim()
    if (j.esCreador || !clave || yaEnLaRonda.has(clave) || porNombre.has(clave)) continue
    porNombre.set(clave, j)
  }
  const frecuentes = [...porNombre.values()].slice(0, 4)

  const esMatchPlay = isMatchPlayFormat(props.formato)
  // Sin tee (tiene que elegirlo, `teeDelRival`) no hay HCP de cancha que mostrar: la tarjeta lo omite y la diferencia
  // de golpes espera.
  const hcpDeRival = (r: RivalDelCreador) => {
    const tee = teeDelRival(r, props.teeGlobal)
    return tee ? props.hcpVisibleDe(r.handicap, tee) : null
  }
  const golpesDeRival = (r: RivalDelCreador) => {
    const tee = teeDelRival(r, props.teeGlobal)
    return tee ? props.golpesDe(r.handicap, tee) : null
  }

  const tarjetaDelCreador = (
    <TarjetaDelCreador
      nombre={props.creador.nombre}
      indice={props.creador.indice}
      onIndice={props.onIndiceCreador}
      tees={props.tees}
      teeGlobal={props.teeGlobal}
      onTeeGlobal={props.onTeeGlobal}
      hcp={props.hcpVisibleDe(props.creador.indice, props.teeGlobal)}
      onBloqueo={onBloqueoDe(ID_DEL_CREADOR)}
    />
  )

  return (
    <div>
      <div style={tarjeta}>
        {props.club && <SelectorSoloEquipos soloEquipos={soloEquipos} modo={props.modo} onElegir={props.club.elegirSoloEquipos} />}

        {props.club && soloEquipos ? (
          <>
          <EquiposDeClub
            equipos={props.club.equipos}
            modo={props.modo}
            holes={props.hoyos}
            puedeAgregar={props.club.puedeAgregar}
            onAgregar={props.club.agregar}
            onQuitar={props.club.quitar}
            onRenombrar={props.club.renombrar}
            onHandicap={props.club.escribirHandicap}
            anotarDrives={props.club.anotarDrives}
            onAnotarDrives={props.club.elegirAnotarDrives}
            drivesMinimo={props.club.drivesMinimo}
            drivesMinimoMaximo={props.club.drivesMinimoMaximo}
            onDrivesMinimo={props.club.elegirDrivesMinimo}
            onJugador={props.club.escribirJugador}
          />
          {props.club.seEligeQuienAnota && (
            <SelectorQuienAnotaEquipos quienAnota={props.club.quienAnota} equipoDelCreador={nombreVisibleDeEquipo(props.club.equipos[0]?.nombre ?? '', 0)} onElegir={props.club.elegirQuienAnota} />
          )}
          </>
        ) : (
          <>
            {props.preguntaQuienAnota ? (
              <SelectorQuienAnota anotaPorTodos={props.anotaPorTodos} onElegir={props.onQuienAnota} />
            ) : (
              <div style={{ fontSize: '12px', color: colores.texto2, marginBottom: '12px', lineHeight: 1.4 }}>
                {/* El formato lo decide: con más de una persona por tarjeta, anota uno. */}
                {props.rivales.length > 0 ? 'Tú anotas por el grupo desde tu celular.' : 'Anotas desde tu celular.'}
              </div>
            )}

            <label style={{ ...etiqueta, marginBottom: '10px' }}>Jugadores</label>

            {props.esFormatoDeEquipo ? (
              <EquiposDeLaRonda
                formato={props.formato}
                equipos={props.equipos}
                rivales={props.rivales}
                creador={props.creador}
                onIndiceCreador={props.onIndiceCreador}
                teeGlobal={props.teeGlobal}
                onTeeGlobal={props.onTeeGlobal}
                tees={props.tees}
                hcpVisibleDe={props.hcpVisibleDe}
                onCampoRival={props.onCampoRival}
                onQuitarRival={props.onQuitarRival}
                onAgregarCompanero={equipoIdx => props.onAgregarRival(undefined, equipoIdx)}
                onAgregarEquipo={props.onAgregarEquipo}
                onQuitarEquipo={props.onQuitarEquipo}
                onRenombrarEquipo={props.onRenombrarEquipo}
                onMoverAlEquipo={props.onMoverAlEquipo}
                onBloqueoDe={onBloqueoDe}
                numeroDe={numeroDe}
              />
            ) : (
              <>
                {tarjetaDelCreador}

                {props.llevaElScoreDelGrupo && props.rivales.map((rival, idx) => (
                  <TarjetaDeRival
                    key={rival.id}
                    rival={rival}
                    indiceEnLista={idx}
                    numeroEnPantalla={numeroDe(rival.id)}
                    tees={props.tees}
                    teeGlobal={props.teeGlobal}
                    hcp={hcpDeRival(rival)}
                    onCampo={(campo, valor) => props.onCampoRival(idx, campo, valor)}
                    onQuitar={() => props.onQuitarRival(idx)}
                    onBloqueo={onBloqueoDe(rival.id)}
                  />
                ))}

                {props.llevaElScoreDelGrupo && props.rivales.length < maxRivales(props.formato) && (
                  <button
                    type="button"
                    onClick={() => props.onAgregarRival()}
                    style={{
                      width: '100%', background: 'transparent',
                      border: `1px dashed ${colores.oro}`, color: colores.oroTexto,
                      borderRadius: '10px', padding: '12px', cursor: 'pointer',
                      fontSize: '14px', fontWeight: 500, textAlign: 'center', minHeight: '44px',
                    }}
                  >
                    + Agregar jugador
                  </button>
                )}
              </>
            )}

            {hayCupo && frecuentes.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
                <span style={{ fontSize: '12px', color: colores.texto2, width: '100%' }}>
                  Jugadores recientes:
                </span>
                {frecuentes.map(j => (
                  <button
                    key={j.nombre}
                    type="button"
                    onClick={() => props.onAgregarRival({
                      nombre: j.nombre,
                      handicap: j.handicap,
                      // Sólo si el tee existe en esta cancha: si no, hereda el de la ronda.
                      tees: j.tees && props.tees.some(t => t.nombre.toLowerCase() === j.tees?.toLowerCase()) ? j.tees : null,
                    })}
                    style={{
                      padding: '8px 14px', borderRadius: '22px', minHeight: '44px',
                      background: 'rgba(196,153,42,0.08)', border: `1px solid rgba(196,153,42,0.3)`,
                      color: colores.oroTexto, fontSize: '13px', fontWeight: 500, cursor: 'pointer',
                    }}
                  >
                    + {j.nombre}
                  </button>
                ))}
              </div>
            )}

            {/* Sólo en neto: en Match Play Gross nadie recibe golpes, y anunciarlos
                prometía una ventaja que el marcador no da. */}
            {esMatchPlay && props.modo === 'neto' && props.llevaElScoreDelGrupo && props.rivales.length === 1 && (
              <DiferenciaDeHandicap
                hoyos={props.hoyos}
                jugadorA={{
                  nombre: nombreOJugadorN(props.creador.nombre, numeroDe(ID_DEL_CREADOR)),
                  golpes: golpesCreador,
                  hcp: props.hcpVisibleDe(props.creador.indice, props.teeGlobal),
                }}
                jugadorB={{
                  nombre: nombreOJugadorN(props.rivales[0].nombre, numeroDe(props.rivales[0].id)),
                  golpes: golpesDeRival(props.rivales[0]),
                  hcp: hcpDeRival(props.rivales[0]),
                }}
              />
            )}

            {!props.llevaElScoreDelGrupo && (
              <div style={{
                padding: '14px', background: 'rgba(196,153,42,0.04)', borderRadius: '10px',
                fontSize: '13px', color: colores.texto2, lineHeight: 1.5,
              }}>
                Otros jugadores pueden unirse compartiendo el enlace después de crear la ronda.
              </div>
            )}
          </>
        )}
      </div>

      {/* flex-start: con un aviso de dos líneas, «← Atrás» no se estira a la altura de la columna. */}
      <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
        <button type="button" onClick={props.onAtras} style={secundario}>
          ← Atrás
        </button>
        <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <button
            type="button"
            disabled={noAvanza}
            aria-describedby={detalleDelBoton != null ? 'paso-jugadores-aviso' : undefined}
            onClick={props.onSiguiente}
            style={{ ...primario(noAvanza), width: '100%' }}
          >
            Siguiente →
          </button>
          {/* Siempre montado: un role="status" que aparece junto con su texto no siempre se anuncia. */}
          <div
            id="paso-jugadores-aviso"
            role="status"
            style={estiloDeAviso(props.problema, avisoDeIndice != null)}
          >
            {detalleDelBoton}
          </div>
          {props.onReintentar && <BotonReintentar onReintentar={props.onReintentar} />}
        </div>
      </div>
    </div>
  )
}
