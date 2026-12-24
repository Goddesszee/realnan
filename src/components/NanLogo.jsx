import { NanMark } from './NanMark'

/**
 * The Nαn logo. `height` is the height of the whole logo in px; `color` defaults to the brand blue.
 * @param {{ height?: number, color?: string }} props
 */
export function NanLogo({ height = 44, color }) {
  return <NanMark height={height} color={color} />
}
