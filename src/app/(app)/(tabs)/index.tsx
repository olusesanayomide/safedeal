import { useRouter } from "expo-router";
import { useMemo } from "react";
import {
  ActivityIndicator,
  FlatList,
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

const LOCKED_STATUSES = new Set<DealStatus>(["FUNDED", "PROOF_SUBMITTED", "DISPUTED"]);
const ACTION_NEEDED_STATUSES = new Set<DealStatus>([
  "PENDING_PAYMENT",
  "FUNDED",
  "PROOF_SUBMITTED",
  "DISPUTED",
]);

export default function HomeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const { data: deals = [], isLoading, isRefetching, error, refetch } = useDeals();

  const { lockedKobo, pendingActionsCount } = useMemo(() => {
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

    return { lockedKobo: totalLocked, pendingActionsCount: actionCount };
  }, [deals]);

  const handleOpenDeal = (dealId: string) => {
    router.push({ pathname: "/(app)/deals/[id]", params: { id: dealId } });
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          contentContainerStyle={styles.listContent}
          data={deals}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <ThemedText type="subtitle">SafeDeal</ThemedText>
                <Button
                  label="+ New Deal"
                  onPress={() => router.push("/(app)/(tabs)/create")}
                />
              </View>

              <Card>
                <ThemedText type="small" themeColor="textSecondary">
                  In Escrow (Locked)
                </ThemedText>
                <ThemedText type="subtitle">{formatKoboToNaira(lockedKobo)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {pendingActionsCount} deal{pendingActionsCount === 1 ? "" : "s"} requiring
                  attention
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

              <ThemedText style={styles.sectionTitle} type="smallBold">
                Your Deals
              </ThemedText>
            </View>
          }
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color={theme.text} />
              </View>
            ) : (
              <Card>
                <ThemedText type="smallBold">No deals yet</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Create a deal to lock terms and share an invite link with your counterparty.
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
  sectionTitle: {
    marginTop: Spacing.one,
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
