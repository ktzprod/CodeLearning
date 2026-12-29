# Put the site online

The site runs on one small Linux server with Docker. HTTPS, daily backups and invitations are already set up.

## Before you start

- A Linux server of your own (a VPS, not shared web hosting, which has no Docker) with at least 1 GB of memory (2 GB makes building easier), reachable on ports 80 and 443, with [Docker](https://docs.docker.com/engine/install/).
- A domain name whose A record (and AAAA record, if the server has IPv6) points to the server, and the same records for `www`, which leads visitors to the short address.
- The privacy page read by somebody who knows the law for children's data.

## Start

```
git clone https://github.com/ktzprod/codelearning.git
cd codelearning/deploy
cp .env.example .env      # then fill it in
docker compose up -d --build
```

The site is then on `https://your-domain`. Caddy asks for the certificate at the first start, so the domain must already point to the server.

## Invite somebody

```
docker compose exec site python -m app.manage invite "Family of Zoe" --players 3 --days 30
```

Give the code to the **parent or teacher**, not to the child: they must read the privacy page together. `invites` shows all codes, and `cancel-invite` stops one.

## Other tools

`docker compose exec site python -m app.manage <command>`, with `--help` for the details:

| Command | What it does |
| --- | --- |
| `reset-password <name>` | Gives a learner a new password |
| `admin <name>` | Opens and completes everything for somebody. `--off` undoes it |
| `export <name>` | Shows everything stored about a learner, when a parent asks |
| `delete <name>` | Deletes a learner, when a parent asks |
| `backup`, `backups` | Makes a copy now, shows all copies |
| `restore <file>` | Puts a copy back. The database of before is kept next to it |

After a restore, delete again the accounts that were deleted since that copy.

## Backups

The `daily` service makes a copy every day, checks that it can be read, and keeps the last 14. They are on the **same disk**, so copy them to another computer too, for example every week:

```
docker compose cp site:/data/backups ./backups
```

Delete those copies after 14 days as well, because the privacy page promises it.

## Know when something is wrong

`https://your-domain/api/health` answers `"ok": true`, and `"backup": "fresh"` while the daily copies work.

The GitHub workflow `watch.yml` looks at it every hour, and GitHub sends you an email when it fails. To turn it on, open the repository on GitHub, then Settings, Secrets and variables, Actions, Variables, and add `SITE_URL` with the address of the site. `docker compose logs site` shows errors.

## Update

```
git pull
docker compose up -d --build
```

Keep the server itself up to date too, for example with `unattended-upgrades` on Debian or Ubuntu, and allow SSH with keys only.
