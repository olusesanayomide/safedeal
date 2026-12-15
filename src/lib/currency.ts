import { createFailure, createSuccess, Result } from "./results";

export const MIN_DEAL_KOBO = 100_000;

export function parseNairaToKobo(input: string): Result<number, string> {
  const cleaned = input.replace(/[₦,\s]/g, "");
  if (!cleaned) {
    return createFailure("Amount is required");
  }

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return createFailure("Enter a valid amount with up to 2 decimal places");
  }

  const parsed = Number(cleaned);
  const kobo = Math.round(parsed * 100);

  if (kobo < MIN_DEAL_KOBO) {
    return createFailure("Minimum deal amount is ₦1,000");
  }

  return createSuccess(kobo);
}

export function formatKoboToNaira(amountKobo: number): string {
  if (!Number.isFinite(amountKobo) || amountKobo < 0) return "₦0.00";
  const naira = amountKobo / 100;
  return `₦${naira.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}