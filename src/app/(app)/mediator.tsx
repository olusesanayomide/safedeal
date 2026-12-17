import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import {
  type DisputedDealItem,
  useCompleteRefund,
  useMediatorQueue,
  useProfile,
  useResolveDispute,
} from "@/hooks/use-mediator";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import { resolveDisputeSchema } from "@/lib/validation";

function MediatorDealCard({ item }: { item: DisputedDealItem }) {
  const router = useRouter();
  const theme = useTheme();
  const resolveDispute = useResolveDispute();
  const completeRefund = useCompleteRefund();

  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { deal, dispute } = item;

  const handleResolve = async (decision: "RESOLVED_RELEASE" | "RESOLVED_REFUND") => {
    setError(null);
    const parsed = resolveDisputeSchema.safeParse({
      decision,
      resolutionNotes: notes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter resolution notes");
      return;
    }

    try {
      await resolveDispute.mutateAsync({ dealId: deal.id, ...parsed.data });
      setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve dispute");
    }
  };

  const handleCompleteRefund = async () => {
    setError(null);
    try {
      await completeRefund.mutateAsync({
        dealId: deal.id,
        refundNotes: notes.trim() || undefined,
      });
      setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete refund");
    }
  };

  return (
    <Card>
      <View style={styles.rowBetween}>
        <ThemedText numberOfLines={1} style={styles.title} type="smallBold">
          {deal.title}
        </ThemedText>
        <StatusBadge status={deal.status} />
      </View>

      <ThemedText type="default">{formatKoboToNaira(deal.amount_kobo)}</ThemedText>

      {dispute ? (
        <>
          <ThemedText type="smallBold">Dispute Reason</ThemedText>
          <ThemedText type="small">{dispute.reason}</ThemedText>
          {dispute.evidence_notes ? (
            <ThemedText type="small" themeColor="textSecondary">
              Evidence: {dispute.evidence_notes}
            </ThemedText>
          ) : null}
        </>
      ) : null}

      <Button
        label="Inspect Deal & Proof"
        onPress={() => router.push({ pathname: "/(app)/deals/[id]", params: { id: deal.id } })}
        variant="secondary"
      />

      <TextInput
        multiline
        numberOfLines={2}
        onChangeText={setNotes}
        placeholder="Mediator resolution / refund notes (min 5 chars)"
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { backgroundColor: theme.background, color: theme.text },
        ]}
        value={notes}
      />

      {error ? (
        <ThemedText type="small" style={styles.errorText}>
          {error}
        </ThemedText>
      ) : null}

      {deal.status === "DISPUTED" ? (
        <View style={styles.actions}>
          <Button
            isLoading={resolveDispute.isPending}
            label="Release to Seller"
            onPress={() => {
              void handleResolve("RESOLVED_RELEASE");
            }}
          />
          <Button
            isLoading={resolveDispute.isPending}
            label="Refund Buyer"
            onPress={() => {
              void handleResolve("RESOLVED_REFUND");
            }}
            variant="danger"
          />
        </View>
      ) : (
        <Button
          isLoading={completeRefund.isPending}
          label="Mark Refund Completed"
          onPress={() => {
            void handleCompleteRefund();
          }}
        />
      )}
    </Card>
  );
}

export default function MediatorScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { data: profile, isLoading: isProfileLoading } = useProfile();
  const isMediator = profile?.role === "MEDIATOR";

  const {
    data: queue = [],
    isLoading: isQueueLoading,
    isRefetching,
    error,
    refetch,
  } = useMediatorQueue(isMediator);

  if (isProfileLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator color={theme.text} />
      </ThemedView>
    );
  }

  if (!isMediator) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.content}>
            <Card style={styles.errorCard}>
              <ThemedText type="smallBold" style={styles.errorText}>
                Mediator Access Required
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Your account does not have the MEDIATOR role.
              </ThemedText>
              <Button label="Go Back" onPress={() => router.back()} variant="secondary" />
            </Card>
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          contentContainerStyle={styles.content}
          data={queue}
          keyExtractor={(item) => item.deal.id}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.rowBetween}>
                <ThemedText type="subtitle">Mediator Queue</ThemedText>
                <Button label="Back" onPress={() => router.back()} variant="secondary" />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                Review disputed deals and issue auditable releases or refunds.
              </ThemedText>
              {error ? (
                <Card style={styles.errorCard}>
                  <ThemedText type="small" style={styles.errorText}>
                    {error instanceof Error ? error.message : "Failed to load mediator queue"}
                  </ThemedText>
                </Card>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            isQueueLoading ? (
              <View style={styles.centered}>
                <ActivityIndicator color={theme.text} />
              </View>
            ) : (
              <Card>
                <ThemedText type="smallBold">No active disputes</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Disputed and refund-pending deals will appear here.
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
          renderItem={({ item }) => <MediatorDealCard item={item} />}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.four },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  header: { gap: Spacing.one },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  title: { flex: 1 },
  input: {
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    fontSize: 15,
    minHeight: 68,
    textAlignVertical: "top",
  },
  actions: { gap: Spacing.two },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
