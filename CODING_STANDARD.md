# SafeDeal Coding Standard

This document is the authoritative engineering standard for the **SafeDeal** React Native + Supabase application. It optimizes for transaction integrity, AppSec, reliability, observability, and AI-assisted iteration without sacrificing clarity.

---

## First Principles

1. **Build for change.**  
   Preserve optionality. Isolate infrastructure adapters (`src/lib/supabase.ts`, payment Edge Functions) from domain validation and UI components so providers or storage layers can evolve without rewriting business rules.
2. **Make failure visible.**  
   Silent failure is operational debt—especially in financial workflows. Systems must fail loudly, predictably, and surface actionable errors to the user while logging technical context without leaking secrets or PII.
3. **Optimize for grep-ability.**  
   A developer or AI assistant should be able to trace any state transition or data flow with simple text search. Avoid hidden control flow and magic wiring.
4. **Keep logic local and composable.**  
   Prefer small pure functions (`src/lib/currency.ts`, `src/lib/validation.ts`), typed boundaries, and composition over deep component hierarchies.
5. **Bias toward explicitness over cleverness.**  
   Repetition is cheaper than premature abstraction. Readability beats indirection until a pattern is proven.
6. **Enforce financial invariants at the database boundary.**  
   Client validation improves UX; database constraints, RLS, and atomic row-locked RPCs enforce correctness.

---

## Scope

This standard applies to:

- Expo / React Native UI screens and components (`src/app/`, `src/components/`)
- Data-fetching hooks, API clients, and validation schemas (`src/lib/`, `src/hooks/`)
- Domain and database types (`src/types/`, `types/database.types.ts`)
- Supabase SQL migrations, RLS policies, atomic RPCs, and Edge Functions (`supabase/`)
- AI-generated changes and refactors

---

## Non-Negotiable Rules

| Rule | Requirement | Why |
| :--- | :--- | :--- |
| **No silent failures** | Catch blocks must surface user-facing errors or log with context; no empty `catch {}` | Prevents silent failures during payments, proof uploads, or RPC calls |
| **Strict typing** | No `any`, no loose shape passing, no untyped boundary crossing | Prevents invalid deal states and runtime UI crashes |
| **File sizes** | UI files `< 400` lines; Logic/hook/Edge Function files `< 200` lines | Improves human reviewability and LLM context quality |
| **Guard clauses** | Use early returns to keep the happy path flat in forms, RPCs, and handlers | Reduces nesting and cognitive load |
| **Composition over inheritance** | Use custom hooks and small components instead of monolithic wrappers | Preserves screen replaceability |
| **Schema-first boundaries** | Validate all form inputs, API responses, and webhook payloads with `zod` | Prevents corrupt or spoofed payloads from entering business logic |
| **Integer kobo only** | Represent money as integer kobo (`BIGINT` in Postgres, integer `number` in TS); never `FLOAT` | Prevents Naira/kobo floating-point rounding drift |
| **No client financial mutations** | Never `UPDATE deals SET status = ...` from the client; use atomic RPCs | Enforces state machine, row locks, and double-entry ledger integrity |
| **Zero client secrets** | Never put `PAYSTACK_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` in `EXPO_PUBLIC_*` | Prevents secret extraction from compiled APKs |

---

## 1. Error Handling & Reliability

### 1.1 No-Silence Policy

Every failure path must do one of the following:

- Display a clear, user-facing error state or alert (`Alert.alert()` or inline form/banner error)
- Explicitly log the error with context (stripping tokens, phone numbers, and secret keys)

Forbidden patterns:

- Empty `catch` blocks around `expo-secure-store`, Supabase RPCs, or network requests
- Returning early without informing the user when a deal action or upload fails
- Swallowing bad numeric parses (e.g., `Number("NaN")` or invalid kobo conversions) without safeguards

### 1.2 Result Pattern for Expected Domain Failures

Use `Result<T, E>` for expected domain failures that are part of normal control flow.

Examples of expected failures in SafeDeal:

- `InvalidKoboAmount` / `BelowMinimumDealAmount`
- `InvalidNigerianPhone`
- `InvalidStateTransition`
- `UnauthorizedActor`

Preferred helpers:

```ts
export type Result<TValue, TError> =
  | { isSuccess: true; value: TValue }
  | { isSuccess: false; error: TError };

export function createSuccess<TValue>(value: TValue): Result<TValue, never> {
  return { isSuccess: true, value };
}

export function createFailure<TError>(error: TError): Result<never, TError> {
  return { isSuccess: false, error };
}
```

Business logic example (Naira input → integer kobo):

```ts
const MIN_DEAL_KOBO = 100_000; // ₦1,000.00

export function parseNairaToKobo(input: string): Result<number, string> {
  const sanitized = input.replace(/,/g, "").trim();
  const parsed = Number(sanitized);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return createFailure("Enter a valid positive Naira amount.");
  }

  const kobo = Math.round(parsed * 100);
  if (kobo < MIN_DEAL_KOBO) {
    return createFailure("Minimum deal amount is ₦1,000.00.");
  }

  return createSuccess(kobo);
}
```

---

## 2. AI-Driven Development

### 2.1 Context Window Management

Files must remain small enough for fast human review and high-fidelity AI iteration:

- Non-UI logic, hook, or Edge Function files: `> 200` lines → Refactor into focused modules.
- React Native UI files: `> 400` lines → Extract subcomponents or move shared styles/tokens to `src/constants/theme.ts`.
- Keep TanStack Query hooks (`src/hooks/`) separate from pure domain utilities (`src/lib/`).

### 2.2 Explicit Type Schemas

Types are the primary communication layer for humans and AI systems.

Requirements:

- Domain objects (`Deal`, `DealStatus`, `DeliveryProof`, `Dispute`, `LedgerEntry`) must have explicit types derived from `types/database.types.ts` and `src/types/`.
- Boolean names must be prefixed with `is`, `has`, `can`, or `should` (e.g., `isFunded`, `hasDeliveryProof`, `canReleaseFunds`).

Example:

```ts
export interface CreateDealInput {
  title: string;
  amountKobo: number;
  sellerContact: string;
  deliveryTerms: string;
  confirmationDeadlineIso: string;
}
```

---

## 3. Architectural & Security Restraint

### 3.1 Domain-Specific State & Server Authority

- Use **TanStack Query** for server state (`deals`, `delivery_proofs`, `disputes`, `ledger_entries`)—do not mirror server tables into a bloated global `useAppStore`.
- Store auth JWTs in `expo-secure-store` on iOS/Android, with a platform-safe browser storage fallback on Expo Web (never render unsanitized HTML to prevent XSS token exposure).
- All deal state transitions (`accept_deal`, `release_deal`, `raise_dispute`, `resolve_dispute`) must execute inside atomic, row-locked (`SELECT ... FOR UPDATE`) PostgreSQL RPCs that write balanced double-entry `ledger_entries` and immutable `audit_logs`.
- Paystack webhook handlers must verify `x-paystack-signature` (HMAC-SHA512 over raw body), cross-check `GET /transaction/verify/:reference`, and enforce `UNIQUE(provider_reference)`.

---

## 4. React Native UI & Boundary Best Practices

### 4.1 React Native UI Performance

- **O(N) Operations:** `.find()`, `.filter()`, and `.reduce()` operations on deal or ledger arrays inside render cycles **must** be wrapped in `useMemo()` to prevent frame drops during typing or scrolling.
- **Keyboard Views:** Enclose forms in `KeyboardAvoidingView` so the software keyboard never covers submit buttons or validation messages.
- **Styles Placement:** Keep `StyleSheet.create(...)` at the bottom of the file (or imported from theme modules) to keep JSX markup legible.

### 4.2 Schema-First Boundaries

- Validate all user inputs (`react-hook-form` + `zod`) before calling any RPC or Edge Function.
- Validate external payloads (Paystack webhook bodies, Edge Function responses) with `zod` before mutating state or rendering UI.

---

## 5. Pre-Merge Enforcement Checklist

Before merging UI, Logic, or Backend changes, verify:

- [ ] Are all user inputs (kobo amount, Nigerian phone/email, terms) validated cleanly via `zod` before calling an RPC or Edge Function?
- [ ] Are financial state transitions executed via atomic row-locked RPCs rather than direct client `UPDATE`s?
- [ ] Are zero secret keys (`sk_test_...`, `service_role`) present in client code or `EXPO_PUBLIC_*`?
- [ ] Are `StyleSheet` definitions placed at the bottom of the file (or imported) and UI files under 400 lines / logic files under 200 lines?
- [ ] Are `.filter()`, `.find()`, and `.reduce()` calls memoized when operating on list data in render?
- [ ] Does every form handle the on-screen keyboard (`KeyboardAvoidingView`) and display actionable loading/error states?

---

## 6. AI Collaboration & Engineering Ownership

1. **Preserve developer ownership**
   - The developer must understand the purpose of every significant implementation.
   - AI must not introduce architectural decisions without explaining their rationale.
   - The developer is responsible for reviewing and approving generated code.
2. **Progressive assistance**
   - Prefer explanations and hints before complete implementations when exploring or learning.
   - When the developer is learning a concept, break implementation into manageable steps.
   - Avoid generating entire features when a guided approach is sufficient.
3. **Explain significant changes**
   For non-trivial changes, provide:
   - **What** changed.
   - **Why** it changed.
   - **How** the implementation works.
   - **Important trade-offs**.
   - **Potential failure scenarios**.
4. **Encourage independent verification**
   - Ask the developer to explain unfamiliar implementations.
   - Suggest small modifications to test understanding.
   - Require tests for critical business logic (especially RPCs, RLS policies, kobo math, and webhook verification).
5. **Don't confuse compliance with correctness**
   - Passing the coding standard, linter, or typecheck does not guarantee correct behavior.
   - Code review must evaluate functionality, security, performance, and maintainability.
