import { Headset } from 'lucide-react'
import { useAppStore } from '../../store/appStore'

interface Props { color?: string; size?: number; /** No outline, for quiet headers. */ plain?: boolean }

/** Opens the support chat. Sits next to the notifications bell so help is always one tap away. */
export function SupportButton({ color, size = 18, plain }: Props) {
  const setActiveView = useAppStore(s => s.setActiveView)
  return (
    <button
      onClick={() => setActiveView('support')}
      aria-label="Support"
      style={{ width: plain ? 40 : 34, height: plain ? 40 : 34, borderRadius: plain ? 20 : 8, background: 'transparent', border: plain ? 'none' : '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
    >
      <Headset size={size} color={color ?? 'var(--nan-text2)'} />
    </button>
  )
}
