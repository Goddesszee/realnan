# NAN BOT (Telegram alerts)

Sends the owner a Telegram message when something needs attention. Off until both variables are set.

## Set up
1. Telegram: message @BotFather, send /newbot, copy the token.
2. Message your new bot once (or add it to a group), then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id`.
3. Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in `.env` and in the host's environment (Vercel or Railway), then redeploy or restart.

Optional: `NAN_BOT_BIG_USD` (default 1000) and `NAN_BOT_BIG_NGN` (default 1500000) set what counts as a large move. `NAN_BOT=off` switches it off.

## What it reports
- New signup (method, masked email, shortened wallet).
- ALARM: a large money move sent through the payment partner (payouts, transfers, card top-ups, conversions), and a large deposit.
- ALERT: server errors (partner down or timing out, our key refused, unexpected errors) and partner failure events (payout failed, check rejected, card declined).

The same problem is reported once every 10 minutes, and no more than 40 messages an hour leave one server. Messages never carry PINs, tokens, card numbers, account numbers or full wallet addresses.

## Not covered
Plain wallet-to-wallet USDC or EURC sends are signed in the person's browser and never reach the server, so they cannot raise the alarm.

## Ask the bot (commands)
Only your own Telegram chat gets answers; anyone else who finds the bot gets silence. Commands only read: they cannot move money or show keys, PINs or full addresses.

| Command | Answer |
|---|---|
| `/status` | Scans the whole app now: website, Arc network, Circle, the payment partner and its key, storage, partner webhooks, and the keys NAN needs (wallets, email, AI, push). Failures first. |
| `/network` | Network and partner health with response times. |
| `/errors` | The latest errors and alerts. |
| `/money` | The latest large money moves. |
| `/users` | Signups today, this week and in total (counted since NAN BOT started). |
| `/proxim` | Payment partner mode and compliance tier. |
| `/about` | What NAN is and what it can do. |

## Automatic scans
- On a server that stays running (Railway): every 15 minutes in production. It is silent while all is well, reports a new failure once, and says when it recovers. `NAN_BOT_SCAN=off` turns it off.
- On Vercel: once a day, a full report (`vercel.json` cron). Faster schedules need a paid Vercel plan.
- Set `CRON_SECRET` on Vercel so only Vercel's cron can start the daily scan.
- `NAN_SITE_URL` (default `https://nanarc.xyz`) is the address the website check opens.

## Connect the bot to the live site (once)
After deploying: `bun run scripts/nanbot-setup.ts https://your-live-site`. Telegram can then deliver your messages to `/api/nanbot`.

## Update (28 Dec 2026): everything at once, and questions in plain words
- **Daily update:** once a day (Vercel: 07:00 UTC from the cron; Railway or any server that stays up: at `NAN_BOT_DIGEST_HOUR`, UTC, default 7, sent once even with several servers) NAN BOT sends users (total, new, active), people with a card, money moved today and in total, support and feedback, errors and large moves in the last 24 hours, and the health of the app, with anything failing listed.
- **Ask it anything:** `/summary`, `/users`, `/cards`, `/volume`, `/support`, `/errors`, `/money`, `/network`, `/status`, `/proxim`, `/about`, or just write a question ("how many users have cards?", "did anything fail today?", "how much moved today?"). Questions it can match are answered from NAN's own figures. Anything else goes to the AI assistant when `OPENAI_API_KEY` or `GROQ_API_KEY` is set, which is given only the figures above (no emails, addresses or keys) and says so when the answer is not in them.
- **Only you:** answers go only to `TELEGRAM_CHAT_ID`. Nothing here can move money or change a setting.
- **Users with a card:** the admin Overview shows "Users with a card" (with cards in total and the personal and business split). It counts the cards made through NAN from the saved partner records, a person with cards on both accounts counts once, closed cards are removed, and the figure is kept for five minutes.

## Update (29 Dec 2026): everything immediately, and a check every minute
- **Instant activity.** Every verified Proxim event (deposit, withdrawal, payout, off-ramp, card, identity check, account, checkout, invoice, compliance request) and every money move through the partner, of any size, is sent to Telegram the moment it happens ("Activity ..." and "Money move"). Large moves and failures keep their ALARM and ALERT messages. A delivery Proxim sends again is reported once. Messages carry amount, currency, rail, status, a short account id and a shortened reference, never a name, PIN, token, card or account number. `NAN_BOT_ACTIVITY=off` switches the activity feed off.
- **Hourly cap** is now 200 messages (was 40). `NAN_BOT_HOURLY_CAP` changes it.
- **Check every minute** on a server that stays up (Railway or local, in production): the health scan runs every 60 seconds (`NAN_BOT_SCAN_SECONDS`, at least 30). It is silent while all is well and reports a new failure once.
- **On Vercel** the activity feed is instant (it runs from Proxim's webhooks), but the scan is still once a day: Vercel's free plan only runs daily scheduled jobs. A per-minute scan there needs a paid Vercel plan or the Railway server.
- **Not covered:** plain wallet-to-wallet sends are signed in the person's browser and never reach the server.

## Proxim change watch (29 Dec 2026)
Once an hour (a server that stays running) or once a day (the daily scan on a host with cron only), NAN BOT reads Proxim's public pages: the OpenAPI spec (`/api/v1/openapi.json`), the fee schedule (`/api/v1/fees`) and the nine guides. It keeps the last look in Redis (`nanbot:proxim:snapshot`) and sends **"Proxim changed"** when something differs: new or removed API calls, new or removed webhook events, a changed price (named with the old and new value), an edited or new guide, or a new API version. The first look only saves a baseline. A page that cannot be read never counts as a removal (the check fails quietly). Code: `api/_proxim-watch.ts`, started from `scanAndReport` and `sendDigest`. `bun run proxim:check` shows what it can read. After a message, read the guide it links and run `bun run proxim:check`.

## Account opening watch (29 Dec 2026)

NAN BOT messages the owner whenever an account is opened or fails to open (`api/_account-watch.ts`, called from `global-account-open` and `naira-account` in `api/_proxim-customer.ts`).

- **Opened:** "Account opened (GBP)" with the account type (Personal or Business, and global or dedicated naira), the customer's name, email, phone, country and identity check status, a short wallet and the Proxim id, the bank and last four digits of the new account, and the fees the person agreed to.
- **Not opened:** "Account NOT opened (GBP)" with the same customer details, then the error type (partner busy, identity check not approved, customer not found, timeout, read-only linked account, opening fee not covered, and so on), the message and HTTP code, and a short list of possible reasons.
- The same failure for the same person is sent once every five minutes. Full account numbers, PINs and tokens are never sent. The message carries the customer's name, email and phone, so keep the Telegram chat private.
- Needs `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`; does nothing without them or with `NAN_BOT=off`.
