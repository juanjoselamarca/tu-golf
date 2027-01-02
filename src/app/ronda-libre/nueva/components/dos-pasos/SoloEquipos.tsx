'use client'

import { X } from '@/components/icons'
import { campoGrandeStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { NOMBRE_JUGADOR_DE_DRIVE_MAX } from '@/golf/formats/drives-scramble'
import { esHandicapDeClubValido, handicapDeClubDesdeTexto, handicapDeClubMaximo, type QuienAnota } from '@/golf/ronda-libre/equipos-de-club'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { NOMBRE_EQUIPO_MAX, nombreDeEquipo, nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { FONT_SIZE } from '@/lib/font-size'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { useFocoAlAgregar } from '../../hooks/useFocoAlAgregar'
import { inputQueBloquea } from '../estilos'
import { OpcionesEnFila } from '../pantalla/OpcionesEnFila'
import { Seccion } from '../pantalla/Seccion'
import { MinimoDeDrives } from '../SelectorAnotarDrives'
import { BotonDeSumar } from './BotonDeSumar'

const ayudaStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)', overflowWrap: 'anywhere' }
const campoStyle: React.CSSProperties = { ...campoGrandeStyle, minWidth: 0, minHeight: 52, padding: '0 12px', fontSize: FONT_SIZE.body }

/** «Solo equipos»: cada equipo con su nombre y el HCP que le dio el club, sin jugadores; los drives y quién lleva la tarjeta. */
export function SoloEquipos({ nueva }: { nueva: NuevaRonda }) {
  const { club, form, forma } = nueva
  const neto = form.modo === 'neto'
  const conQuitar = club.equipos.length > 1
  const refDelNombre = useFocoAlAgregar(club.equipos.length)
  const primero = nombreVisibleDeEquipo(club.equipos[0]?.nombre ?? '', 0)

  return (
    <>
      <div>
        {neto && (
          <div aria-hidden="true" style={{ width: 72, marginLeft: 'auto', marginRight: conQuitar ? 44 : 0, paddingBottom: 4, textAlign: 'center', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-2)' }}>HCP</div>
        )}
        <ul aria-label="Equipos" style={{ margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: club.anotarDrives ? 20 : 10 }}>
          {club.equipos.map((e, i) => {
            const visible = nombreVisibleDeEquipo(e.nombre, i)
            // Escrito y fuera de rango: el borde dice cuál; la frase la da el pie.
            const invalido = neto && e.handicap.trim() !== '' && !esHandicapDeClubValido(handicapDeClubDesdeTexto(e.handicap), forma.holes)
            return (
              <li key={e.id} style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <input
                    ref={refDelNombre(i)}
                    type="text"
                    aria-label={`Nombre del equipo ${i + 1}`}
                    value={e.nombre}
                    placeholder={nombreDeEquipo(i)}
                    maxLength={NOMBRE_EQUIPO_MAX}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint={neto ? 'next' : 'done'}
                    onChange={ev => club.renombrar(i, ev.target.value)}
                    style={{ ...campoStyle, flex: 1 }}
                  />
                  {neto && (
                    <input
                      type="text"
                      aria-label={`HCP de ${visible}`}
                      inputMode="numeric"
                      autoComplete="off"
                      enterKeyHint="done"
                      value={e.handicap}
                      placeholder={`0–${formatearHandicap(handicapDeClubMaximo(forma.holes))}`}
                      aria-invalid={invalido || undefined}
                      aria-describedby={invalido ? 'nueva-ronda-aviso' : undefined}
                      onChange={ev => club.escribirHandicap(i, ev.target.value)}
                      style={{ ...campoStyle, flex: 'none', width: 72, marginLeft: 8, padding: '0 4px', textAlign: 'center', fontWeight: 600, fontVariantNumeric: 'tabular-nums', ...(invalido ? inputQueBloquea : null) }}
                    />
                  )}
                  {conQuitar && (
                    <button
                      type="button"
                      aria-label={`Quitar ${visible}`}
                      onClick={() => club.quitar(i)}
                      style={{ appearance: 'none', flex: 'none', width: 44, height: 44, marginRight: -4, marginLeft: 4, padding: 0, border: 0, background: 'transparent', color: 'var(--text-2)', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
                    >
                      <X size={20} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {club.anotarDrives && (
                  <div role="group" aria-label={`Jugadores de ${visible}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {e.jugadores.map((nombre, j) => (
                      <input
                        key={j}
                        type="text"
                        aria-label={`Jugador ${j + 1} de ${visible}`}
                        value={nombre}
                        placeholder={`Jugador ${j + 1}`}
                        maxLength={NOMBRE_JUGADOR_DE_DRIVE_MAX}
                        autoComplete="off"
                        autoCapitalize="words"
                        enterKeyHint={j < e.jugadores.length - 1 ? 'next' : 'done'}
                        onChange={ev => club.escribirJugador(i, j, ev.target.value)}
                        style={{ ...campoStyle, minHeight: 48 }}
                      />
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {neto && club.equipos.some(e => e.handicap.trim() === '') && <p style={{ ...ayudaStyle, marginTop: 8 }}>El HCP del club se puede poner después.</p>}
      </div>

      {club.puedeAgregar && <BotonDeSumar texto="Agregar equipo" onSumar={club.agregar} />}

      <Seccion id="nueva-ronda-drives" titulo="Drives">
        <OpcionesEnFila<'no' | 'si'>
          tituloId="nueva-ronda-drives"
          compacta
          opciones={[{ valor: 'no', texto: 'No anotar' }, { valor: 'si', texto: 'Anotar' }]}
          valor={club.anotarDrives ? 'si' : 'no'}
          onElegir={v => club.elegirAnotarDrives(v === 'si')}
        />
        {club.anotarDrives && club.drivesMinimo != null && club.drivesMinimoMaximo != null && (
          <MinimoDeDrives minimo={club.drivesMinimo} maximo={club.drivesMinimoMaximo} onMinimo={club.elegirDrivesMinimo} />
        )}
      </Seccion>

      {club.seEligeQuienAnota && (
        <Seccion id="nueva-ronda-tarjeta" titulo="Tarjeta">
          <OpcionesEnFila<QuienAnota>
            tituloId="nueva-ronda-tarjeta"
            compacta
            opciones={[{ valor: 'uno', texto: 'La llevo yo' }, { valor: 'cada_equipo', texto: 'Cada equipo' }]}
            valor={club.quienAnota}
            onElegir={club.elegirQuienAnota}
          />
          {club.quienAnota === 'cada_equipo' && <p style={ayudaStyle}>Tú llevas la de {primero}. Los demás, con el enlace, después de crear la ronda.</p>}
        </Seccion>
      )}
    </>
  )
}
