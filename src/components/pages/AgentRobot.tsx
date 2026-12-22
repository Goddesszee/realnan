/**
 * AgentRobot - the friendly mascot of the Agent Wallet.
 * Pure SVG + CSS, no images. Animations stop for people who prefer reduced motion.
 */
import React from 'react'

interface Props {
  size?: number
  /** "wave" raises an arm and bobs; "idle" only blinks; "cheer" jumps with confetti; "warn" turns amber and shakes. */
  mood?: 'wave' | 'idle' | 'cheer' | 'warn'
  label?: string
}

export function AgentRobot({ size = 96, mood = 'idle', label = 'NAN agent robot' }: Props) {
  return (
    <span
      role="img"
      aria-label={label}
      className={`nan-robot nan-robot-${mood}`}
      style={{ display: 'inline-block', width: size, height: size, lineHeight: 0, flexShrink: 0 }}
    >
      <style>{`
        .nan-robot svg { overflow: visible }
        .nan-robot-wave .nr-body { animation: nr-bob 2.4s ease-in-out infinite; transform-origin: 50% 100% }
        .nan-robot .nr-eye { animation: nr-blink 4.2s infinite; transform-origin: center; transform-box: fill-box }
        .nan-robot .nr-tip { animation: nr-glow 1.8s ease-in-out infinite }
        .nan-robot-cheer .nr-body { animation: nr-jump 0.7s ease-in-out infinite; transform-origin: 50% 100% }
        .nan-robot-cheer .nr-arm { animation: nr-wave 0.45s ease-in-out infinite; transform-origin: 84px 66px }
        .nan-robot-cheer .nr-conf { animation: nr-pop 1.4s ease-out infinite; transform-box: fill-box; transform-origin: center }
        .nan-robot-warn .nr-body { animation: nr-shake 0.5s ease-in-out infinite; transform-origin: 50% 100% }
        .nan-robot-warn .nr-tip { fill: #FF9500; animation: nr-glow 0.7s ease-in-out infinite }
        .nan-robot-wave .nr-arm { animation: nr-wave 1.1s ease-in-out infinite; transform-origin: 84px 66px }
        @keyframes nr-bob { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
        @keyframes nr-blink { 0%,92%,100% { transform: scaleY(1) } 95% { transform: scaleY(0.1) } }
        @keyframes nr-glow { 0%,100% { opacity: 1 } 50% { opacity: 0.45 } }
        @keyframes nr-jump { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-7px) } }
        @keyframes nr-shake { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-2.5deg) } 75% { transform: rotate(2.5deg) } }
        @keyframes nr-pop { 0% { opacity: 0; transform: translateY(6px) scale(0.4) } 30% { opacity: 1 } 100% { opacity: 0; transform: translateY(-14px) scale(1) } }
        @keyframes nr-wave { 0%,100% { transform: rotate(-8deg) } 50% { transform: rotate(26deg) } }
        @media (prefers-reduced-motion: reduce) {
          .nan-robot .nr-body, .nan-robot .nr-eye, .nan-robot .nr-tip, .nan-robot .nr-arm, .nan-robot .nr-conf { animation: none }
          .nan-robot .nr-conf { display: none }
        }
      `}</style>
      <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" focusable="false">
        <ellipse cx="60" cy="112" rx="26" ry="4" fill="#0A1730" opacity="0.12" />
        <g className="nr-body">
          {/* antenna */}
          <line x1="60" y1="18" x2="60" y2="28" stroke="#5B6B86" strokeWidth="3" strokeLinecap="round" />
          <circle className="nr-tip" cx="60" cy="14" r="5" fill="#0B4FE0" />
          {/* head */}
          <rect x="26" y="28" width="68" height="52" rx="18" fill="#FFFFFF" stroke="#C9D3E3" strokeWidth="2.5" />
          <rect x="33" y="35" width="54" height="38" rx="13" fill="#0A1730" />
          {/* eyes */}
          <ellipse className="nr-eye" cx="48" cy="52" rx="5.5" ry="7" fill="#7FD1FF" />
          <ellipse className="nr-eye" cx="72" cy="52" rx="5.5" ry="7" fill="#7FD1FF" />
          {/* smile */}
          {mood === 'warn'
            ? <path d="M52 66 L68 66" fill="none" stroke="#FFB84D" strokeWidth="2.5" strokeLinecap="round" />
            : mood === 'cheer'
              ? <path d="M50 61 Q60 74 70 61 Z" fill="#7FD1FF" stroke="#7FD1FF" strokeWidth="2" strokeLinejoin="round" />
              : <path d="M51 63 Q60 70 69 63" fill="none" stroke="#7FD1FF" strokeWidth="2.5" strokeLinecap="round" />}
          {/* ears */}
          <rect x="19" y="46" width="7" height="16" rx="3.5" fill="#C9D3E3" />
          <rect x="94" y="46" width="7" height="16" rx="3.5" fill="#C9D3E3" />
          {/* body */}
          <rect x="40" y="82" width="40" height="22" rx="10" fill="#0B4FE0" />
          <circle cx="60" cy="93" r="4" fill="#FFFFFF" opacity="0.9" />
          {/* resting arm */}
          <rect x="30" y="84" width="9" height="16" rx="4.5" fill="#C9D3E3" />
          {/* waving arm */}
          <g className="nr-arm">
            <rect x="81" y="66" width="9" height="20" rx="4.5" fill="#C9D3E3" />
            <circle cx="85.5" cy="66" r="5" fill="#FFFFFF" stroke="#C9D3E3" strokeWidth="2" />
          </g>
        </g>
        {mood === 'cheer' && (
          <g aria-hidden="true">
            <circle className="nr-conf" cx="22" cy="24" r="3.5" fill="#22C55E" />
            <circle className="nr-conf" cx="98" cy="20" r="3.5" fill="#FF9500" style={{ animationDelay: '0.35s' }} />
            <circle className="nr-conf" cx="12" cy="52" r="3" fill="#0B4FE0" style={{ animationDelay: '0.7s' }} />
            <circle className="nr-conf" cx="108" cy="50" r="3" fill="#22C55E" style={{ animationDelay: '1s' }} />
          </g>
        )}
        {mood === 'warn' && (
          <g aria-hidden="true">
            <circle cx="98" cy="22" r="9" fill="#FF9500" />
            <rect x="96.5" y="16" width="3" height="7" rx="1.5" fill="#fff" />
            <circle cx="98" cy="27" r="1.6" fill="#fff" />
          </g>
        )}
      </svg>
    </span>
  )
}
