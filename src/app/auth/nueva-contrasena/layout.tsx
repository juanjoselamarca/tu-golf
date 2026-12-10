import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Nueva contraseña — Golfers+',
  robots: { index: false, follow: false },
}

export default function NuevaContrasenaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
