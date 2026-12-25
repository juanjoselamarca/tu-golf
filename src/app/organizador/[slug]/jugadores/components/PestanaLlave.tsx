'use client'

// La llave en el panel del organizador (PR 6; plan docs/superpowers/plans/2026-12-19-llaves-match-play.md §5). Va
// arriba en la pestaña «Llave» (la de los grupos en un torneo con llave); bajo ella, las horas y anotadores de cada
// match. Antes de iniciar: la siembra por índice, ajustarla y armar o re-armar. En juego: la misma llave que ve el
// espectador, con la acción de cada cruce (decidir por comité, deshacer), poner al día y los retirados (WD) que se
// pueden reincorporar. La lógica vive en `useLlave`.

import type { ReactNode } from 'react'
import { AlertTriangle, CircleCheck, Gavel, ListOrdered, Loader2, Network, RefreshCw, Undo2, UserRoundPlus } from 'lucide-react'
import { ConfirmModal } from '@/components/ConfirmModal'
import { Button } from '@/components/ui/Button'
import LlaveDeMatchPlay from '@/app/torneo/[slug]/en-vivo/formats/llave/LlaveDeMatchPlay'
import type { FilaDeLaLlave } from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'
import { COPY_LLAVE, useLlave } from '../hooks/useLlave'
import { DecidirCruceSheet } from './DecidirCruceSheet'
import { AjustarSiembraSheet, ListaDeLaSiembra } from './SiembraDeLaLlave'
import { FONT_SIZE } from '@/lib/font-size'

const TARJETA = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '16px', boxShadow: 'var(--shadow-card)',
  padding: '20px 16px', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '16px',
} as const

/** Ícono + mínimo texto (avisos y errores del sistema). */
function Aviso({ children, accion }: { children: ReactNode; accion?: ReactNode }) {
  return (
    <div role="status" data-testid="llave-aviso" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', borderRadius: '12px', background: 'var(--status-warn-bg)', color: 'var(--status-warn-fg)' }}>
      <AlertTriangle size={20} strokeWidth={2} aria-hidden style={{ flex: 'none' }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: FONT_SIZE.small, fontWeight: 600 }}>{children}</span>
      {accion}
    </div>
  )
}

/** Dos acciones del mismo peso, del mismo ancho (simetría). */
function ParDeAcciones({ children }: { children: ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>{children}</div>
}

/** La acción bajo un cruce: un botón a lo ancho, 44 px, ícono del sistema. */
function BotonDelCruce({ icono, children, onClick, tono, testId, disabled }: { icono: ReactNode; children: ReactNode; onClick: () => void; tono: 'aviso' | 'normal'; testId: string; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={{
        boxSizing: 'border-box', width: '100%', minHeight: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
        border: 0, borderTop: '1px solid var(--border)', background: tono === 'aviso' ? 'var(--status-warn-bg)' : 'transparent',
        color: tono === 'aviso' ? 'var(--status-warn-fg)' : 'var(--brand-on-bg)', fontSize: FONT_SIZE.small, fontWeight: 600,
        cursor: disabled ? 'wait' : 'pointer', opacity: disabled ? 0.6 : 1,
      }}
    >
      {icono}
      {children}
    </button>
  )
}

interface Props {
  slug: string
  tournamentId: string
  status: string
  /** Al reincorporar cambia un inscrito; al armar, los grupos: el panel los relee. */
  onCambio: () => void | Promise<void>
}

export function PestanaLlave({ slug, tournamentId, status, onCambio }: Props) {
  const l = useLlave({ slug, tournamentId, status, onCambio })

  const cuerpo = (() => {
    if (l.errorDeLectura && !l.datos) {
      return (
        <Aviso accion={<Button type="button" variant="nav" leftIcon={<RefreshCw size={16} aria-hidden />} onClick={() => void l.reintentar()}>Reintentar</Button>}>
          {l.errorDeLectura}
        </Aviso>
      )
    }
    if (!l.datos) {
      return <Loader2 role="img" aria-label="Cargando la llave" size={24} className="animate-spin" style={{ alignSelf: 'center', color: 'var(--text-2)' }} />
    }
    if (l.sinEmpezar) return <AntesDeIniciar l={l} />
    if (!l.datos.llave) return <Aviso>El torneo empezó sin llave.</Aviso>
    return <EnJuego l={l} />
  })()

  return (
    // Sin título propio: la pestaña ya dice «Llave».
    <section aria-label="Llave" data-testid="pestana-llave" style={TARJETA}>
      {cuerpo}
      <DecidirCruceSheet
        fila={l.decision.fila}
        decision={l.decision.fila ? l.decisionDe(l.decision.fila) : null}
        fueraDe={l.fueraDe}
        guardando={l.ocupado === 'decidir'}
        onCerrar={l.decision.cerrar}
        onConfirmar={(g) => void l.decision.confirmar(g)}
      />
      <ConfirmModal {...l.confirmModalProps} />
    </section>
  )
}

type Llave = ReturnType<typeof useLlave>

function AntesDeIniciar({ l }: { l: Llave }) {
  const armando = l.ocupado === 'armar'
  return (
    <>
      {l.motivoParaArmar ? <Aviso>{l.motivoParaArmar}</Aviso> : !l.armada && <Aviso>{COPY_LLAVE.sinArmar}</Aviso>}
      {l.armada && l.datos?.llave
        ? <LlaveDeMatchPlay llave={l.datos.llave} />
        : l.siembra.length > 0 && <ListaDeLaSiembra jugadores={l.siembra} />}
      <ParDeAcciones>
        <Button type="button" variant="nav" leftIcon={<ListOrdered size={18} aria-hidden />} disabled={armando || !!l.motivoParaArmar} onClick={l.ajuste.abrir} data-testid="llave-ajustar">
          Siembra
        </Button>
        <Button
          type="button"
          variant={l.armada ? 'nav' : 'commit'}
          leftIcon={l.armada ? <RefreshCw size={18} aria-hidden /> : <Network size={18} aria-hidden />}
          loading={armando}
          disabled={armando || !!l.motivoParaArmar}
          onClick={() => void l.armar()}
          data-testid="llave-armar"
        >
          {l.armada ? 'Re-armar' : 'Armar'}
        </Button>
      </ParDeAcciones>
      <AjustarSiembraSheet
        abierto={l.ajuste.visible}
        orden={l.ajuste.orden}
        jugadores={l.siembra}
        guardando={armando}
        armada={l.armada}
        onMover={l.ajuste.mover}
        onCerrar={l.ajuste.cerrar}
        onGuardar={() => void l.ajuste.guardar()}
      />
    </>
  )
}

function EnJuego({ l }: { l: Llave }) {
  const llave = l.datos?.llave
  if (!llave) return null
  const ocupado = l.ocupado != null
  const accion = (fila: FilaDeLaLlave) => {
    const a = l.accionDe(fila)
    if (a === 'decidir') {
      return <BotonDelCruce testId="cruce-decidir" tono="aviso" disabled={ocupado} icono={<Gavel size={18} aria-hidden />} onClick={() => l.decision.abrir(fila)}>Decidir</BotonDelCruce>
    }
    if (a === 'confirmar') {
      return <BotonDelCruce testId="cruce-confirmar" tono="aviso" disabled={ocupado} icono={<CircleCheck size={18} aria-hidden />} onClick={() => void l.confirmarGanador(fila)}>Confirmar ganador</BotonDelCruce>
    }
    if (a === 'deshacer') {
      return <BotonDelCruce testId="cruce-deshacer" tono="normal" disabled={ocupado} icono={<Undo2 size={18} aria-hidden />} onClick={() => void l.deshacer(fila)}>Deshacer decisión</BotonDelCruce>
    }
    return null
  }
  return (
    <>
      {l.hayPorAvanzar && (
        <Aviso accion={<Button type="button" variant="nav" loading={l.ocupado === 'reconciliar'} disabled={ocupado} leftIcon={<RefreshCw size={16} aria-hidden />} onClick={() => void l.reconciliar()} data-testid="llave-al-dia">Poner al día</Button>}>
          Hay matches cerrados por avanzar.
        </Aviso>
      )}
      <LlaveDeMatchPlay llave={llave} accion={accion} />
      {l.retirados.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <h3 style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 700, color: 'var(--text)' }}>Retirados</h3>
          <ul aria-label="Retirados" style={{ listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border-md)', borderRadius: '12px', background: 'var(--bg-surface)', overflow: 'hidden' }}>
            {l.retirados.map((p, i) => (
              <li key={p.id} data-testid="llave-retirado" style={{ minHeight: '56px', display: 'flex', alignItems: 'center', gap: '12px', padding: '6px 6px 6px 12px', borderTop: i === 0 ? undefined : '1px solid var(--border)' }}>
                {/* WD bajo el nombre: el nombre se lee entero junto al botón a 390 px. */}
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <span data-testid="llave-retirado-nombre" style={{ fontSize: FONT_SIZE.body, lineHeight: 1.25, fontWeight: 500, color: 'var(--text)', overflowWrap: 'normal', wordBreak: 'normal' }}>{p.nombre}</span>
                  <span style={{ fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--status-warn-fg)' }}>WD</span>
                </span>
                <Button type="button" variant="nav" loading={l.reincorporando === p.id} disabled={ocupado} leftIcon={<UserRoundPlus size={16} aria-hidden />} onClick={() => void l.reincorporar(p)} data-testid="llave-reincorporar">
                  Reincorporar
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
