import { Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Spacing } from "@/constants/theme";
import { formatKoboToNaira } from "@/lib/currency";
import type { Deal } from "@/types/deals";

export interface DealCardProps {
  deal: Deal;
  currentUserId: string | undefined;
  onPress: (dealId: string) => void;
}

export function DealCard({ deal, currentUserId, onPress }: DealCardProps) {
  const isBuyer = deal.buyer_id === currentUserId;
  const roleLabel = isBuyer ? "Buyer" : "Seller";

  return (
    <Pressable
      onPress={() => onPress(deal.id)}
      style={({ pressed }) => [pressed && styles.pressed]}>
      <Card>
        <View style={styles.topRow}>
          <ThemedText numberOfLines={1} style={styles.title} type="smallBold">
            {deal.title}
          </ThemedText>
          <StatusBadge status={deal.status} />
        </View>

        <View style={styles.bottomRow}>
          <ThemedText type="default">{formatKoboToNaira(deal.amount_kobo)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {roleLabel} · {deal.seller_contact}
          </ThemedText>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  title: { flex: 1 },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
});
