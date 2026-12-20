# Self-Hosting the Private Alpha

This setup is for a small, trusted private alpha. It is not a public production
service. Use a fresh server, a domain you control, and Docker Compose v2.

## Before you start

- Point your domain's DNS record at the server.
- Allow inbound TCP ports 80 and 443 only.
- Install Docker Engine with the Compose plugin.
- Clone this repository at the reviewed release commit.

## Configure and start

Create a local `.env` file that is never committed:

```text
ANTIX_DOMAIN=antix.example.com
DATABASE_PASSWORD=generate-a-long-random-value
```

Then run:

```sh
docker compose config
docker compose build --pull
docker compose up -d
docker compose ps
curl --fail https://antix.example.com/health
curl --fail https://antix.example.com/ready
```

Caddy obtains and renews TLS automatically after DNS points to the server. The
database and relay are not published directly. Only the HTTPS gateway is public.

## First phone walkthrough

1. Open the HTTPS address on the phone and install the PWA if desired.
2. Start the desktop worker locally with one allowlisted workspace.
3. Pair by scanning the one-time QR code and verify both six-digit codes match.
4. Create a fake-agent session first. Send a harmless prompt, inspect its
   output, test an approval, inspect the diff, cancel, and use emergency stop.
5. Only then enable the pinned Codex adapter version described in the adapter
   guide.

## Upgrade

Back up first, fetch the reviewed commit, rebuild, and apply migrations through
the one-shot `migrate` service. Never edit an applied migration in place.

```sh
docker compose build --pull
docker compose up -d
docker compose ps
```

See the rollback and backup guides before inviting a tester.
