# Connected presentation and caregiver phone

The presentation now pairs with a dedicated caregiver screen at `#/phone`.
The phone is a PWA: it works immediately in a browser and can optionally be
added to the home screen. It needs no account and requires an explicit sound
activation. Calls, positions, and emergency actions remain educational simulations.
There is no microphone audio transport or real telephone/emergency dispatch.

## Rehearse locally

Use Node 22.12+ (24 recommended), then run these in separate terminals:

```sh
npm ci
npm run dev:service
npm run dev -- --host 0.0.0.0 --port 5176
```

Open the **Network** address Vite prints on the presentation laptop, for example
`http://192.168.1.10:5176/`. Use the same Wi-Fi on your phone. A QR code containing
`localhost` or `127.0.0.1` cannot be opened from a different device; the pairing
panel explicitly explains this. Development requests to `/api` proxy to port8787.
Phone installation/service workers require HTTPS outside localhost; the browser
phone view can still rehearse on a local HTTP network.

1. Open **Connect phone → Create phone session**.
2. Scan the QR code on the caregiver phone, or copy its link.
3. Tap **Connect & enable sound**. Both screens show connected status.
4. Close the pairing panel. Independently review the route photos as usual.
5. Follow the latest stage script: the walk, Momo's check-in, garden, bakery,
   blue gate, then **A health emergency**. This fixed fictional route runs without
   route setup or photo-approval prompts, including on repeat rehearsals.
6. At the call scene, the phone rings. With a phone paired, the laptop waits for
   the current phone answer before **Next** can show Sam calling the police.
   Decline keeps the presentation waiting; **Connect phone → Retry simulated
   call** sends a new call. Without pairing, the standalone staged call still
   connects after four seconds. No real telephone or voice transport is used.
7. Inbox shows the check-in, route, call and staged emergency updates. The script
   call does not create an SOS. An independently triggered SOS interrupts the
   story, ends the staged call and remains prominent on the phone until explicit
   caregiver resolution. Answering or ending calls cannot resolve SOS, approve
   landmarks or change device observations.
8. **End session** invalidates the phone link and preserves local incidents and
   observations. Ending pairing restores standalone presentation behavior.

Keep the phone app foregrounded and the screen awake during a demonstration.
Background ringing, lock-screen incoming-call UI, push notifications and real
voice calls are outside this version. Sound depends on browser/device settings. Vibration is feature-detected;
unsupported browsers use the visible alert and enabled sound. No device-level
notification permission or background delivery is implied.

The phone home centers an original offline map, a wearer card and one current
status. Positions are scripted presentation fixtures, not GPS readings. Home,
Inbox and Settings share the same room; an active SOS remains prominent across
all tabs and call sheets until explicit caregiver resolution. Zone notices are
deduplicated per session, while SOS and incoming calls take priority. Reading or
dismissing messages does not mutate incidents or approve route landmarks.

## Vercel Hobby + Supabase Free (current cloud target)

The Vercel deployment hosts the PWA and a short-lived API function. Supabase
stores four-hour demo rooms and delivers protected Realtime updates. The
original standalone Node relay below remains supported for local rehearsals.

1. Use a dedicated Supabase **Free** project. Apply
   the files in `supabase/migrations/` in filename order using its SQL editor.
   Existing installations must apply `202612140001_stage_script_calls.sql` before
   deploying this integration; it replaces only the room-action function and
   preserves existing rooms, grants and policies.
   All WayHome tables have RLS; room capabilities are hashed in a private schema.
2. Enable **Allow anonymous sign-ins** for that project. The guest identity is
   created silently after the user joins; no account form or personal data is
   requested. Room membership is granted only after the server verifies both
   this guest identity and the QR room capability.
3. In the Vercel project's **Production** environment configure `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY`. These are **server**
   environment variables; never expose the secret through `VITE_` or source code.
4. Deploy this checkout with Vercel using the included `vercel.json`. The API is
   routed to `api/connection.mjs`; static pages remain ordinary Vite output.
   Vercel Hobby and Supabase Free are the selected zero-cost plans. No paid
   addons, custom domains, trials or subscriptions are required.
5. Rehearse with two independent browsers, then scan the real QR on your phone.
   Keep the phone open and enable sound. Check the Supabase project is active
   before presenting: Free projects can pause after a week of low activity.

The browser receives only the publishable key. Anonymous users can read a room
snapshot only after verified membership, and cannot mutate any room table or
invoke privileged command functions. All writes go through the Vercel API and
an atomic PostgreSQL function that locks a room row. Concurrent API instances
cannot overwrite an answer or accept a response to an older incident/call.
Presenter sequence checks, expiry and role checks match the local relay. Guest
presence uses separate connection IDs and 25-second leases; delayed cleanup from
an old tab cannot disconnect a refreshed tab. Shared state survives API process
restarts. No profiles, private photos, device observations or health data upload.

Supabase publishes only the safe snapshot table. The browser refreshes the
snapshot after Realtime reconnects and sends a presence heartbeat every eight
seconds. Network loss blocks call actions; this remains a simulated presentation,
not emergency transport. Expired rooms lose access immediately and their demo
records are removed when another room is created. Guest auth identities are
provider-managed and do not contain a wearer profile.

`.vercelignore` excludes local notes, credentials, root uploads and development
artifacts. `.vercel/` and `.env` files stay local and must never be committed.
The Vercel CLI is used separately and is not an application dependency.

## Optional Node cloud deployment (alternative)

Recommended: host the static build **and** the included Node relay together on
one HTTPS web service. GitHub Pages by itself cannot run the relay. The existing
Pages workflow and `/WayHome/` routes continue to work independently.

- Build: `npm ci && npm run build`
- Start: `npm start`
- Health check: `/api/health`
- Bind: `0.0.0.0`, platform `PORT` environment variable (default8787)
- Instances: exactly **one**. Session state is intentionally in memory.
- Use an always-running instance during presentations. Sleeping hosting plans
  introduce cold starts and cannot provide uninterrupted live sessions.
- `render.yaml` provides a Render web-service definition with automatic
  deployment turned off. Select an appropriate hosting plan in your own account;
  this repository does not select paid hosting or create an account for you.
- Alternatively build the provided Dockerfile and publish port8787 behind HTTPS.
  The runtime uses only Node built-ins and serves the compiled frontend directly.

For a split deployment, set `VITE_SESSION_SERVICE_URL=https://your-relay.example`
when building the frontend. The existing Pages workflow reads this from the
public repository variable `WAYHOME_SESSION_SERVICE_URL`, defaulting to the existing
WayHome Vercel service. The cloud API permits the published Pages origin
`https://clarbel21.github.io` through explicit CORS; unrelated origins remain blocked. On the relay set
`ALLOWED_ORIGINS=https://clarbel21.github.io` (comma-separated exact origins).
The pairing panel also accepts an explicit service URL. This value is public
configuration; it is never an API secret. Verify the phone link points to the
published frontend rather than the presenter's localhost address.

Deployment is a separate review/publishing step. No secrets or hosting credentials
are included in the repo. Never put a provider token into frontend environment
variables. `.env` files are ignored; `.env.example` documents public configuration.

## Session protocol and boundaries

Each room has independent random 256-bit presenter/phone capability tokens.
Phone tokens cannot publish slides or close a room. Link credentials stay in the
URL fragment (not HTTP query strings or referrers), then sessionStorage supports
refresh in that browsing context. Only share a room link with intended demo
participants: anyone holding it can join that room as a caregiver. Installing a
PWA may create a separate browsing context; scan the link again if it asks to pair.

The relay exchanges only slide summaries, opaque incident/call identifiers and
up to20 demo events. It never uploads browser profiles, contact details, health
readings, memory media or photo approvals. A fixed four-hour lifetime bounds each
session; ending it revokes both roles. In-memory sessions intentionally disappear
on service restart/deploy, after which users create and scan a new room.

Authenticated HTTP streams deliver ordered snapshots; POSTs carry commands.
Monotonic presenter sequences reject late writes, call IDs and incident revisions
reject stale responses, and repeated answers are idempotent. A call response is
accepted only while the presenter is online and either the matching SOS is active
or the current script call scene is active without an SOS. Moving scenes or a
new SOS invalidates the stage call; its unique rehearsal key rejects old answers.
The phone reloads a current snapshot after refresh/reconnection without replaying
commands. Reloading the presentation keeps pairing but stops its current staged
call; it does not clear any unresolved local SOS. Sessions support up to8 live
screens, with bounded creation/action rates and request size.

Online status describes the demo connection, not the wearer's safety. Network
interruption shows a reconnecting state and disables phone call actions. There
is no offline delivery guarantee. This remains a presentation prototype, not a
reliable emergency transport or clinical monitoring system.

PWA installation uses a relative manifest/scope and generated raster icons.
The service worker caches only a neutral reconnect page; it never caches session
traffic, credentials, user media or stale application bundles. Updates do not
force-reload an ongoing presentation. Regenerate icons with
`node scripts/generate-phone-icons.mjs` (Playwright/Chrome required).

## Verification

```sh
npm test
npm run build
npx playwright test --config playwright.connected.config.ts
```

The browser suite uses two isolated contexts with independent storage and the
real local HTTP relay. It covers pairing, incoming calls, answer propagation,
SOS retention, decline/retry, refresh/reconnection, session end, install help and
mobile overflow. Run the existing presentation/watch/SOS suites before publishing.
Install a Playwright browser with `npx playwright install chromium` if needed,
or set `CHROMIUM_PATH` to your installed Chrome executable.

Physical iPhone/Android installation, audible ringing and an actual cloud-hosted
cross-network rehearsal still need acceptance on those devices after deployment.

Hosting configuration follows the [Render Blueprint reference](https://render.com/docs/blueprint-spec)
and [web-service port requirements](https://render.com/docs/web-services).
