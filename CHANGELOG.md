# Changelog

## 2026-12-28 - new lead events and filters, camera and microphone, owner notes

- Events: new `lead.created` key and payload (section 3.4); delivery needs the `leads.read` scope
- Section 5.7: leads now have a change filter. Use `lead.created` for new leads and `GET /leads?updatedAfter=` for edits, instead of paging newest first. Apps that already keep a copy of leads need one full read when they switch
- Section 8.3 "Camera and microphone": request `device.camera` and/or `device.microphone` in `requestedCapabilities` to use `getUserMedia` inside the frame; without them COHO blocks both. These are not API scopes, and adding one to a connected app waits for manager approval. Works in the browser now; the COHO mobile app needs a version later than 1.32.7. Covers handling refusal with a file-input fallback
- Public API notes: `organisationReference` on `GET /v1.1/public/organisation`, `search` on `GET /v1.1/public/guarantors`, and property owner notes (list, add, edit, delete)
- Email threads sent through a manager's connected Outlook or Gmail mailbox are not available to app connections
- Rate limits: the Public API limit is 100 requests / minute per API key user, plus 800 requests / minute per organisation
- Icon guidance: the icon's main colours colour the glow shown while the app opens
- Republish from HouseShare SoT (`bfb6315174`)

## 2026-12-11 (2) - page size, daily full reads, detail reads

- Developer spec section 5.7: always request `pageSize=100` on list calls; full reads of reference lists (users, properties, rooms, property ownerships) at most once a day, with start-up counting towards that limit; minimum poll intervals apply only to change-filtered polls, never to full re-reads; keep detail reads and re-read only when an event or change filter says the record changed
- Timer cost table: full read of a 200-record list hourly at page size 10 vs 100, and daily at 100
- Usage check counts calls per run as pages x lists (`max(1, ceil(records / pageSize))`) and rejects full reads more than once a day, list calls without `pageSize=100`, and unprompted detail re-reads
- Event delivery wording: mapped `event.*` deliveries use the organisation webhook retry schedule
- hello-node `src/sync.js` and AGENTS.md carry the same rules
- Republish from HouseShare SoT (`4f12ce7425`, #6658)

## 2026-12-11 - credits and keeping in sync (section 5.7), event payloads, organisation details

- Developer spec section 5.7 "Credits and keeping in sync": credit cost table (1 per read, 2 per write, `atrium/logs` free for the first 500 successful writes per connection per UTC day), what timers cost per month, events first, then `afterTime` / `updatedAfter` change filters, then newest-first paging; per-resource change table; rules for any loop (minimum poll intervals, 404 forget, 400 no retry, back off, log once per problem per day); usage check before you ship
- Builder workflow step 5 and hello-node AGENTS point background work at section 5.7
- hello-node: new `src/sync.js` helpers (poll intervals, change-since checkpoints, tracked-set pruning, status classification, log de-duplication, `message.created` filtering) with `src/sync.test.js`; README "Background work and credits"
- Events: `organisation.updated` key and payload; `message.created` gains `senderRole`, `contextType`, `propertyReference`, `isNewConversation`, `isAutomated`; mapped domain events go through the Public API webhook pipeline (matching read scope required) and their retry rules are documented separately from lifecycle / schedule / `atrium.test`
- Public API notes: `GET` / `PATCH /v1.1/public/organisation` (public details and logo), `PUT atrium/connection/badge`, recipient references on send, app-connection sends leave read state unchanged, OpenAPI JSON link for agents
- Manifest: omit `config.mode` when the app has no native config; do not set `config.browserBaseUrl` for COHO-hosted apps; listing categories are a fixed list; data location is required
- Hosting: production soft-launch frame-ancestors pair (`ATRIUM_FRAME_ANCESTORS` vs single `ATRIUM_PARENT_ORIGIN`); first-provision behaviour for required runtime env keys
- Quick view: how to trust usage-token identity from the signed launch query
- hello-node `assets/atrium.css`: narrow-frame overflow fixes; hello-dotnet test SDK bump
- Republish from HouseShare SoT (`289424993d`, includes #6322, #6073, #6577, #6593, #6594)

## 2026-11-06 - manager-only audience for Atrium apps

- Developer spec §1: Audience callout - apps open only for signed-in managers (Store / My apps); tenants, owners, and guests cannot use them; guest-facing products need a standalone site that may use Public API v1.1
- Republish from HouseShare SoT (`156a2835dd` / #5908)


## 2026-11-05 - Store hub Developer tools + public design pack

- Developer spec §6: document Store hub **Developer tools** (Testing / Hosting / Sharing), draft activation via **Add your app's web address**, and owner view from **Build an app -> Your apps**
- Developer spec §10 local loop and setup-secret regeneration point at Developer tools on the hub app page (legacy Developers page removed)
- hello-node: drop internal COHO design kit from the public sample; use public Atrium design assets under `assets/`
- Republish from HouseShare SoT (`9624ac7d7f` / #5883, includes #5881 design extraction)

## 2026-11-03 — MCP default URL + Claude path aliases

- Developer spec §5.4: default MCP address `https://mcp.coho.life/mcp`; document `/mcp/{label}` aliases as Claude multi-connector opt-in only
- Republish from HouseShare SoT (`571f8290fd` / #5832)


## 2026-10-30 — revenue share set by Commercial Schedule

- Developer spec §6 Your share: developer share of Net Receipts is the percentage in your Commercial Schedule, agreed with COHO before you publish your first app; drop the fixed 80/20 split and "Listing is free"
- Developer spec: Hosting runtime secrets (`runtimeEnv` manifest field, runtime-env API / MCP, Dockerfile contract row)
- Republish from HouseShare SoT (`42b6af9155` / #5771)

## 2026-10-30 — listing disclosures, publisher profile, submit-for-approval

- Developer spec: publisher profile GET/PATCH, listing data location / permission reasons, submit-for-approval; MCP profile + submit tools; Draft-until-submit scoped for partner/hosted vs org dogfood
- hello-node `store/listing.md`: Data location + conversations permission reason
- Listing guidelines URL uses production `coho.life` (not staging)
- Republish from HouseShare SoT (`7edda50a0e` / #5760)

## 2026-10-27 — Store icon with Draft

- Developer spec Default builder workflow: create/upload a Store icon unless one exists; avoid initials tiles
- Design kit §0 / §20.1 + hello-node AGENTS: same prompt
- Republish from HouseShare SoT (`b650ece4a6` / #5653)

## 2026-10-27 — Draft-first builder workflow

- Developer spec: Default builder workflow (Draft first) before Hosting / GitHub / zip; §5.5 and §10 point at it
- hello-node AGENTS + design kit §0: AI builders register a Store Draft before Hosting
- Republish from HouseShare SoT (`a6baeb29a3` / #5646)

## 2026-10-27 — self-host Store origins

- Developer spec §6: document Playground (`https://playground.coho.life`) and production (`https://coho.life`) values for `ATRIUM_FRAME_ANCESTORS` / `ATRIUM_PARENT_ORIGIN`
- Same image, env per deploy — flip both vars when cutting over; do not bake a multi-env list
- Hello sample READMEs point at the table; kits still default to `http://localhost:4200` when unset
- Republish developer spec and hello samples from HouseShare SoT (`d2b59e8aad`)

## 2026-10-26 — app operations gateway

- Developer spec §3.5: declare `operations[]` for Public API `/v1.1/public/apps/{appReference}/{name}` (`apps.operations`) and MCP `list_app_operations` / `call_app_operation`
- `effect` is required (`read` | `write` | `delete`); org API keys cannot call personal / allow-listed installs

## 2026-10-25 — private GitHub source / Connect guidance

- Developer spec §5.5: hosted source choice table (public GitHub / private GitHub / zip / self-host); Connect is browser-only; Selected repositories (not All); shared-install trust boundary
- Republish developer spec and hello samples from HouseShare SoT (`bf4644ec01`)

## 2026-10-24 — web app default; agent sample as exception

- Developer spec §2 / §6: default sample manifest and surface guidance is web app + `quickViewPath`; agent/config-only is a rare exception
- Add `samples/hello-agent-node` — explicit no-UI agent starter with README wording that it is the exception
- Root README and §9 kit table list the four language hellos as web apps and point agent builders at `hello-agent-node` only

## 2026-10-20 — usage-token remint while quick view stays open

- Developer spec §6 / §8: keep interactive sessions alive past the ~15m JWT — COHO remints via postMessage (`atrium.usageToken.refresh` / `atrium.usageToken` / error); apps must swap the Bearer (cannot mint)
- Host also remints about every 12 minutes and on tab visibility
- Node kit helpers `createUsageTokenSession` / `setBearer` (in HouseShare `kits/atrium-node`; not copied into this pack)
- Republish developer spec from HouseShare SoT

## 2026-10-20 — quick-view theme bridge

- Developer spec §6: signed launch query `theme=light|dark` (opener `User.DarkMode`) plus host→app `atrium.quickView.theme` postMessage (load / ready / mid-session toggle)
- Hello samples apply theme from the query and live bridge messages
- Republish developer spec and hello samples from HouseShare SoT

## 2026-10-02 — Atrium Hosting Dockerfile UID contract

- Developer spec §5.6: hosted images must run as UID/GID `65532` (EFS `/data` access point). Documents aspnet default UID `1654` failure mode.
- hello-dotnet README points authors at §5.6 when adding a Hosting Dockerfile.
- Republish developer spec and hello samples from HouseShare SoT

## 2026-09-30 — per-app setup secret

- COHO mints a setup secret per app at registration and shows it once. Self-hosted and draft apps copy it into `ATRIUM_SETUP_SECRET` before connect. Atrium Hosting injects it.
- Lost or leaked secrets are regenerated from My apps or the publisher portal. The old value stops immediately.
- Republish developer spec and hello sample READMEs

## 2026-09-30 — setup bootstrap secret wording

- Clarify that `ATRIUM_SETUP_SECRET` is COHO platform config: Hosting injects it; builders do not create, rotate, or request the value
- Republish developer spec + hello sample READMEs from HouseShare SoT

## 2026-09-23 — runtime contract snapshot

- Fuller `triggers.schedules` field notes (`key`, `cron`, `timezone`, `path`)
- Event `data` shapes for `tenancy.started`, `tenancy.ended`, and `schedule.<key>`
- `rentPayments` listed with other high-risk Public API capabilities
- Spec §5.4: create / update / list org-owned and publisher Atrium apps via MCP (zip + GitHub hosted flow, confirm gate, connect-after-ready)


## 2026-09-08 — hello sample parity

- All four languages share quick view, external configure, persistence, and capability probes
- Matching manifests and starter tests

## 2026-09-08 — initial public snapshot

- App developer spec (`manifestVersion` 1)
- Hello samples: Node, Python, Go, .NET
- Public API v1.1 convenience docs + lifecycle note

## 2026-10-30 — publisher pricing and payments

- Developer spec §6 Pricing and payments (Free/Paid, COHO card billing, 20% share, install cutoff, private seat)
- Design kit listing guidance: price set in Store form, not listing.md copy

