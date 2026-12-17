import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Spacing } from "@/constants/theme";
import type { DealStatus } from "@/types/deals";

const STATUS_STYLE_MAP: Record<DealStatus, { label: string; bg: string; text: string }> = {
  DRAFT: { label: "Draft", bg: "rgba(107, 114, 128, 0.14)", text: "#4B5563" },
  PENDING_SELLER_ACCEPTANCE: {
    label: "Awaiting Seller",
    bg: "rgba(217, 119, 6, 0.14)",
    text: "#B45309",
  },
  PENDING_PAYMENT: {
    label: "Awaiting Payment",
    bg: "rgba(37, 99, 235, 0.14)",
    text: "#1D4ED8",
  },
  FUNDED: { label: "Funded", bg: "rgba(14, 116, 144, 0.14)", text: "#0E7490" },
  PROOF_SUBMITTED: {
    label: "Proof Submitted",
    bg: "rgba(124, 58, 237, 0.14)",
    text: "#6D28D9",
  },
  RELEASED: { label: "Released", bg: "rgba(22, 163, 74, 0.14)", text: "#15803D" },
  CANCELLED: { label: "Cancelled", bg: "rgba(107, 114, 128, 0.14)", text: "#4B5563" },
  EXPIRED: { label: "Expired", bg: "rgba(107, 114, 128, 0.14)", text: "#4B5563" },
  DISPUTED: { label: "Disputed", bg: "rgba(220, 38, 38, 0.14)", text: "#DC2626" },
  REFUND_PENDING: {
    label: "Refund Pending",
    bg: "rgba(217, 119, 6, 0.14)",
    text: "#B45309",
  },
  REFUNDED: { label: "Refunded", bg: "rgba(22, 163, 74, 0.14)", text: "#15803D" },
};

export function StatusBadge({ status }: { status: DealStatus }) {
  const config = STATUS_STYLE_MAP[status];

  return (
    <View style={[styles.badge, { backgroundColor: config.bg }]}>
      <ThemedText type="smallBold" style={[styles.text, { color: config.text }]}>
        {config.label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.half + 2,
  },
  text: {
    fontSize: 12,
    lineHeight: 16,
  },
});
