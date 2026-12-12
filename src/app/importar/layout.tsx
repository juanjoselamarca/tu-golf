import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Importar ronda — Golfers+',
  description: 'Importa tus rondas de golf desde otras plataformas a Golfers+.',
}

export default function ImportarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        flex: '1 0 auto',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      {children}
    </div>
  )
}
