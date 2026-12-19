import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DealStepper } from "@/components/deals/DealStepper";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useAuth } from "@/hooks/use-auth";
import {
  useCancelDeal,
  useInitializePaystackCheckout,
  useReleaseDeal,
} from "@/hooks/use-deal-mutations";
import { useDeal, useDealDispute, useDealProofs } from "@/hooks/use-deals";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import { supabase } from "@/lib/supabase";

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: "Confirm", onPress: onConfirm },
  ]);
}

export default function DealDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();

  const { data: deal, isLoading, isRefetching, error, refetch } = useDeal(id);
  const { data: proofs = [] } = useDealProofs(id);
  const { data: dispute } = useDealDispute(id);

  const releaseDeal = useReleaseDeal();
  const cancelDeal = useCancelDeal();
  const initPaystack = useInitializePaystackCheckout();

  const [actionError, setActionError] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let isMounted = true;
    async function loadSignedUrls() {
      if (proofs.length === 0) return;
      const entries: [string, string][] = [];
      for (const proof of proofs) {
        const { data, error: signError } = await supabase.storage
          .from("delivery-proofs")
          .createSignedUrl(proof.storage_path, 3600);
        if (signError) {
          console.error("[DealDetails] Failed to sign proof URL:", signError);
          continue;
        }
        if (data?.signedUrl) {
          entries.push([proof.id, data.signedUrl]);
        }
      }
      if (isMounted && entries.length > 0) {
        setSignedUrls(Object.fromEntries(entries));
      }
    }
    void loadSignedUrls();
    return () => {
      isMounted = false;
    };
  }, [proofs]);

  const handleRelease = () => {
    if (!deal) return;
    confirmAction(
      "Release Escrow Funds",
      `Release ${formatKoboToNaira(deal.amount_kobo)} to the seller? This cannot be undone.`,
      () => {
        setActionError(null);
        void releaseDeal.mutateAsync(deal.id).catch((err) => {
          setActionError(err instanceof Error ? err.message : "Failed to release funds");
        });
      }
    );
  };

  const handleCancel = () => {
    if (!deal) return;
    confirmAction("Cancel Deal", "Are you sure you want to cancel this deal?", () => {
      setActionError(null);
      void cancelDeal.mutateAsync(deal.id).catch((err) => {
        setActionError(err instanceof Error ? err.message : "Failed to cancel deal");
      });
    });
  };

  const handlePaystackCheckout = async () => {
    if (!deal) return;
    setActionError(null);
    try {
      const callbackUrl = Linking.createURL(`/deals/${deal.id}`);
      const { authorization_url } = await initPaystack.mutateAsync({
        dealId: deal.id,
        callbackUrl,
      });

      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.location.assign(authorization_url);
        return;
      }

      await WebBrowser.openAuthSessionAsync(authorization_url, callbackUrl);
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to start Paystack checkout");
    }
  };

  if (isLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator color={theme.text} />
      </ThemedView>
    );
  }

  if (error || !deal) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.content}>
            <Card style={styles.errorCard}>
              <ThemedText type="small" style={styles.errorText}>
                {error instanceof Error ? error.message : "Deal not found"}
              </ThemedText>
              <Button label="Go Back" onPress={() => router.back()} variant="secondary" />
            </Card>
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const isBuyer = deal.buyer_id === user?.id;
  const isSeller = deal.seller_id === user?.id;
  const canCancel =
    (isBuyer && (deal.status === "DRAFT" || deal.status === "PENDING_SELLER_ACCEPTANCE")) ||
    (isSeller && deal.status === "PENDING_SELLER_ACCEPTANCE");
  const canUploadProof = isSeller && deal.status === "FUNDED";
  const canRelease =
    isBuyer && (deal.status === "FUNDED" || deal.status === "PROOF_SUBMITTED");
  const canDispute =
    (isBuyer || isSeller) && (deal.status === "FUNDED" || deal.status === "PROOF_SUBMITTED");

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              onRefresh={() => {
                void refetch();
              }}
              refreshing={isRefetching}
            />
          }>
          <View style={styles.headerRow}>
            <Button label="Back" onPress={() => router.back()} variant="secondary" />
            <StatusBadge status={deal.status} />
          </View>

          <DealStepper status={deal.status} />

          <Card>
            <ThemedText type="subtitle">{deal.title}</ThemedText>
            <ThemedText type="default">{formatKoboToNaira(deal.amount_kobo)}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Role: {isBuyer ? "Buyer" : isSeller ? "Seller" : "Participant"} · Seller contact:{" "}
              {deal.seller_contact}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Deadline: {new Date(deal.confirmation_deadline).toLocaleString()}
            </ThemedText>
            <ThemedText type="smallBold" style={styles.label}>
              Delivery Terms
            </ThemedText>
            <ThemedText type="small">{deal.delivery_terms}</ThemedText>
            {deal.description ? (
              <>
                <ThemedText type="smallBold" style={styles.label}>
                  Description
                </ThemedText>
                <ThemedText type="small">{deal.description}</ThemedText>
              </>
            ) : null}
          </Card>

          {actionError ? (
            <Card style={styles.errorCard}>
              <ThemedText type="small" style={styles.errorText}>
                {actionError}
              </ThemedText>
            </Card>
          ) : null}

          {isBuyer && deal.status === "PENDING_PAYMENT" ? (
            <Card>
              <ThemedText type="smallBold">Ready to Fund Escrow</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Complete simulated Naira checkout via Paystack Test Mode. Funds stay locked until
                you confirm delivery.
              </ThemedText>
              <Button
                isLoading={initPaystack.isPending}
                label={`Pay ${formatKoboToNaira(deal.amount_kobo)} (Paystack Test)`}
                onPress={() => {
                  void handlePaystackCheckout();
                }}
              />
            </Card>
          ) : null}

          <View style={styles.actions}>
            {canUploadProof ? (
              <Button
                label="Upload Delivery Proof"
                onPress={() =>
                  router.push({ pathname: "/(app)/deals/[id]/proof", params: { id: deal.id } })
                }
              />
            ) : null}

            {canRelease ? (
              <Button
                isLoading={releaseDeal.isPending}
                label="Confirm Delivery & Release Funds"
                onPress={handleRelease}
              />
            ) : null}

            {canDispute ? (
              <Button
                label="Raise Dispute"
                onPress={() =>
                  router.push({ pathname: "/(app)/deals/[id]/dispute", params: { id: deal.id } })
                }
                variant="danger"
              />
            ) : null}

            {canCancel ? (
              <Button
                isLoading={cancelDeal.isPending}
                label="Cancel Deal"
                onPress={handleCancel}
                variant="secondary"
              />
            ) : null}
          </View>

          {proofs.length > 0 ? (
            <Card>
              <ThemedText type="smallBold">Delivery Proof</ThemedText>
              {proofs.map((proof) => (
                <View key={proof.id} style={styles.proofItem}>
                  {signedUrls[proof.id] ? (
                    <Image
                      contentFit="cover"
                      source={{ uri: signedUrls[proof.id] }}
                      style={styles.proofImage}
                    />
                  ) : null}
                  {proof.tracking_info ? (
                    <ThemedText type="small">Tracking: {proof.tracking_info}</ThemedText>
                  ) : null}
                  {proof.notes ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {proof.notes}
                    </ThemedText>
                  ) : null}
                </View>
              ))}
            </Card>
          ) : null}

          {dispute ? (
            <Card>
              <ThemedText type="smallBold">Dispute ({dispute.status})</ThemedText>
              <ThemedText type="small">{dispute.reason}</ThemedText>
              {dispute.resolution_notes ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Resolution: {dispute.resolution_notes}
                </ThemedText>
              ) : null}
              <Button
                label="View Dispute"
                onPress={() =>
                  router.push({ pathname: "/(app)/deals/[id]/dispute", params: { id: deal.id } })
                }
                variant="secondary"
              />
            </Card>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { marginTop: Spacing.one },
  actions: { gap: Spacing.two },
  proofItem: { gap: Spacing.one },
  proofImage: { width: "100%", height: 200, borderRadius: 10 },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
