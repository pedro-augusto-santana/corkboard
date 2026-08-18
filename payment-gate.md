# Payment-Gated IndexedDB Sync — Implementation Report

**Status:** Plan / design document
**App:** Corkboard (Vue 3 + TypeScript + Vite + Pinia + Tailwind)
**Decision record:** Boards + cards/notes model · Supabase + Stripe backend · Free = local-only, Paid = sync

---

## 1. Overview

Corkboard is currently a scaffolded Vue 3 app with an empty `boards` feature. The goal is a
**local-first** data layer (IndexedDB) with an optional cloud sync that is **only enabled for
paying subscribers**.

The product rule is simple:

| Tier | Local IndexedDB | Cloud sync |
|------|-----------------|------------|
| Free | ✅ always on | ❌ blocked |
| Paid | ✅ always on | ✅ enabled |

The single most important architectural decision: **the paywall is enforced server-side (RLS),
never by the UI.** A free user's app never calls the sync tables, and even if a client is
modified to try, Supabase Row-Level Security rejects every read/write for an account without an
active subscription. UI gating is purely cosmetic; RLS is the enforcement.

---

## 2. Architecture

```
┌──────────────────────────── Browser ───────────────────────────┐
│  Pinia stores  ◄── liveQuery ──►  Dexie (IndexedDB)   LOCAL     │
│       │                            boards / cards               │
│       └── mutations bump revision + mark dirty ─► Sync queue    │
│                                                      │  push    │
└──────────────────────────────────────────────────────┼─────────┘
                                                       ▼
                  ┌─────────────────────────────────────────────┐
                  │  Supabase                                   │
                  │  auth.uid() + RLS  ◄─  enforces "is_pro"    │
                  │  boards / cards tables (revision col)       │
                  │  Realtime (optional, live multi-device)     │
                  │  edge fn: stripe webhook → subscriptions    │
                  └──────────────────┬──────────────────────────┘
                                     ▲  Stripe Checkout / Portal
                          ┌──────────┴──────────┐
                          │      Stripe         │
                          └─────────────────────┘
```

### Flow summary

- **Reads** always hit IndexedDB via Dexie `liveQuery` → Pinia. This is the source of truth for
  the UI, works offline, and is fast.
- **Writes** mutate IndexedDB immediately (optimistic), bump the record `revision`, and enqueue a
  sync operation. The cloud is only a *sync target*, never a read path for free users.
- **Payments** flow through Stripe Checkout / Customer Portal; a Supabase Edge Function consumes
  Stripe webhooks and flips `profiles.is_pro`.

---

## 3. Phase 1 — Local IndexedDB layer

### 3.1 Library choice: Dexie.js

- TypeScript-first with fully typed schemas and queries.
- Ships `liveQuery()`, which bridges reactive queries into Pinia stores (no manual invalidation).
- Mature, well-documented, no framework lock-in.
- Alternative (not chosen): `idb` (tiny raw wrapper, but you hand-roll queries and reactivity).

### 3.2 Schema (`src/db/index.ts`)

Dexie database `corkboard`, versioned schema with migrations:

```
boards:
  id         → string (nanoid)      [primary key]
  title      → string
  position   → number (sort order)  [optional]
  revision   → number               [starts at 1, bumped per mutation]
  created_at → number (epoch ms)
  updated_at → number (epoch ms)
  deleted_at → number | null        [soft delete]

cards:
  id         → string (nanoid)      [primary key]
  boardId    → string               [FK → boards.id, indexed]
  content    → string
  x, y       → number               [canvas position]
  revision   → number
  created_at → number (epoch ms)
  updated_at → number (epoch ms)
  deleted_at → number | null

pending (sync queue):
  id         → string               [primary key]
  entityType → 'board' | 'card'
  entityId   → string
  op         → 'upsert' | 'delete'
  payload    → any                  [serialized row at time of mutation]
  queued_at  → number (epoch ms)
  attempts   → number
```

Notes:

- IDs are client-generated (nanoid) so offline creation needs no round-trip.
- Soft deletes (`deleted_at`) travel through sync and are pruned later, keeping tombstones
  deterministic for both directions.
- `revision` is the merge currency (see Phase 3, conflicts).

### 3.3 Pinia store wiring

A `boards` store reads through Dexie:

```
boards  = liveQuery(() => db.boards.orderBy('position').toArray())
cards   = liveQuery((boardId) => db.cards.where('boardId').equals(boardId).toArray())
```

Every mutation helper (createBoard, renameBoard, addCard, moveCard, delete…) performs:

1. Update the row in IndexedDB (or insert with `revision: 1`).
2. `revision++` and stamp `updated_at`.
3. Insert a matching row into `pending`.

A module-level `db.ts` opens the database once and exposes transaction helpers so multiple stores
share the same connection.

---

## 4. Phase 2 — Supabase schema + gated access

### 4.1 Tables

```
profiles:
  user_id  → uuid   [PK, FK → auth.users]
  is_pro   → boolean, default false

boards:            (mirror of local, plus ownership)
  id, user_id, title, position,
  revision, created_at, updated_at, deleted_at

cards:
  id, board_id, user_id, content, x, y,
  revision, created_at, updated_at, deleted_at
```

### 4.2 Row-Level Security — the actual paywall

A helper function returns true only for active subscribers:

```sql
create function is_pro()
returns boolean
language sql stable security definer as
$$
  select coalesce(
    (select is_pro from profiles where user_id = auth.uid()),
    false
  )
$$;
```

Policies on `boards` and `cards`:

```sql
-- every access (select/insert/update/delete) requires BOTH ownership AND pro
create policy "sync boards (pro only)"
  on boards for all
  using (user_id = auth.uid() and is_pro())
  with check (user_id = auth.uid() and is_pro());

-- identical policy for cards, plus board ownership enforced by FK checks
```

Consequences:

- A free account receives a 403 on any sync-table access — even a modified client.
- Free users never see sync errors in normal operation because the app simply never queries the
  cloud (see Phase 5 gating).
- If you later add usage limits, extend `is_pro()` or add quota checks inside `with check`.

### 4.3 Auth

- `@supabase/supabase-js`, Supabase Auth (email/password or OAuth).
- The app uses `createWebHashHistory()`, so Supabase's `redirectTo` flow works without server
  session handling.
- Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

---

## 5. Phase 3 — Sync engine (`src/sync/`)

### 5.1 Push (local → cloud)

- A `drainQueue()` routine processes `pending` rows in order.
- Upserts use a **compare-and-swap** to avoid clobbering newer remote state:

```sql
-- conflict-safe upsert: only writes if remote revision is older
update boards
   set title = $title, revision = $revision, updated_at = $now
 where id = $id and user_id = $user
   and (revision < $revision or revision is null);

insert into boards (id, user_id, ...)
select $id, $user, ...
where not exists (select 1 from boards where id = $id);
```

- Deletes set `deleted_at` (never hard-delete via sync immediately).
- On network failure: keep the row in `pending`, increment `attempts`, retry with exponential
  backoff. Queue survives app restarts (it lives in IndexedDB).

### 5.2 Pull (cloud → local)

- On app load, on the `online` event, periodically (e.g. every 60 s), and on manual "Sync now".
- Fetch changes since the last cursor:

```sql
select * from boards where user_id = $me and updated_at > $last_sync_at
select * from cards  where user_id = $me and updated_at > $last_sync_at
```

- Merge per record: **higher `revision` wins**; equal revisions → later `updated_at` wins;
  a record deleted on one side wins over an edit on the other.
- Apply results to IndexedDB, advance `last_sync_at`, then drain the push queue.

### 5.3 Conflict strategy

- **Last-write-wins by `revision`/`updated_at`** — chosen because boards/cards are owned by a
  single user syncing their own devices. Simple, predictable, sufficient.
- **Not chosen (documented for the future):** Yjs/Automerge CRDTs if the product ever adds
  real-time multi-user collaboration on the same board. That would replace the merge layer, not
  the IndexedDB or payment layers.

### 5.4 Real-time (optional, later)

- Supabase Realtime channel per board for near-live cross-device updates.
- The incoming changes feed the same merge path as pull, so one code path handles both.

### 5.5 Sync state

A `sync` Pinia store exposes `online`, `syncing`, `lastSyncedAt`, `pendingCount`, and `error`
for the UI (see Phase 5).

---

## 6. Phase 4 — Stripe billing

### 6.1 Client side

- `stripe-js` for Checkout (start subscription) and Customer Portal (manage/cancel).
- Subscribe flow → redirect to Stripe hosted Checkout with a success URL back into the app.
- Manage flow → call `GET /create-portal-session` edge function → redirect.

### 6.2 Server side (Supabase Edge Function: `stripe-webhook`)

- Verify the Stripe `signature` header.
- Handle events: `customer.subscription.created`, `customer.subscription.updated`,
  `customer.subscription.deleted`, and `checkout.session.completed`.
- Map the Stripe customer → Supabase `auth.users` (via a `stripe_customer_id` column or a
  customer metadata field) and write `profiles.is_pro`.
- Grant: active/renewing subscriptions set `is_pro = true`.
- Revoke: canceled/expired/unpaid sets `is_pro = false` (sync access is revoked server-side
  immediately; local data is never touched).

> Env vars: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `VITE_STRIPE_PUBLISHABLE_KEY`.

---

## 7. Phase 5 — UI wiring

- **Auth store**: session state, `isPro` computed from `profiles`.
- **Entitlement gating**: if `!isPro`, the app never initiates pull or touches cloud tables —
  it's a pure local app. The sync engine checks `isPro` before every network call.
- **Boards feature** (currently empty): pages/components read via Pinia → Dexie. Mutations flow
  through the store helpers → Dexie → `pending` queue.
- **Upgrade UI**: "Sync enabled — Upgrade" banner/button that routes to Stripe Checkout.
- **Sync status indicator**: online/offline, syncing spinner, "Last synced …", pending count,
  manual "Sync now", and a clear error state when a 403 slips through.

---

## 8. Phase 6 — Verification

1. **Offline-first:** create/edit boards with the network off → reconnect → verify both push and
   pull converge and IndexedDB matches cloud.
2. **Free-tier lockout:** with a free account, directly calling the sync tables via the Supabase
   client returns 403; app shows no sync UI.
3. **Paid upgrade:** Checkout → webhook flips `is_pro` → pull begins; downgrade → RLS blocks
   immediately, local data intact.
4. **Conflict:** edit the same record on two devices offline → reconnect → deterministic
   last-write-wins outcome, no data loss on the newer revision.
5. **Type/build:** `npm run build` (runs `vue-tsc -b`) passes.

---

## 9. Project layout (target)

```
src/
  db/
    index.ts          # Dexie setup + schema + migrations
  sync/
    client.ts         # push/pull orchestration, merge
    queue.ts          # pending queue + retry/backoff
  services/
    supabase.ts       # Supabase client + env
    stripe.ts         # checkout/portal helpers
  stores/
    app.ts            # existing (sidebar, …)
    auth.ts           # session + isPro
    boards.ts         # liveQuery-backed board/card state
    sync.ts           # online/syncing/lastSynced/error
  features/boards/…   # real pages/components wired to stores
```

## 10. New dependencies

| Package | Purpose |
|---------|---------|
| `dexie` | IndexedDB layer, schema, liveQuery |
| `@supabase/supabase-js` | auth + data + gated sync calls |
| `stripe-js` | Checkout / Customer Portal redirects |
| `nanoid` | client-generated record IDs |

Edge function runtime uses `stripe` (server SDK) and Supabase's built-in runtime.

---

## 11. Open questions / future work

- **Multi-user collaboration:** would move conflict resolution to Yjs/Automerge CRDTs — replaces
  the merge layer only.
- **Usage quotas** (free vs. paid board counts, storage size) — extend `is_pro()` / add RLS quota
  checks or enforce in the sync edge functions.
- **Data export** for canceled subscribers (nice-to-have before a hard revoke).
