'use client'

import { useRef, useState, type CSSProperties } from 'react'
import { ROTULO_INDICE } from '@/golf/core/indice-visible'
import type { CourseData } from '@/golf/core/course-handicap'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import { formatearHandicap, formatearIndice } from '@/golf/handicap-index-range'
import { maxRivales, puedeSumarCompanero } from '@/golf/ronda-libre/plantilla-de-jugadores'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import { nombreOJugadorN } from '@/lib/nombre-de-jugador'
import {
  esRivalEnBlanco,
  ID_DEL_CREADOR,
  teeDelRival,
  type DatosDeRival,
  type EquipoDeLaRonda,
  type RivalDelCreador,
} from '../../hooks/useFormularioDeRonda'
import { usePlayerSearch } from '../../hooks/usePlayerSearch'
import {
  cuentaQueCalza,
  normalizarNombre,
  sugerenciasDeJugador,
  type SugerenciaDeJugador,
} from '../../hooks/sugerencias-de-jugador'
import { sinHcpPorTee } from '@/golf/ronda-libre/neto-sin-tee'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import type { LecturaDelRojo } from '../RojoNoCargo'
import { Avatar, BotonEditar, CajaDelHcp, FilaDeJugador, inicialesDe, PildoraDeTee } from './FilaDeJugador'
import { HojaDelHandicap, type JugadorDeLaHoja } from './HojaDelHandicap'
import { nombresDelTeeDeCadaUno } from './nombre-de-tee'
import { botonDeTextoStyle, Seccion } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

type CampoDeRival = <K extends keyof RivalDelCreador>(idx: number, campo: K, valor: RivalDelCreador[K]) => void

interface Props {
  modo: ModoJuego
  /** Hoyos de la ronda (la hoja del HCP dice «a 18 hoyos» en una de 9). */
  holes: number
  formato: FormatoJuego
  esFormatoDeEquipo: boolean
  /** Los tees de los recorridos de la ronda. */
  tees: CourseTee[]
  teeGlobal: string
  /** La lectura del Rojo de damas de la cancha (ver `HojaDelHandicap`). */
  setup: LecturaDelRojo
  creador: { id: string | null; nombre: string; indice: number | null; genero: string | null }
  rivales: RivalDelCreador[]
  equipos: EquipoDeLaRonda[]
  /** «Cada uno en su celular»: los demás se suman con el enlace; sus filas no se muestran. */
  ocultarRivales: boolean
  /** Los jugadores de rondas anteriores (`jugadoresRecordados`). */
  recordados: SugerenciaDeJugador[]
  hcpManualDe: (id: string) => number | null
  onHcpManual: (id: string, hcp: number | null) => void
  hcpVisibleDe: (indice: number | null | undefined, tee: string | null | undefined) => number | null
  /** La carta no publica un tee suyo (`nueva.sinHcp`): un índice no le daría HCP. Mientras no se sabe, `false`. */
  sinHcp: (jugador: { tees: string | null; genero: string | null }) => boolean
  datosParaMostrar: (tee: string | null | undefined) => CourseData | null
  onIndiceCreador: (indice: number | null) => void
  onTeeGlobal: (tee: string) => void
  onAgregarRival: (base?: DatosDeRival) => void
  onCampoRival: CampoDeRival
  onQuitarRival: (idx: number) => void
}

/**
 * «Jugadores»: el creador y sus rivales en una lista, con el campo «Jugador N» siempre listo para escribir. El primer
 * carácter ya suma al jugador; un recordado o una cuenta se eligen de la lista que se abre bajo el campo, con su índice
 * y su tee. En neto, cada fila lleva su tee y el cuadro del HCP (el lápiz abre la hoja del jugador); en gross, nada de
 * eso, salvo el tee cuando falta.
 */
export function ListaDeJugadores(props: Props) {
  const [editando, setEditando] = useState<string | null>(null)
  const neto = props.modo === 'neto'
  const nombreDeTee = nombresDelTeeDeCadaUno(props.tees)
  const totalJugadores = 1 + props.rivales.length

  // Las filas de equipos en blanco son parte de la estructura (cada equipo pide su gente): no se quitan al vaciarlas.
  const quitarAlVaciar = !props.esFormatoDeEquipo
  const hayFilaEnBlanco = props.rivales.some(esRivalEnBlanco)
  const hayCupo = props.esFormatoDeEquipo
    ? props.equipos.some(e => puedeSumarCompanero(props.formato, e.miembros.length, totalJugadores))
    : props.rivales.length < maxRivales(props.formato)
  // Con una fila en blanco a la vista, otro campo vacío abajo sería un duplicado (y escribir en él llenaría el de arriba).
  const muestraCampoNuevo = !props.ocultarRivales && hayCupo && !hayFilaEnBlanco

  const nombresEnLaRonda = (salvo: number | null) =>
    new Set([props.creador.nombre, ...props.rivales.filter((_, i) => i !== salvo).map(r => r.nombre)].map(normalizarNombre).filter(Boolean))
  const perfilesEnLaRonda = (salvo: number | null) =>
    new Set([props.creador.id, ...props.rivales.filter((_, i) => i !== salvo).map(r => r.profileId)].filter((x): x is string => !!x))

  const nombreVisible = (idx: number) => nombreOJugadorN(props.rivales[idx]?.nombre, idx + 2)
  const generoDe = (id: string) => (id === ID_DEL_CREADOR ? props.creador.genero : props.rivales.find(r => r.id === id)?.genero ?? null)
  const hcpDe = (id: string, indice: number | null, tee: string | null) => {
    const aMano = props.hcpManualDe(id)
    return aMano ?? (tee && !sinHcpPorTee(props.tees, { genero: generoDe(id), tees: tee }) ? props.hcpVisibleDe(indice, tee) : null)
  }

  const derechaDe = (id: string, nombre: string, indice: number | null, tee: string | null, puedeEditarEnGross: boolean) => {
    const abrir = () => setEditando(id)
    const suTee = nombreDeTee(tee, generoDe(id))
    const pildora = (neto || tee == null) && props.tees.length > 0 && (tee == null || suTee != null) && (
      <PildoraDeTee tee={tee} nombre={suTee} onTocar={abrir} etiqueta={tee ? `Tee de ${nombre}: ${suTee}. Cambiar` : `Elegir el tee de ${nombre}`} />
    )
    if (!neto) return <>{pildora}{puedeEditarEnGross && <BotonEditar onTocar={abrir} etiqueta={`Editar a ${nombre}`} />}</>
    const aMano = props.hcpManualDe(id) != null
    const hcp = hcpDe(id, indice, tee)
    // Si la carta no publica un tee suyo, un índice no le daría HCP: no se le pide.
    const pideIndice = indice == null && !aMano && !props.sinHcp({ genero: generoDe(id), tees: tee })
    return (
      <>
        {pildora}
        <CajaDelHcp
          pideIndice={pideIndice}
          hcp={hcp}
          aMano={aMano}
          onTocar={abrir}
          etiqueta={pideIndice ? `Agregar el índice de ${nombre}` : `HCP de ${nombre}: ${hcp == null ? 'sin dato' : formatearHandicap(hcp)}${aMano ? ', a mano' : ''}. Editar`}
        />
      </>
    )
  }

  const teeDelCreador = props.teeGlobal || null
  const jugadorEnLaHoja: JugadorDeLaHoja | null = (() => {
    if (editando === ID_DEL_CREADOR) {
      return {
        id: ID_DEL_CREADOR, nombre: props.creador.nombre || 'Tú', esCreador: true, genero: props.creador.genero, indice: props.creador.indice,
        hcpManual: props.hcpManualDe(ID_DEL_CREADOR), tee: teeDelCreador, telefono: null,
      }
    }
    const idx = props.rivales.findIndex(r => r.id === editando)
    if (idx < 0) return null
    const r = props.rivales[idx]
    return {
      id: r.id, nombre: nombreVisible(idx), esCreador: false, genero: r.genero ?? null, indice: r.handicap, hcpManual: r.hcpManual ?? null,
      tee: teeDelRival(r, props.teeGlobal), telefono: r.profileId ? null : r.telefono,
    }
  })()
  const idxEnLaHoja = props.rivales.findIndex(r => r.id === editando)

  return (
    <Seccion
      id="nueva-ronda-jugadores"
      titulo="Jugadores"
      accion={neto ? <span aria-hidden style={{ width: 64, textAlign: 'center', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--text-3)' }}>HCP</span> : undefined}
    >
      <ul style={{ margin: 0, padding: 0, borderTop: '1px solid var(--border)' }}>
        <FilaDeJugador
          avatar={<Avatar texto={inicialesDe(props.creador.nombre, 1)} />}
          nombre={
            <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>
              {props.creador.nombre || 'Tú'} <span style={{ fontWeight: 400, color: 'var(--text-2)' }}>(tú)</span>
            </span>
          }
          derecha={derechaDe(ID_DEL_CREADOR, props.creador.nombre || 'ti', props.creador.indice, teeDelCreador, false)}
        />

        {/* Un solo arreglo para las filas y el campo «Jugador N», con key por posición: al escribir, el campo se vuelve
            la fila del jugador nuevo (misma key, mismo arreglo) y no pierde el foco. Separados, React lo desmontaría. */}
        {[
          ...(props.ocultarRivales ? [] : props.rivales).map((r, idx) => (
          <FilaDeRival
            key={`fila-${idx}`}
            numero={idx + 2}
            rival={r}
            recordados={props.recordados}
            nombresEnLaRonda={nombresEnLaRonda(idx)}
            perfilesEnLaRonda={perfilesEnLaRonda(idx)}
            onAgregar={props.onAgregarRival}
            onCampo={(campo, valor) => props.onCampoRival(idx, campo, valor)}
            onVaciar={quitarAlVaciar ? () => props.onQuitarRival(idx) : undefined}
            derecha={r.nombre.trim() ? derechaDe(r.id, nombreVisible(idx), r.handicap, teeDelRival(r, props.teeGlobal), true) : null}
          />
          )),
          muestraCampoNuevo && (
          <FilaDeRival
            key={`fila-${props.rivales.length}`}
            numero={props.rivales.length + 2}
            rival={null}
            recordados={props.recordados}
            nombresEnLaRonda={nombresEnLaRonda(null)}
            perfilesEnLaRonda={perfilesEnLaRonda(null)}
            onAgregar={props.onAgregarRival}
            derecha={null}
          />
          ),
        ]}
      </ul>

      {props.ocultarRivales && (
        <p style={{ margin: 0, fontSize: FONT_SIZE.small, lineHeight: 1.45, color: 'var(--text-2)' }}>
          Otros jugadores pueden unirse compartiendo el enlace después de crear la ronda.
        </p>
      )}

      <HojaDelHandicap
        abierto={editando != null}
        onCerrar={() => setEditando(null)}
        jugador={jugadorEnLaHoja}
        modo={props.modo}
        holes={props.holes}
        tees={props.tees}
        setup={props.setup}
        hcpVisibleDe={props.hcpVisibleDe}
        datosParaMostrar={props.datosParaMostrar}
        onIndice={v => {
          if (editando === ID_DEL_CREADOR) props.onIndiceCreador(v)
          else if (idxEnLaHoja >= 0) props.onCampoRival(idxEnLaHoja, 'handicap', v)
        }}
        onHcpManual={v => { if (editando) props.onHcpManual(editando, v) }}
        onTee={t => {
          if (editando === ID_DEL_CREADOR) props.onTeeGlobal(t)
          else if (idxEnLaHoja >= 0) props.onCampoRival(idxEnLaHoja, 'tees', t)
        }}
        onTelefono={idxEnLaHoja >= 0 ? t => props.onCampoRival(idxEnLaHoja, 'telefono', t) : undefined}
        onQuitar={idxEnLaHoja >= 0 ? () => props.onQuitarRival(idxEnLaHoja) : undefined}
      />
    </Seccion>
  )
}

const campoDeNombre: CSSProperties = {
  width: '100%', minHeight: 44, padding: '0 2px', border: 'none', outline: 'none', background: 'transparent',
  fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)',
}

const sinRobarElFoco = {
  // Tocar una sugerencia no debe sacar el foco del campo: el blur de un nombre vacío quita la fila.
  onPointerDown: (e: { preventDefault: () => void }) => e.preventDefault(),
  onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault(),
}

/**
 * Un rival, o el campo «Jugador N» para sumar uno (`rival` null). Lleva su propia búsqueda de cuentas: se busca mientras
 * el nombre no está vinculado a un perfil.
 */
function FilaDeRival(props: {
  numero: number
  rival: RivalDelCreador | null
  recordados: SugerenciaDeJugador[]
  nombresEnLaRonda: ReadonlySet<string>
  perfilesEnLaRonda: ReadonlySet<string>
  onAgregar: (base?: DatosDeRival) => void
  onCampo?: <K extends keyof RivalDelCreador>(campo: K, valor: RivalDelCreador[K]) => void
  onVaciar?: () => void
  derecha: React.ReactNode
}) {
  const { rival } = props
  const [enfocado, setEnfocado] = useState(false)
  const [descartada, setDescartada] = useState<string | null>(null)
  // Elegir una sugerencia en una fila vacía y soltar el foco: el blur corre con el nombre de antes (vacío) y quitaría la fila.
  const recienElegida = useRef(false)
  const nombre = rival?.nombre ?? ''
  const vinculado = !!rival?.profileId
  const { results: cuentas, searching } = usePlayerSearch(vinculado ? '' : nombre)
  const idCampo = `jugador-${props.numero}-nombre`
  const idLista = `jugador-${props.numero}-sugerencias`

  const sugerencias = enfocado && !vinculado
    ? sugerenciasDeJugador({
        texto: nombre, recordados: props.recordados, cuentas,
        nombresEnLaRonda: props.nombresEnLaRonda, perfilesEnLaRonda: props.perfilesEnLaRonda,
      })
    : []
  // Con teclado: ↑/↓ recorren las sugerencias sin sacar el foco del campo, Enter elige, Esc las cierra.
  const [activa, setActiva] = useState<number | null>(null)
  const idActiva = activa != null && activa < sugerencias.length ? `${idLista}-${activa}` : undefined
  const onTecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!sugerencias.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const paso = e.key === 'ArrowDown' ? 1 : -1
      setActiva(a => (a == null || a >= sugerencias.length ? (paso === 1 ? 0 : sugerencias.length - 1) : (a + paso + sugerencias.length) % sugerencias.length))
    } else if (e.key === 'Enter' && idActiva) {
      e.preventDefault()
      vincular(sugerencias[activa as number])
      setActiva(null)
    } else if (e.key === 'Escape') {
      setActiva(null)
      setEnfocado(false)
    }
  }
  const parecida = !enfocado && !vinculado && rival && !searching ? cuentaQueCalza(nombre, cuentas, props.perfilesEnLaRonda) : null
  const preguntaSiEs = parecida && descartada !== parecida.id ? parecida : null

  /**
   * Pone en la fila a la persona elegida. `esLaMisma` (solo «Sí, es él/ella»): es quien ya estaba escrito, así que se
   * conserva lo que el creador le puso (índice si la cuenta no trae, HCP a mano). Elegir de la lista puede ser otra
   * persona: trae su índice, su tee y ningún teléfono, y limpia el HCP a mano, para que nada pase de uno a otro (en
   * neto un tee ajeno cambia el slope y el rating; un teléfono ajeno manda la ronda a quien no es).
   */
  const vincular = (
    s: { nombre: string; indice: number | null; tee: string | null; perfilId: string | null; genero: string | null },
    esLaMisma = false,
  ) => {
    recienElegida.current = true
    if (!rival || !props.onCampo) {
      props.onAgregar({ nombre: s.nombre, handicap: s.indice, tees: s.tee, profileId: s.perfilId, genero: s.genero })
      return
    }
    props.onCampo('nombre', s.nombre)
    props.onCampo('handicap', esLaMisma ? (s.indice ?? rival.handicap ?? null) : s.indice)
    if (esLaMisma) {
      if (s.tee) props.onCampo('tees', s.tee)
      // Un tee que la fila heredó sin género (el rojo de la creadora) no se le queda a una cuenta de varón: no existe
      // Rojo de varones. Sin tee, la fila pide «Elige tee».
      else if (teeNoExisteParaElGenero(rival.tees, s.genero)) props.onCampo('tees', null)
    } else {
      props.onCampo('hcpManual', null)
      props.onCampo('tees', s.tee)
      props.onCampo('telefono', '')
    }
    props.onCampo('profileId', s.perfilId)
    props.onCampo('genero', s.genero)
    props.onCampo('tipo', s.perfilId ? 'cuenta' : 'invitado')
  }

  const onNombre = (valor: string) => {
    if (!rival || !props.onCampo) {
      if (valor.trim()) props.onAgregar({ nombre: valor })
      return
    }
    props.onCampo('nombre', valor)
    // Cambiar el nombre de alguien vinculado lo desvincula: ya no es esa cuenta.
    if (rival.profileId) {
      props.onCampo('profileId', null)
      props.onCampo('genero', null)
      props.onCampo('tipo', 'invitado')
    }
  }

  const detalleDe = (s: SugerenciaDeJugador) =>
    [s.origen === 'cuenta' ? 'Cuenta Golfers+' : null, s.indice != null ? `${ROTULO_INDICE} ${formatearIndice(s.indice)}` : null]
      .filter(Boolean).join(' · ')

  return (
    <FilaDeJugador
      avatar={<Avatar texto={inicialesDe(nombre, props.numero)} vacio={!nombre.trim()} />}
      nombre={
        <>
          <label htmlFor={idCampo} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Nombre del jugador {props.numero}
          </label>
          <input
            id={idCampo}
            type="text"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={`Jugador ${props.numero}`}
            value={nombre}
            onChange={e => { setActiva(null); setEnfocado(true); onNombre(e.target.value) }}
            onKeyDown={onTecla}
            onFocus={() => { recienElegida.current = false; setEnfocado(true) }}
            onBlur={() => {
              setEnfocado(false)
              setActiva(null)
              const elegida = recienElegida.current
              recienElegida.current = false
              if (!elegida && rival && !rival.nombre.trim()) props.onVaciar?.()
            }}
            role="combobox"
            aria-expanded={sugerencias.length > 0}
            aria-controls={idLista}
            aria-activedescendant={idActiva}
            aria-autocomplete="list"
            style={campoDeNombre}
          />
          {vinculado && <span style={{ display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>Cuenta Golfers+</span>}
        </>
      }
      derecha={props.derecha}
      debajo={
        <>
          <ul id={idLista} role="listbox" aria-label="Sugerencias" style={{ margin: 0, padding: 0, listStyle: 'none', display: sugerencias.length ? 'block' : 'none' }}>
            {sugerencias.map((s, i) => (
              <li key={s.clave} role="presentation">
                <button
                  id={`${idLista}-${i}`}
                  type="button"
                  role="option"
                  aria-selected={`${idLista}-${i}` === idActiva}
                  {...sinRobarElFoco}
                  onClick={() => { vincular(s); (document.activeElement as HTMLElement | null)?.blur() }}
                  style={{
                    appearance: 'none', width: '100%', minHeight: 52, padding: '6px 0 6px 50px', textAlign: 'left',
                    border: 'none', borderTop: '1px solid var(--border)', cursor: 'pointer',
                    background: `${idLista}-${i}` === idActiva ? 'var(--bg-surface)' : 'transparent',
                    fontFamily: 'inherit', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2,
                  }}
                >
                  <span style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)' }}>{s.nombre}</span>
                  {detalleDe(s) && <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>{detalleDe(s)}</span>}
                </button>
              </li>
            ))}
          </ul>
          {preguntaSiEs && (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, padding: '0 0 8px 50px' }}>
              <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>¿Es {preguntaSiEs.name}?</span>
              <button
                type="button"
                onClick={() => vincular({ nombre: preguntaSiEs.name, indice: preguntaSiEs.indice, tee: null, perfilId: preguntaSiEs.id, genero: preguntaSiEs.genero ?? null }, true)}
                style={{ ...botonDeTextoStyle, fontSize: FONT_SIZE.small }}
              >
                {preguntaSiEs.genero === 'F' ? 'Sí, es ella' : 'Sí, es él'}
              </button>
              <button type="button" onClick={() => setDescartada(preguntaSiEs.id)} style={{ ...botonDeTextoStyle, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
                No
              </button>
            </div>
          )}
        </>
      }
    />
  )
}
