# The Nαn sign-in code email (Circle Console)

The email that says "… is your NAN login code" is sent by Circle, with the wording saved in the Circle Console, not in this code.
To change it: Circle Console, Wallets, User Controlled, Configurator, Authentication Methods, Email. There you can change the
from name, the subject and the message body.

Circle only knows the email address, not the person's name, so the greeting there is "Hi there,".

## Before you paste (important)

- `[CODE]` below is NOT a real value. Open your current template in the Console, find the spot where the code appears
  (the text that becomes QPK-307366 in the email), and put that exact text where this file says `[CODE]`. Do not send the email with `[CODE]` in it.
- Circle's email keeps images, links and simple formatting, but it removes styling such as colored boxes. So this template uses plain tags.
- Two images are used. They are hosted at `https://nanarc.xyz/email-logo.png` (the small blue Nαn wordmark, top left) and
  `https://nanarc.xyz/email-banner.png` (the full-width Nαn blue banner with the watermark and "Borderless payment"). They are the files in `public/`
  and only show after the app is deployed.

## Subject

`[CODE] is your Nαn code`

## Message body (HTML)

```html
<p><img src="https://nanarc.xyz/email-logo.png" width="84" alt="Nαn" style="display:block;border:0;"></p>
<p><img src="https://nanarc.xyz/email-banner.png" width="100%" alt="Nαn, Borderless payment" style="display:block;border:0;width:100%;height:auto;"></p>
<p>Hi there,</p>
<p>Use this code to continue in Nαn. It works for 10 minutes.</p>
<p><b style="font-size:28px;letter-spacing:4px;">[CODE]</b></p>
<p>Never share this code. Nαn will never ask you for it. If you did not ask for it, you can ignore this email.</p>
<p>Questions? Write to us at <a href="mailto:zara@nanarc.xyz">zara@nanarc.xyz</a>.<br>Nαn · <a href="https://nanarc.xyz">nanarc.xyz</a></p>
```

## The emails the app sends itself

Account email checks, invoice alerts and receipts use the same look (`api/_emails.ts`): the small wordmark at the top left, the full-width banner,
"Hi <name>,", the message, and the support address at the bottom.
