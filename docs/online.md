# Put the site online from your own computer

For a small test with invited players, a Windows computer is enough. A free [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/) links it to your domain with HTTPS, without opening your internet box or showing your home address on the internet. For more families, use [a server](hosting.md).

The site is offline while the computer is off, asleep or without internet. The accounts of the players are on that computer, so keep Windows up to date and lock the session.

## Prepare the domain, once

1. Turn **DNSSEC** off where you bought the domain, and wait until it is really off. Changing the name servers too early makes the domain unreachable.
2. Create a free Cloudflare account and add the domain with the Free plan. In the list of records, delete the A and AAAA records of the domain and of `www`. Keep the MX records, which are for email.
3. Where you bought the domain, replace its name servers with the two that Cloudflare shows. Cloudflare writes to you when it is ready.
4. Copy `deploy/.env.example` to `deploy/.env` and fill in `DOMAIN`, `OWNER` and `CONTACT`.

## Start

```
powershell -ExecutionPolicy Bypass -File online.ps1
```

The first time, it downloads Cloudflare's program, and a browser page asks which domain this computer may use. Leave the window open: the site is online until you press Ctrl+C. The computer does not fall asleep by itself in the meantime, but closing the lid of a laptop can still do it.

Add `local` to try everything on this computer without the tunnel: `online.ps1 local`.

## Invite somebody

```
powershell -ExecutionPolicy Bypass -File online.ps1 invite "Family of Zoe" --players 3 --days 30
```

The other tools of [the hosting guide](hosting.md#other-tools) work in the same way, for example `online.ps1 admin <name>` or `online.ps1 backups`.

## What is where

Everything is in `data/online`, which git ignores: the accounts in `site.db`, the last 14 daily copies in `backups`, and `tunnel.json`, which is the key of the tunnel. Never share that folder. It is apart from the accounts that `start.ps1` uses.

The copies are on the same disk, so copy them elsewhere too, and delete those after 14 days, as the privacy page promises.

To move to a server later, put the newest copy back there with `restore`.
