# BLACKWALL//OPERATOR

Near-live "operator" view of the DC205 Blackwall Trilogy CTF: who is hitting what, with which
tool, and when a box cracks. Ed watches the wire and heckles.

```
node operator/server.js        # mock mode, http://127.0.0.1:4205
cd operator; npm test          # normalizer tests
```

Node 21.7+ and nothing else: no install step, no dependencies. Fonts come from Google Fonts and
fall back to system monospace offline.

## What is on screen

- **Operators**: one pixel critter per player (generated from their id), ranked by heat, with
  status, IP, current box, last tool and a 54 second activity sparkline. Click one to focus.
- **Arena**: the boxes (HUB, ACT 1 to 3, unmapped hosts). Every request is a packet crossing the
  Blackwall from a diver to a box. ICE drains on exploit attempts and regrows.
- **The Wire**: the live feed. Floods from one diver collapse into a single counting line.
- **Stamps**: `SQLMAP DETECTED` (from the user agent), `FUZZER DETECTED` (20 or more 404s in 5
  seconds from one player, whatever the user agent; tune with `SCAN_RATE`), `NOSQLI ATTEMPT`, `NOSQLI LANDED?` (signature plus a non-error
  answer; a hint, not proof).
- **Flares**: the Bazaar's datamosh flare fires on `BOX POPPED` (origin 5xx) and `BOX DOWN`
  (origin flips from answering to 0/502/503/504). The matrix rain changes colour and speed too.
- **Console** (bottom left): `help`, `focus <name>`, `all`, `who`, `flare [text]`, `rain`, `bang`, `clear`.

## Data sources

`server.js` reads one source, normalizes each event (`lib/normalize.js`) and streams it to the
browser over SSE. Config is env only (`.env`, see `.env.example`); nothing is hardcoded.

| SOURCE | What it does | Needs |
|---|---|---|
| `mock` (default) | Fake players emitting raw Traefik lines through the real pipeline | nothing |
| `ngsiem` | Polls the NG-SIEM search API (`/humio/api/v1/repositories/<repo>/queryjobs`) every 4s over a rolling 120s window, dedupes on `@id` | `FALCON_CLIENT_ID`, `FALCON_CLIENT_SECRET`, `FALCON_BASE_URL` (NG-SIEM scope) |
| `tail` | Tails the Traefik JSON access log, locally or via `ssh` | `TAIL_FILE`, plus `TAIL_SSH=user@host` with key auth |

The normalizer takes parser fields when present (`client.ip`, `ctf.tool`, `ctf.player`, `ctf.act`,
`traefik.origin.status`, ...) and otherwise derives them from the raw Traefik fields with the same
rules as `custom-DC205-Traefik` v1.3.0. So it works today on v1.2.0, on v1.3.0, and on a raw tail.

## Player handles

Copy `players.example.json` to `players.json` (gitignored) and map player id (the `p...` label in
the instance host) or client IP to a handle. Entries left blank keep their generated name. The
file is re-read on every browser connect, so edit it and refresh the page.

## Known limits

- NG-SIEM mode is verified against the live tenant (2026-11-28). Expect a few seconds of ingest
  lag on top of the poll interval.
- It keeps the newest 1000 events per poll, so a heavy scanner flood is sampled, not complete.
- Acts light up when the event says which act it is (`ctf.act`, "act1" in the router/host/path,
  or `ACT_MAP`). Otherwise traffic goes to a box named after the service role (live services are
  `bw-p<player>-<role>`, so `HUB`), or to `???` when Traefik had no router for the request.
- Players behind one shared NAT IP are told apart on their instance hosts, but their hub/platform
  hits go to whichever of them was seen last on that IP.
- POST bodies are not in the access log, so body-only exploits show as plain requests.
- No auth on the dashboard itself. Keep `HOST=127.0.0.1`, or put it behind something before
  exposing it. Use `SPOILER_SAFE=1` on a projector.
