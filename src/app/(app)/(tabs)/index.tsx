import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DealCard } from "@/components/deals/DealCard";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useAuth } from "@/hooks/use-auth";
import { useDeals } from "@/hooks/use-deals";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import type { DealStatus } from "@/types/deals";

type DealFilter = "ALL" | "ACTION" | "COMPLETED";

const LOCKED_STATUSES = new Set<DealStatus>(["FUNDED", "PROOF_SUBMITTED", "DISPUTED"]);
const ACTION_NEEDED_STATUSES = new Set<DealStatus>([
  "PENDING_SELLER_ACCEPTANCE",
  "PENDING_PAYMENT",
  "FUNDED",
  "PROOF_SUBMITTED",
  "DISPUTED",
]);
const COMPLETED_STATUSES = new Set<DealStatus>(["RELEASED", "REFUNDED", "CANCELLED", "EXPIRED"]);

export default function HomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const { data: deals = [], isLoading, isRefetching, error, refetch } = useDeals();
  const [filter, setFilter] = useState<DealFilter>("ALL");

  const { lockedKobo, pendingActionsCount, filteredDeals } = useMemo(() => {
    let totalLocked = 0;
    let actionCount = 0;

    for (const deal of deals) {
      if (LOCKED_STATUSES.has(deal.status)) {
        totalLocked += deal.amount_kobo;
      }
      if (ACTION_NEEDED_STATUSES.has(deal.status)) {
        actionCount += 1;
      }
    }

    const filtered = deals.filter((deal) => {
      if (filter === "ACTION") return ACTION_NEEDED_STATUSES.has(deal.status);
      if (filter === "COMPLETED") return COMPLETED_STATUSES.has(deal.status);
      return true;
    });

    return {
      lockedKobo: totalLocked,
      pendingActionsCount: actionCount,
      filteredDeals: filtered,
    };
  }, [deals, filter]);

  const handleOpenDeal = (dealId: string) => {
    router.push({ pathname: "/(app)/deals/[id]", params: { id: dealId } });
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          contentContainerStyle={styles.listContent}
          data={filteredDeals}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <View>
                  <ThemedText type="subtitle">SafeDeal</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Protected Naira Escrow
                  </ThemedText>
                </View>
                <Button
                  label="+ New Deal"
                  onPress={() => router.push("/(app)/(tabs)/create")}
                  testID="home-new-deal-btn"
                />
              </View>

              <Card style={[styles.escrowCard, { borderColor: theme.primary }]}>
                <ThemedText type="small" themeColor="textSecondary">
                  In Escrow (Locked)
                </ThemedText>
                <ThemedText style={[styles.escrowAmount, { color: theme.primary }]} type="subtitle">
                  {formatKoboToNaira(lockedKobo)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {pendingActionsCount} active deal{pendingActionsCount === 1 ? "" : "s"} awaiting
                  action
                </ThemedText>
              </Card>

              {error ? (
                <Card style={styles.errorCard}>
                  <ThemedText type="small" style={styles.errorText}>
                    {error instanceof Error ? error.message : "Failed to load deals"}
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

              <View style={styles.filterRow}>
                {(
                  [
                    { key: "ALL", label: "All" },
                    { key: "ACTION", label: "Action Needed" },
                    { key: "COMPLETED", label: "Closed" },
                  ] as const
                ).map((item) => {
                  const isActive = filter === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setFilter(item.key)}
                      style={[
                        styles.filterChip,
                        {
                          backgroundColor: isActive ? theme.primary : theme.backgroundElement,
                          borderColor: isActive ? theme.primary : theme.backgroundSelected,
                        },
                      ]}>
                      <ThemedText
                        type="smallBold"
                        style={{ color: isActive ? theme.primaryText : theme.text }}>
                        {item.label}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          }
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color={theme.primary} />
              </View>
            ) : (
              <Card>
                <ThemedText type="smallBold">
                  {filter === "ALL" ? "No deals yet" : "No deals in this view"}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {filter === "ALL"
                    ? "Create a deal to lock terms and share an invite link with your counterparty."
                    : "Switch filters or pull down to refresh."}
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
            <DealCard currentUserId={user?.id} deal={item} onPress={handleOpenDeal} />
          )}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: MaxContentWidth,
  },
  listContent: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  header: {
    gap: Spacing.three,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  escrowCard: {
    borderWidth: 1.5,
  },
  escrowAmount: {
    fontWeight: "700",
  },
  filterRow: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
  },
  emptyState: {
    paddingVertical: Spacing.five,
    alignItems: "center",
  },
  errorCard: {
    borderColor: "#DC2626",
  },
  errorText: {
    color: "#DC2626",
  },
});
