/**
 * The Nαn logo as vector shapes: the heavy "Nαn" with the two slanted bars under it. One set of shapes feeds the React logo,
 * the receipts and invoices (HTML), and the receipt image (canvas), so the logo is the same everywhere.
 * The shapes live in a box that starts at (228, 349); the letters end at y 812 and the bars at y 994.
 */
export const NAN_BOX = { x: 228, y: 349, w: 1112, hWord: 463, hFull: 645 }

export const NAN_N = 'M228 349H392L483 746H495V349H580V805H416L325 407H313V805H228Z'
/** The alpha: the outer shape plus its counter, to be filled with the even-odd rule. */
export const NAN_ALPHA = 'M871 435H957V690C957 722 965 735 983 735C987 735 990 735 990 733L998 805C990 807 978 809 960 809C915 809 880 790 869 755C850 790 820 812 773 812C690 812 628 745 628 625C628 505 690 428 775 428C815 428 845 447 863 480ZM858 543C845 520 825 505 799 505C760 505 728 545 728 625C728 705 760 736 799 736C827 736 847 722 858 700Z'
export const NAN_NN = 'M1027 483H1107V524H1119C1135 495 1168 478 1213 478C1295 478 1339 535 1339 615V805H1257V617C1257 574 1233 547 1190 547C1140 547 1108 575 1108 640V805H1027Z'
export const NAN_BAR_1 = 'M364 931H752L703 994H314Z'
export const NAN_BAR_2 = 'M865 931H1254L1204 994H815Z'

/** The logo as an inline SVG string for HTML documents (receipts, invoices). `height` is in px. */
export function nanLogoSvg(color: string, height: number, bars = true): string {
  const h = bars ? NAN_BOX.hFull : NAN_BOX.hWord
  const width = Math.round(height * (NAN_BOX.w / h))
  const barPaths = bars ? `<path d="${NAN_BAR_1}"/><path d="${NAN_BAR_2}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${NAN_BOX.x} ${NAN_BOX.y} ${NAN_BOX.w} ${h}" width="${width}" height="${height}" fill="${color}" aria-label="Nαn" role="img"><path d="${NAN_N}"/><path d="${NAN_ALPHA}" fill-rule="evenodd"/><path d="${NAN_NN}"/>${barPaths}</svg>`
}

/** Draws the logo on a canvas with its top left corner at (x, y), `height` px tall. */
export function drawNanLogo(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, color: string, bars = true): number {
  const h = bars ? NAN_BOX.hFull : NAN_BOX.hWord
  const k = height / h
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(k, k)
  ctx.translate(-NAN_BOX.x, -NAN_BOX.y)
  ctx.fillStyle = color
  ctx.fill(new Path2D(NAN_N))
  ctx.fill(new Path2D(NAN_ALPHA), 'evenodd')
  ctx.fill(new Path2D(NAN_NN))
  if (bars) { ctx.fill(new Path2D(NAN_BAR_1)); ctx.fill(new Path2D(NAN_BAR_2)) }
  ctx.restore()
  return NAN_BOX.w * k
}
