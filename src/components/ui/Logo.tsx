import { NanMark } from '../NanMark'

interface LogoProps {
  size?: number
  showText?: boolean
  color?: string
  /** The logo colour. Defaults to the brand blue; use white on dark surfaces such as the card. */
  textColor?: string
  word?: string
}

/** The Nαn logo. `size` is the height of the whole logo in px. The other props are kept so older screens still compile. */
export function NanLogo({ size = 30, textColor }: LogoProps) {
  return <NanMark height={size} color={textColor} />
}

export default NanLogo
