'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExperiencePanel } from '@/components/ExperienceSetup'
import { LevelsBar } from '@/components/perfil/LevelsBar'
import { nivelDelIndice } from '@/golf/stats/categoria'
import { indiceVisible } from '@/golf/core/indice-visible'
import IndiceBreakdownModal from '@/components/IndiceBreakdownModal'
import FedegolfIndiceModal from '@/components/FedegolfIndiceModal'
import InstallAppCard from '@/components/InstallAppCard'
import LegalLinks from '@/components/LegalLinks'
import { FEDEGOLF_SIN_VINCULO, estadoTrasVincular, type Profile, type ResultadoCPI, type FedegolfStatus } from '@/lib/data/perfil'
import { useProfileEdit } from '../hooks/useProfileEdit'
import { useFedegolfRefresh } from '../hooks/useFedegolfRefresh'
import { useFedegolfVincular } from '@/hooks/useFedegolfVincular'
import { FedegolfVincularModal } from '@/components/fedegolf/FedegolfVincularModal'
import { ProfileHeaderCard } from './ProfileHeaderCard'
import { DefaultTeeBanner } from '@/components/DefaultTeeBanner'
import { DualIndexCards } from './DualIndexCards'
import { CpiCard } from './CpiCard'
import { AccountSection } from './AccountSection'
import { DeleteAccountModal } from './DeleteAccountModal'
import { SyncHistorialBlock } from './EditorialBlocks'
import NotificationSettings from '@/components/NotificationSettings'

/** Lleva la vista al formulario de edición y el foco al campo del índice (ya montado). */
function enfocarCampoIndice() {
  document.getElementById('edit-form')?.scrollIntoView({ behavior: 'smooth' })
  document.getElementById('perfil-indice')?.focus({ preventScroll: true })
}

interface Props {
  initialProfile: Profile
  userEmail: string | null
  tourneysPlayed: number
  cpiData: ResultadoCPI | null
  initialFedegolfStatus: FedegolfStatus
  /** Llegó desde el CTA "Agrega tu índice" (`RUTA_EDITAR_INDICE`): abre la edición en el campo del índice. */
  abrirEdicionIndice?: boolean
  /** Abre el formulario de vínculo FedeGolf al llegar (`RUTA_VINCULAR_FEDEGOLF`). */
  abrirVincularFedegolf?: boolean
}

export function PerfilView({ initialProfile, userEmail, tourneysPlayed, cpiData, initialFedegolfStatus, abrirEdicionIndice = false, abrirVincularFedegolf = false }: Props) {
  const [profile, setProfile] = useState<Profile>(initialProfile)
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const [oficialOpen, setOficialOpen] = useState(false)
  const [fedegolfStatus, setFedegolfStatus] = useState<FedegolfStatus>(initialFedegolfStatus)
  const [vincularOpen, setVincularOpen] = useState(abrirVincularFedegolf)
  const edit = useProfileEdit(profile, setProfile)
  const fedegolf = useFedegolfRefresh(profile, setProfile, (sinIndice) =>
    setFedegolfStatus((s) => ({
      ...s,
      sinIndiceDesde: sinIndice ? (s.sinIndiceDesde ?? new Date().toISOString()) : null,
    })),
  )

  // Vincular/desvincular FedeGolf. Al vincular, el backend ya guardó el índice
  // oficial en profiles.indice; lo reflejamos en la UI sin recargar.
  const fedegolfVincular = useFedegolfVincular({
    onLinked: (r) => {
      const ahora = new Date().toISOString()
      setFedegolfStatus((s) => estadoTrasVincular(s, r, ahora))
      const { indice } = r
      if (indice != null) setProfile((p) => ({ ...p, indice }))
    },
    onUnlinked: () => setFedegolfStatus(FEDEGOLF_SIN_VINCULO),
  })

  // Abre el formulario de edición en el campo del índice oficial. Lo usan el botón
  // "+ Agregar índice" del header y el CTA "Agrega tu índice" de otras pantallas.
  const { setEditing } = edit
  const irAEditarIndice = () => {
    setEditing(true)
    setTimeout(enfocarCampoIndice, 100)
  }
  // Deps estables (setEditing es setter de useState): corre una vez por montaje. Sin ref
  // de "ya abierto": en StrictMode el cleanup cancelaba el foco y la segunda pasada salía.
  useEffect(() => {
    if (!abrirEdicionIndice) return
    setEditing(true)
    const t = setTimeout(enfocarCampoIndice, 100)
    return () => clearTimeout(t)
  }, [abrirEdicionIndice, setEditing])

  // Categoría: del índice oficial, la misma regla que el dashboard (nivelDelIndice).
  const nivel = nivelDelIndice(indiceVisible({ indice: profile.indice }))

  const showSyncBlock = cpiData?.status !== 'insufficient_data'

  // Estilo compartido para headers de grupo — 11px uppercase, text-3, DM Sans.
  const groupHeaderStyle: React.CSSProperties = {
    fontSize: '11px',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--text-3)',
    fontFamily: '"DM Sans", system-ui, sans-serif',
    margin: '0 0 12px',
    paddingLeft: '2px',
  }

  return (
    <div style={{
      background: 'var(--bg-surface)',
      minHeight: '100vh',
      // padding-bottom: el bottom-nav fijo mide 52px + safe-area-inset-bottom (15-20px en
      // iOS). 80px previos no alcanzaba en dispositivos con notch → la card "Tu experiencia"
      // se cortaba al fondo (inbox 164b8c80). 100px + safe-area da gap consistente con
      // /perfil/historial.
      paddingTop: '16px',
      paddingLeft: '16px',
      paddingRight: '16px',
      paddingBottom: 'calc(100px + env(safe-area-inset-bottom, 0px))',
    }}>
      <div style={{ maxWidth: '640px', margin: '0 auto' }}>
        <Link href="/dashboard" style={{ color: 'var(--text-2)', fontSize: '13px', textDecoration: 'none', display: 'inline-block', marginBottom: '16px' }}>
          ← Dashboard
        </Link>

        {/* ── Grupo 1: Identidad — lo que el jugador ES ── */}
        <ProfileHeaderCard
          profile={profile}
          tourneysPlayed={tourneysPlayed}
          onAddIndice={irAEditarIndice}
        />

        <DualIndexCards
          profile={profile}
          fedegolf={fedegolf}
          vinculado={fedegolfStatus.vinculado}
          requiereReconexion={fedegolfStatus.requiereReconexion}
          sinIndiceVigente={fedegolfStatus.sinIndiceDesde !== null}
          onOpenVincular={() => setVincularOpen(true)}
          onOpenBreakdown={() => setBreakdownOpen(true)}
          onOpenOficial={() => setOficialOpen(true)}
        />

        {/* P18: link explicativo — "¿Cuándo uso cuál?" */}
        <div style={{ marginBottom: '12px', textAlign: 'center', animation: 'profileIn 480ms cubic-bezier(0.16,1,0.3,1) both', animationDelay: '180ms' }}>
          <Link href="/indices" style={{
            fontSize: '12px', color: 'var(--brand-on-bg)', textDecoration: 'none',
            fontFamily: '"DM Sans", system-ui, sans-serif', fontWeight: 600,
            padding: '6px 10px', borderRadius: '8px',
            display: 'inline-flex', alignItems: 'center', gap: '4px',
          }}>
            ¿Cuándo uso cuál? →
          </Link>
        </div>

        <CpiCard cpiData={cpiData} />

        {nivel && <LevelsBar nivel={nivel} />}

        {/* ── Grupo 2: Pendientes — lo que debe HACER ── */}
        <div style={{ marginTop: '8px', marginBottom: '16px' }}>
          <div style={{ height: '1px', background: 'var(--border)', margin: '8px 0 20px' }} />
          <p style={groupHeaderStyle}>Pendientes</p>
          <DefaultTeeBanner />
          <InstallAppCard />
          {/* Un solo CTA de "Importar historial" por pantalla (DESIGN.md P6): en el
              estado vacío la CpiCard ("Activa tu CPI™") ya lo ofrece — no se duplica.
              Cuando el CPI está activo (o no hay data), la CpiCard no muestra botón y
              este bloque queda como el único punto de importación. */}
          {showSyncBlock && <SyncHistorialBlock />}
        </div>

        {/* ── Grupo 3: Configuracion — ajustes ── */}
        <div style={{ marginBottom: '16px' }}>
          <div style={{ height: '1px', background: 'var(--border)', margin: '0 0 20px' }} />
          <p style={groupHeaderStyle}>Configuración</p>
          <AccountSection profile={profile} userEmail={userEmail} edit={edit} />
          <div style={{ background: 'var(--bg-surface)', borderRadius: '16px', border: '1px solid var(--border)', overflow: 'hidden' }}>
            <ExperiencePanel />
          </div>
          <div style={{ marginTop: '12px' }}>
            <NotificationSettings />
          </div>
        </div>

        {/* ── Grupo 4: Zona peligrosa — separada visualmente ── */}
        <div style={{ marginTop: '16px' }}>
          <div style={{ height: '1px', background: 'rgba(220,38,38,0.12)', margin: '0 0 20px' }} />
          <DeleteAccountModal />
        </div>

        <div style={{ marginTop: '24px' }}>
          <LegalLinks />
        </div>
      </div>

      <style>{`
        @keyframes profileIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {/* Modal "¿Qué rondas cuentan?" — inbox 82af3d48 */}
      <IndiceBreakdownModal isOpen={breakdownOpen} onClose={() => setBreakdownOpen(false)} />

      {/* Modal "Tu índice oficial, explicado" — tarjetas FedeGolf (Release 1) */}
      <FedegolfIndiceModal
        isOpen={oficialOpen}
        onClose={() => setOficialOpen(false)}
        indiceOficial={profile.indice ?? null}
      />

      {/* Modal vincular/gestionar FedeGolf — inbox 2f76dcaf */}
      <FedegolfVincularModal
        open={vincularOpen}
        onClose={() => setVincularOpen(false)}
        status={fedegolfStatus}
        vincular={fedegolfVincular.vincular}
        desvincular={fedegolfVincular.desvincular}
        submitting={fedegolfVincular.submitting}
        trayendoTarjetas={fedegolfVincular.trayendoTarjetas}
        unlinking={fedegolfVincular.unlinking}
        error={fedegolfVincular.error}
        clearError={fedegolfVincular.clearError}
      />
    </div>
  )
}
