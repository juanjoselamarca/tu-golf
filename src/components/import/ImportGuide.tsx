'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { FONT_SIZE } from '@/lib/font-size'
import { PhoneActivityList, PhoneScorecardView, PhoneScreenshot } from './guia/IlustracionesTelefono'
import { BrowserBar, EnvelopeIllustration, ExportButton, SettingsMenu } from './guia/IlustracionesWeb'
import { DropZone, ErrorMsg, Header, LightbulbIcon, LockIcon, SHARED_STYLES, StepNumber } from './guia/Piezas'

/* ───────────────────────────────────────────────────────────
   Types
   ─────────────────────────────────────────────────────────── */

interface ImportGuideProps {
  source: 'photos' | 'csv' | 'garmin_zip'
  onFilesSelected: (files: FileList) => void
  onBack: () => void
  uploading: boolean
  error: string | null
}

/* ───────────────────────────────────────────────────────────
   PhotoGuide
   ─────────────────────────────────────────────────────────── */

function PhotoGuide({
  onFilesSelected, onBack, uploading, error,
}: Omit<ImportGuideProps, 'source'>) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [stepsVisible, setStepsVisible] = useState([false, false, false])

  useEffect(() => {
    const timers = [0, 1, 2].map(i =>
      setTimeout(() => setStepsVisible(prev => {
        const n = [...prev]; n[i] = true; return n
      }), 150 + i * 200)
    )
    return () => timers.forEach(clearTimeout)
  }, [])

  const handleFileChange = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return
    onFilesSelected(files)
  }, [onFilesSelected])

  const handleDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }, [])
  const handleDragLeave = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(false) }, [])
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    if (e.dataTransfer.files?.length) handleFileChange(e.dataTransfer.files)
  }, [handleFileChange])

  const steps: { text: string; illustration: React.ReactNode }[] = [
    { text: 'Abre Garmin Golf en tu celular', illustration: <PhoneActivityList /> },
    { text: 'Entra a una ronda y busca la Scorecard', illustration: <PhoneScorecardView /> },
    { text: 'Toma un pantallazo de la scorecard', illustration: <PhoneScreenshot /> },
  ]

  return (
    <div style={{ paddingTop: 16 }}>
      <style>{SHARED_STYLES}</style>

      <Header
        title="Pantallazo de scorecard"
        subtitle="La IA lee los números exactos de cada hoyo"
        onBack={onBack}
      />

      {/* Steps */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 24 }}>
        {steps.map((step, i) => (
          <div
            key={i}
            style={{
              padding: '20px 18px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              opacity: stepsVisible[i] ? 1 : 0,
              transform: stepsVisible[i] ? 'translateY(0)' : 'translateY(8px)',
              transition: 'opacity 200ms ease-out, transform 200ms ease-out',
            }}
          >
            {/* Step header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <StepNumber n={i + 1} />
              <span style={{
                color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 600, lineHeight: 1.4,
              }}>
                {step.text}
              </span>
            </div>
            {/* Illustration */}
            {step.illustration}
          </div>
        ))}
      </div>

      {/* Tip */}
      <div style={{
        padding: '14px 16px',
        background: 'var(--surface-soft)',
        borderRadius: 12, marginBottom: 24,
        display: 'flex', gap: 10, alignItems: 'flex-start',
      }}>
        <LightbulbIcon />
        <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, lineHeight: 1.6 }}>
          Para más de 10 tarjetas, te recomendamos usar el archivo de Garmin — es más rápido y preciso.
        </span>
      </div>

      {/* Drop zone */}
      <DropZone
        fileInputRef={fileInputRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        dragOver={dragOver}
        uploading={uploading}
        accept=".jpg,.jpeg,.png,.heic"
        multiple
        onFileChange={handleFileChange}
        buttonLabel="Seleccionar pantallazos"
        uploadingLabel="Subiendo fotos..."
        idleLabel="Arrastra tus pantallazos aquí o toca para seleccionar"
        hintLabel="JPG, PNG o HEIC — hasta 20 fotos"
      />

      <ErrorMsg error={error} />
    </div>
  )
}

/* ───────────────────────────────────────────────────────────
   GarminGuide
   ─────────────────────────────────────────────────────────── */

function GarminGuide({
  onFilesSelected, onBack, uploading, error,
}: Omit<ImportGuideProps, 'source'>) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [stepsVisible, setStepsVisible] = useState([false, false, false, false])

  useEffect(() => {
    const timers = [0, 1, 2, 3].map(i =>
      setTimeout(() => setStepsVisible(prev => {
        const n = [...prev]; n[i] = true; return n
      }), 150 + i * 200)
    )
    return () => timers.forEach(clearTimeout)
  }, [])

  const handleFileChange = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return
    onFilesSelected(files)
  }, [onFilesSelected])

  const handleDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }, [])
  const handleDragLeave = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(false) }, [])
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    if (e.dataTransfer.files?.length) handleFileChange(e.dataTransfer.files)
  }, [handleFileChange])

  const garminSteps: {
    title: string; description: string;
    link?: { url: string; label: string };
    illustration: React.ReactNode;
  }[] = [
    {
      title: 'Abre garmin.com e inicia sesión',
      description: 'Usa el mismo email y contraseña de tu cuenta Garmin — la misma del reloj o de la app Garmin Connect.',
      link: { url: 'https://www.garmin.com/account', label: 'Ir a garmin.com/account' },
      illustration: <BrowserBar />,
    },
    {
      title: 'En el menú izquierdo, haz click en "Gestión de datos"',
      description: 'Es la última opción del menú lateral izquierdo, debajo de "Centro de seguridad". En inglés aparece como "Data Management".',
      illustration: <SettingsMenu />,
    },
    {
      title: 'Haz click en "Exportar tus Datos"',
      description: 'Verás tres opciones: Ver, Exportar y Borrar. Haz click en "Exportar tus Datos" — Garmin solicita una copia de todos tus datos personales incluyendo tu historial de golf.',
      illustration: <ExportButton />,
    },
    {
      title: 'Descarga el ZIP del email que te enviará Garmin',
      description: 'En 24 a 48 horas recibirás un correo de Garmin con un link de descarga. Baja el archivo ZIP y súbelo aquí tal cual, sin descomprimir.',
      illustration: <EnvelopeIllustration />,
    },
  ]

  return (
    <div style={{ paddingTop: 16 }}>
      <style>{SHARED_STYLES}</style>

      <Header
        title="Archivo de Garmin"
        subtitle="Todas tus rondas de una sola vez, con datos completos"
        onBack={onBack}
      />

      {/* PC recommendation alert */}
      <div style={{
        padding: '12px 16px', marginBottom: 16,
        background: 'var(--surface-soft)',
        borderRadius: 12,
        display: 'flex', alignItems: 'center', gap: 10,
      }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: 'var(--text)' }}>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
        <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--text)' }}>Recomendado desde un computador</strong> — el proceso es más cómodo y rápido desde el navegador del PC.
        </span>
      </div>

      {/* Phase 1 */}
      <div style={{
        padding: '14px 16px', marginBottom: 20,
        background: 'var(--surface-soft)',
        borderRadius: 16,
      }}>
        <h3 style={{ fontSize: FONT_SIZE.body, fontWeight: 700, color: 'var(--text)', margin: '0 0 4px' }}>
          Solicitar tus datos a Garmin
        </h3>
        <p style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, margin: 0 }}>
          Solo necesitas hacer esto una vez — después importar es instantáneo
        </p>
      </div>

      {/* Timeline steps */}
      <div style={{ position: 'relative', marginBottom: 32 }}>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {garminSteps.map((step, i) => (
            <div
              key={i}
              style={{
                padding: '18px 16px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                opacity: stepsVisible[i] ? 1 : 0,
                transform: stepsVisible[i] ? 'translateY(0)' : 'translateY(8px)',
                transition: 'opacity 200ms ease-out, transform 200ms ease-out',
              }}
            >
              {/* Step header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                <StepNumber n={i + 1} />
                <div style={{ flex: 1 }}>
                  <div style={{
                    color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 600,
                    lineHeight: 1.4, marginBottom: step.description ? 4 : 0,
                  }}>
                    {step.title}
                  </div>
                  {step.description && (
                    <div style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, lineHeight: 1.5 }}>
                      {step.description}
                    </div>
                  )}
                  {step.link && (
                    <a
                      href={step.link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        marginTop: 8, color: 'var(--brand-on-bg)',
                        fontSize: FONT_SIZE.caption, fontWeight: 600,
                        textDecoration: 'underline', textUnderlineOffset: 3,
                      }}
                    >
                      {step.link.label} &rarr;
                    </a>
                  )}
                </div>
              </div>
              {/* Illustration */}
              {step.illustration}
            </div>
          ))}
        </div>
      </div>

      {/* Divider */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20,
      }}>
        <div style={{ flex: 1, height: 1, background: 'var(--border-md)' }} />
        <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, fontWeight: 600, whiteSpace: 'nowrap' }}>
          ¿Ya tienes el archivo?
        </span>
        <div style={{ flex: 1, height: 1, background: 'var(--border-md)' }} />
      </div>

      {/* Drop zone */}
      <DropZone
        fileInputRef={fileInputRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        dragOver={dragOver}
        uploading={uploading}
        accept=".zip"
        multiple={false}
        onFileChange={handleFileChange}
        buttonLabel="Seleccionar archivo ZIP"
        uploadingLabel="Procesando archivo ZIP..."
        idleLabel="Arrastra tu archivo ZIP de Garmin aquí"
        hintLabel="Archivo .zip sin descomprimir"
      />

      <ErrorMsg error={error} />

      {/* Trust note */}
      <div style={{
        padding: '14px 16px',
        background: 'var(--surface-soft)',
        border: '1px solid var(--border)',
        borderRadius: 12, marginTop: 20,
        display: 'flex', gap: 10, alignItems: 'flex-start',
      }}>
        <LockIcon />
        <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, lineHeight: 1.6 }}>
          Garmin te envía toda tu data. Nosotros solo leemos tus scores de golf, putts y fairways. Nada más se almacena.
        </span>
      </div>
    </div>
  )
}

/* ───────────────────────────────────────────────────────────
   CsvGuide
   ─────────────────────────────────────────────────────────── */

function CsvGuide({
  onFilesSelected, onBack, uploading, error,
}: Omit<ImportGuideProps, 'source'>) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [stepsVisible, setStepsVisible] = useState([false, false, false])

  useEffect(() => {
    const timers = [0, 1, 2].map(i =>
      setTimeout(() => setStepsVisible(prev => {
        const n = [...prev]; n[i] = true; return n
      }), 150 + i * 200)
    )
    return () => timers.forEach(clearTimeout)
  }, [])

  const handleFileChange = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return
    onFilesSelected(files)
  }, [onFilesSelected])

  const handleDragOver = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(true) }, [])
  const handleDragLeave = useCallback((e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setDragOver(false) }, [])
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragOver(false)
    if (e.dataTransfer.files?.length) handleFileChange(e.dataTransfer.files)
  }, [handleFileChange])

  const csvSteps = [
    { text: 'Abre connect.garmin.com en tu PC' },
    { text: "Ve a 'Actividades' y filtra por Golf" },
    { text: 'Descarga como CSV' },
  ]

  return (
    <div style={{ paddingTop: 16 }}>
      <style>{SHARED_STYLES}</style>

      <Header
        title="Archivo de Garmin Connect"
        subtitle="Importa tu historial completo desde el CSV"
        onBack={onBack}
      />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
        {csvSteps.map((step, i) => (
          <div
            key={i}
            style={{
              display: 'flex', alignItems: 'center', gap: 14,
              padding: '16px 18px',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: 16,
              opacity: stepsVisible[i] ? 1 : 0,
              transform: stepsVisible[i] ? 'translateY(0)' : 'translateY(8px)',
              transition: 'opacity 200ms ease-out, transform 200ms ease-out',
            }}
          >
            <StepNumber n={i + 1} />
            <span style={{ color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 600, lineHeight: 1.4 }}>
              {step.text}
            </span>
          </div>
        ))}
      </div>

      {/* Tip */}
      <div style={{
        padding: '14px 16px',
        background: 'var(--surface-soft)',
        borderRadius: 12, marginBottom: 24,
        display: 'flex', gap: 10, alignItems: 'flex-start',
      }}>
        <LightbulbIcon />
        <div>
          <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, lineHeight: 1.5 }}>
            Recomendamos hacer esto desde el computador para mayor comodidad
          </span>
          <a
            href="https://connect.garmin.com/modern/activities"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--brand-on-bg)', fontSize: FONT_SIZE.caption,
              textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-flex', alignItems: 'center', overflowWrap: 'anywhere',
            }}
          >
            connect.garmin.com/modern/activities
          </a>
        </div>
      </div>

      <DropZone
        fileInputRef={fileInputRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        dragOver={dragOver}
        uploading={uploading}
        accept=".csv"
        multiple={false}
        onFileChange={handleFileChange}
        buttonLabel="Seleccionar archivo"
        uploadingLabel="Procesando archivo..."
        idleLabel="Arrastra tu archivo aquí o toca para seleccionar"
        hintLabel="Archivo CSV"
      />

      <ErrorMsg error={error} />
    </div>
  )
}

/* ───────────────────────────────────────────────────────────
   Main export
   ─────────────────────────────────────────────────────────── */

export default function ImportGuide({
  source, onFilesSelected, onBack, uploading, error,
}: ImportGuideProps) {
  if (source === 'photos') return <PhotoGuide onFilesSelected={onFilesSelected} onBack={onBack} uploading={uploading} error={error} />
  if (source === 'garmin_zip') return <GarminGuide onFilesSelected={onFilesSelected} onBack={onBack} uploading={uploading} error={error} />
  return <CsvGuide onFilesSelected={onFilesSelected} onBack={onBack} uploading={uploading} error={error} />
}
