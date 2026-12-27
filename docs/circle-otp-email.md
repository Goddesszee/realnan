# The Nαn sign-in code email (Circle Console)

The email that says "… is your NAN login code" is sent by Circle, with the wording saved in the Circle Console, not in this code.
To change it: Circle Console, Wallets, User Controlled, Configurator, Authentication Methods, Email. There you can change the
from name, the subject and the message body.

Circle only knows the email address, not the person's name, so the greeting there is "Hi there,".

## The two placeholders Circle fills in

These come from Circle's own default template in the Console. Keep them exactly as written, with the double curly braces:

- `{{code}}` is the sign-in code.
- `{{expiry_long}}` is how long the code works, written in words.

Circle's email keeps images, links and simple formatting, but it removes styling such as colored boxes. So this template uses plain tags.
The banner is `https://nanarc.xyz/email-banner.png` (the file in `public/`). It only shows after the app is deployed.

## Subject

`{{code}} is your Nαn code`

(If the subject field in the Console already shows a different placeholder for the code, keep that one.)

## Message body (HTML)

```html
<p><img src="https://nanarc.xyz/email-banner.png" width="100%" alt="Nαn, Borderless payment"></p>
<p>Hi there,</p>
<p>Use this code to continue in Nαn. It works for {{expiry_long}}.</p>
<p><b style="font-size:28px;letter-spacing:4px;">{{code}}</b></p>
<p>Never share this code. Nαn will never ask you for it. If you did not ask for it, you can ignore this email.</p>
<p>Questions? Write to us at <a href="mailto:zara@nanarc.xyz">zara@nanarc.xyz</a>.<br>Nαn · <a href="https://nanarc.xyz">nanarc.xyz</a></p>
```

## The emails the app sends itself

Account email checks, invoice alerts and receipts use the same look (`api/_emails.ts`): the small wordmark at the top left, the full-width banner,
"Hi <name>,", the message, and the support address at the bottom.

## The "you are verified" email

When a person's identity check goes from waiting to verified, Nαn emails them once ("You are verified on Nαn"), from "Nαn" through the same mail
setup as the code emails (Resend, or SMTP). It uses the email they gave the identity check, or else the email on their Nαn account. A person
first seen already verified is not emailed, and nobody is emailed twice. The wording and look live in `api/_emails.ts`, with the other emails.
