# SafeDeal — Peer-to-Peer (P2P) Escrow App

![React Native](https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black)
![Expo](https://img.shields.io/badge/Expo-~58.1-000020?style=flat-square&logo=expo&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Paystack](https://img.shields.io/badge/Paystack-Escrow_Checkout-00C3F7?style=flat-square)
![AppSec](https://img.shields.io/badge/AppSec-JADX_%7C_HMAC--SHA512-DC2626?style=flat-square)

> **Development Status:** Early active development (**Core UI & Validation**).  
> The Expo Router application shell is initialized; backend, payment, offline-storage, biometric, and security integrations listed below are actively being built and are labeled accordingly.

---

## 1. Project Overview

**SafeDeal** is a peer-to-peer (P2P) digital escrow application built for Nigeria's social commerce and freelance ecosystem.

### Problem Statement
Across Instagram/WhatsApp commerce, gadget sales, independent contracting, and service delivery, buyers face the risk of paying upfront without receiving goods, while sellers risk delivering work or items without getting paid. SafeDeal acts as a neutral digital escrow intermediary that locks buyer funds in Naira (`₦`) and releases payouts—either as a single lump-sum upon delivery or in staged payouts for larger projects—only after verifiable proof of delivery and biometric buyer approval.

---

## 2. Core User Flow

1. **Deal Creation** *(In Development — UI & Zod Validation)*  
   Buyer or seller initiates a deal specifying the total amount in Naira (stored internally in kobo as `BIGINT` to prevent floating-point drift), counterparty contact (Nigerian phone number or email), and payout structure (single-release on delivery or multi-stage deliverables).
2. **Escrow Funding** *(Planned / In Development)*  
   Buyer funds the deal via Paystack checkout. Funds remain locked in escrow until delivery conditions are satisfied.
3. **Proof of Delivery** *(Planned / In Development)*  
   Seller submits photo evidence (`expo-image-picker`) tagged with drop-off GPS coordinates (`expo-location`).
4. **Biometric Approval & Release** *(Planned / In Development)*  
   Buyer reviews the delivery proof, authenticates via FaceID/Fingerprint (`expo-local-authentication`), and authorizes fund release.

---

## 3. Tech Stack & Integration Status

| Layer | Technology | Status |
| :--- | :--- | :--- |
| **Mobile & Routing** | React Native, Expo, TypeScript, Expo Router (`(auth)` and `(app)` route groups) | Core shell initialized; auth/app groups in development |
| **UI & Performance** | React Native `StyleSheet`, Reanimated, `@gorhom/bottom-sheet`, Shopify `FlashList`, `expo-haptics` | Reanimated installed; BottomSheet, FlashList, Haptics in development |
| **Forms & Validation** | `react-hook-form` + `zod` (Naira currency & Nigerian phone number validation) | In development |
| **Data & Offline Resilience** | TanStack Query, `react-native-mmkv`, `@react-native-community/netinfo` | In development |
| **Backend & Auth** | Supabase (PostgreSQL, Row-Level Security, Edge Functions), `expo-secure-store` | In development |
| **Payments** | Paystack (Test Mode integration with server-side HMAC-SHA512 webhook verification) | In development |
| **Security & QA** | Sentry, Maestro E2E tests, EAS Build, JADX APK static analysis | In development |

---

## 4. Security Architecture & Threat Model

### Security Controls

- **Server-Side Payment Verification** *(Target Architecture — In Development)*  
  Paystack `charge.success` events are validated exclusively inside backend Supabase Edge Functions by verifying the `x-paystack-signature` HMAC-SHA512 header against the webhook payload. Mobile client callbacks are never trusted to mutate escrow state.
- **Database-Enforced Authorization** *(Target Architecture — In Development)*  
  Supabase Row-Level Security (RLS) policies enforce strict state-transition boundaries at the database layer: only the designated buyer can authorize fund releases, only the designated seller can upload delivery proof, and deal records are visible exclusively to participating parties.
- **Hardware-Backed Session & Action Guards** *(Target Architecture — In Development)*  
  Authentication JWTs are persisted in encrypted hardware-backed storage via `expo-secure-store` (Android Keystore / iOS Keychain) rather than plaintext `AsyncStorage`. Payout release actions are gated behind device biometrics (`expo-local-authentication`).
- **APK Bundle Auditing** *(Target QA Gate — In Development)*  
  Compiled release APKs generated via EAS Build are decompiled and audited with **JADX** to verify zero secret keys (`sk_test_...`, Supabase service role keys, or webhook secrets) leak into the client bundle.

### Threat Model

| Threat / Attack Vector | Potential Impact | Control / Mitigation | Status |
| :--- | :--- | :--- | :--- |
| **Client-side payment spoofing** | Attacker fakes a Paystack success callback to mark an unpaid deal as funded | State transitions occur solely in Edge Functions after `x-paystack-signature` HMAC-SHA512 verification | In Development |
| **Unauthorized deal access / IDOR** | Third party reads deal details or triggers payout on another user's transaction | PostgreSQL RLS restricts `SELECT` to deal participants and `UPDATE` by role (`buyer` vs. `seller`) | In Development |
| **Floating-point currency rounding** | Precision loss or balance discrepancies during Naira/kobo conversions or staged splits | All monetary amounts stored and computed in kobo as `BIGINT` | In Development |
| **Token theft on compromised device** | Session hijacking via plaintext local storage extraction | JWTs stored exclusively in `expo-secure-store` (Android Keystore / iOS Keychain) | In Development |
| **Unauthorized payout release** | Someone with unlocked physical access approves an escrow release | Sensitive payout approvals require fresh biometric verification (`expo-local-authentication`) | In Development |
| **Secret leakage in mobile binary** | Extraction of Paystack secret key or Supabase service role key from APK | Secret keys isolated to Edge Functions; release APKs statically audited with JADX | In Development |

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
│   │   ├── index.tsx
│   │   └── explore.tsx
│   ├── components/           # Shared UI primitives and themed components
│   │   └── ui/
│   ├── constants/
│   │   └── theme.ts
│   ├── hooks/
│   └── global.css
├── app.json
├── package.json
└── tsconfig.json
```

---

## 6. Local Setup

### Prerequisites
- Node.js (LTS) & `npm`
- Expo CLI / Android Studio Emulator or iOS Simulator (or Expo Go for basic UI preview; native modules such as MMKV and biometrics require an EAS development build)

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
