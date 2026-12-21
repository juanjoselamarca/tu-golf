import { StatusBarBand } from '@/components/ui/StatusBarBand'

/** Layout para /planes — surface dark de marketing (DESIGN.md §2). */
export default function PlanesLayout({ children }: { children: React.ReactNode }) {
  return <><StatusBarBand />{children}</>
}
