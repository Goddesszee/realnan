/**
 * about-faq-content.ts — built-in copy for the About and FAQ pages.
 *
 * Bundled with the app so these pages always render, even offline or when the
 * API is unreachable. Keep it in sync with what the app actually does.
 */

export interface AboutContent {
  intro: string
  caution: string
  contact: string
}

export interface FaqItem {
  id: string
  category: string
  question: string
  answer: string
  order: number
}

export interface AboutFeature {
  title: string
  desc: string
}

export const ABOUT: AboutContent = {
  intro: "Nαn is a money app on Arc, Circle's blockchain where USDC pays the fees. Hold, send and receive USDC and EURC, pay with a card, and send money to bank accounts, all in one place.",
  caution: 'Nothing moves until you approve it with your PIN, passkey or wallet. Transfers cannot be reversed, so check the address and amount first.',
  contact: 'Need help? Open Support. Found a bug? Use Feedback. Have an idea? Use Suggestions.',
}

export const ABOUT_FEATURES: AboutFeature[] = [
  { title: 'Send and receive', desc: 'Free and instant on Arc. Share your Nαn name or QR code to get paid.' },
  { title: 'Bank transfers', desc: 'Add money from your bank and send to bank accounts.' },
  { title: 'Cards', desc: 'A Nαn card to spend anywhere cards are accepted.' },
  { title: 'Swap and bridge', desc: 'Swap USDC and EURC, and move USDC to other chains.' },
  { title: 'Nαn Agent', desc: 'Ask in plain language. You confirm before money moves.' },
  { title: 'Invoices and recurring payments', desc: 'Request payment, schedule transfers and download statements.' },
  { title: 'Safe payments', desc: 'Buyer money is held until the buyer confirms.' },
]

export const FAQS: FaqItem[] = [

  // ── Getting Started ──
  { id: 'get1', category: 'Getting Started', order: 1, question: 'What is Nαn?', answer: 'Nαn is a money app on Arc, Circle\'s blockchain where USDC pays the fees. You hold USDC and EURC, add money from your bank or card, send to Nαn names, wallets and bank accounts, and spend with a Nαn card.' },
  { id: 'get2', category: 'Getting Started', order: 2, question: 'How do I sign in?', answer: 'Continue with Google or a passkey to create an account, or use an email code or connect an existing wallet. Email and passkey accounts need no seed phrase. Apple devices lead with passkey.' },
  { id: 'get3', category: 'Getting Started', order: 3, question: 'Do I need to hold anything to pay network fees?', answer: 'No. Fees on Arc are paid in USDC, so you never need another coin.' },
  { id: 'get4', category: 'Getting Started', order: 4, question: 'What is USDC?', answer: 'USDC is a dollar-backed stablecoin issued by Circle. 1 USDC is designed to stay worth 1 US dollar. Nαn also supports EURC, its euro version.' },
  { id: 'get5', category: 'Getting Started', order: 5, question: 'Can I change the app language?', answer: 'Yes. Tap the language button on the sign-in page, or the language button in the app, and pick yours. Translations are automatic and may contain mistakes.' },

  // ── Money In and Out ──
  { id: 'mon1', category: 'Money In and Out', order: 1, question: 'How do I add money?', answer: 'Open Add money. Pay by bank transfer in naira (₦1,000 to ₦500,000) to a one-time account number and the USDC arrives in your wallet, or use Buy USDC to pay by card or bank. You can also receive USDC from anyone using your Nαn name or address.' },
  { id: 'mon2', category: 'Money In and Out', order: 2, question: 'How do I send money to a bank account?', answer: 'Open Send to bank, enter the account number, pick the bank and check the name that appears, then enter the amount and review. The receiver gets naira. The smallest transfer is about ₦1,000. History shows every past transfer.' },
  { id: 'mon3', category: 'Money In and Out', order: 3, question: 'My bank transfer has not arrived. What should I do?', answer: 'Open Send to bank, then History, and tap the transfer to see where it stands. Most finish within minutes. If it says failed or refunded, the money returns to you. If it is stuck for over an hour, request live support from the Support chat and include the amount and time.' },
  { id: 'mon4', category: 'Money In and Out', order: 4, question: 'Can I hold dollars, euros or pounds?', answer: 'Yes. In Cards, open Accounts to set up USD, EUR, GBP, CAD, AED, KES, GHS, TZS and MXN accounts after a one-time identity check. Your naira account is set up with your BVN or NIN. Balances show on Home.' },
  { id: 'mon5', category: 'Money In and Out', order: 5, question: 'Can I send money to another country?', answer: 'Yes. Use Send abroad to pay out in other currencies. The fee is 3% and is shown before you confirm.' },

  // ── Cards ──
  { id: 'car1', category: 'Cards', order: 1, question: 'How do I get a Nαn card?', answer: 'Open Cards, tap Create your card, pick a name and an amount, choose to pay from your wallet or held money, and approve with your card PIN. You can also create a single-use card for one online purchase.' },
  { id: 'car2', category: 'Cards', order: 2, question: 'How do I see my card number?', answer: 'Tap Details and enter your card PIN. The number, expiry and CVV show for about a minute, then hide again. Copy buttons let you paste them at checkout.' },
  { id: 'car3', category: 'Cards', order: 3, question: 'What does the card cost?', answer: 'Creating a card and every top-up carry a 3% Nαn fee, shown before you confirm. The card provider may add its own small fees.' },
  { id: 'car4', category: 'Cards', order: 4, question: 'How do I freeze or close my card?', answer: 'Open Cards, pick the card, and tap Freeze to pause it, or Close to end it for good. A frozen card can be unfrozen at any time.' },
  { id: 'car5', category: 'Cards', order: 5, question: 'I forgot my card PIN.', answer: 'Your card PIN is set by you and Nαn never stores it. Request live support from the Support chat and an agent will help you reset it.' },

  // ── Send and Receive ──
  { id: 'sen1', category: 'Send and Receive', order: 1, question: 'How do I send USDC?', answer: 'Tap Send, enter a Nαn name (like @ada), a wallet address or pick a contact, enter the amount and confirm. Email and Google accounts approve with a PIN, passkey accounts with biometrics, and wallets in the wallet app. Sending is free.' },
  { id: 'sen2', category: 'Send and Receive', order: 2, question: 'What is a Nαn name?', answer: 'A short @handle that points to your wallet, so people pay you without a long address. It costs 2 USDC for 1 year, 3 for 2 years or 8 for 5 years. Open Nαn name to claim yours.' },
  { id: 'sen3', category: 'Send and Receive', order: 3, question: 'How do I get paid?', answer: 'Share your Nαn name, address or QR code from Receive, or create a payment request or invoice. The payer opens the link and pays, with no account needed.' },
  { id: 'sen4', category: 'Send and Receive', order: 4, question: 'Can I schedule payments?', answer: 'Yes. Open Recurring, pick a person, an amount and daily, weekly or monthly. You can pause or cancel any time.' },
  { id: 'sen5', category: 'Send and Receive', order: 5, question: 'I sent to the wrong address.', answer: 'Blockchain transfers cannot be reversed. If you know the receiver, ask them to send it back. Always check the address before you confirm. For anything else, request live support.' },
  { id: 'sen6', category: 'Send and Receive', order: 6, question: 'Where can I see my history and download statements?', answer: 'Open Activity to search and filter. Use Statement to download your account activity as a file. Every payment also has a receipt you can share.' },

  // ── Safe Payments ──
  { id: 'saf1', category: 'Safe Payments', order: 1, question: 'What are safe payments?', answer: 'A buyer pays into escrow and the money is held until the buyer confirms they received what they paid for. Sellers create a safe payment link or a shop link and share it. Buyers do not need an account.' },
  { id: 'saf2', category: 'Safe Payments', order: 2, question: 'Can a buyer cancel or report a problem?', answer: 'A buyer can cancel for a full refund within 1 hour. After that, the buyer can report a problem before the seller is paid. The seller is not paid while it is looked at and Nαn decides fairly.' },
  { id: 'saf3', category: 'Safe Payments', order: 3, question: 'What does it cost?', answer: 'A 1% fee, taken from the seller\'s payout. Buyers pay nothing extra.' },

  // ── Business ──
  { id: 'bus1', category: 'Business', order: 1, question: 'Can I run a business on Nαn?', answer: 'Yes. Business is a separate account from your personal one, with its own wallet, PIN, bank accounts, cards and Nαn name. Tap your name at the top of Home to switch between Personal and Business, or to open a business account.' },
  { id: 'bus2', category: 'Business', order: 2, question: 'Why does my business need a company check?', answer: 'Opening bank accounts for a business needs a company check. Start it in the Business account page. Your personal account and money are never mixed with the business ones.' },
  { id: 'bus3', category: 'Business', order: 3, question: 'How do I move money to my business?', answer: 'From Home in Personal, use the move to business option to send from your personal wallet into the business account. Each account keeps its own balance and history.' },

  // ── Fees ──
  { id: 'fee1', category: 'Fees', order: 1, question: 'What does Nαn charge?', answer: 'Sending and receiving USDC: free. Swaps 0.3%. Bridging 0.5%. Buying USDC with card or bank 1%. Card creation and top-ups 3%, at least $0.10 and at most $50. Safe payments 1% from the seller. Naira deposits and bank payouts 0.6%, at most ₦15,000. Money you receive in another currency costs 3%, and sending it out in another currency costs 3%. Accounts in Africa (naira, Kenyan shilling, Ghana cedi and Tanzanian shilling) are free to open and keep. Other currency accounts cost $1 to open and then a monthly fee. You see the exact prices before you agree, charged on the 1st at 12:00am, and you can close it any time. Fees are always shown before you confirm.' },

  // ── Agent ──
  { id: 'age1', category: 'Agent', order: 1, question: 'What is the Nαn Agent?', answer: 'An assistant that understands plain language. Ask it for your balance, to send, swap or bridge, or to create an invoice. It shows what it will do and nothing moves until you approve.' },
  { id: 'age2', category: 'Agent', order: 2, question: 'What is the Agent Wallet?', answer: 'A separate wallet your agent uses to pay for services and run payments. You fund it, you set the limits, and your main balance stays untouched.' },

  // ── Swap and Bridge ──
  { id: 'swa1', category: 'Swap and Bridge', order: 1, question: 'What can I swap?', answer: 'On Arc you can swap USDC, EURC and cirBTC. You see the quote and the 0.3% fee before you confirm. If you see no route, wait a moment and try again.' },
  { id: 'swa2', category: 'Swap and Bridge', order: 2, question: 'How do I move USDC to another blockchain?', answer: 'Open Bridge, pick the destination and amount. It uses Circle CCTP and usually takes a few minutes. Bridging costs 0.5% plus the network fee. With a passkey account you send from Arc to an address you enter on the other network, and a small USDC fee to Circle covers the last step there.' },
  { id: 'swa3', category: 'Swap and Bridge', order: 3, question: 'What is Gateway?', answer: 'Circle Gateway gives you one USDC balance across chains. Deposit once, then move it to another chain in seconds.' },

  // ── Security ──
  { id: 'sec1', category: 'Security', order: 1, question: 'Who controls my money?', answer: 'You do. Your PIN, passkey or wallet approves every move. Nαn staff never ask for your PIN, passkey, seed phrase or card PIN. Never share them with anyone, including in the Support chat.' },
  { id: 'sec2', category: 'Security', order: 2, question: 'How do I lock the app?', answer: 'Open Settings and turn on phone unlock. Nαn then asks for your fingerprint, face or phone lock when you come back after a while.' },
  { id: 'sec3', category: 'Security', order: 3, question: 'How do I back up my account?', answer: 'Passkey accounts: open Settings, Account security, and back up your wallet with a recovery phrase. Write it down once and keep it safe, since it is never stored by Nαn. You can also add Google to the account so you can find it again.' },
  { id: 'sec4', category: 'Security', order: 4, question: 'I lost my phone or cannot sign in.', answer: 'Sign in with the same Google account, email or passkey on a new device. If your passkey was on the lost phone and you have a recovery phrase, use it. Otherwise request live support and describe what you used to sign in.' },

  // ── Support ──
  { id: 'sup1', category: 'Support', order: 1, question: 'How do I contact Nαn?', answer: 'Open Support from the headset icon at the top of Home, next to the bell. Ask the assistant first. If it cannot solve it, check the FAQ, and if that does not help, tap Request live support. An agent replies in the same chat and you get a notification.' },
  { id: 'sup2', category: 'Support', order: 2, question: 'The app shows an error or will not load.', answer: 'Refresh the page. If the Circle PIN window did not open, allow pop-ups for nanarc.xyz and try again. If it still fails, request live support and tell us what you were doing.' },
  { id: 'sup3', category: 'Support', order: 3, question: 'My payment is pending.', answer: 'Payments on Arc usually confirm in seconds. Open Activity to see its status. If it stays pending for several minutes, request live support with the amount and time.' },
]
