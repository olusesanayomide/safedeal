import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Card } from "@/components/ui/Card";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import type { DealStatus } from "@/types/deals";

const STEPS = [
  { key: "PENDING_SELLER_ACCEPTANCE", label: "Invite" },
  { key: "PENDING_PAYMENT", label: "Payment" },
  { key: "FUNDED", label: "Funded" },
  { key: "PROOF_SUBMITTED", label: "Proof" },
  { key: "RELEASED", label: "Released" },
] as const;

const STATUS_TO_INDEX: Partial<Record<DealStatus, number>> = {
  DRAFT: 0,
  PENDING_SELLER_ACCEPTANCE: 0,
  PENDING_PAYMENT: 1,
  FUNDED: 2,
  PROOF_SUBMITTED: 3,
  RELEASED: 4,
};

export function DealStepper({ status }: { status: DealStatus }) {
  const theme = useTheme();
  const activeIndex = STATUS_TO_INDEX[status];

  if (activeIndex === undefined) {
    return null;
  }

  return (
    <Card>
      <ThemedText type="smallBold">Transaction Progress</ThemedText>
      <View style={styles.row}>
        {STEPS.map((step, index) => {
          const isDone = index < activeIndex || status === "RELEASED";
          const isCurrent = index === activeIndex && status !== "RELEASED";
          const dotColor = isDone || isCurrent ? theme.primary : theme.backgroundSelected;

          return (
            <View key={step.key} style={styles.step}>
              <View style={[styles.dot, { backgroundColor: dotColor }]} />
              <ThemedText
                numberOfLines={1}
                style={[
                  styles.stepLabel,
                  { color: isDone || isCurrent ? theme.text : theme.textSecondary },
                ]}
                type="small">
                {step.label}
              </ThemedText>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: Spacing.one,
    marginTop: Spacing.one,
  },
  step: {
    flex: 1,
    alignItems: "center",
    gap: Spacing.one,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  stepLabel: {
    fontSize: 11,
    lineHeight: 14,
  },
});
