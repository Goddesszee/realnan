/** A bottom sheet that slides over the Cards page. Tap outside or the close button to dismiss. */
import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { F, T2, TEXT } from './ui'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto', boxSizing: 'border-box', background: '#1C1C1F', color: TEXT, borderRadius: '22px 22px 0 0', padding: '18px 18px max(22px, env(safe-area-inset-bottom))', fontFamily: F, ['--nan-surface' as string]: '#26262A', ['--nan-surface2' as string]: '#2F2F35', ['--nan-bdr' as string]: '#3A3A41', ['--nan-text' as string]: '#F5F5F5', ['--nan-text2' as string]: '#B4B4BC', ['--nan-text3' as string]: '#85858E' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{title}</div>
          <button onClick={onClose} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: '#2F2F35', color: T2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
