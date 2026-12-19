import { z } from "zod";
import { parseNairaToKobo } from "./currency";

const NG_LOCAL_PHONE_RE = /^0[789][01]\d{8}$/;
const NG_NO_PLUS_PHONE_RE = /^234[789][01]\d{8}$/;
const NG_E164_PHONE_RE = /^\+234[789][01]\d{8}$/;

/**
 * Normalizes Nigerian phone numbers (080..., 234..., +234...) to E.164 (+234...).
 * Matches `normalize_contact()` in Supabase migration 003.
 */
export function normalizeNigerianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]+/g, "");
  if (NG_LOCAL_PHONE_RE.test(cleaned)) {
    return `+234${cleaned.slice(1)}`;
  }
  if (NG_NO_PLUS_PHONE_RE.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (NG_E164_PHONE_RE.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export const nigerianPhoneSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizeNigerianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid Nigerian phone number (e.g. 08031234567 or +2348031234567)",
      });
      return z.NEVER;
    }
    return normalized;
  });

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address");

export const sellerContactSchema = z
  .string()
  .trim()
  .min(1, "Seller email or Nigerian phone is required")
  .transform((val, ctx) => {
    if (val.includes("@")) {
      const parsedEmail = emailSchema.safeParse(val);
      if (!parsedEmail.success) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid seller email address",
        });
        return z.NEVER;
      }
      return parsedEmail.data;
    }

    const normalizedPhone = normalizeNigerianPhone(val);
    if (!normalizedPhone) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid seller email or Nigerian phone number",
      });
      return z.NEVER;
    }
    return normalizedPhone;
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .optional()
    .transform((val, ctx) => {
      if (!val) return undefined;
      const normalized = normalizeNigerianPhone(val);
      if (!normalized) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid Nigerian phone number",
        });
        return z.NEVER;
      }
      return normalized;
    }),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const createDealSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(120, "Title must be 120 characters or less"),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or less")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  amountKobo: z.string().transform((val, ctx) => {
    const result = parseNairaToKobo(val);
    if (!result.isSuccess) {
      ctx.addIssue({ code: "custom", message: result.error });
      return z.NEVER;
    }
    return result.value;
  }),
  sellerContact: sellerContactSchema,
  deliveryTerms: z
    .string()
    .trim()
    .min(5, "Delivery terms must be at least 5 characters")
    .max(1000),
  confirmationDeadlineIso: z
    .string()
    .trim()
    .refine((val) => {
      const timestamp = Date.parse(val);
      return Number.isFinite(timestamp) && timestamp > Date.now();
    }, "Confirmation deadline must be in the future"),
});
export type CreateDealFormInput = z.input<typeof createDealSchema>;
export type CreateDealInput = z.output<typeof createDealSchema>;

export const deliveryProofSchema = z.object({
  storagePath: z.string().trim().min(1, "Delivery proof photo is required"),
  trackingInfo: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});
export type DeliveryProofInput = z.infer<typeof deliveryProofSchema>;

export const raiseDisputeSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Please describe the dispute in at least 10 characters")
    .max(1000),
  evidenceNotes: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});
export type RaiseDisputeInput = z.infer<typeof raiseDisputeSchema>;

export const resolveDisputeSchema = z.object({
  decision: z.enum(["RESOLVED_RELEASE", "RESOLVED_REFUND"]),
  resolutionNotes: z
    .string()
    .trim()
    .min(5, "Resolution notes must be at least 5 characters")
    .max(1000),
});
export type ResolveDisputeInput = z.infer<typeof resolveDisputeSchema>;

export const submitDealRpcSchema = z.object({
  deal_id: z.string().uuid(),
  status: z.string().min(1),
  invite_token: z.string().min(1),
  invite_expires_at: z.string().nullable().optional(),
});
export type SubmitDealRpcResponse = z.infer<typeof submitDealRpcSchema>;
