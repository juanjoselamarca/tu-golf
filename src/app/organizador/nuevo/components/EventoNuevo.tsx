'use client'

// src/app/organizador/nuevo/components/EventoNuevo.tsx
//
// «Evento de dos formatos» en Nuevo torneo (Juanjo 5-dic):
// - `OpcionEventoDeDosFormatos`: en el arranque, pide el nombre del evento y empieza el primer torneo.
// - `AvisoDelEvento`: arriba del arranque y del editor, en qué paso va («Torneo 1 de 2») y cómo salir del evento.
// - `PantallaDelProblema`: el segundo torneo no puede seguir unido al primero (no se leyó, no está, ya tiene evento).
// Las reglas (URL, pasos) viven en `../evento-nuevo.ts`.

import { useId, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/button-classes'
import { NOMBRE_EVENTO_MAX } from '@/golf/torneo/dos-formatos'
import { rutaDeLaPortadaParaRevisar, rutaPanelDelEvento, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { inputStyle, labelStyle, pageStyle } from '../styles'
import { olvidarEventoDelBorrador, rutaDelBorrador } from '../evento-del-borrador'
import { nombreDelEvento, pasoDelEvento, textoDelAviso, textosDelProblema, type EventoNuevo, type ProblemaDelEvento } from '../evento-nuevo'
import type { TournamentSummary } from '../types'
import { FONT_SIZE } from '@/lib/font-size'

export function OpcionEventoDeDosFormatos({
  onEmpezar,
  disabled,
  entrando = false,
  torneosPropios = [],
  abiertaDeEntrada = false,
  onCancelar,
}: {
  onEmpezar: (nombre: string, slugDelPrimero?: string) => void
  disabled?: boolean
  /** Ya tocó «Crear el torneo 1» y la página del evento viene en camino. */
  entrando?: boolean
  /** Sus torneos sin empezar y fuera de otro evento: se ofrecen como torneo 1 («Ya lo creé»). */
  torneosPropios?: readonly TournamentSummary[]
  /** Desde el editor: el toque que la muestra ya la abre. */
  abiertaDeEntrada?: boolean
  onCancelar?: () => void
}) {
  const [abierta, setAbierta] = useState(abiertaDeEntrada)
  const [nombre, setNombre] = useState('')
  const [slugDelPrimero, setSlugDelPrimero] = useState('')
  const idNombre = useId()
  const idPrimero = useId()
  const valido = nombreDelEvento(nombre)
  const elegibles = torneosPropios

  if (!abierta) {
    return (
      <button
        type="button"
        className="tmpl-card"
        style={opcionStyle}
        onClick={() => setAbierta(true)}
        disabled={disabled}
        data-testid="nuevo-evento-dos-formatos"
      >
        {/* Con borde dorado (variante nav) y no como una plantilla más: Juanjo no la veía y creaba el Ryder suelto (9-dic). */}
        <span style={opcionTituloStyle}>Evento de dos torneos</span>
        <span style={opcionTextoStyle}>Dos torneos el mismo día, con un panel para prepararlos y una sola portada. Ej.: Ryder y Padre e Hijo.</span>
      </button>
    )
  }

  return (
    <form
      style={formStyle}
      onSubmit={(e) => {
        e.preventDefault()
        if (valido) onEmpezar(valido, slugDelPrimero || undefined)
      }}
    >
      <label htmlFor={idNombre} style={labelStyle}>Nombre del evento</label>
      <input
        id={idNombre}
        style={inputStyle}
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        maxLength={NOMBRE_EVENTO_MAX}
        placeholder="Ej.: LB Open 2026"
        autoFocus
        autoComplete="off"
        data-testid="nuevo-evento-nombre"
      />
      {elegibles.length > 0 && (
        <>
          <label htmlFor={idPrimero} style={{ ...labelStyle, marginTop: 16 }}>Torneo 1</label>
          <select
            id={idPrimero}
            style={inputStyle}
            value={slugDelPrimero}
            onChange={(e) => setSlugDelPrimero(e.target.value)}
            data-testid="nuevo-evento-primero-existente"
          >
            <option value="">Crear uno nuevo</option>
            {elegibles.map((t) => (
              <option key={t.slug} value={t.slug}>Usar «{t.name}» (ya creado)</option>
            ))}
          </select>
        </>
      )}
      <p style={ayudaStyle}>
        {slugDelPrimero
          ? 'Sigues con el torneo 2. Al crearlo, el evento queda armado con los dos.'
          : 'Creas el torneo 1 y después el 2. Al crear el 2, el evento queda armado con los dos.'}
      </p>
      <div style={accionesStyle}>
        <Button type="submit" variant="commit" fullWidth loading={entrando} disabled={!valido || disabled} data-testid="nuevo-evento-empezar">
          {slugDelPrimero ? 'Seguir con el torneo 2' : 'Crear el torneo 1'}
        </Button>
        <Button type="button" variant="ghost" fullWidth disabled={disabled} onClick={onCancelar ?? (() => setAbierta(false))}>Cancelar</Button>
      </div>
    </form>
  )
}

/**
 * `onSalir` sin `conBorrador`: el arranque (dejar el evento antes de empezar). Con `conBorrador`: el editor, que saca
 * el borrador abierto del evento y lo deja como torneo suelto.
 */
export function AvisoDelEvento({ evento, onSalir, conBorrador = false }: { evento: EventoNuevo; onSalir?: () => void; conBorrador?: boolean }) {
  return (
    <div style={avisoStyle} data-testid="nuevo-evento-aviso">
      <span style={avisoPasoStyle}>{pasoDelEvento(evento)}</span>
      <strong style={avisoNombreStyle}>{evento.nombre}</strong>
      <span style={avisoTextoStyle}>{textoDelAviso(evento)}</span>
      {onSalir && (
        <button type="button" style={salirStyle} onClick={onSalir}>
          {conBorrador ? 'Crear este torneo suelto' : 'Crear un torneo suelto'}
        </button>
      )}
    </div>
  )
}

/**
 * En vez del editor: qué pasó con el primer torneo y por dónde seguir. `reintentar` = la misma URL (recarga entera).
 * `draftId`: llegó con un borrador (retomado o recordado). «Crear este torneo suelto» lo saca del evento y lo abre
 * suelto; sin borrador (o si solo falló la lectura), arranca uno nuevo.
 */
export function PantallaDelProblema({ problema, reintentar, draftId }: { problema: ProblemaDelEvento; reintentar: string; draftId?: string }) {
  const { titulo, texto } = textosDelProblema(problema)
  // Con un error de lectura no se saca el borrador del evento (puede ser la señal): ahí «suelto» es uno nuevo.
  const sacarBorrador = draftId && problema.tipo !== 'no_se_pudo_leer' ? draftId : null
  const suelto = sacarBorrador ? (
    <Link
      href={rutaDelBorrador(sacarBorrador, null)}
      onClick={() => olvidarEventoDelBorrador(sacarBorrador)}
      className={buttonClassName({ variant: 'nav', fullWidth: true })}
    >
      Crear este torneo suelto
    </Link>
  ) : (
    <Link href="/organizador/nuevo" className={buttonClassName({ variant: 'nav', fullWidth: true })}>
      Crear un torneo suelto
    </Link>
  )
  return (
    <div style={{ ...pageStyle, padding: '24px 16px' }}>
      <div style={problemaStyle} role="alert" data-testid="nuevo-evento-problema">
        <span style={avisoPasoStyle}>Torneo 2 de 2 · {problema.nombre}</span>
        <h1 style={problemaTituloStyle}>{titulo}</h1>
        <p style={ayudaStyle}>{texto}</p>
        <div style={accionesStyle}>
          {problema.tipo === 'no_se_pudo_leer' && (
            <a href={reintentar} className={buttonClassName({ variant: 'commit', fullWidth: true })}>Volver a intentar</a>
          )}
          {problema.tipo === 'ya_en_otro_evento' && (
            <Link href={rutaDeLaPortadaParaRevisar(problema.otroEvento.slug)} className={buttonClassName({ variant: 'commit', fullWidth: true })}>
              Ver la portada
            </Link>
          )}
          {problema.tipo === 'ya_armado' && (
            <>
              {/* Ya armado, lo que sigue es prepararlo: el panel del evento tiene los dos torneos (Juanjo 9-dic). */}
              <Link href={rutaPanelDelEvento(problema.portadaSlug)} className={buttonClassName({ variant: 'commit', fullWidth: true })}>
                Ir al panel del evento
              </Link>
              <Link href={rutaDeLaPortadaParaRevisar(problema.portadaSlug)} className={buttonClassName({ variant: 'nav', fullWidth: true })}>
                Ver la portada
              </Link>
            </>
          )}
          {problema.tipo !== 'ya_armado' && suelto}
          {problema.tipo === 'ya_en_otro_evento' && (
            <Link href={rutaPanelDelTorneo(problema.primero.slug, 'preparar')} className={buttonClassName({ variant: 'ghost', fullWidth: true })}>
              Ir al panel del primero
            </Link>
          )}
          {(problema.tipo === 'no_encontrado' || problema.tipo === 'ya_empezo') && (
            <Link href="/organizador" className={buttonClassName({ variant: 'ghost', fullWidth: true })}>Mis torneos</Link>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Styles ────────────────────────────────────────────────────────────

const opcionStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 4,
  width: '100%',
  minHeight: 44,
  padding: '14px 16px',
  borderRadius: 12,
  border: '1px solid var(--brand-on-bg)',
  background: 'transparent',
  color: 'var(--text-primary)',
  textAlign: 'left',
  cursor: 'pointer',
}

const opcionTituloStyle: React.CSSProperties = { fontWeight: 600, fontSize: FONT_SIZE.body, color: 'var(--brand-on-bg)' }

const opcionTextoStyle: React.CSSProperties = { fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-secondary)' }

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
}

const problemaStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  maxWidth: 560,
  margin: '0 auto',
  padding: '20px 16px',
  borderRadius: 16,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
  overflowWrap: 'anywhere',
}

const problemaTituloStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text-primary)' }

const ayudaStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.caption, color: 'var(--text-secondary)' }

const accionesStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4 }

const avisoStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--brand-on-bg)',
  background: 'var(--bg-surface)',
  overflowWrap: 'anywhere',
}

// Etiqueta de la escala (DESIGN.md §4): 13/500, en minúscula normal y sin tracking; nada de caption de 12 px en mayúsculas.
const avisoPasoStyle: React.CSSProperties = { fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--brand-on-bg)' }

const avisoNombreStyle: React.CSSProperties = { fontSize: FONT_SIZE.h2, color: 'var(--text-primary)' }

const avisoTextoStyle: React.CSSProperties = { fontSize: FONT_SIZE.caption, color: 'var(--text-secondary)' }

const salirStyle: React.CSSProperties = {
  appearance: 'none',
  alignSelf: 'flex-start',
  minHeight: 44,
  padding: '0 2px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontSize: FONT_SIZE.small,
  fontWeight: 600,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
}
