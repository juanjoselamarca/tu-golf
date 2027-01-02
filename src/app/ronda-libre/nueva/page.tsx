'use client'

import Link from 'next/link'
import { esMultiRecorrido } from '@/golf/ronda-libre/forma-de-la-ronda'
import { AbriendoElHoyo } from './components/AbriendoElHoyo'
import { AvisoDeRepetir } from './components/AvisoDeRepetir'
import { DiferenciaDeHandicap } from './components/DiferenciaDeHandicap'
import { colores } from './components/estilos'
import { PantallaCompartir } from './components/PantallaCompartir'
import { CabeceraDeLaCancha } from './components/pantalla/CabeceraDeLaCancha'
import { LineaDeFecha } from './components/pantalla/LineaDeFecha'
import { ListaDeJugadores } from './components/pantalla/ListaDeJugadores'
import { OpcionesEnFila } from './components/pantalla/OpcionesEnFila'
import { PieDeLaRonda } from './components/pantalla/PieDeLaRonda'
import { Seccion } from './components/pantalla/Seccion'
import { SeccionEquipos } from './components/pantalla/SeccionEquipos'
import { SeccionHandicap } from './components/pantalla/SeccionHandicap'
import { SeccionHoyos } from './components/pantalla/SeccionHoyos'
import { SeccionJuego } from './components/pantalla/SeccionJuego'
import { SoloEquiposDeClub } from './components/pantalla/SoloEquiposDeClub'
import { AbriendoNuevaRonda, NuevaRondaDosPasos } from './components/dos-pasos/NuevaRondaDosPasos'
import { ParejasDeLaTimba } from './components/timba/ParejasDeLaTimba'
import { useNuevaRonda } from './hooks/useNuevaRonda'
import { usePantallaDeNuevaRonda } from './hooks/usePantallaDeNuevaRonda'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Nueva ronda, en una pantalla: cancha → hoyos → juego → hándicap → jugadores → «Ir al hoyo N». Todo viene elegido
 * (la última ronda, o lo de casi todos) y se cambia solo lo distinto: la ronda de siempre son dos toques. Las reglas
 * viven en `useNuevaRonda`; acá solo se dibuja. Con el interruptor abierto, la dibuja `NuevaRondaDosPasos`.
 */
export default function NuevaRondaLibrePage() {
  const pantalla = usePantallaDeNuevaRonda()
  const nueva = useNuevaRonda(pantalla.decidida ? pantalla.variante : null)
  const { creador, form, setup, club, timba, skins, repetir, handicap, forma, creada, destino, conClub, diferenciaDelMatch } = nueva

  // Mientras navega al anotador: «Ronda creada», a qué hoyo va y un botón de respaldo (no el formulario ya enviado).
  if (creada && destino) return <AbriendoElHoyo hoyo={forma.hoyoInicio} destino={destino} />

  if (creada) {
    return (
      <PantallaCompartir
        codigo={creada.codigo}
        cancha={form.cancha}
        holes={forma.holes}
        llevaElScoreDelGrupo={form.llevaElScoreDelGrupo}
        unCelularPorEquipo={club.unCelularPorEquipo}
        onEmpezar={nueva.empezar}
      />
    )
  }

  if (pantalla.variante === 'dos-pasos') return <NuevaRondaDosPasos nueva={nueva} />
  if (pantalla.esperando) return <AbriendoNuevaRonda />

  return (
    <div style={{ background: colores.fondo, flex: '1 0 auto', padding: '20px 16px 0' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div>
          <Link href="/dashboard" style={{ color: colores.texto2, fontSize: FONT_SIZE.small, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
            ← Dashboard
          </Link>
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, color: colores.texto, margin: '4px 0 0', fontWeight: 700 }}>
            Nueva ronda
          </h1>
        </div>

        {(repetir.esperandoPermiso || repetir.aviso) && (
          <AvisoDeRepetir
            texto={repetir.esperandoPermiso ? 'Confirmando el Skins…' : repetir.aviso ?? ''}
            confirmando={repetir.esperandoPermiso}
            onCancelarSkins={repetir.cancelarSkins}
            onDescartar={repetir.descartar}
          />
        )}

        <CabeceraDeLaCancha
          cancha={form.cancha}
          cargando={!creador.cargado && !form.cancha}
          setup={setup}
          onElegirCancha={nueva.elegirCancha}
          rondasRecientes={creador.rondasRecientes}
          onRepetir={repetir.repetir}
        />

        {form.cancha && (
          <>
            <SeccionHoyos
              esMultiRecorrido={esMultiRecorrido(setup.loops)}
              loops={setup.loops}
              recorridosElegidos={setup.recorridosElegidos}
              onElegirRecorridos={setup.setRecorridosElegidos}
              hoyosElegidos={form.hoyosElegidos}
              onElegirHoyos={nueva.elegirHoyos}
              mitad={form.mitad}
              onElegirMitad={form.elegirMitad}
              holes={forma.holes}
              hoyoInicio={forma.hoyoInicio}
              onElegirHoyoDeSalida={form.elegirHoyoDeSalida}
            />

            <SeccionJuego
              formato={form.formato}
              juego={nueva.juego}
              onFormato={nueva.elegirFormato}
              modo={form.modo}
              holes={forma.holes}
              timba={{ puedeElegir: timba.puedeElegir, actual: timba.timba, onElegir: nueva.elegirTimba, onTimba: timba.setTimba }}
              skins={{ puedeElegir: skins.puedeElegir, actual: skins.skins, onElegir: nueva.elegirSkins, onSkins: skins.setSkins }}
            />

            <SeccionHandicap modo={form.modo} onModo={club.elegirModo} netoBloqueado={form.netoBloqueado} />

            {conClub && <SoloEquiposDeClub club={club} modo={form.modo} holes={forma.holes} />}

            {conClub && club.soloEquipos ? null : (
              <>
                <ListaDeJugadores
                  modo={form.modo}
                  holes={forma.holes}
                  formato={form.formato}
                  esFormatoDeEquipo={form.esFormatoDeEquipo}
                  tees={nueva.tees}
                  teeGlobal={form.tees}
                  setup={setup}
                  creador={{ id: creador.userId, nombre: creador.nombre, indice: creador.indice, genero: creador.genero }}
                  rivales={form.rivales}
                  equipos={form.equipos}
                  ocultarRivales={form.preguntaQuienAnota && !form.anotaPorTodos}
                  recordados={nueva.recordados}
                  hcpManualDe={form.hcpManualDe}
                  onHcpManual={form.ponerHcpManual}
                  hcpVisibleDe={handicap.hcpVisibleDe}
                  sinHcp={nueva.sinHcp}
                  datosParaMostrar={handicap.datosParaMostrar}
                  onIndiceCreador={creador.setIndice}
                  onTeeGlobal={nueva.cambiarTeeDelCreador}
                  onAgregarRival={base => form.agregarRival(base)}
                  onCampoRival={form.actualizarRival}
                  onQuitarRival={form.quitarRival}
                />

                {form.esFormatoDeEquipo && (
                  <SeccionEquipos
                    formato={form.formato}
                    equipos={form.equipos}
                    rivales={form.rivales}
                    nombreDelCreador={creador.nombre}
                    onAgregarEquipo={nueva.agregarEquipo}
                    onQuitarEquipo={nueva.quitarEquipo}
                    onRenombrarEquipo={form.renombrarEquipo}
                    onMoverAlEquipo={nueva.moverAlEquipo}
                  />
                )}

                {diferenciaDelMatch && <DiferenciaDeHandicap hoyos={forma.holes} {...diferenciaDelMatch} />}

                {timba.timba && (
                  <ParejasDeLaTimba timba={timba.timba} onTimba={timba.setTimba} jugadores={nueva.jugadoresDeLaTimba} holes={forma.holes} />
                )}

                {form.preguntaQuienAnota && form.hayGente && (
                  <Seccion id="nueva-ronda-quien-anota" titulo="¿Quién anota?">
                    <OpcionesEnFila<'yo' | 'cada-uno'>
                      tituloId="nueva-ronda-quien-anota"
                      opciones={[
                        { valor: 'yo', texto: 'Yo, por todos', detalle: 'Tú marcas el score del grupo' },
                        { valor: 'cada-uno', texto: 'Cada uno', detalle: 'En su celular, con el enlace' },
                      ]}
                      valor={form.anotaPorTodos ? 'yo' : 'cada-uno'}
                      onElegir={v => form.elegirQuienAnota(v === 'yo')}
                    />
                  </Seccion>
                )}
              </>
            )}

            <LineaDeFecha fecha={form.fecha} onFecha={form.setFecha} />
          </>
        )}

        <PieDeLaRonda
          cta={nueva.cta}
          creando={nueva.creando}
          onCrear={nueva.crear}
          onReintentar={nueva.reintentar}
        />
      </div>
    </div>
  )
}
