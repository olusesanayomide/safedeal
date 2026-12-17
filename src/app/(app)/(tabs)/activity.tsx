import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useLedgerEntries } from "@/hooks/use-deals";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import type { LedgerEntry } from "@/types/deals";

const ACCOUNT_LABELS: Record<string, string> = {
  BUYER_PAYSTACK: "Paystack Funding",
  ESCROW_POOL: "Escrow Pool",
  SELLER_PAYOUT: "Seller Payout",
  BUYER_REFUND: "Buyer Refund",
};

function LedgerRow({
  entry,
  onPressDeal,
}: {
  entry: LedgerEntry;
  onPressDeal: (dealId: string) => void;
}) {
  const isCredit = entry.direction === "CREDIT";
  const accountLabel = ACCOUNT_LABELS[entry.account] ?? entry.account;

  return (
    <Pressable
      onPress={() => onPressDeal(entry.deal_id)}
      style={({ pressed }) => [pressed && styles.pressed]}>
      <Card>
        <View style={styles.topRow}>
          <ThemedText type="smallBold">{accountLabel}</ThemedText>
          <ThemedText
            type="smallBold"
            style={{ color: isCredit ? "#15803D" : "#B45309" }}>
            {isCredit ? "+" : "-"}
            {formatKoboToNaira(entry.amount_kobo)}
          </ThemedText>
        </View>

        {entry.description ? (
          <ThemedText type="small" themeColor="textSecondary">
            {entry.description}
          </ThemedText>
        ) : null}

        <View style={styles.bottomRow}>
          <ThemedText type="small" themeColor="textSecondary">
            {entry.direction}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {new Date(entry.created_at).toLocaleString()}
          </ThemedText>
        </View>
      </Card>
    </Pressable>
  );
}

export default function ActivityScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { data: entries = [], isLoading, isRefetching, error, refetch } = useLedgerEntries();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          contentContainerStyle={styles.listContent}
          data={entries}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <View style={styles.header}>
              <ThemedText type="subtitle">Activity</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Double-entry ledger records across your SafeDeal transactions
              </ThemedText>

              {error ? (
                <Card style={styles.errorCard}>
                  <ThemedText type="small" style={styles.errorText}>
                    {error instanceof Error ? error.message : "Failed to load activity"}
                  </ThemedText>
                  <Button
                    label="Retry"
                    onPress={() => {
                      void refetch();
                    }}
                    variant="secondary"
                  />
                </Card>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color={theme.text} />
              </View>
            ) : (
              <Card>
                <ThemedText type="smallBold">No ledger activity yet</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Ledger entries appear once a deal is funded, released, or refunded.
                </ThemedText>
              </Card>
            )
          }
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                void refetch();
              }}
              refreshing={isRefetching}
            />
          }
          renderItem={({ item }) => (
            <LedgerRow
              entry={item}
              onPressDeal={(dealId) =>
                router.push({ pathname: "/(app)/deals/[id]", params: { id: dealId } })
              }
            />
          )}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  listContent: { padding: Spacing.four, gap: Spacing.three },
  header: { gap: Spacing.one },
  pressed: { opacity: 0.78 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bottomRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  emptyState: { paddingVertical: Spacing.five, alignItems: "center" },
  errorCard: { borderColor: "#DC2626", marginTop: Spacing.two },
  errorText: { color: "#DC2626" },
});
