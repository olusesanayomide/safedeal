# SafeDeal — Peer-to-Peer (P2P) Escrow & Milestone Payment App

> **AI Agent Context & Project Blueprint**  
> Place this `ROADMAP.md` file in the root of your `safedeal/` repository. When prompting an AI coding assistant (Cursor, Windsurf, Claude Code, Copilot), reference `@ROADMAP.md` so it adheres strictly to the architecture, security boundaries, and milestone scope below.

---

## 1. Project Overview & Tech Stack

**SafeDeal** is a mobile-first Peer-to-Peer (P2P) escrow and milestone payment application tailored for the Nigerian market (NGN / ₦). Buyers lock funds into escrow for agreed milestones, sellers submit cryptographic/hardware-verified proof of delivery, and buyers authorize fund release via biometric confirmation.

### Core Stack

* **Mobile Framework:** React Native + Expo SDK (TypeScript, strict mode)
* **Navigation:** Expo Router (File-based routing with `(auth)` and `(app)` route groups)
* **Styling & UI:** NativeWind (Tailwind CSS for RN), `@gorhom/bottom-sheet`, `react-native-reanimated`, `@shopify/flash-list`
* **Forms & Validation:** `react-hook-form` + `zod`
* **State & Offline Storage:** TanStack Query (`@tanstack/react-query`), `react-native-mmkv`, `@react-native-community/netinfo`
* **Hardware & Security:** `expo-secure-store`, `expo-local-authentication`, `expo-image-picker`, `expo-location`, `expo-haptics`
* **Backend & Database:** Supabase (PostgreSQL, Auth, Storage, Edge Functions with Row-Level Security)
* **Payments:** Paystack (Test Mode sandbox for Naira checkout + server-side HMAC-SHA512 webhook verification)
* **Testing & Observability:** Maestro (E2E mobile testing), Sentry (crash reporting), EAS Build + JADX (APK reverse-engineering audit)

---

## 2. AI Agent Guardrails (Non-Negotiable Rules)

When generating code for this repository, follow these rules without exception:

1. **Zero Secret Keys in Mobile Client:** Never place `PAYSTACK_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or signing secrets in the Expo app or `.env` variables prefixed with `EXPO_PUBLIC_`. Secret keys belong exclusively inside Supabase Edge Functions (`supabase/functions/`).
2. **Never Trust Client Payment Callbacks:** Mobile Paystack SDK/WebView success callbacks are for UI feedback only. A deal's status may **only** transition from `PENDING_PAYMENT` to `FUNDED` inside a verified backend webhook handler (`charge.success` validated with HMAC-SHA512 `x-paystack-signature`).
3. **Store Money in Kobo (`BIGINT`):** Never use floating-point numbers (`FLOAT`/`DOUBLE`) for currency. Store all Naira amounts as integer **kobo** (`₦1,000.00` = `100000` kobo) in Postgres and convert to formatted Naira (`₦`) only at the UI presentation layer.
4. **Enforce Authorization in Postgres RLS:** Do not rely solely on client-side UI hiding. Every table (`deals`, `milestones`, `delivery_proofs`, `transactions`) must enforce strict Row-Level Security policies ensuring only the `buyer_id` can approve/release funds and only the `seller_id` can upload delivery proof.
5. **Sensitive Tokens in `expo-secure-store`:** Store Supabase Auth JWTs and session tokens in `expo-secure-store` (encrypted Keychain/Keystore). Use `react-native-mmkv` only for non-sensitive UI/query cache.
6. **Idempotent State Transitions:** Webhook handlers and fund-release functions must be idempotent (check current state and reference IDs before mutating balances or statuses) to prevent double-crediting or replay attacks.

---

## 3. Repository Structure

```text
safedeal/
├── app/
│   ├── (auth)/                     # Unauthenticated routes
│   │   ├── _layout.tsx
│   │   ├── login.tsx
│   │   └── register.tsx
│   ├── (app)/                      # Protected routes (redirects if no valid session)
│   │   ├── (tabs)/                 # Bottom tab navigation
│   │   │   ├── _layout.tsx
│   │   │   ├── index.tsx           # Home: Escrow balance summary & active deals
│   │   │   ├── create.tsx          # Multi-step Create Escrow Deal wizard
│   │   │   ├── activity.tsx        # High-speed FlashList transaction history
│   │   │   └── profile.tsx         # Security settings, biometrics toggle, sign out
│   │   └── deals/
│   │       └── [id].tsx            # Dynamic deal details, proof upload & fund release
│   └── _layout.tsx                 # Root providers (Auth, TanStack Query, GestureHandler)
├── components/
│   ├── ui/                         # Primitives: Button, Input, Card, StatusBadge, OfflineBanner
│   └── deals/                      # DealCard, MilestoneTimeline, ProofUploader, ReceiptSheet
├── lib/
│   ├── supabase.ts                 # Supabase client backed by expo-secure-store
│   ├── mmkv.ts                     # MMKV storage instance & TanStack Query persister
│   ├── validation.ts               # Zod schemas (Nigerian phone numbers, kobo amounts)
│   └── currency.ts                 # Kobo <-> Naira formatting utilities
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql  # Tables, enums, triggers, and strict RLS policies
│   └── functions/
│       └── paystack-webhook/
│           └── index.ts            # Deno Edge Function verifying x-paystack-signature
├── maestro/
│   └── create_deal_flow.yaml       # Automated E2E test script
├── types/
│   └── database.types.ts           # Generated Supabase TypeScript types
├── ROADMAP.md                      # This file
└── SECURITY.md                     # Threat model & JADX APK audit findings
```

---

## 4. Progressive Build Milestones

### Milestone 1: Mobile UI, Navigation & Local State (Weeks 1–2)

**Goal:** Master React Native layout primitives, Expo Router navigation, and strict form validation using mocked local data.

* [ ] Initialize Expo TypeScript project (`npx create-expo-app@latest safedeal`) and configure NativeWind.
* [ ] Configure Expo Router with `(auth)` and `(app)/(tabs)` route groups plus dynamic `deals/[id].tsx`.
* [ ] Build core UI components (`Button`, `Input`, `StatusBadge`, `DealCard`) respecting `SafeAreaView` and `KeyboardAvoidingView`.
* [ ] Implement `lib/currency.ts` to format integer kobo into `₦` strings (`Intl.NumberFormat('en-NG')`).
* [ ] Define strict `zod` schemas in `lib/validation.ts`:
  * [ ] Deal title & description length constraints.
  * [ ] Minimum escrow amount (e.g., `₦1,000` / `100000` kobo).
  * [ ] Valid Nigerian phone number (`+234...` or `070/080/081/090/091...`) or counterparty email.
  * [ ] At least one deliverable milestone with a due date.
* [ ] Build the multi-step **Create Escrow Deal** wizard (`app/(app)/(tabs)/create.tsx`) with `react-hook-form`.
* [ ] Build the Home screen (`index.tsx`) showing mock locked escrow funds, pending releases, and active deal cards.

**Definition of Done:** Users can navigate all tabs, fill out and validate the multi-step Create Deal form with clear error states, and inspect mock deals in `deals/[id].tsx` on a physical device via Expo Go.

---

### Milestone 2: Hardware APIs & Encrypted Local Storage (Weeks 3–4)

**Goal:** Integrate native device capabilities and secure storage so the app behaves like a production fintech product.

* [ ] Configure `expo-secure-store` wrapper for sensitive local keys and user preferences.
* [ ] Build **Proof-of-Delivery Uploader** (`components/deals/ProofUploader.tsx`) for sellers:
  * [ ] Request camera/gallery permissions cleanly with fallback UI if denied.
  * [ ] Capture/select delivery photo via `expo-image-picker`.
  * [ ] Capture drop-off coordinates and timestamp via `expo-location` and attach metadata to the proof payload.
* [ ] Build **Biometric Transaction Guard** using `expo-local-authentication`:
  * [ ] Prompt FaceID / Fingerprint before executing **Approve & Release Funds**.
  * [ ] Handle devices without enrolled biometrics gracefully (device PIN fallback).
* [ ] Add tactile feedback using `expo-haptics` on tab switches, form step completion, and biometric approval.

**Definition of Done:** Sellers can capture a geotagged delivery photo, and buyers must pass a native biometric prompt before triggering the fund-release action.

---

### Milestone 3: Full-Stack Backend, Auth & Paystack Integration (Weeks 5–7)

**Goal:** Connect Supabase and Paystack Test Mode with defense-in-depth authorization and webhook security.

* [ ] Create Supabase project and write `supabase/migrations/001_initial_schema.sql`:
  * [ ] Tables: `profiles`, `deals`, `milestones`, `delivery_proofs`, `ledger_entries`.
  * [ ] Deal status state machine: `DRAFT` -> `PENDING_PAYMENT` -> `FUNDED` -> `PROOF_SUBMITTED` -> `RELEASED` (or `DISPUTED`).
* [ ] Write and verify **Row-Level Security (RLS)** policies:
  * [ ] `SELECT`: Allowed only if `auth.uid() = buyer_id OR auth.uid() = seller_id`.
  * [ ] `INSERT` on `delivery_proofs`: Allowed only if `auth.uid() = seller_id` and deal status is `FUNDED`.
  * [ ] `UPDATE` status to `RELEASED`: Allowed only via controlled RPC/policy where `auth.uid() = buyer_id` and status is `PROOF_SUBMITTED`.
* [ ] Wire `lib/supabase.ts` auth session persistence to `expo-secure-store` and implement `(auth)/login.tsx` & `register.tsx`.
* [ ] Configure private Supabase Storage bucket (`delivery-proofs`) with signed URL access restricted to deal participants.
* [ ] Integrate **Paystack Checkout** (Test Mode `pk_test_...`) in `deals/[id].tsx` so buyers can fund a deal in Naira.
* [ ] Build and deploy `supabase/functions/paystack-webhook/index.ts`:
  * [ ] Verify `x-paystack-signature` header using HMAC-SHA512 and `PAYSTACK_SECRET_KEY`.
  * [ ] Validate `event === 'charge.success'`, verify `data.amount` matches the deal's `amount_kobo`, and verify `data.currency === 'NGN'`.
  * [ ] Idempotently update deal status to `FUNDED` and record an immutable ledger entry.

**Definition of Done:** A buyer can register, create a deal, fund it with a Paystack test card, and watch the deal status update to `FUNDED` only after the Edge Function verifies Paystack's webhook signature. Unauthorized users receive zero rows when querying another user's deal ID.

---

### Milestone 4: Offline Resilience, Push Alerts & Smooth UX (Weeks 8–9)

**Goal:** Handle unstable mobile networks gracefully and deliver 60–120 FPS interactions.

* [ ] Replace standard `ScrollView`/`FlatList` in `activity.tsx` with `@shopify/flash-list` for high-speed transaction rendering.
* [ ] Build an interactive transaction receipt drawer using `@gorhom/bottom-sheet` + `react-native-reanimated`.
* [ ] Configure `react-native-mmkv` as a persistent cache layer for TanStack Query (`PersistQueryClientProvider`).
* [ ] Add a global `OfflineBanner` component powered by `@react-native-community/netinfo` that informs users when offline and disables mutating payment buttons safely.
* [ ] Configure Expo Push Notifications (`expo-notifications`):
  * [ ] Save Expo push tokens to `profiles` on login.
  * [ ] Trigger push alerts when a deal is funded (`FUNDED`), proof is uploaded (`PROOF_SUBMITTED`), or funds are released (`RELEASED`).
  * [ ] Configure deep linking so tapping a notification opens `safedeal://deals/[id]`.

**Definition of Done:** Turning on Airplane Mode still displays cached deals and transaction history without crashes, clearly displays an offline indicator, and blocks unsafe mutations. Push notifications deep-link directly to the relevant deal.

---

### Milestone 5: Native Dev Builds, E2E Testing & Security Audit (Weeks 10–12)

**Goal:** Produce a release-grade build, automated tests, and a documented AppSec audit for your portfolio.

* [ ] Run `npx expo prebuild` to generate native `android/` and `ios/` directories and configure a custom Development Build.
* [ ] Integrate Sentry (`@sentry/react-native`) with source maps and PII scrubbing (ensure tokens, phone numbers, and keys are stripped from breadcrumbs).
* [ ] Write automated E2E tests in `maestro/create_deal_flow.yaml` covering login, form validation, deal creation, and detail screen rendering.
* [ ] Build a production/preview Android `.apk` via EAS Build (`eas build -p android --profile preview`).
* [ ] **Self-Pentest & Binary Audit:**
  * [ ] Decompile the `.apk` using **JADX** (`jadx-gui`).
  * [ ] Search the decompiled Java/Kotlin code and `assets/index.android.bundle` to verify zero secret keys (`sk_test_`, `service_role`) exist.
  * [ ] Test IDOR (Insecure Direct Object Reference) against Supabase REST endpoints using a secondary test account's JWT.
* [ ] Write `SECURITY.md` and finalize `README.md` documenting architecture diagrams, threat model, RLS policies, and JADX audit proof.

**Definition of Done:** Green Maestro E2E test run, verified clean JADX APK inspection, and a complete `README.md` + `SECURITY.md` ready for engineering and AppSec interviews.

---

## 5. Security & Threat Model Quick Reference

| Threat Vector | Attack Scenario | SafeDeal Control |
| :--- | :--- | :--- |
| **Spoofed Payment Confirmation** | Attacker intercepts mobile client callback to mark deal `FUNDED` without paying. | Server-side Paystack webhook verifying `x-paystack-signature` (HMAC-SHA512) + exact kobo amount check. |
| **IDOR / Unauthorized Deal Access** | User B guesses Deal UUID belonging to User A and reads private terms or proofs. | Postgres Row-Level Security (`auth.uid() IN (buyer_id, seller_id)`) + private signed Storage URLs. |
| **Premature Fund Release** | Seller or third party calls release endpoint before buyer approves. | Database-enforced state machine + RLS restricting `RELEASED` transition strictly to `buyer_id` + client biometric check. |
| **Hardcoded API Secrets** | Attacker decompiles APK to extract Paystack secret or Supabase admin keys. | Secrets isolated in Supabase Edge Functions; verified via JADX static binary analysis in Milestone 5. |
| **Session Token Theft** | Malware or backup extraction reads unencrypted AsyncStorage tokens. | Auth JWTs stored exclusively in hardware-backed `expo-secure-store`. |
