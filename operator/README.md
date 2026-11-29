# BLACKWALL//OPERATOR

Near-live "operator" view of the DC205 Blackwall Trilogy CTF: who is hitting what, with which
tool, and when a box cracks. Ed watches the wire and heckles.

```
node operator/server.js                # uses operator/.env; mock mode if there is none
node operator/server.js SOURCE=mock    # force the simulation (arguments beat .env)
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
- **Console** (bottom left): `help`, `focus <name>`, `all`, `who`, `sound`, `flare [text]`, `rain`, `bang`, `clear`.
- **Sound**: chiptune blips per packet, a klaxon on box down, a jingle on a flag. Off by default;
  click `SOUND OFF` in the header (browsers need that click before they allow audio).
- **Flags**: with `CTFD_URL` + `CTFD_TOKEN` set, solves show as `FLAG CAPTURED` stamps and the first
  solve of each challenge fires a `FIRST BLOOD` flare. A solve is tied to a diver when the CTFd
  user name equals their handle in `players.json`.
- **Kill chain** on each card. On NG-SIEM each light is one of the real `Blackwall CTF - *`
  correlation rules, in attack order, lit only when that rule fires for that player:
  `G` invite-gate brute force, `D` content-discovery scan, `N` NoSQL injection, `V` vault IDOR,
  `B` backup exfil, `L` login brute force, `O` operator console, `X` sysop RCE probe, `+` any other
  rule with the prefix, then the flag. A hit also stamps `RULE FIRED` and lands in the player card.
  Hits are read from `xdr_indicatorsrepo` (trigger events joined to their matched events by
  `Ngsiem.detection.id`), so they trail the traffic by the rule schedule (5 to 15 minutes).
  In mock, tail and replay modes the lights fall back to local heuristics: `R S A X P`.
- **Badges**: `1ST` (first blood), `LOUD` (most scanner traffic), `GHOST` (exploits with no scanner
  noise), `KICKER` (first to pop or drop a box), `OWL` (active before 05:00).
- **Moods**: critters wear a hard hat while scanning, sweat while brute forcing a login, put on
  shades after a pop, wear a crown for a minute after a flag, and sleep when idle.
- **Player card**: focus a diver to open their card with tools, boxes, tricks and recent events.
- **Rivalry**: `OVERTAKE` and `NEW LEADER` stamps for the top three, `TURF WAR` when two divers work
  the same box within 10 seconds.
- **Hot paths** under the feed (hidden in spoiler-safe mode), an idle screensaver where Ed doodles
  after a quiet minute, and a cheat code.

## Settings and effects

Click `SETTINGS` in the header (or type `settings` in the console) for a screen of switches, one
per feature and effect. Choices are saved in the browser. Three presets: `ALL ON`, `CALM` (the
projector-friendly set: data, packets and stamps, none of the heavy motion) and `ALL OFF`. The
same presets are `fx high`, `fx low` and `fx off` in the console. A browser set to reduced motion
starts on the calm set.

The effects, each with its own switch:

- **Box damage**: a box's ASCII art rots and cracks as its ICE drops, sparks fly on hits, and a
  popped box shows a skull for a few seconds.
- **Reactive Blackwall**: the wall ripples where each packet crosses, bulges under a flood and
  tears when an exploit goes through.
- **Packet personalities**: scans are sprays of dots, login brute force is a fast straight stream,
  exploits are slow comets in the player's colour. A rule hit throws a red bolt from the box back
  to the player.
- **Critter runs**: on a landed exploit or a pop the critter runs to the box and dances; if the box
  goes down it gets zapped.
- **CRT effects**: shake on a pop, colour split on a landed exploit, static and a picture roll on
  box down, a degauss wobble when it comes back.
- **Heat atmosphere**: the tint drifts green to amber to magenta and the rain speeds up as events
  per minute climb.
- **Rain words**: tool names, tricks, handles and paths spell themselves down the matrix rain.
- **Ed's doodles**: hand-drawn circles, arrows and notes on the leader, the loud ones and the busted.
- **Pop-up windows**: a `WANTED` poster for a new leader, a `BUSTED` mugshot for a rule hit.
- **Boot sequence**: a fake BIOS intro on page load (click or press a key to skip).
- **Timeline**: a strip along the bottom showing the session as heat, with ticks for flags (cream),
  rule hits (white) and pops or box downs (red). Hover for the time.
- **Podium**: type `podium` in the console for the closing-ceremony screen with the top three.

`public/fx.js` holds all of this and talks to `public/app.js` only through the `window.BW` bus.

## Data sources

`server.js` reads one source, normalizes each event (`lib/normalize.js`) and streams it to the
browser over SSE. Config is env only (`.env`, see `.env.example`); nothing is hardcoded.

| SOURCE | What it does | Needs |
|---|---|---|
| `mock` (default) | Fake players emitting raw Traefik lines through the real pipeline | nothing |
| `ngsiem` | Polls the NG-SIEM search API (`/humio/api/v1/repositories/<repo>/queryjobs`) every 4s over a rolling 120s window, dedupes on `@id` | `FALCON_CLIENT_ID`, `FALCON_CLIENT_SECRET`, `FALCON_BASE_URL` (NG-SIEM scope) |
| `tail` | Tails the Traefik JSON access log, locally or via `ssh` | `TAIL_FILE`, plus `TAIL_SSH=user@host` with key auth |
| `replay` | Loops a `RECORD_FILE` capture at `REPLAY_SPEED` (default 10x) | `REPLAY_FILE` |

The normalizer takes parser fields when present (`client.ip`, `ctf.tool`, `ctf.player`, `ctf.act`,
`traefik.origin.status`, ...) and otherwise derives them from the raw Traefik fields with the same
rules as `custom-DC205-Traefik` v1.3.0. So it works today on v1.2.0, on v1.3.0, and on a raw tail.

## Surviving a restart

On a live source (`ngsiem` or `tail`) the server appends everything it shows to
`session.rec.jsonl` and reads it back on start, so a crash or restart mid-CTF keeps the
scoreboard, kill chains, flags and rule hits. A browser that connects or reloads gets the newest
`BACKLOG` events (default 50000) replayed silently, then goes live.

- Start a fresh CTF: stop the server and delete `session.rec.jsonl`.
- Turn it off: `RECORD_FILE=` (empty). Use another file: `RECORD_FILE=name.rec.jsonl`.
- The file holds player IPs and request paths. `*.rec.jsonl` is gitignored; keep it that way.
- Whatever happened while the server was down is only recovered as far as the source looks back
  (`NGSIEM_LOOKBACK_S`, 120 seconds by default; rule hits 30 minutes).

## Player handles

Copy `players.example.json` to `players.json` (gitignored) and map player id (the `p...` label in
the instance host) or client IP to a handle. Entries left blank keep their generated name. The
file is re-read on every browser connect, so edit it and refresh the page.

## AI and agent tracking

Each event is labelled with who is driving, from the user agent: `browser`, `script` (curl,
python-requests, Go, node and friends), `headless` (Playwright, Puppeteer, HeadlessChrome),
`scanner`, or `ai`.

- **Declared AI** (`AI` badge, "AI AGENT" stamp): the user agent names an AI product or agent
  framework (Claude-User, ChatGPT-User, GPTBot, Perplexity, browser-use, langchain and so on).
  This is a fact, but only for agents that announce themselves.
- **Agentic loop guess** (`BOT?` badge, "AGENTIC LOOP?" stamp): a script or headless client that
  keeps an act, think, act rhythm, meaning `AGENT_STEPS` (default 10) requests in a row each 2 to
  60 seconds after the last. A person hand-typing curl at a steady pace trips it too, hence the
  question mark.

The header `ai` stat counts divers with either label, and the player card shows it on the
`driver` line. An agent that spoofs a browser user agent and drives a real browser is invisible
to both.

To track it in NG-SIEM as well, save this as a correlation rule named `Blackwall CTF - AI agent
user agent` (the dashboard picks up any rule with that prefix, and this one lights the `A` on the
kill chain):

```
#Vendor="traefik" #event.dataset="traefik.access"
| user_agent.original=/\b(claude|anthropic|chatgpt|gptbot|oai-searchbot|openai|perplexity|gemini|google-extended|mistralai|deepseek|grok|manus|devin|browser-use|langchain|llamaindex|crewai|autogpt|cursor|aider|copilot|pentestgpt|hexstrike|xbow)|headlesschrome|playwright|puppeteer|selenium/i
| groupBy([url.domain, source.ip, user_agent.original], function=count(as=hits))
```

And to see what is really hitting the CTF, so the list above can be tuned:

```
#Vendor="traefik" #event.dataset="traefik.access"
| groupBy([user_agent.original], function=[count(as=hits), count(source.ip, distinct=true, as=ips)])
| sort(hits, limit=50)
```

## Known limits

- NG-SIEM mode is verified against the live tenant (2026-11-28). Expect a few seconds of ingest
  lag on top of the poll interval.
- It keeps the newest 1000 events per poll, so a heavy scanner flood is sampled, not complete.
- Acts light up when the event says which act it is (`ctf.act`, "act1" in the router/host/path,
  or `ACT_MAP`). Otherwise traffic goes to a box named after the service role (live services are
  `bw-p<player>-<role>`, so `HUB`), or to `???` when Traefik had no router for the request.
- Players behind one shared NAT IP are told apart on their instance hosts, but their hub/platform
  hits go to whichever of them was seen last on that IP.
- Rules that group by `source.ip` (the brute force and discovery rules) report an IP, not a host,
  so those hits go to the player last seen on that IP.
- POST bodies are not in the access log, so body-only exploits show as plain requests.
- The CTFd solve feed is written against the documented API and exercised only through the mock;
  it has not been run against the live CTFd.
- No auth on the dashboard itself. Keep `HOST=127.0.0.1`, or put it behind something before
  exposing it. Use `SPOILER_SAFE=1` on a projector.
