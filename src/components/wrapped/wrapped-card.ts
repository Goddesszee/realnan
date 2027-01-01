/**
 * wrapped-card - draws the shareable "Nαn Wrapped" picture (1080 x 1350, a 4:5 post) from the same numbers the story shows.
 * Plain canvas, no network: the picture is built on the person's phone and handed to the share sheet or saved as a PNG.
 */
import { BRAND_BLUE, BRAND_FONT } from '../../lib/brand'
import { MONTH_NAMES, fmtUsd, type WrappedStats } from '../../lib/wrapped'

const W = 1080
const H = 1350
const BODY = "'DM Sans', -apple-system, 'Segoe UI', sans-serif"

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function tile(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, value: string) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  roundRect(ctx, x, y, w, h, 36)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = `500 30px ${BODY}`
  ctx.fillText(label, x + 40, y + 70)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 64px ${BRAND_FONT}`
  ctx.fillText(value, x + 40, y + 148, w - 80)
}

export async function renderWrappedCard(s: WrappedStats, name: string): Promise<Blob> {
  // Draw with the brand fonts once they are loaded; fall back quietly to the system fonts when they are not.
  try { await Promise.all([document.fonts.load(`800 64px ${BRAND_FONT}`), document.fonts.load(`500 30px ${BODY}`)]) } catch { /* system font */ }

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not draw the picture on this device.')

  ctx.fillStyle = BRAND_BLUE
  ctx.fillRect(0, 0, W, H)
  // The same tilted squares as the Home header.
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  ctx.translate(W - 120, 140); ctx.rotate(Math.PI / 4); roundRect(ctx, -330, -330, 660, 660, 60); ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.045)'
  ctx.translate(60, H - 260); ctx.rotate(Math.PI / 4); roundRect(ctx, -360, -360, 720, 720, 60); ctx.fill()
  ctx.restore()

  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 72px ${BRAND_FONT}`
  ctx.fillText('Nαn', 80, 150)
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = `600 34px ${BODY}`
  ctx.fillText(`${s.year} WRAPPED`, W - 80, 146)
  ctx.textAlign = 'left'

  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.font = `500 40px ${BODY}`
  ctx.fillText(name ? `${name}'s year in money` : 'My year in money', 80, 330)

  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 176px ${BRAND_FONT}`
  ctx.fillText(fmtUsd(s.volume), 72, 510, W - 150)
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.font = `500 40px ${BODY}`
  ctx.fillText('moved through Nαn', 80, 580)

  const gx = 80, gw = (W - 160 - 24) / 2
  tile(ctx, gx, 650, gw, 200, 'Payments', String(s.count))
  tile(ctx, gx + gw + 24, 650, gw, 200, 'Active days', String(s.activeDays))
  tile(ctx, gx, 874, gw, 200, 'Busiest month', s.busiestMonth === null ? 'None yet' : MONTH_NAMES[s.busiestMonth])
  tile(ctx, gx + gw + 24, 874, gw, 200, 'Longest streak', `${s.streak} ${s.streak === 1 ? 'day' : 'days'}`)

  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, 80, 1120, W - 160, 140, 40)
  ctx.fill()
  ctx.fillStyle = BRAND_BLUE
  ctx.font = `600 28px ${BODY}`
  ctx.fillText('I AM', 124, 1180)
  ctx.font = `800 62px ${BRAND_FONT}`
  ctx.fillText(s.persona.title, 124, 1240, W - 250)

  return new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not make the picture.'))), 'image/png'))
}

/** Hands the picture to the phone's share sheet, or saves it as a PNG where sharing files is not possible. */
export async function shareWrappedCard(s: WrappedStats, name: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const blob = await renderWrappedCard(s, name)
  const file = new File([blob], `nan-wrapped-${s.year}.png`, { type: 'image/png' })
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `My ${s.year} on Nαn`, text: `My ${s.year} on Nαn` })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'saved'
}
