// Ronda en juego: manda el link para seguirla en vivo (el resultado con imagen se comparte al terminar).
import { Button } from '@/components/ui/Button'

export function CompartirEnVivo({ onCompartir }: { onCompartir: () => void }) {
  return (
    <div style={{ marginBottom: '12px' }}>
      <Button variant="commit" fullWidth onClick={onCompartir}>Compartir en vivo</Button>
    </div>
  )
}
