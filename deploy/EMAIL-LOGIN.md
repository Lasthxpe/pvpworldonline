# Email login on the sandbox

The game keeps a character on its current device automatically. Players can link an email in Settings without a confirmation message. Logging in on another device requires a one-time email code.

Email delivery is currently unconfigured. Linking still works; the UI explicitly says cross-device login is unavailable until delivery is connected. No codes are logged or exposed to players through the API.

To enable delivery:

1. Create a Resend account and add `pvpworld.online` as a sending domain.
2. Add the exact verification records provided by Resend in Cloudflare DNS. Do not replace nameservers or existing records.
3. Create a sending API key. Put it directly into `deploy/.env`; do not commit it or paste it into chat.
4. Set:

```dotenv
RESEND_API_KEY=your_private_key
EMAIL_FROM=PvP World <login@pvpworld.online>
```

5. From the `deploy` directory, apply the environment change:

```powershell
docker compose up -d --force-recreate game
```

6. Link an address on a test character, open the site in a private browser, request a code, and enter it. Keep the original browser open while checking.

Codes expire after 10 minutes, accept at most five guesses, work once, and cannot be requested more than once per minute per address. New codes invalidate older ones. Existing character cookies and progress are preserved.

API integration reference: https://resend.com/docs/api-reference/emails/send-email
