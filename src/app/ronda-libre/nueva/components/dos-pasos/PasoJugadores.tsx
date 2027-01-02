'use client'

import { Pencil } from '@/components/icons'
import { nombreDeLaCanchaDeLaRonda } from '@/golf/courses/club-oficial'
import { FONT_SIZE } from '@/lib/font-size'
import { fechaLocal, nombreDelDia } from '../../hooks/fecha-de-la-ronda'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { DiferenciaDeHandicap } from '../DiferenciaDeHandicap'
import { AvisoDeDatosParciales } from '../pantalla/AvisosDeLaCancha'
import { nombreDelJuego } from '../pantalla/juegos'
import { nombresDelTeeDeCadaUno } from '../pantalla/nombre-de-tee'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { PieDeLaRonda } from '../pantalla/PieDeLaRonda'
import { Seccion } from '../pantalla/Seccion'
import { AvisosDeIndice } from './AvisosDeIndice'
import { BotonDeSumar } from './BotonDeSumar'
import { CabeceraDeVista } from './CabeceraDeVista'
import { EquiposDelPaso2 } from './EquiposDelPaso2'
import { HojaDeFicha } from './HojaDeFicha'
import { ListaDelPaso2, RotuloDelHcp } from './ListaDelPaso2'
import { ParejasDelPaso2 } from './ParejasDelPaso2'
import { SoloEquipos } from './SoloEquipos'

/** Paso 2: con quién (y en qué equipo), con qué índice y desde qué tee. Su botón crea la ronda. */
export function PasoJugadores({ nueva, nav, paso2 }: { nueva: NuevaRonda; nav: Navegacion; paso2: PasoDeJugadores }) {
  const { form, forma, tees, club } = nueva
  const neto = form.modo === 'neto'
  const nombreDelTee = nombresDelTeeDeCadaUno(tees)
  // Solo si no es hoy, que es lo de siempre: una fecha distinta tiene que verse sin volver al paso 1.
  const ahora = new Date()
  const dia = form.fecha === fechaLocal(ahora) ? '' : nombreDelDia(form.fecha, ahora)
  const abrirFicha = (id: string) => { paso2.elegirFicha(id); nav.abrirHoja('ficha') }
  const agregar = () => { paso2.agregar.empezar(); nav.abrir('agregar') }
  const { seResuelve } = paso2
  const resolver = seResuelve && (() => {
    if (seResuelve.abre === 'ficha') abrirFicha(seResuelve.id)
    else if (seResuelve.abre === 'agregar') agregar()
    else nav.abrirHoja('equipos')
  })

  // Sin el HCP de los dos no hay ventaja: el cuadro de cada fila ya pide lo que falta.
  const match = nueva.diferenciaDelMatch
  const hayVentaja = match != null && [match.jugadorA, match.jugadorB].every(j => j.hcp != null && j.golpes != null)

  return (
    <>
      <div>
        <CabeceraDeVista titulo={form.esFormatoDeEquipo ? 'Equipos' : 'Jugadores'} onVolver={nav.cerrar} />
        <button
          type="button"
          onClick={nav.cerrar}
          style={{
            appearance: 'none', width: '100%', minHeight: 44, padding: 0, border: 0, background: 'transparent', color: 'var(--text-2)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontFamily: 'inherit', fontSize: FONT_SIZE.body, lineHeight: 1.35, textAlign: 'left', cursor: 'pointer',
          }}
        >
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <span style={{ display: 'block', color: 'var(--text)', fontWeight: 600 }}>{nombreDeLaCanchaDeLaRonda(form.cancha, nueva.setup.details?.ficha ?? null)}</span>
            {' '}
            <span style={{ display: 'block', fontSize: FONT_SIZE.small }}>
              {forma.holes} hoyos, {nombreDelJuego(nueva.juego ?? form.formato)}, {neto ? 'Neto' : 'Gross'}{dia && `, ${dia}`}
            </span>
          </span>
          <span style={{ flex: 'none', width: 20, display: 'grid', placeItems: 'center' }}><Pencil size={18} strokeWidth={1.75} aria-hidden="true" /></span>
        </button>
      </div>

      {/* Quien repite llega directo acá, sin pasar por la cancha. Que los tees no cargaron ya lo dice el pie. */}
      <AvisoDeDatosParciales details={nueva.setup.details} />

      {nueva.conClub && (
        <div>
          <span id="nueva-ronda-solo-equipos" className="sr-only">Jugadores</span>
          <OpcionesEnFila<'jugadores' | 'equipos'>
            tituloId="nueva-ronda-solo-equipos"
            compacta
            opciones={[{ valor: 'jugadores', texto: 'Con jugadores' }, { valor: 'equipos', texto: 'Solo equipos' }]}
            valor={club.soloEquipos ? 'equipos' : 'jugadores'}
            onElegir={v => club.elegirSoloEquipos(v === 'equipos')}
          />
        </div>
      )}

      {club.soloEquipos && <SoloEquipos nueva={nueva} />}
      {paso2.porEquipos.hay && (
        <EquiposDelPaso2 nueva={nueva} nav={nav} paso2={paso2} nombreDelTee={nombreDelTee} onAbrirFicha={abrirFicha} onAgregar={agregar} />
      )}
      {!form.esFormatoDeEquipo && (
        <div>
          {neto && <RotuloDelHcp />}
          <ListaDelPaso2 etiqueta="Jugadores" jugadores={paso2.lista} neto={neto} hayTees={tees.length > 0} nombreDelTee={nombreDelTee} onAbrir={abrirFicha} onAgregar={agregar} />
        </div>
      )}

      <AvisosDeIndice avisos={paso2.avisos} onPonerIndice={abrirFicha} />

      {!form.esFormatoDeEquipo && paso2.agregar.cupo > 0 && <BotonDeSumar texto="Agregar jugador" onSumar={agregar} />}
      <ParejasDelPaso2 nueva={nueva} />
      {paso2.cadaUnoLaSuya && (
        <p style={{ margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>Los demás se unen con el enlace, después de crear la ronda.</p>
      )}

      {match && hayVentaja && <DiferenciaDeHandicap hoyos={forma.holes} {...match} />}

      {paso2.eligeTarjeta && (
        <Seccion id="nueva-ronda-tarjeta" titulo="Tarjeta">
          <OpcionesEnFila<'yo' | 'cada-uno'>
            tituloId="nueva-ronda-tarjeta"
            compacta
            opciones={[{ valor: 'yo', texto: 'La llevo yo' }, { valor: 'cada-uno', texto: 'Cada uno la suya' }]}
            valor={form.anotaPorTodos ? 'yo' : 'cada-uno'}
            onElegir={v => form.elegirQuienAnota(v === 'yo')}
          />
        </Seccion>
      )}

      <HojaDeFicha nueva={nueva} nav={nav} paso2={paso2} />
      <div style={{ flex: '1 0 0' }} />
      <PieDeLaRonda
        cta={paso2.cta}
        creando={nueva.creando}
        onCrear={nueva.crear}
        onReintentar={nueva.reintentar}
        onResolver={resolver ?? undefined}
      />
    </>
  )
}
