# SafeDeal — Peer-to-Peer (P2P) Escrow-Style Transaction App

> **AI Agent Context & Project Blueprint**  
> This `ROADMAP.md` defines the architecture, non-negotiable security boundaries, data model, and execution plan for `safedeal/`. All generated code must adhere strictly to the transaction integrity rules, state machine, and MVP scope below.

---

## 1. Scope & Product Framing

**SafeDeal** is a mobile-first Peer-to-Peer (P2P) **escrow-style transaction workflow** tailored for Nigeria (`NGN` / `₦`). It enables two strangers to transact with greater confidence through a controlled payment, delivery-proof, confirmation, and dispute-resolution lifecycle.

> **Simulation Disclaimer:** The MVP uses **Paystack Test Mode** to simulate Naira checkout and webhook settlement. It demonstrates an escrow-style transaction workflow and ledger architecture, not a legally licensed escrow custody or disbursement arrangement.

### Primary Actors

* **Buyer:** Creates a deal, funds it via Paystack Test Mode, confirms delivery, or raises a dispute.
* **Seller:** Reviews and accepts deal terms, uploads delivery proof (photo + tracking details).
* **Mediator:** Reviews disputed deals and issues an auditable resolution (`RELEASED` or `REFUND_PENDING` → `REFUNDED`). *(MVP uses a lightweight web/admin view rather than a dedicated mobile role.)*

---

## 2. Core Stack

### MVP Stack

* **Mobile & Web Framework:** React Native + Expo SDK (TypeScript, strict mode) + **Expo Web** (`react-native-web`) for zero-friction invite links & Mediator web view
* **Navigation & Deep Linking:** Expo Router (`src/app/(auth)`, `src/app/(app)`, and public/shared `/deal/[id]` invite route) + iOS Universal Links & Android App Links
* **Styling & UI:** React Native `StyleSheet` (clean theme tokens)
* **Forms & Validation:** `react-hook-form` + `zod` (Nigerian phone numbers, kobo amounts)
* **Data Fetching:** TanStack Query (`@tanstack/react-query`)
* **Backend & Database:** Supabase (PostgreSQL, Auth, Storage, Edge Functions, Row-Level Security, Atomic RPCs)
* **Session Security:** `expo-secure-store` on iOS/Android (encrypted Keychain/Keystore for Supabase JWTs) with a platform-safe web storage adapter on Expo Web (requiring strict XSS/CSP hygiene)
* **Media Capture:** `expo-image-picker` (delivery proof photo upload)
* **Payments:** Paystack Test Mode (Checkout + Edge Function webhook signature verification + `/transaction/verify` cross-check)
* **Testing & Observability:** Automated SQL/RPC tests, Maestro E2E tests, EAS Build

### Post-MVP Hardening (Phase 2 — Weeks 9–12)

* Biometric confirmation (`expo-local-authentication`) — *local device presence only; never replaces backend authorization*
* Geolocation metadata (`expo-location`) on delivery proofs
* Offline query persistence (`react-native-mmkv` + `@react-native-community/netinfo`)
* Push notifications (`expo-notifications`) with deep linking
* Sentry crash reporting with PII scrubbing
* EAS preview APK static analysis with **JADX**
* Multi-stage milestone payouts (v2 schema extension)

---

## 3. Non-Negotiable Architecture & Security Rules

1. **Zero Secret Keys in Mobile Client:** Never place `PAYSTACK_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or webhook secrets in the Expo app or `EXPO_PUBLIC_*` env vars. Secrets live exclusively in Supabase Edge Functions (`supabase/functions/`).
2. **No Direct Client Financial Mutations:** The mobile client must **never** execute `UPDATE deals SET status = 'RELEASED'` or mutate `ledger_entries`. Direct `UPDATE` privileges on protected financial/status columns are revoked. All state transitions run through controlled PostgreSQL RPCs (`accept_deal`, `release_deal`, `raise_dispute`, `resolve_dispute`) or verified Edge Functions.
3. **Atomic Row-Locked State Transitions:** Every financial RPC must:
   * Authenticate `auth.uid()` and verify role authorization.
   * Lock the deal row (`SELECT ... FOR UPDATE`).
   * Assert the exact valid source state.
   * Prevent duplicate execution (idempotency check).
   * Insert balanced double-entry `ledger_entries` and an `audit_logs` record.
   * Commit in a single database transaction.
4. **Append-Only Double-Entry Ledger in Kobo (`BIGINT`):** Never use `FLOAT`/`DOUBLE` for money. Store all Naira amounts as integer **kobo** (`₦1,000.00` = `100000`). Model `ledger_entries` as append-only balanced debits/credits; reversals or refunds must use compensating entries, never `UPDATE`/`DELETE`.
5. **Two-Layer Paystack Verification:**
   * Verify `x-paystack-signature` (HMAC-SHA512 over the **raw** request body).
   * Cross-check `GET /transaction/verify/:reference` against Paystack's API.
   * Confirm `status === 'success'`, expected `reference`, exact `amount` in kobo, `currency === 'NGN'`, and associated `deal_id`.
   * Enforce a `UNIQUE` constraint on `provider_reference` to prevent replay/double-crediting.
6. **Biometrics Are Not Authorization:** Device biometrics (`expo-local-authentication`) only confirm local user presence. Backend RPCs must independently enforce `auth.uid()` authorization on every release.
7. **Sensitive Tokens in `expo-secure-store`:** Store Supabase Auth JWTs exclusively in `expo-secure-store`.

---

## 4. MVP Database Schema & State Machine

### Core Tables (6 Tables)

| Table | Responsibility |
| :--- | :--- |
| `profiles` | User identity, role metadata, and Nigerian phone/email contact |
| `deals` | Single-release deal terms, `amount_kobo` (`BIGINT`), participants, and lifecycle `status` |
| `delivery_proofs` | Seller-submitted photo storage path and tracking/delivery notes |
| `disputes` | Dispute reason, evidence references, mediator decision, and resolution notes |
| `ledger_entries` | Append-only double-entry debit/credit rows in kobo (`BIGINT`) |
| `audit_logs` | Immutable log of actor, action, source/target state, and metadata |

*(Optional supporting tables such as `payment_attempts` with `UNIQUE(provider_reference)` may be added during Paystack integration.)*

### Deal Lifecycle State Machine

```text
DRAFT
  ↓
PENDING_SELLER_ACCEPTANCE
  ↓
PENDING_PAYMENT
  ↓
FUNDED
  ↓
PROOF_SUBMITTED
  ↓
RELEASED
```

**Alternative & Dispute Transitions:**

* `DRAFT` → `CANCELLED` *(Buyer)*
* `PENDING_SELLER_ACCEPTANCE` → `CANCELLED` *(Buyer or Seller)*
* `PENDING_PAYMENT` → `EXPIRED` *(System/Timeout)*
* `FUNDED` → `DISPUTED` *(Buyer or Seller)*
* `PROOF_SUBMITTED` → `DISPUTED` *(Buyer or Seller)*
* `DISPUTED` → `RELEASED` | `REFUND_PENDING` *(Mediator)*
* `REFUND_PENDING` → `REFUNDED` *(System/Mediator)*

---

## 5. MVP Screens & Repository Structure

### MVP Mobile Screens + Zero-Friction Web Surfaces

1. **Home Dashboard** (`(tabs)/index.tsx`) — Locked balance summary, active deals, pending actions.
2. **Create Deal** (`(tabs)/create.tsx`) — Item details, price (`₦` → kobo), seller contact, terms, confirmation deadline; generates shareable Universal/App Link (`/deal/[id]?token=[invite_token]`).
3. **Deal Details** (`deals/[id].tsx`) — Participants, current state, accept/fund/confirm/dispute actions.
4. **Shared Deal Invite Route** (`deal/[id].tsx` — **Mobile Deep Link + Zero-Friction Web**) — Opened natively via Universal Links (iOS) / App Links (Android) if installed, or seamlessly in the mobile-responsive Expo Web view if not installed. Calls `preview_deal_invite()`, authenticates the user, executes `accept_deal()` or Paystack checkout in-browser, and displays a post-action prompt to install the mobile app.
5. **Delivery Proof** (modal/section in `deals/[id].tsx` or `deals/[id]/proof.tsx`) — Photo upload and tracking info.
6. **Dispute Resolution** (`deals/[id]/dispute.tsx`) — Raise dispute, submit evidence, view mediator decision.
7. **Activity** (`(tabs)/activity.tsx`) — Transaction history and ledger-backed records.
8. **Mediator Web View** — Lightweight web route / admin interface for reviewing `DISPUTED` deals and invoking `resolve_dispute`.

### Target Repository Layout

```text
safedeal/
├── src/
│   ├── app/
│   │   ├── (auth)/                     # Login & registration
│   │   ├── (app)/
│   │   │   ├── (tabs)/                 # index, create, activity, profile
│   │   │   └── deals/                  # [id].tsx, proof, dispute
│   │   ├── deal/
│   │   │   └── [id].tsx                # Public Universal/App Link + Expo Web invite route
│   │   └── _layout.tsx                 # Root providers (Auth, TanStack Query)
│   ├── components/
│   │   ├── ui/                         # Button, Input, Card, StatusBadge
│   │   └── deals/                      # DealCard, ProofUploader, DisputeCard
│   ├── constants/
│   ├── hooks/
│   └── lib/
│       ├── supabase.ts                 # Supabase client backed by expo-secure-store
│       ├── validation.ts               # Zod schemas (Nigerian phone, kobo amounts)
│       └── currency.ts                 # Kobo <-> Naira (₦) formatting
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql      # 6 tables, enums, RLS policies, atomic RPCs
│   └── functions/
│       ├── paystack-init/              # Initialize Paystack test transaction
│       └── paystack-webhook/           # HMAC-SHA512 + /transaction/verify handler
├── maestro/
│   └── mvp_deal_flow.yaml              # E2E flow tests
├── types/
│   └── database.types.ts               # Generated Supabase TypeScript types
├── README.md
├── ROADMAP.md
└── SECURITY.md
```

---

## 6. Execution Plan (6–8 Week MVP + Optional Hardening)

### Milestone 1 (Weeks 1–2): Database Schema, State Machine & RPC Contracts

**Goal:** Establish the financial data model, authorization boundaries, and atomic state transitions before building mobile screens.

* [x] Write `supabase/migrations/` (`001`–`008`) with the 6 core tables (`profiles`, `deals`, `delivery_proofs`, `disputes`, `ledger_entries`, `audit_logs`), `TEXT + CHECK` constraints, FK indexes, and `delivery-proofs` storage bucket/RLS.
* [x] Enforce strict RLS policies and least-privilege `GRANT`s: participants-only `SELECT`, revoke direct `UPDATE` on financial/status fields.
* [x] Implement atomic PostgreSQL RPCs (`submit_deal`, `preview_deal_invite`, `accept_deal`, `fund_deal_from_webhook`, `submit_delivery_proof`, `release_deal`, `raise_dispute`, `resolve_dispute`, `cancel_deal`, `expire_deal`, `complete_refund`) with `SELECT ... FOR UPDATE` row locks, state assertions, double-entry ledger writes, and `audit_logs`.
* [x] Add `UNIQUE` constraint on `provider_reference` and run automated SQL/RPC tests (`supabase/tests/001_milestone1_verification.sql`) covering state-skipping, IDOR, webhook/release idempotency, and dispute resolution.
* [x] Generate `types/database.types.ts`.

### Milestone 2 (Weeks 3–4): Mobile Foundation, Hybrid Web Invite & Core Screens

**Goal:** Build the React Native + Expo Router client (plus Expo Web invite route) directly against the verified database schema and RPC contracts.

* [ ] Implement `src/lib/supabase.ts` with `expo-secure-store` on native + platform-safe web storage fallback, and `(auth)/login.tsx` + `register.tsx`.
* [ ] Build `src/lib/currency.ts` (integer kobo ↔ `₦` formatting) and `src/lib/validation.ts` (`zod` schemas for Nigerian phones and minimum kobo amounts).
* [ ] Build the 6 MVP screens: Home Dashboard, Create Deal, Deal Details, Delivery Proof upload (`expo-image-picker` + private `delivery-proofs` Storage bucket), Dispute Resolution, and Activity.
* [ ] Build the zero-friction shared invite route (`deal/[id].tsx?token=...`) supporting `preview_deal_invite()`, auth, `accept_deal()`, and a post-action mobile app install prompt on Expo Web.

### Milestone 3 (Weeks 5–6): Paystack Test Mode, Webhooks & Dispute Flow

**Goal:** Wire end-to-end simulated Naira funding (mobile + browser), server-side verification, and mediator resolution.

* [ ] Build `paystack-init` Edge Function to initialize Test Mode transactions with server-derived `amount_kobo` and `deal_id` metadata (usable from both native WebView and Expo Web).
* [ ] Build `paystack-webhook` Edge Function: verify `x-paystack-signature` (HMAC-SHA512 on raw body), cross-check `GET /transaction/verify/:reference`, verify amount/currency/reference idempotency, transition deal to `FUNDED`, and write balanced `ledger_entries`.
* [ ] Build lightweight Mediator web view/admin interface to review evidence and invoke `resolve_dispute`.

### Milestone 4 (Weeks 7–8): Security Testing, Deep Links, E2E & Portfolio Release

**Goal:** Verify every security invariant, configure Universal/App Links, and ship a clean, testable MVP.

* [ ] Configure iOS Universal Links (`apple-app-site-association`) and Android App Links (`assetlinks.json`) in `app.json` + web hosting so `/deal/[id]?token=...` opens natively when the app is installed and falls back to Expo Web when not.
* [ ] Implement loading, error, and network-failure handling across all mutating actions.
* [ ] Run IDOR & authorization test suite (secondary test account JWTs against REST/RPC endpoints).
* [ ] Run Maestro E2E tests (`maestro/mvp_deal_flow.yaml`), deploy Expo Web target, and generate EAS preview build.
* [ ] Finalize `SECURITY.md` (threat model + test evidence) and `README.md`.

### Milestone 5 (Weeks 9–12 — Post-MVP Hardening, Optional)

* [ ] Add `expo-local-authentication` biometric guard before release confirmation (UI gate only).
* [ ] Add `expo-location` metadata to delivery proofs.
* [ ] Add `react-native-mmkv` query persistence + `@react-native-community/netinfo` offline banner.
* [ ] Add `expo-notifications` push alerts + deep linking.
* [ ] Integrate Sentry (with PII scrubbing) and perform JADX static APK audit.

---

## 7. MVP Acceptance Checklist (0/5 Passed)

The MVP is complete only when all five scenarios are demonstrated and backed by tests:

* [ ] **1. Two-Account Deal Creation & Acceptance:** Buyer creates a deal and a separate Seller account reviews and accepts it.
* [ ] **2. Verified Paystack Test Mode Funding:** Buyer funds the deal via Paystack Test Mode; the `paystack-webhook` Edge Function verifies both the HMAC-SHA512 signature and `/transaction/verify` before updating the deal to `FUNDED` and writing balanced ledger entries.
* [ ] **3. IDOR / Unauthorized Access Rejection:** An unrelated third-party user receives zero rows / `403` when attempting to read another user's deal or delivery proof.
* [ ] **4. Concurrent Release Idempotency:** Two simultaneous `release_deal` requests cannot double-credit or create duplicate `ledger_entries`.
* [ ] **5. Dispute & Mediator Resolution:** Buyer raises a dispute and the Mediator resolves it (`RELEASED` or `REFUND_PENDING` → `REFUNDED`) with an immutable `audit_logs` record and compensating ledger entries.
