'use client'

import { useEffect, useRef } from 'react'
import type { ModoJuego } from '@/golf/core/rules'
import { esHandicapDeClubValido, handicapDeClubDesdeTexto, handicapDeClubMaximo, type QuienAnota } from '@/golf/ronda-libre/equipos-de-club'
import { NOMBRE_EQUIPO_MAX, nombreDeEquipo, nombreVisibleDeEquipo } from '@/golf/ronda-libre/nombre-de-equipo'
import { DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB } from '@/golf/ronda-libre/validar-nueva-ronda'
import { NOMBRE_JUGADOR_DE_DRIVE_MAX } from '@/golf/formats/drives-scramble'
import type { EquipoDeClubDelFormulario } from '../hooks/useEquiposDeClub'
import { colores, etiqueta, input, inputQueBloquea, opcion } from './estilos'
import { SelectorAnotarDrives } from './SelectorAnotarDrives'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Las dos maneras de armar un scramble, dichas como las entiende un golfista: cada jugador con su índice (Golfers+
 * calcula el hándicap del equipo) o los equipos con el hándicap que ya les dio el club. El título es el nombre del
 * botón; la frase de abajo es su descripción (`aria-describedby`), no parte del nombre.
 */
const OPCIONES: ReadonlyArray<{ solo: boolean; titulo: string; neto: string; gross: string }> = [
  {
    solo: false,
    titulo: 'Jugadores con su índice',
    neto: 'Golfers+ calcula el hándicap del equipo.',
    gross: 'Ingresa a cada jugador y arma los equipos.',
  },
  {
    solo: true,
    titulo: 'Equipos con hándicap del club',
    neto: 'Ingresas el hándicap que les dio el club.',
    gross: 'Ingresa solo el nombre de cada equipo. En Gross no se usa hándicap.',
  },
]

/** Scramble: jugadores con su índice (el flujo de siempre) o equipos con el hándicap del club. */
export function SelectorSoloEquipos({ soloEquipos, modo, onElegir }: {
  soloEquipos: boolean
  /** Modo efectivo: en Gross la descripción no habla de hándicap. */
  modo: ModoJuego
  onElegir: (solo: boolean) => void
}) {
  return (
    <div style={{ marginBottom: '20px' }}>
      <div id="como-se-arman-los-equipos" style={{ ...etiqueta, fontSize: FONT_SIZE.small, fontWeight: 600, color: colores.texto }}>
        ¿Cómo ingresas los equipos?
      </div>
      <div role="group" aria-labelledby="como-se-arman-los-equipos" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {OPCIONES.map(op => {
          const activo = soloEquipos === op.solo
          const idDetalle = `como-se-arman-${op.solo ? 'club' : 'jugadores'}`
          return (
            <button
              key={op.titulo}
              type="button"
              aria-pressed={activo}
              aria-label={op.titulo}
              aria-describedby={idDetalle}
              onClick={() => onElegir(op.solo)}
              style={{
                ...opcion(activo), minHeight: '64px', padding: '12px 14px',
                display: 'flex', alignItems: 'center', gap: '12px',
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: FONT_SIZE.body, fontWeight: 600, color: activo ? colores.oroTexto : colores.texto }}>
                  {op.titulo}
                </span>
                <span id={idDetalle} style={{ display: 'block', marginTop: '2px', fontSize: FONT_SIZE.caption, lineHeight: 1.35, color: colores.texto2 }}>
                  {modo === 'neto' ? op.neto : op.gross}
                </span>
              </span>
              <Marca activa={activo} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Círculo de la opción elegida: el estado no depende solo del color (al sol, el pip del borde se pierde). */
function Marca({ activa }: { activa: boolean }) {
  return (
    <span aria-hidden="true" style={{
      flexShrink: 0, width: '24px', height: '24px', borderRadius: '50%', boxSizing: 'border-box',
      border: activa ? 'none' : `2px solid ${colores.inputBorde}`,
      background: activa ? colores.oro : 'transparent',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {activa && (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ display: 'block' }}>
          <path d="M2.5 6.2 5 8.5 9.5 3.5" stroke="var(--brand-dark)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

const OPCIONES_QUIEN_ANOTA: ReadonlyArray<{ valor: QuienAnota; titulo: string }> = [
  { valor: 'uno', titulo: 'Yo anoto todos' },
  { valor: 'cada_equipo', titulo: 'Cada equipo en su celular' },
]

/**
 * Con 2 o más equipos: quién anota, obligatorio y sin nada elegido de antemano (`useEquiposDeClub.quienAnota`).
 * «Cada equipo en su celular»: al crear la ronda se comparte un link y cada equipo elige el suyo.
 */
export function SelectorQuienAnotaEquipos({ quienAnota, equipoDelCreador, onElegir }: {
  quienAnota: QuienAnota | null
  /** Nombre visible del primer equipo: el creador queda como su anotador (`api/ronda-libre/create`). */
  equipoDelCreador: string
  onElegir: (q: QuienAnota) => void
}) {
  return (
    <div style={{ marginTop: '16px' }}>
      <div id="equipos-club-quien-anota" style={{ ...etiqueta, fontSize: FONT_SIZE.small, color: colores.texto }}>¿Quién anota?</div>
      <div role="group" aria-labelledby="equipos-club-quien-anota" style={{ display: 'flex', gap: '8px' }}>
        {OPCIONES_QUIEN_ANOTA.map(op => {
          const activo = quienAnota === op.valor
          return (
            <button
              key={op.valor}
              type="button"
              aria-pressed={activo}
              onClick={() => onElegir(op.valor)}
              style={{
                ...opcion(activo), flex: 1, minHeight: '56px', padding: '10px 12px', textAlign: 'center',
                fontSize: FONT_SIZE.small, fontWeight: 600, lineHeight: 1.3, color: activo ? colores.oroTexto : colores.texto,
              }}
            >
              {op.titulo}
            </button>
          )
        })}
      </div>
      {quienAnota === 'cada_equipo' && (
        <div style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, marginTop: '8px', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
          Tú anotas «{equipoDelCreador}» y les mandas el link a los demás. La ronda se cierra sola cuando termina el último equipo.
        </div>
      )}
    </div>
  )
}

interface Props {
  equipos: EquipoDeClubDelFormulario[]
  /** Modo efectivo de la ronda: el hándicap del club solo se pide en neto. */
  modo: ModoJuego
  /** Hoyos de la ronda: deciden el máximo del hándicap. */
  holes: number
  puedeAgregar: boolean
  onAgregar: () => void
  onQuitar: (idx: number) => void
  onRenombrar: (idx: number, nombre: string) => void
  onHandicap: (idx: number, texto: string) => void
  anotarDrives: boolean
  onAnotarDrives: (si: boolean) => void
  /** Mínimo de drives por jugador que vale ahora y su tope (`useEquiposDeClub`). */
  drivesMinimo: number | null
  drivesMinimoMaximo: number | null
  onDrivesMinimo: (n: number) => void
  onJugador: (idx: number, jugador: number, nombre: string) => void
}

/** «Solo equipos»: de 1 a 4 equipos, cada uno con su nombre y, en neto, el hándicap que le dio el club. */
export function EquiposDeClub(props: Props) {
  const esNeto = props.modo === 'neto'
  const maximo = handicapDeClubMaximo(props.holes)

  // Al agregar un equipo, el foco va a su nombre: con una mano, el teclado queda abierto donde se escribe.
  const nombres = useRef<Array<HTMLInputElement | null>>([])
  const cuantosAntes = useRef(props.equipos.length)
  useEffect(() => {
    if (props.equipos.length > cuantosAntes.current) nombres.current[props.equipos.length - 1]?.focus()
    cuantosAntes.current = props.equipos.length
  }, [props.equipos.length])

  return (
    <div>
      {/* De dónde sale el hándicap ya lo dice la opción elegida arriba; el label dice que es opcional (se escribe
          en la ronda, bug 28-nov), el rango (0–N) va en el placeholder y la validación avisa si se escribe uno fuera. Con 2 o más equipos, quién anota lo dice esa elección (abajo). */}
      {props.equipos.length < 2 && (
        <div style={{ fontSize: FONT_SIZE.caption, color: colores.texto2, marginBottom: '12px', lineHeight: 1.4 }}>
          Anotas el equipo desde tu celular.
        </div>
      )}

      <SelectorAnotarDrives
        anotarDrives={props.anotarDrives}
        minimo={props.drivesMinimo}
        maximo={props.drivesMinimoMaximo}
        onElegir={props.onAnotarDrives}
        onMinimo={props.onDrivesMinimo}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {props.equipos.map((equipo, i) => {
          const visible = nombreVisibleDeEquipo(equipo.nombre, i)
          const idNombre = `equipo-club-nombre-${equipo.id}`
          const idHandicap = `equipo-club-hcp-${equipo.id}`
          // Escrito y fuera de rango (o con decimales): el borde lo marca; la frase la da el aviso bajo el botón.
          const invalido = esNeto && equipo.handicap.trim() !== ''
            && !esHandicapDeClubValido(handicapDeClubDesdeTexto(equipo.handicap), props.holes)
          return (
            <div
              key={equipo.id}
              style={{ border: `1px solid ${colores.borde}`, borderRadius: '12px', padding: '12px' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                <label htmlFor={idNombre} style={{ ...etiqueta, marginBottom: 0 }}>
                  Equipo {i + 1}
                </label>
                {props.equipos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => props.onQuitar(i)}
                    aria-label={`Quitar ${visible}`}
                    style={{
                      minHeight: '44px', minWidth: '44px', padding: '0 8px', margin: '-8px -4px -8px 0',
                      background: 'transparent', border: 'none', cursor: 'pointer',
                      fontSize: FONT_SIZE.caption, fontWeight: 500, color: colores.texto2,
                    }}
                  >
                    Quitar
                  </button>
                )}
              </div>

              <input
                id={idNombre}
                ref={el => { nombres.current[i] = el }}
                type="text"
                value={equipo.nombre}
                placeholder={nombreDeEquipo(i)}
                maxLength={NOMBRE_EQUIPO_MAX}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint={esNeto ? 'next' : 'done'}
                onChange={e => props.onRenombrar(i, e.target.value)}
                style={{ ...input, width: '100%', minHeight: '48px', fontSize: FONT_SIZE.body }}
              />

              {esNeto && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '12px' }}>
                  <label htmlFor={idHandicap} style={{ ...etiqueta, marginBottom: 0, fontSize: FONT_SIZE.small, color: colores.texto }}>
                    Hándicap <span style={{ fontWeight: 400, color: colores.texto2 }}>(puedes ponerlo después)</span>
                  </label>
                  <input
                    id={idHandicap}
                    // Con el nombre del equipo: con 3 o 4 tarjetas, el lector de pantalla dice de cuál es el campo.
                    aria-label={`Hándicap del equipo ${visible}`}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    enterKeyHint="done"
                    value={equipo.handicap}
                    placeholder={`0–${maximo}`}
                    aria-invalid={invalido || undefined}
                    aria-describedby={invalido ? 'paso-jugadores-aviso' : undefined}
                    onChange={e => props.onHandicap(i, e.target.value)}
                    className="num"
                    style={{
                      ...input, width: '96px', height: '56px', minHeight: '56px', padding: '0 12px',
                      fontSize: FONT_SIZE.h2, fontWeight: 600, textAlign: 'center',
                      ...(invalido ? inputQueBloquea : {}),
                    }}
                  />
                </div>
              )}

              {props.anotarDrives && (
                <fieldset style={{ border: 'none', padding: 0, margin: '12px 0 0' }}>
                  <legend style={{ ...etiqueta, padding: 0, fontSize: FONT_SIZE.small, color: colores.texto }}>Jugadores</legend>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    {equipo.jugadores.map((nombre, j) => (
                      <input
                        key={j}
                        type="text"
                        value={nombre}
                        placeholder={`Jugador ${j + 1}`}
                        aria-label={`Jugador ${j + 1} de ${visible}`}
                        maxLength={NOMBRE_JUGADOR_DE_DRIVE_MAX}
                        autoComplete="off"
                        autoCapitalize="words"
                        enterKeyHint={j < equipo.jugadores.length - 1 ? 'next' : 'done'}
                        onChange={e => props.onJugador(i, j, e.target.value)}
                        style={{ ...input, width: '100%', minWidth: 0, minHeight: '48px', fontSize: FONT_SIZE.body }}
                      />
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
          )
        })}
      </div>

      {props.puedeAgregar ? (
        <button
          type="button"
          onClick={props.onAgregar}
          style={{
            width: '100%', marginTop: '12px', minHeight: '56px', background: 'transparent',
            border: `1px dashed ${colores.oro}`, color: colores.oroTexto, borderRadius: '12px',
            cursor: 'pointer', fontSize: FONT_SIZE.body, fontWeight: 600, textAlign: 'center',
          }}
        >
          + Agregar equipo
        </button>
      ) : (
        <div style={{ marginTop: '12px', fontSize: FONT_SIZE.caption, color: colores.texto2, textAlign: 'center' }}>
          {DETALLE_DEMASIADOS_EQUIPOS_DE_CLUB}
        </div>
      )}
    </div>
  )
}
