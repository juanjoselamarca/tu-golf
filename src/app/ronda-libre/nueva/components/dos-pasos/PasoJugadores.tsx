'use client'

import { Pencil, Plus } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { BotonReintentar } from '../BotonReintentar'
import { DiferenciaDeHandicap } from '../DiferenciaDeHandicap'
import { secundario } from '../estilos'
import { AvisosDeLaCancha } from '../pantalla/AvisosDeLaCancha'
import { nombreDelJuego } from '../pantalla/juegos'
import { nombresDeTees } from '../pantalla/nombre-de-tee'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { PieDeLaRonda } from '../pantalla/PieDeLaRonda'
import { Seccion } from '../pantalla/Seccion'
import { AvisosDeIndice } from './AvisosDeIndice'
import { CabeceraDeVista } from './CabeceraDeVista'
import { FilaDelJugador } from './FilaDelJugador'
import { HojaDeFicha } from './HojaDeFicha'
import { JuegoSinPaso2 } from './JuegoSinPaso2'

/** Paso 2: con quién, con qué índice y desde qué tee. Su botón crea la ronda. */
export function PasoJugadores({ nueva, nav, paso2 }: { nueva: NuevaRonda; nav: Navegacion; paso2: PasoDeJugadores }) {
  const { form, forma, setup, tees } = nueva
  const neto = form.modo === 'neto'
  const nombreDelTee = nombresDeTees(tees)
  const abrirFicha = (id: string) => { paso2.elegirFicha(id); nav.abrirHoja('ficha') }

  const cabecera = (
    <div>
      <CabeceraDeVista titulo={form.esFormatoDeEquipo ? 'Equipos' : 'Jugadores'} onVolver={nav.cerrar} />
      <button
        type="button"
        onClick={nav.cerrar}
        style={{
          appearance: 'none', width: '100%', minHeight: 44, padding: 0, border: 0, background: 'transparent', color: 'var(--text-2)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontFamily: 'inherit', fontSize: FONT_SIZE.body, textAlign: 'left', cursor: 'pointer',
        }}
      >
        {forma.holes} hoyos, {nombreDelJuego(nueva.juego ?? form.formato)}, {neto ? 'Neto' : 'Gross'}
        <span style={{ flex: 'none', width: 20, display: 'grid', placeItems: 'center' }}><Pencil size={18} strokeWidth={1.75} aria-hidden="true" /></span>
      </button>
    </div>
  )
  if (!paso2.disponible) return <>{cabecera}<JuegoSinPaso2 onCambiar={nav.cerrar} /></>

  return (
    <>
      {cabecera}
      {setup.error && <AvisosDeLaCancha setup={{ ...setup, details: null }} />}

      <div>
        {/* El rótulo de la columna: queda sobre las cajas del HCP (72 px, más el lápiz y su espacio). */}
        {neto && <div aria-hidden="true" style={{ width: 72, marginLeft: 'auto', marginRight: 32, paddingBottom: 4, textAlign: 'center', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)' }}>HCP</div>}
        <ul aria-label="Jugadores" style={{ margin: 0, padding: 0, borderTop: '1px solid var(--border)' }}>
          {paso2.lista.map(j => (
            <FilaDelJugador key={j.id} jugador={j} neto={neto} nombreDelTee={nombreDelTee(j.tee)} hayTees={tees.length > 0} onAbrir={() => abrirFicha(j.id)} />
          ))}
        </ul>
      </div>

      <AvisosDeIndice avisos={paso2.avisos} onPonerIndice={abrirFicha} />

      {paso2.agregar.cupo > 0 && (
        <button
          type="button"
          onClick={() => { paso2.agregar.empezar(); nav.abrir('agregar') }}
          style={{ ...secundario, flex: 'none', width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text)', fontWeight: 600 }}
        >
          <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
          Agregar jugador
        </button>
      )}
      {paso2.cadaUnoLaSuya && (
        <p style={{ margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>Los demás se unen con el enlace, después de crear la ronda.</p>
      )}

      {nueva.diferenciaDelMatch && <DiferenciaDeHandicap hoyos={forma.holes} {...nueva.diferenciaDelMatch} />}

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
        cta={nueva.cta}
        creando={nueva.creando}
        onCrear={nueva.crear}
        extra={nueva.reintentar ? <BotonReintentar onReintentar={nueva.reintentar} /> : undefined}
      />
    </>
  )
}
