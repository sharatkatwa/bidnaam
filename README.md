# bidnaam

## Run BidArena locally

Start MongoDB on 127.0.0.1 port 27017. Keep the JWT secrets configured in
`server/.env`. Run these commands from the repository root in separate terminals.

```sh
cd server
npm run dev:local
```

```sh
cd client
npm run dev -- --port 5174
```

Open http://localhost:5174. Vite proxies API and Socket.IO traffic to port 3000.
The local database starts empty and is separate from Atlas. Register a local
account and create an auction to see listings. To use the configured MongoDB
URI instead, run `npm run dev` in the server directory.

## Reset links and testing

With `dev:local` and no SMTP host, reset links are written to the ignored
`server/.local-mail/` directory for development. Keep these files private.
Links expire in 15 minutes and can only be used once. Set `CLIENT_URL`
to the frontend origin if it differs from http://localhost:5174.

For hosted email delivery set `CLIENT_URL`, `SMTP_HOST`, `SMTP_PORT`,
`SMTP_FROM` and, if required, `SMTP_USER` and `SMTP_PASS` on the server.
Use port 465 for implicit TLS or 587 for STARTTLS.

Install both client and server dependencies with `npm ci` in each directory.
With local MongoDB running, use `npm test` in server. The integration
test uses a disposable local database and captures reset email in memory.
Run `npm run lint` and `npm run build` in client.
