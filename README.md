# SafeDeal — Peer-to-Peer (P2P) Escrow-Style Transaction App

![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)
![Expo](https://img.shields.io/badge/Expo-~58.1-000020?style=flat-square&logo=expo&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS_%2B_RPC-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Paystack](https://img.shields.io/badge/Paystack-Test_Mode_Checkout-00C3F7?style=flat-square)
![AppSec](https://img.shields.io/badge/AppSec-HMAC--SHA512_%7C_Double--Entry_Ledger-DC2626?style=flat-square)

> **Development Status:** Early active development (**MVP Architecture & Core UI Shell**).  
> The Expo Router application shell is initialized. Database schema, atomic PostgreSQL RPCs, Paystack Test Mode integration, and mobile screens are actively in development and labeled accordingly below.
>
> **Simulation Notice:** SafeDeal demonstrates a P2P **escrow-style transaction workflow using Paystack Test Mode** (simulated payments). Real-money custody and disbursement require separate regulatory and payment-provider licensing.

---

## 1. Project Overview

**SafeDeal** is a mobile-first Peer-to-Peer (P2P) escrow-style transaction application built for Nigeria's social commerce and freelance market (`NGN` / `₦`).

### Problem Statement

Across Instagram/WhatsApp commerce, gadget sales, and independent contracting, buyers risk paying upfront without receiving goods, while sellers risk delivering work without getting paid. SafeDeal introduces a controlled payment, delivery-proof, confirmation, and dispute-resolution workflow across three actors:

- **Buyer:** Creates a deal, funds it via Paystack Test Mode, confirms delivery, or raises a dispute.
- **Seller:** Reviews and accepts deal terms, then uploads delivery proof (photo + tracking details).
- **Mediator:** Reviews disputed transactions and issues an auditable resolution (`RELEASED` or `REFUND_PENDING` → `REFUNDED`) via a lightweight web/admin interface.

---

## 2. Core User Flow (Hybrid Mobile + Zero-Friction Web Link)

1. **Deal Creation & Shareable Link** *(In Development — Schema & Zod Validation)*  
   Buyer creates a single-release deal specifying the item, amount in Naira (stored internally in kobo as `BIGINT`), seller contact (Nigerian phone/email), delivery terms, and confirmation deadline. Calling `submit_deal()` issues a single-use cryptographic invite link (`/deal/[id]?token=[invite_token]`) shareable via WhatsApp or Instagram.
2. **Zero-Friction Routing & Acceptance** *(In Development)*  
   - **App Installed:** iOS Universal Links / Android App Links open the deal natively in the React Native app.
   - **No App Installed:** The link opens seamlessly in the mobile-responsive **Expo Web** view—no forced download—where the counterparty calls `preview_deal_invite()`, signs in/registers, and executes `accept_deal()` directly in the browser (followed by an optional prompt to install the mobile app for push alerts and full history).
3. **Escrow-Style Funding** *(In Development)*  
   Buyer completes checkout via Paystack Test Mode (in-app or in-browser). The deal transitions to `FUNDED` only after server-side webhook and API verification, writing balanced double-entry rows to `ledger_entries`.
4. **Proof of Delivery** *(In Development)*  
   Seller submits photo evidence (`expo-image-picker` to private Supabase Storage) and tracking details (`FUNDED` → `PROOF_SUBMITTED`).
5. **Confirmation or Dispute** *(In Development)*  
   Buyer either confirms delivery to trigger atomic fund release (`RELEASED`) or raises a dispute (`DISPUTED`) for Mediator review and auditable resolution.

### Deal Lifecycle State Machine

```text
DRAFT → PENDING_SELLER_ACCEPTANCE → PENDING_PAYMENT → FUNDED → PROOF_SUBMITTED → RELEASED
```

Alternative paths: `CANCELLED` (from `DRAFT`/`PENDING_SELLER_ACCEPTANCE`), `EXPIRED` (from `PENDING_PAYMENT`), and `DISPUTED` → `RELEASED` or `REFUND_PENDING` → `REFUNDED` (from `FUNDED`/`PROOF_SUBMITTED`).

---

## 3. Tech Stack & Integration Status

### MVP Stack

| Layer | Technology | Status |
| :--- | :--- | :--- |
| **Mobile & Web** | React Native, Expo, TypeScript, Expo Router (`(auth)`, `(app)`, and `/deal/[id]` invite route) + **Expo Web** + Universal/App Links | Core shell initialized; route groups & deep links in development |
| **UI & Forms** | React Native `StyleSheet`, `react-hook-form` + `zod` (Naira & Nigerian phone validation) | In development |
| **Data Fetching** | TanStack Query (`@tanstack/react-query`) | In development |
| **Backend & Database** | Supabase (PostgreSQL, Row-Level Security, Atomic RPCs, Edge Functions, Private Storage) | In development |
| **Session & Media** | `expo-secure-store` (JWT storage), `expo-image-picker` (delivery proof) | In development |
| **Payments** | Paystack Test Mode (Checkout + Edge Function HMAC-SHA512 webhook + `/transaction/verify`) | In development |
| **Testing & Builds** | SQL/RPC concurrency & IDOR tests, Maestro E2E, EAS Build | In development |

### Post-MVP Hardening (Planned)

- **Device & Offline:** `expo-local-authentication` (biometric local presence guard), `expo-location` (delivery GPS metadata), `react-native-mmkv` + `@react-native-community/netinfo` (offline query cache), `expo-notifications` (deep-linked alerts).
- **Observability & Binary Audit:** Sentry (with PII scrubbing) and **JADX** APK static analysis.
- **v2 Features:** Multi-stage milestone payouts.

---

## 4. Security Architecture & Threat Model

### Security Controls

- **No Direct Client Financial Mutations** *(Target Architecture — In Development)*  
  The mobile client never executes direct `UPDATE` statements on deal status or ledger tables; direct update privileges on protected financial columns are revoked. All state transitions (`accept_deal`, `release_deal`, `raise_dispute`, `resolve_dispute`) execute inside atomic PostgreSQL RPCs that acquire a row lock (`SELECT ... FOR UPDATE`), verify `auth.uid()` and source state, write ledger/audit records, and commit in one transaction.
- **Append-Only Double-Entry Ledger** *(Target Architecture — In Development)*  
  Monetary amounts are stored in integer kobo (`BIGINT`)—never floating-point. `ledger_entries` records balanced debits and credits; refunds and corrections use compensating entries rather than mutating history.
- **Two-Layer Server-Side Paystack Verification** *(Target Architecture — In Development)*  
  Paystack `charge.success` events are processed exclusively inside Supabase Edge Functions by verifying `x-paystack-signature` (HMAC-SHA512 against the raw request body) **and** cross-checking `GET /transaction/verify/:reference` for status, exact `amount_kobo`, `currency === 'NGN'`, and matching `deal_id`. A `UNIQUE` constraint on `provider_reference` prevents replay/double-crediting.
- **Database-Enforced Authorization (RLS)** *(Target Architecture — In Development)*  
  PostgreSQL Row-Level Security restricts `SELECT` access strictly to participating deal parties (`buyer_id` / `seller_id`) and private Storage signed URLs.
- **Hardware-Backed Session Storage & Web Trade-Off** *(Target Architecture — In Development)*  
  On iOS/Android, Supabase Auth JWTs are persisted via `expo-secure-store` (Android Keystore / iOS Keychain). On the lightweight **Expo Web** invite route, a platform-safe browser storage adapter is used with strict XSS/CSP hygiene. Planned biometric prompts (`expo-local-authentication`) confirm local user presence only and never replace backend RPC authorization.

### Threat Model

| Threat / Attack Vector | Potential Impact | Control / Mitigation | Status |
| :--- | :--- | :--- | :--- |
| **Client-side payment spoofing** | Attacker fakes a Paystack callback to mark an unpaid deal as `FUNDED` | Edge Function verifies raw-body `x-paystack-signature` (HMAC-SHA512) + Paystack `/transaction/verify` API | In Development |
| **Direct client state tampering** | Client attempts `UPDATE deals SET status = 'RELEASED'` | Direct `UPDATE` revoked; transitions restricted to row-locked PostgreSQL RPCs | In Development |
| **Concurrent / duplicate release** | Race condition double-credits seller or duplicates ledger rows | `SELECT ... FOR UPDATE` row lock + strict state-machine check + `UNIQUE(provider_reference)` | In Development |
| **IDOR / unauthorized deal access** | Third party reads another user's deal or delivery proof | PostgreSQL RLS (`auth.uid()` participant check) + private Storage signed URLs | In Development |
| **Floating-point rounding drift** | Precision errors in Naira/kobo calculations | All amounts stored and computed in integer kobo (`BIGINT`) | In Development |
| **Token theft on device** | Session hijacking from plaintext local storage | JWTs stored exclusively in `expo-secure-store` (Keystore / Keychain) | In Development |
| **Secret leakage in mobile binary** | Extraction of Paystack secret or Supabase service role key | Secrets isolated to Supabase Edge Functions; audited with JADX in hardening phase | Planned |

---

## 5. Project Structure

Current repository layout (Expo Router `src/` structure):

```text
safedeal/
├── assets/
│   ├── expo.icon/
│   └── images/
├── scripts/
│   └── reset-project.js
├── src/
│   ├── app/                  # Expo Router entry & screens ((auth) & (app) groups in development)
│   │   ├── _layout.tsx
│   │   └── index.tsx
│   ├── components/           # Shared UI primitives and themed components
│   ├── constants/
│   │   └── theme.ts
│   ├── hooks/
│   └── global.css
├── app.json
├── package.json
├── ROADMAP.md                # Detailed MVP schema, RPC contracts & execution plan
└── tsconfig.json
```

---

## 6. Local Setup

### Prerequisites

- Node.js (LTS) & `npm`
- Expo CLI / Android Studio Emulator or iOS Simulator (or Expo Go for UI preview; native modules in later phases require an EAS development build)

### Installation & Run

```bash
# 1. Install dependencies
npm install

# 2. Start the Expo development server
npx expo start
```

Available platform scripts:

```bash
npm run android   # Launch on Android emulator/device
npm run ios       # Launch on iOS simulator
npm run web       # Launch web target
npm run lint      # Run Expo ESLint checks
```
