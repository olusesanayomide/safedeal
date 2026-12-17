import type { Database } from "../../types/database.types";

export type DealStatus =
  | "DRAFT"
  | "PENDING_SELLER_ACCEPTANCE"
  | "PENDING_PAYMENT"
  | "FUNDED"
  | "PROOF_SUBMITTED"
  | "RELEASED"
  | "CANCELLED"
  | "EXPIRED"
  | "DISPUTED"
  | "REFUND_PENDING"
  | "REFUNDED";

export type DealRow = Database["public"]["Tables"]["deals"]["Row"];
export type Deal = Omit<DealRow, "status"> & { status: DealStatus };
export type DeliveryProof = Database["public"]["Tables"]["delivery_proofs"]["Row"];
export type Dispute = Database["public"]["Tables"]["disputes"]["Row"];
export type LedgerEntry = Database["public"]["Tables"]["ledger_entries"]["Row"];
export type AuditLog = Database["public"]["Tables"]["audit_logs"]["Row"];
export type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export interface SubmitDealResult {
  deal: Deal;
  invite_token: string;
}

export interface InvitePreview {
  id: string;
  title: string;
  description: string | null;
  amount_kobo: number;
  currency: string;
  delivery_terms: string;
  confirmation_deadline: string;
  status: DealStatus;
  buyer_name: string;
}
