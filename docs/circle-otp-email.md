# The Nαn sign-in code email (Circle Console)

The email that says "… is your NAN login code" is sent by Circle, with the wording saved in the Circle Console, not in this code.
To change it: Circle Console, Wallets, User Controlled, Configurator, Authentication Methods, Email. There you can change the
from name, the subject and the message body.

Circle only knows the email address, not the person's name, so the greeting there is "Hi there,".
Where this template says `[CODE]`, put the code variable that your current Console template already uses for the code.
Do not type a variable name from memory: copy the existing one.

The logo is hosted at `https://nanarc.xyz/email-logo.png` (the blue Nαn watermark with "Borderless payment" on a transparent background, from `public/email-logo.png`).

## Subject

`[CODE] is your Nαn code`

## Message body (HTML)

```html
<div style="font-family:'DM Sans',Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;padding:28px 20px 36px;color:#1A1A2E;font-size:15px;line-height:1.6;">
  <img src="https://nanarc.xyz/email-logo.png" width="92" alt="Nαn" style="display:block;border:0;height:auto;width:92px;margin:0 0 28px;">
  <p style="margin:0 0 16px;">Hi there,</p>
  <p style="margin:0;">Use this code to continue in Nαn. It works for 10 minutes.</p>
  <div style="margin:22px 0;">
    <span style="display:inline-block;background:#EAF0FE;border-radius:12px;padding:14px 24px;font-size:32px;font-weight:700;letter-spacing:0.14em;color:#1259F5;">[CODE]</span>
  </div>
  <p style="margin:0;color:#5B6475;">Never share this code. Nαn will never ask you for it. If you did not ask for it, you can ignore this email.</p>
  <p style="margin:28px 0 0;padding-top:20px;border-top:1px solid #E6EAF1;font-size:13px;color:#5B6475;">
    Questions? Write to us at <a href="mailto:zara@nanarc.xyz" style="color:#1259F5;text-decoration:none;">zara@nanarc.xyz</a>.<br>
    Nαn · <a href="https://nanarc.xyz" style="color:#5B6475;text-decoration:none;">nanarc.xyz</a>
  </p>
</div>
```

The support address below is the one in `src/lib/contact.ts`.

## The emails the app sends itself

Account email checks, invoice alerts and receipts use the same look (`api/_emails.ts`): the small blue logo, "Hi <name>,", the message,
and the support address at the bottom.
