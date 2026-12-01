<div align="center">

<img src="docs/images/dashboard.png" width="900" alt="The Blackwall 0P3R4T0R dashboard in simulation mode: the DC205 crest in the header, a roster of pixel critters on the left with the CTF leaderboard first and scanners below it, the scoreboard, BBS and website boxes behind the Blackwall with Ed's shift log, TV and sticky notes under them, the three acts stacked in a red IN SCOPE zone, the live request feed on the right, and news, football and stock tickers along the bottom">

# BLACKWALL//0P3R4T0R

**A live "operator" view of the DC205 Blackwall Trilogy CTF: who is hitting what, with which tool, and the moment a box cracks.**

![Node](https://img.shields.io/badge/node-%E2%89%A5%2021.7-5FA04E?logo=nodedotjs&logoColor=white)
![Dependencies](https://img.shields.io/badge/dependencies-0-success)
![Data](https://img.shields.io/badge/data-CrowdStrike%20NG--SIEM-E01F3D)
![Flags](https://img.shields.io/badge/flags-CTFd-2B6CB0)
![Tests](https://img.shields.io/badge/tests-node%3Atest-informational)
![Built for](https://img.shields.io/badge/built%20for-DC205-39FF14)

[Quick start](#-quick-start) · [What is on screen](#-what-is-on-screen) · [Going live](#-going-live) · [Console](#-console) · [Operator life](#-operator-life) · [Event day](#-event-day) · [Credits](#-credits)

</div>

---

The Blackwall Trilogy is DC205's web CTF, built by Lamp. Each player gets their own instances behind Traefik, and every request lands in CrowdStrike NG-SIEM.

This repo is the screen you put on the wall while they play. It reads that traffic close to live and turns it into a show: a critter per player, packets crossing the Blackwall, stamps when an exploit lands, and an operator called Ed who slowly loses the plot as the room wins.

It is one small Node server and a static page. There is no install step and nothing to build.

> [!NOTE]
> **The Blackwall Trilogy CTF was created by Lamp,** a member and Vice President of [DC205](https://www.dc205.org).
> The challenges, the world and the Bazaar pages are his. This dashboard only watches people play it.

> [!WARNING]
> **This repo contains spoilers. Keep it private.**
> The dashboard ships deliberate hints for players (a sticky note and some of the fake headlines), and they are readable in the source.

## ✨ Features

- **Live attack view.** One pixel critter per player, firing packets at the boxes they are attacking.
- **Everybody on the net.** The roster lists CTF players as a leaderboard (flags, then heat), with strangers, bots and scanners under them. One button flips it to top talkers: everyone ranked by requests in the last five minutes.
- **Real detections.** On NG-SIEM, each light on a player's kill chain is one of the real `Blackwall CTF - *` correlation rules firing for that player.
- **In scope, and not.** The three acts sit in a red `IN SCOPE` zone on the right. Everything outside it is scenery, not a target.
- **The club's own sites too.** On NG-SIEM, visitors to the DC205 BBS (telnet, SSH, finger and IRC connections, failed sessions, fail2ban bans) fire at a `BBS` box, and dc205.org web traffic (Cloudflare Logpush) at a `WWW` box. They are scenery: listed on the roster below the players, never on the leaderboard or awards, and never journaled. `BBS=0` and `WWW=0` turn them off.
- **Out of bounds.** An attack on the BBS or the website is out of scope. A known player who tries one gets a whistle, a yellow `OUT OF BOUNDS` stamp and an `OOB` badge on their roster card; a stranger from the internet gets a `TRESPASSER` stamp on the box. NG-SIEM rules named `DC205 BBS - *` and `DC205 WWW - *` raise the same calls.
- **Flags from CTFd.** Solves, first bloods and automatic player names, with a player token or an admin token.
- **AI tracking.** Spots declared AI agents by user agent, guesses at agent loops by rhythm, and keeps a humans against machines tally.
- **Survives a crash.** Everything shown is journaled to disk and restored on start, so a restart mid-event keeps the scoreboard.
- **Operator tools.** Feed search, per-event detail, per-box and per-player cards, stuck-player hints, a health strip, a debrief export and a login.
- **A room-friendly mode.** Projector mode masks how each rung was solved, per browser.
- **Plenty of colour.** Ed's morale and bank balance, three tickers, a closing podium with awards, a highlight reel and a resignation letter.
- **Everything has a switch.** Over 40 toggles on one settings screen, saved in the browser.

## 🚀 Quick start

1. **Run it.** With no configuration it starts in simulation mode with fake players.

   ```bash
   node operator/server.js
   ```

2. **Open it.** Go to <http://127.0.0.1:4205>. A fake BIOS boots, then the wire comes alive.
3. **Poke at it.** Type `help` in the console at the bottom left, or click `SETTINGS` at the top right.

You need **Node 21.7 or newer** and nothing else. Fonts come from Google Fonts and fall back to system monospace offline.

> [!TIP]
> Arguments beat the `.env` file, so `node operator/server.js SOURCE=mock PORT=4300` gives you a throwaway simulation next to a live instance.

## 🖥️ What is on screen

| Area | What it shows |
| :-- | :-- |
| **Status bar** (top) | Source and link state, Ed's bank balance, the morale meter, missed alerts, `SOUND` and `SETTINGS` |
| **Header** | Counters for divers, events per minute, scans, exploits, pops, AI-driven divers and flags, plus Ed and his speech bubble |
| **On the net** (left) | The roster: critter, status, IP, current box, tools, an activity sparkline, badges and the kill chain |
| **Arena** (middle) | The boxes behind the Blackwall. Every request is a packet from a diver to a box. ICE drains under attack |
| **The Wire** (right) | The live feed, with a filter box. Floods from one diver collapse into one counting line |
| **Footer** | Ed's console, per-box totals, a session timeline, the humans against machines tally and the health strip |
| **Tickers** (bottom) | `WIRE NEWS`, `GRIDIRON` college football scores and `MARKETS` |

Click a **diver** for their card, a **box** for who is attacking it, or a **feed line** for everything known about that request.

<div align="center">

<img src="docs/images/podium.png" width="760" alt="The closing podium: the top three critters on blocks, with awards for first blood, loudest, ghost, most AI-assisted, sharpshooter, biggest heist and kicker, and the humans against machines tally">

<sub>The closing screen. Type <code>podium</code>. Both images are from simulation mode, so every name and address in them is fake.</sub>

</div>

<details>
<summary><b>Stamps, badges and moods</b></summary>

<br>

**Stamps** call out what just happened:

| Stamp | Trigger |
| :-- | :-- |
| `SQLMAP DETECTED` and friends | A scanner named in the user agent |
| `FUZZER DETECTED` | 20 or more 404s in 5 seconds from one player, whatever the user agent (`SCAN_RATE`) |
| `NOSQLI ATTEMPT` / `LANDED?` | An attack signature in the request. `LANDED?` means the answer was not an error: a hint, not proof |
| `BOX POPPED` | The origin answered 5xx. Fires a full-screen datamosh flare |
| `BOX DOWN` | The origin stopped answering (0, 502, 503 or 504) |
| `RULE FIRED` | A real NG-SIEM correlation rule hit |
| `FLAG CAPTURED` / `FIRST BLOOD` | A solve reported by CTFd |
| `AI AGENT` / `AGENTIC LOOP?` | See [AI and agent tracking](#-going-live) |
| `OVERTAKE`, `NEW LEADER`, `TURF WAR` | Rivalry in the top three, or two divers on one box within 10 seconds |

**Badges** on a diver: `1ST` first blood · `LOUD` most scanner traffic · `GHOST` exploits with no scanner noise · `KICKER` first to break a box · `OWL` active before 05:00 · `AI` or `BOT?` · `STUCK`.

**Moods:** critters wear a hard hat while scanning, sweat while brute forcing a login, put on shades after a pop, wear a crown for a minute after a flag, and sleep when idle.

</details>

<details>
<summary><b>The kill chain lights</b></summary>

<br>

On NG-SIEM each light is one real correlation rule, in attack order, lit only when that rule fires for that player. The rule name after `Blackwall CTF - ` picks the light:

| Light | Act | Rule |
| :-: | :-: | :-- |
| `G` | 1 | Invite-gate brute force |
| `D` | 1 | Content-discovery scan |
| `N` | 1 | NoSQL operator injection |
| `V` | 1 | Dead-drop vault index exposure (IDOR) |
| `B` | 1 | Market backup or archive exfil |
| `L` | 1 | Login brute force |
| `O` | 1 | Operator (SYSOP) console access |
| `X` | 1 | Sysop command probe (RCE surface) |
| `Q` | 2 | `Act 2: GraphQL probing` |
| `T` | 2 | `Act 2: transfer race` |
| `W` | 2 | `Act 2: review posting` |
| `K` | 3 | `Act 3: API auth guessing` |
| `F` | 3 | `Act 3: case file probing` |
| `S` | 3 | `Act 3: agent site unlocked` |
| `A` | any | `AI agent user agent` (see [AI and agent tracking](#-going-live)) |
| `!` | any | Any `Abuse: ...` or `Ops: ...` rule: cheating, sharing, floods, a box in trouble. Lights red |
| `+` | any | Any other rule named `Blackwall CTF - ...` |
| `★` | | A flag |

Names that start with a family (`Act 2:`, `Act 3:`, `Abuse:`, `Ops:`) are matched first, so `Abuse: invite farming` lights `!` and not the Act 1 gate. The player card lists every rule that fired, with counts.

Hits are read from `xdr_indicatorsrepo`, joining each trigger event to its matched rows by `Ngsiem.detection.id`. The query groups them in the SIEM, so a rule that matched a thousand requests still costs one row per player. They trail the traffic by the rule's own schedule, 5 to 15 minutes.

In simulation, tail and replay modes there are no rules, so the lights fall back to local guesses: `R S A X P ★`.

</details>

## 🔌 Going live

Copy [`operator/.env.example`](operator/.env.example) to `operator/.env` and fill in what you need. Nothing is hardcoded and `.env` is gitignored.

| `SOURCE` | What it does | Needs |
| :-- | :-- | :-- |
| `mock` (default) | Fake players sending raw Traefik lines through the real pipeline | Nothing |
| `ngsiem` | Polls the NG-SIEM search API every 4 seconds over a rolling 120 second window | `FALCON_CLIENT_ID`, `FALCON_CLIENT_SECRET`, `FALCON_BASE_URL` (NG-SIEM scope) |
| `tail` | Tails the Traefik JSON access log, locally or over `ssh` | `TAIL_FILE`, plus `TAIL_SSH=user@host` with key auth |
| `replay` | Loops a recording at `REPLAY_SPEED` (default 10x) | `REPLAY_FILE` |

The normaliser uses parser fields when they exist (`client.ip`, `ctf.tool`, `ctf.player`, `ctf.act`) and otherwise derives them from raw Traefik fields with the same rules as the `custom-DC205-Traefik` parser. It works on parser v1.2.0, v1.3.0 and a raw tail.

**Optional extras**, all set in `.env`:

| Setting | What you get |
| :-- | :-- |
| `CTFD_URL` + `CTFD_TOKEN` | Flags, first bloods, the room's progress and automatic names |
| `DASH_PASSWORD` | A login prompt in the browser |
| `SPOILER_SAFE=1` | Projector masking forced on for every screen |
| `IGNORE_UA` | Drops the CTF's own bots by user agent (default `OperatorDaemon\|review-bot`) |
| `TICKER_SYMBOLS`, `NEWS_FEEDS`, `CFB`, `CFB_FAVORITES` | What the three tickers show. Empty turns that ticker's outside calls off |

<details>
<summary><b>🚩 Flags and automatic names from CTFd</b></summary>

<br>

- **An admin token** reads every correct submission in one call. This path is written against the documented API but has not been run against the live CTFd.
- **A player token** works too, and is what has been verified live. The server reads the scoreboard, then each scoring account's solves, every 30 seconds.

**Names.** CTFd does not say which instance belongs to which user, and the instance id is not derived from the name. So the server infers it: when CTFd records a solve, the one instance that was busy in the 10 seconds before it belongs to that user, and two solves that agree make a name. Divers already on screen are renamed live.

To set names by hand, copy [`operator/players.example.json`](operator/players.example.json) to `operator/players.json` and map a player id (the `p...` label in the instance host) or an IP to a handle. Anything in that file beats a guess. It is re-read on every page load.

</details>

<details>
<summary><b>🤖 AI and agent tracking</b></summary>

<br>

Each request is labelled with who is driving, from its user agent: `browser`, `script` (curl, python-requests, Go, Node and friends), `headless` (Playwright, Puppeteer, HeadlessChrome), `scanner` or `ai`.

- **Declared AI** (`AI` badge): the user agent names an AI product or agent framework, such as Claude-User, ChatGPT-User, GPTBot, Perplexity, browser-use or langchain. This is a fact, but only for agents that announce themselves.
- **Agent loop guess** (`BOT?` badge): a script or headless client that keeps an act, think, act rhythm, meaning `AGENT_STEPS` (default 10) requests in a row, each 2 to 60 seconds after the last. A person hand-typing curl at a steady pace trips it too, hence the question mark.

Every AI tool seen for a player is listed on their card. An agent that drives a real browser with a normal user agent is invisible to both checks.

To track it in NG-SIEM as well, save this as a correlation rule named `Blackwall CTF - AI agent user agent`. The dashboard picks up any rule with that prefix, and this one lights the `A`:

```
#Vendor="traefik" #event.dataset="traefik.access" #repo!="xdr_indicatorsrepo"
| user_agent.original=/\b(claude|anthropic|chatgpt|gptbot|oai-searchbot|openai|perplexity|gemini|google-extended|mistralai|deepseek|grok|manus|devin|browser-use|langchain|llamaindex|crewai|autogpt|cursor|aider|copilot|pentestgpt|hexstrike|xbow)|headlesschrome|playwright|puppeteer|selenium|phantomjs/i
| groupBy([source.ip, url.domain, user_agent.original], function=count(as=Hits))
| Hits >= 5
```

Keep `url.domain` (or `source.ip`) in a rule's output: it is how a hit is pinned on a diver. Exclude `xdr_indicatorsrepo`, because matched events are copied there and would be counted twice on the next run.

And to see what is really hitting the CTF, so that list can be tuned:

```
#Vendor="traefik" #event.dataset="traefik.access"
| groupBy([user_agent.original], function=[count(as=hits), count(source.ip, distinct=true, as=ips)])
| sort(hits, limit=50)
```

</details>

<details>
<summary><b>💾 Surviving a restart</b></summary>

<br>

On a live source the server appends everything it shows to `operator/session.rec.jsonl` and reads it back on start. A browser that connects or reloads gets the newest `BACKLOG` events (default 50,000) replayed silently, then goes live.

- **Start a fresh event:** stop the server and delete `session.rec.jsonl`.
- **Turn it off:** `RECORD_FILE=` (empty).
- **Privacy:** the file holds player IPs and request paths. `*.rec.jsonl` is gitignored. Keep it that way.
- **Gaps:** anything that happens while the server is down is only recovered as far as the source looks back, which is 120 seconds of traffic and 30 minutes of rule hits by default.

The same file is a recording: `SOURCE=replay REPLAY_FILE=session.rec.jsonl` plays the whole event back at speed.

</details>

<details>
<summary><b>🔒 Login, projector mode and what leaves the machine</b></summary>

<br>

- **Login.** `DASH_PASSWORD` turns on HTTP Basic auth (any user name). It has no lockout and the password crosses the network in the clear, so it keeps the room out, not a determined attacker. Put TLS in front before exposing the port beyond a network you trust. The server binds to `127.0.0.1` unless you set `HOST`, and warns if it listens wider with no password.
- **Projector mode** (settings screen) masks queries, deeper path segments, trick names and rule names in that browser only, and hides stuck hints and hot paths. Your own screen can stay unmasked. It still shows the first two path segments, scanner names and the kill chain letters.
- **Untrusted text.** Paths, user agents, hosts and feed headlines are attacker or third-party controlled. They only ever reach the page through `textContent` or canvas text, never as markup.
- **Outside calls.** The server talks to CrowdStrike and CTFd with your credentials. The tickers make unauthenticated calls to Yahoo Finance (stock symbols only), four security news RSS feeds and ESPN's public scoreboard. Each one can be turned off in `.env`.

</details>

## ⌨️ Console

The prompt at the bottom left takes commands. `help` lists them.

| Command | What it does |
| :-- | :-- |
| `ed <question>` | Ask Ed: `who is winning`, `who is stuck`, `who uses ai`, `flags`, `boxes`, `who is loud`, `who is quiet`, or a diver's name. Keyword matching over live state, not a language model |
| `focus <name>` / `all` | Lock the view on one diver, or release it |
| `who` | The top five by heat |
| `export` / `export csv` | Download a Markdown debrief, or one CSV row per diver |
| `podium` | The closing screen: top three, awards, and humans against machines |
| `reel` | Plays the ten biggest moments of the event in order |
| `resign` | Plays Ed's resignation letter, whatever the scoreboard says |
| `settings` | Opens the settings screen |
| `fx high` / `low` / `off` | The three presets: everything, calm, nothing but data |
| `sound` · `flare [text]` · `rain` · `bang` · `clear` | Toys |

There is also a cheat code. You know the one.

## 🫠 Operator life

The attackers win in the end, and the dashboard lets it show.

One **morale** value for the whole room drives it: the share of all challenges that *anyone* has solved, minus short-lived stress from pops, landed exploits and dead boxes. A rule hit calms Ed down a little. He moves through five stages:

<p align="center">
<b>COCKY</b> → <b>WORRIED</b> → <b>BARGAINING</b> → <b>RESIGNED</b> → <b>GONE</b>
</p>

| As morale drops | What you see |
| :-- | :-- |
| **Distracted** | Side windows pop open in quiet spells (a noodle order, solitaire, a chat with mom) and close after 8 seconds. A small TV plays a muted YouTube playlist (the browser loads it from YouTube; switch it off in settings). A "brb" note covers his face at bad moments. An alerts counter shows how few he acknowledged |
| **Sloppy** | He mistypes, backspaces and loses the thread. Sticky notes pile up. Coffee rings and noodle stains accumulate and never get cleaned. His handwritten shift log gets shorter and worse |
| **Losing** | Every challenge the room solves leaves a crack in the Blackwall that never heals. He declares attacks blocked, then walks it back when the flag lands. Late on he types useless fixes into the console by himself |
| **Broke** | His bank account starts at €$ 50,000. The first solve of each challenge takes a big bite, later solves are a darkweb resale, downtime costs him, and a rule hit pays a small bounty. Each diver's take shows on their card |
| **Gone** | When the last challenge falls, a resignation letter types itself and the podium lands on top of it |

> [!NOTE]
> Morale and the bank balance read every solve CTFd reports, test accounts included. Reset CTFd before the event, or Ed starts the day already beaten.

<details>
<summary><b>📰 The three tickers</b></summary>

<br>

| Strip | Real part | Fictional part |
| :-- | :-- | :-- |
| `WIRE NEWS` | Headlines from The Hacker News, Krebs on Security, Dark Reading and The Record, tagged with their source. Titles only, every 15 minutes | `NIGHT CITY` filler written for this dashboard, `BLOCK NOTICE` items from Ed's building, and `BREAKING` lines made from what divers just did |
| `GRIDIRON` | College football from ESPN: games with a ranked team or one of `CFB_FAVORITES`. Live games come first, every 90 seconds | None |
| `MARKETS` | Delayed quotes for 15 security companies from Yahoo Finance, every 5 minutes | Ten megacorp tickers in orange. They drift on their own and the CTF pushes them around: `NWAT` sinks on landed exploits, `TRMA` rallies when a box goes down, `ARSK` drops on every flag |

Hover any strip to pause it. Nothing here is financial information.

About half of the `NIGHT CITY` headlines are oblique hints at techniques that work in Act 1 and Act 2. They carry the same tag as the jokes. The list, and the first sticky note's hint for the first flag, are in [`operator/public/extra.js`](operator/public/extra.js) and [`operator/public/life.js`](operator/public/life.js).

</details>

<details>
<summary><b>🎛️ Settings and effects</b></summary>

<br>

<div align="center">
<img src="docs/images/settings.png" width="760" alt="The settings screen: groups of switches for the basics, the effects and operator life, each with a one-line description">
</div>

Click `SETTINGS`, or type `settings`. Every feature and effect has a switch, saved in the browser. Three presets: `ALL ON`, `CALM` (data, packets and stamps with none of the heavy motion) and `ALL OFF`. A browser set to reduced motion starts on the calm set.

| Effect | What it does |
| :-- | :-- |
| Box damage | A box's ASCII art rots and cracks as its ICE drops, and a popped box shows a skull |
| Reactive Blackwall | The wall ripples where packets cross, bulges under a flood and tears on an exploit |
| Packet personalities | Dot sprays for scans, fast streams for brute force, slow comets for exploits, a red bolt back to the player on a rule hit |
| Critter runs | On a landed exploit the critter runs to the box and dances. If the box goes down it gets zapped |
| CRT effects | Shake, colour split, static with a picture roll, a degauss wobble |
| Heat atmosphere | The tint drifts green to amber to magenta and the rain speeds up with activity |
| Rain words | Tools, tricks, handles and paths spell themselves down the matrix rain |
| Ed's doodles | Hand-drawn circles, arrows and notes |
| Pop-up windows | A `WANTED` poster for a new leader, a `BUSTED` mugshot for a rule hit |
| Boot sequence | A fake BIOS intro on page load |

</details>

### Operator's console

The bits that make the board look like 0P3R4T0R's real admin desk (`public/ops.js`, Settings > OPERATOR'S CONSOLE).

| Piece | What it does |
|---|---|
| Since breach | A factory "days since" sign in the stats row, in hours:minutes. A pop, box down, dead container or flag resets it |
| Container meters | PID / MEM / CPU lights on the act and hub boxes from Lamp's container watchdog (`lib/watchdog.js`). A hit goes red and fades over 5 minutes; a death or auto restart sweeps `SECTOR REBOOT` over the box |
| Audit log | `tail -f` of the core's syslog under the roster: real events re-voiced, plus the operator's own cron failures and notes |
| Classified memos | `CLASSIFIED n/12` in the header. Memos from 0P3R4T0R whose lines un-redact as the room lights more of the kill chain |
| 0P3R4T0R's TODO | His sticky; a line strikes through when the room lights its stage. In projector mode a line stays redacted until then |

The console also answers a few commands that `help` does not list. Finding them is the point.

## 🎬 Event day

A short checklist for running it in front of a room.

1. **Reset CTFd** so Ed starts cocky and the account starts full.
2. **Delete `operator/session.rec.jsonl`** to clear the journal from testing.
3. **Start the server** and check the health strip at the bottom right. It goes red if the feed stalls, the NG-SIEM poll is over 30 seconds old or the rule poll is failing.
4. **Turn on projector mode** in the settings screen on the room's browser. Keep your own screen unmasked.
5. **Rehearse.** This plays 20 fake rule hits on every open screen. They are never journaled, so a reload clears them:

   ```bash
   curl -X POST -H "x-sim: 1" "http://127.0.0.1:4205/sim?n=20"
   ```

6. **Close out** with `reel`, then `resign`, then `export` for the debrief.

Stuck hints help you coach: a diver with 40 or more requests and nothing new for 20 minutes gets a `STUCK` badge and Ed nudges you once. They never show in projector mode.

## 🧪 Tests

```bash
cd operator
npm test
```

Nine `node:test` cases cover the normaliser: field derivation, parser fields winning over derivation, the scanner rate rule, AI labelling, box health flips, spoiler masking and bot filtering. Three more cover the rule-hit join: pinning a hit on a player, rules that report several hosts at once, and hits that only carry an IP.

The browser side has no automated tests. It was checked by hand in simulation mode.

<details>
<summary><b>⚠️ Known limits</b></summary>

<br>

- **Sampling.** NG-SIEM mode keeps the newest 1,000 events per poll, so a heavy scanner flood is sampled, not complete. Expect a few seconds of ingest lag on top of the poll.
- **Acts.** A box lights up as an act when the event says which act it is (`ctf.act`, "act1" in the router, host or path, or `ACT_MAP`). Otherwise traffic goes to a box named after the service role, such as `HUB`, or to `???` when Traefik had no router for it.
- **Shared IPs.** Players behind one NAT are told apart on their instance hosts, but their hub and scoreboard hits go to whichever of them was seen last on that IP. Rules that group by source IP have the same limit.
- **Bodies.** POST bodies are not in the access log, so body-only exploits show as plain requests.
- **Solves.** A solve attaches to a diver only when the CTFd user name matches their handle. With a player token, accounts hidden from the scoreboard yield no solves.
- **Unofficial feeds.** The Yahoo and ESPN endpoints are unkeyed and can change without notice. If one does, its strip hides itself or shows only the fictional part.
- **Not saved.** Stains, the shift log and the alerts counter rebuild from history on each page load.

</details>

## 📁 Repository layout

```text
.
├── operator/
│   ├── server.js            sources, journal, CTFd, tickers, SSE fan-out, login
│   ├── lib/
│   │   ├── normalize.js     raw Traefik or parsed NG-SIEM event -> one flat event
│   │   ├── rules.js         correlation-rule hits -> one hit per player
│   │   ├── bbs.js           DC205 BBS log event -> one flat guest event
│   │   ├── www.js           dc205.org Cloudflare event -> one flat guest event
│   │   └── mock.js          the simulation's fake players
│   ├── public/
│   │   ├── app.js           roster, arena, feed, cards, console
│   │   ├── fx.js            effects, settings screen, podium
│   │   ├── extra.js         health, tickers, export, reel, ask Ed
│   │   ├── life.js          morale, bank balance and Ed coming apart
│   │   └── style.css
│   ├── test/                normaliser and rule-join tests
│   ├── .env.example         every setting, with comments
│   └── players.example.json
└── docs/images/             README screenshots (simulation mode)
```

The four browser files talk to each other only through a small `window.BW` event bus that `app.js` owns.

## 📜 Credits

| Thing | From |
| :-- | :-- |
| The Blackwall Trilogy CTF | Created by **Lamp**, member and Vice President of DC205 |
| The event | [DC205](https://www.dc205.org), the Birmingham, Alabama DEF CON group |
| Matrix rain and the datamosh flare | Ported from Lamp's Bazaar pages in the CTF |
| Ed | A tribute to Radical Edward's terminal in *Cowboy Bebop* |
| Megacorp names | The *Cyberpunk* universe by R. Talsorian Games and CD Projekt Red. The headlines, ads and tickers around them are original |
| Detections and log search | CrowdStrike Falcon Next-Gen SIEM |
| Scores, quotes and headlines | ESPN, Yahoo Finance, The Hacker News, Krebs on Security, Dark Reading and The Record |

<sub>A fan project for a local meetup. Not affiliated with or endorsed by CrowdStrike, CTFd, ESPN, Yahoo, R. Talsorian Games, CD Projekt Red or Sunrise. All trademarks belong to their owners. No license is granted: this is a private repo.</sub>
