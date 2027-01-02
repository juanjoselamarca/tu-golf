'use client'

import { NOMBRE_PLANTILLA } from '@/golf/formats/personalizado'
import type { ModoJuego } from '@/golf/core/rules'
import { esperandoLaPrecarga } from '../../hooks/hojas-de-la-vista'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { AvisoDeRepetir } from '../AvisoDeRepetir'
import { AvisosDeLaCancha } from '../pantalla/AvisosDeLaCancha'
import { nombreDelJuego } from '../pantalla/juegos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion } from '../pantalla/Seccion'
import { ayudaDe } from './ayudas'
import { BaldosasFechaYSalida } from './BaldosasFechaYSalida'
import { CabeceraDeVista } from './CabeceraDeVista'
import { GrillaDeFormato } from './GrillaDeFormato'
import { GuiaDelJuego } from './GuiaDelJuego'
import { HojaDelPlan } from './HojaDelPlan'
import { HoyosDelPaso1 } from './HoyosDelPaso1'
import { PieDeVista } from './PieDeVista'
import { TarjetaDeCancha } from './TarjetaDeCancha'

interface Props {
  nueva: NuevaRonda
  nav: Navegacion
  /** Las líneas de ayuda de quien arma su primera ronda (`ayudas.ts`). */
  conAyuda?: boolean
}

/** Paso 1: dónde, cuántos hoyos y a qué se juega. Viene armado con la última ronda y de acá se pasa a los jugadores. */
export function PasoCancha({ nueva, nav, conAyuda = false }: Props) {
  const { form, setup, club, timba, repetir, juego } = nueva
  const elegido = juego ?? form.formato
  const cargando = esperandoLaPrecarga(nueva)

  return (
    <>
      <CabeceraDeVista titulo="Nueva ronda" />

      {(repetir.esperandoPermiso || repetir.aviso) && (
        <AvisoDeRepetir
          texto={repetir.esperandoPermiso ? 'Confirmando el Skins…' : repetir.aviso ?? ''}
          confirmando={repetir.esperandoPermiso}
          onCancelarSkins={repetir.cancelarSkins}
          onDescartar={repetir.descartar}
        />
      )}

      <TarjetaDeCancha cancha={form.cancha} ficha={setup.details?.ficha} cargando={cargando} onAbrir={() => nav.abrir('cancha')} />
      {form.cancha && <AvisosDeLaCancha setup={setup} />}

      {!cargando && (
        <>
          <HoyosDelPaso1 nueva={nueva} />

          <GrillaDeFormato
            elegido={elegido}
            detalleDelElegido={timba.timba ? NOMBRE_PLANTILLA[timba.timba.config.plantilla] : undefined}
            conAyuda={conAyuda}
            onFormato={nueva.elegirFormato}
            onMas={() => nav.abrir('mas')}
            onComoSeJuega={nav.puedeAbrir('como-se-juega') ? () => nav.abrirHoja('como-se-juega') : undefined}
          />

          <Seccion id="nueva-ronda-score" titulo="Score">
            <OpcionesEnFila<ModoJuego>
              tituloId="nueva-ronda-score"
              compacta
              opciones={[
                { valor: 'neto', texto: 'Neto', detalle: ayudaDe('neto', conAyuda), deshabilitada: form.netoBloqueado, insignia: form.netoBloqueado ? 'Plan Pro' : undefined },
                { valor: 'gross', texto: 'Gross', detalle: ayudaDe('gross', conAyuda) },
              ]}
              valor={form.modo}
              onElegir={club.elegirModo}
              onDeshabilitada={() => nav.abrirHoja('planes')}
            />
          </Seccion>

          <BaldosasFechaYSalida nueva={nueva} nav={nav} />
        </>
      )}

      <HojaDelPlan abierta={nav.hoja === 'planes'} onCerrar={nav.cerrar} formato={nombreDelJuego(elegido)} />
      <GuiaDelJuego nueva={nueva} nav={nav} juego={juego} />
      <PieDeVista cta={nueva.ctaDelPaso1} onSeguir={() => nav.abrir('paso2')} />
    </>
  )
}
