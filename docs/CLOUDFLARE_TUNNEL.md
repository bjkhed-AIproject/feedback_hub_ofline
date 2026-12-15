# Public HTTPS with a Cloudflare Tunnel

A Cloudflare Tunnel gives FeedbackHub a secure `https://` address on the
internet without opening any port on your router. Customers can then scan QR
codes from anywhere, and Google sign-in works. The tunnel is free; you need a
domain name on Cloudflare (about $10 a year), because the address must never
change once QR codes are printed.

## One-time setup

1. **Domain.** Buy one (Cloudflare Registrar sells at cost), or move an existing
   one to Cloudflare DNS. Create a free Cloudflare account if you have none.
2. **Tunnel.** In the Cloudflare dashboard, open Zero Trust, then Networks,
   then Tunnels, and create a tunnel of type *Cloudflared*. Choose Docker as the
   environment and copy the token from the command it shows (the long value
   after `--token`). Do not run that command.
3. **Public hostname.** In the same tunnel, add a public hostname, for example
   `feedback.yourdomain.com`, with service type `HTTP` and URL `frontend:80`.
4. **Settings on this computer** (PowerShell; the token is a secret, never put
   it in a file that is committed):

   ```powershell
   [Environment]::SetEnvironmentVariable('TUNNEL_TOKEN', '<token from step 2>', 'User')
   [Environment]::SetEnvironmentVariable('FRONTEND_URL', 'https://feedback.yourdomain.com', 'User')
   ```

5. **Start it** from a new terminal in the project folder:

   ```powershell
   docker-compose up -d
   docker-compose --profile tunnel up -d --no-deps tunnel
   docker-compose logs tunnel
   ```

   The log should show `Registered tunnel connection`. Then open
   `https://feedback.yourdomain.com`.

6. **Download the QR codes again**; they now carry the HTTPS address. Codes
   printed with an older address keep pointing there.
7. **Google sign-in** (optional): in Google Cloud Console, add
   `https://feedback.yourdomain.com/auth/callback` as an authorised redirect URI.

## Good to know

- The tunnel restarts with Docker, but this computer must be on.
- `--no-deps` starts only the tunnel. Without it, Docker may recreate the other
  containers, which is fine only from a terminal where your settings are loaded.
- Rate limits apply to each visitor: nginx reads the visitor's address from
  Cloudflare's `CF-Connecting-IP` header, and trusts it only from the tunnel.

## Temporary test address

`docker-compose --profile quick-tunnel up -d --no-deps quick-tunnel` starts a
tunnel with a random `trycloudflare.com` address, shown by
`docker-compose logs quick-tunnel`. It needs no account, changes on every
restart and is only for testing: never print QR codes for it. On 15 Dec 2026
such addresses connected but were not published by Cloudflare, so they may not
work at all.
