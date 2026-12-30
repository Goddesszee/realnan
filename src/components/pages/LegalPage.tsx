import React from 'react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { usePublicPage } from '../../hooks/usePublicPage'

const F = "'DM Sans', -apple-system, sans-serif"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const C = useNanTheme()
  return (
    <div style={{ marginBottom: 28 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 8, margin: '0 0 8px' }}>{title}</h2>
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.7 }}>{children}</div>
    </div>
  )
}

export function TermsPage() {
  const C = useNanTheme()
  return (
    <div style={{ fontFamily: F, maxWidth: 680, margin: '0 auto', padding: '0 0 16px' }}>
      <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.03em', marginBottom: 6 }}>Terms of Service</h1>
      <p style={{ fontSize: 13, color: C.t3, marginBottom: 32 }}>Last updated: October 2026</p>

      <Section title="1. Acceptance">
        By accessing or using Nαn ("the App"), you agree to be bound by these Terms of Service. If you do not agree, do not use the App.
      </Section>
      <Section title="2. Description of Service">
        Nαn is a non-custodial USDC payment application built on Arc (a blockchain network). Nαn enables users to send, receive, bridge, and swap USDC and other digital assets. Nαn also provides an AI Agent feature that can execute payments on your behalf within limits you configure.
      </Section>
      <Section title="3. Eligibility">
        You must be at least 18 years old and legally permitted to use digital asset services in your jurisdiction. You are responsible for complying with all applicable laws.
      </Section>
      <Section title="4. Self-Custody and User Responsibility">
        Nαn is non-custodial for your wallet: you control your private keys, and Nαn never has access to the funds in your wallet. Money held at our banking partner before it reaches your wallet is described in section 6A. You are solely responsible for: (a) safeguarding your wallet credentials and recovery phrases; (b) all transactions you initiate or authorise; (c) any losses arising from lost credentials, sending to incorrect addresses, or smart contract interactions.
      </Section>
      <Section title="5. Agent Wallet">
        The Agent Wallet feature allows an AI agent to submit payment transactions within limits you set. You acknowledge that: (a) you authorise all Agent Wallet transactions within the limits you configure; (b) Nαn is not liable for agent-initiated transactions that fall within your configured permissions; (c) you should set conservative spending limits.
      </Section>
      <Section title="6. Fees">
        Fees are shown before you confirm and are taken at the time of the transaction.<br />
        • Send and receive USDC: free<br />
        • Token swaps: 0.3%<br />
        • Bridging: 0.5%<br />
        • Buying USDC with a card or bank: 1%<br />
        • Loading or topping up a card: 3%<br />
        • Safe payments (marketplace): 1%, taken from the seller's payout<br />
        • Naira deposits and bank payouts: 0.6%, at most ₦15,000<br />
        • Receiving money in another currency (a bank transfer into your USD, EUR, GBP, CAD, AED, MXN, KES, GHS or TZS account): 3% of its dollar value. It is taken from the money when it is converted to USDC and before it is sent to your wallet, so what reaches your wallet is the amount after the fee. If your balance in that currency is under $5 it stays where it is, and the fee is taken when it is converted or sent<br />
        • Sending money out in another currency (payouts): 3%, taken when you send<br />
        • Opening an account outside Africa (USD, GBP, EUR, CAD, AED, MXN): $1 once, and a monthly fee for keeping it (our banking partner's monthly charge plus $0.50), shown before you agree. Naira, Kenyan shilling, Ghana cedi and Tanzanian shilling accounts have no account fees<br />
        • Converting money held in another currency to USDC, and loading a card, need at least $5<br />
        • Nαn name: 2 USDC for 1 year, 3 USDC for 2 years, 8 USDC for 5 years<br />
        Network fees are paid in USDC on Arc. Our payment partners may add their own fees, which are shown at checkout. Fee rates may change with 30 days' notice.
      </Section>
      <Section title="6A. Money held at our banking partner">
        Money you receive into a bank account in another currency is held for you by our banking partner until it is converted to USDC and sent to your own wallet. Until then it is not in your wallet. You authorise Nαn to instruct the partner to convert it, to take the fees in section 6 from it, and to send the rest to your wallet. Fees that could not be taken at that moment stay owed and are taken the next time money is moved. Once money is in your own wallet, Nαn cannot move it.
      </Section>
      <Section title="7. Prohibited Activities">
        You may not use Nαn for: money laundering, terrorist financing, sanctions evasion, fraud, or any activity prohibited under applicable law.
      </Section>
      <Section title="8. No Financial Advice">
        Nothing in the App constitutes financial, investment, legal, or tax advice. Digital assets are volatile and risky. You should consult a qualified professional before making financial decisions.
      </Section>
      <Section title="9. Limitation of Liability">
        To the maximum extent permitted by law, Nαn and its operators are not liable for any indirect, incidental, or consequential damages, including loss of funds due to user error, network failures, smart contract bugs, or third-party service outages.
      </Section>
      <Section title="10. Governing Law">
        These Terms are governed by applicable law. Disputes shall be resolved by binding arbitration where permitted, or in courts of competent jurisdiction.
      </Section>
      <Section title="11. Changes">
        We may update these Terms. Continued use of the App after changes constitutes acceptance. We will notify users of material changes via the in-app notifications system.
      </Section>
      <Section title="12. Contact">
        For questions about these Terms, contact us at <a href="mailto:support@nanarc.xyz" style={{ color: 'var(--nan-blue)' }}>support@nanarc.xyz</a>.
      </Section>
    </div>
  )
}

export function PrivacyPage() {
  const C = useNanTheme()
  return (
    <div style={{ fontFamily: F, maxWidth: 680, margin: '0 auto', padding: '0 0 16px' }}>
      <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.03em', marginBottom: 6 }}>Privacy Policy</h1>
      <p style={{ fontSize: 13, color: C.t3, marginBottom: 32 }}>Last updated: October 2026</p>

      <Section title="1. Information We Collect">
        <strong>Account information:</strong> your email address, and your phone number and name if you add them or send an identity check. Nαn keeps these to reach you about your account (receipts, security alerts, help) and to review identity checks. Nαn does not keep ID, BVN or NIN numbers. Sign-in codes are sent by email and may also be handled by Circle.<br />
        <strong>Wallet data:</strong> public wallet addresses and on-chain transaction data (public by nature of the blockchain).<br />
        <strong>Usage data:</strong> app activity, feedback, support messages you submit through the App.<br />
        <strong>Device data:</strong> browser type, approximate location (for FX rate display), push notification tokens if you opt in.<br />
        Nαn does not collect passwords, private keys, seed phrases, or payment card details.
      </Section>
      <Section title="2. How We Use Your Information">
        We use your information to: operate and improve the App; process support requests; send transactional notifications (payment received, OTP codes); detect fraud; comply with legal obligations.
      </Section>
      <Section title="3. Third-Party Services">
        Nαn uses the following third-party services:<br />
        • <strong>Circle</strong>. Wallet infrastructure and OTP login (circle.com/legal/privacy-policy)<br />
        • <strong>Vercel</strong>. Hosting and serverless functions<br />
        • <strong>Upstash Redis</strong>. Session and data storage<br />
        • <strong>Resend</strong>. Transactional email delivery<br />
        • <strong>OpenAI / Groq</strong>. AI agent responses (no personal data is sent; only wallet balances and explicit queries)<br />
        Each provider has their own privacy policy governing their data handling.
      </Section>
      <Section title="4. Data Storage and Retention">
        Your app data (invoices, payment requests, contacts, activity) is stored in your browser's local storage on your device and in our Redis store keyed to your wallet address. We retain Redis data for 90 days of inactivity. You can request deletion by contacting support.
      </Section>
      <Section title="5. Data Sharing">
        We do not sell your personal data. We share data only with the service providers listed in Section 3, or as required by law (e.g. in response to a valid legal process).
      </Section>
      <Section title="6. Your Rights">
        You have the right to: access the data we hold about you; request correction or deletion; opt out of non-essential communications. To exercise these rights, contact <a href="mailto:support@nanarc.xyz" style={{ color: 'var(--nan-blue)' }}>support@nanarc.xyz</a>.
      </Section>
      <Section title="7. Security">
        We use industry-standard security measures. However, no system is completely secure. You are responsible for keeping your wallet credentials safe.
      </Section>
      <Section title="8. Children">
        Nαn is not directed at children under 18. We do not knowingly collect data from minors.
      </Section>
      <Section title="9. Changes">
        We may update this Policy. We will notify users of material changes via in-app notifications. Continued use constitutes acceptance.
      </Section>
      <Section title="10. Contact">
        Privacy questions: <a href="mailto:support@nanarc.xyz" style={{ color: 'var(--nan-blue)' }}>support@nanarc.xyz</a>
      </Section>
    </div>
  )
}

/** nanarc.xyz/terms and nanarc.xyz/privacy: the same pages, open to anyone without signing in (Google's consent screen links to them). */
export function PublicLegalPage({ kind }: { kind: 'terms' | 'privacy' }) {
  usePublicPage()
  return (
    <div style={{ padding: 'max(24px, env(safe-area-inset-top)) 20px 0' }}>
      {kind === 'terms' ? <TermsPage /> : <PrivacyPage />}
    </div>
  )
}
