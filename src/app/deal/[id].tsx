import { useQuery } from "@tanstack/react-query";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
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
import { useAuth } from "@/hooks/use-auth";
import { useAcceptDeal } from "@/hooks/use-deal-mutations";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import { supabase } from "@/lib/supabase";
import { loginSchema } from "@/lib/validation";
import type { Deal, InvitePreview } from "@/types/deals";

export default function PublicDealInviteScreen() {
  const { id, token } = useLocalSearchParams<{ id: string; token?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { user, isLoading: isAuthLoading } = useAuth();
  const acceptDeal = useAcceptDeal();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [acceptedDeal, setAcceptedDeal] = useState<Deal | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const inviteToken = typeof token === "string" ? token : "";

  const {
    data: preview,
    isLoading: isPreviewLoading,
    error: previewError,
  } = useQuery({
    queryKey: ["deal-invite", id ?? "", inviteToken],
    enabled: Boolean(user && id && inviteToken),
    queryFn: async (): Promise<InvitePreview> => {
      if (!id || !inviteToken) {
        throw new Error("Invalid invite link: deal ID or token is missing.");
      }
      const { data, error } = await supabase.rpc("preview_deal_invite", {
        p_deal_id: id,
        p_invite_token: inviteToken,
      });
      if (error) throw error;
      return data as unknown as InvitePreview;
    },
  });

  const handleInlineSignIn = async () => {
    setAuthError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setAuthError(parsed.error.issues[0]?.message ?? "Invalid credentials");
      return;
    }

    setIsSigningIn(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });
      if (error) setAuthError(error.message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleAccept = async () => {
    if (!id) return;
    setAcceptError(null);
    try {
      const deal = await acceptDeal.mutateAsync({
        dealId: id,
        inviteToken: inviteToken || undefined,
      });
      setAcceptedDeal(deal);
    } catch (err) {
      setAcceptError(err instanceof Error ? err.message : "Failed to accept deal");
    }
  };

  if (isAuthLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator color={theme.text} />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ThemedText type="subtitle">SafeDeal Invite</ThemedText>

          {!inviteToken ? (
            <Card style={styles.errorCard}>
              <ThemedText type="small" style={styles.errorText}>
                This invite link is missing its security token. Ask the buyer to share the full
                link.
              </ThemedText>
            </Card>
          ) : !user ? (
            <Card>
              <ThemedText type="smallBold">Sign in to view & accept this deal</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Authentication is required to verify your identity before previewing deal terms.
              </ThemedText>

              {authError ? (
                <ThemedText type="small" style={styles.errorText}>
                  {authError}
                </ThemedText>
              ) : null}

              <TextInput
                autoCapitalize="none"
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="Email address"
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { backgroundColor: theme.background, color: theme.text }]}
                value={email}
              />
              <TextInput
                autoCapitalize="none"
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={theme.textSecondary}
                secureTextEntry
                style={[styles.input, { backgroundColor: theme.background, color: theme.text }]}
                value={password}
              />
              <Button
                isLoading={isSigningIn}
                label="Sign In & Continue"
                onPress={() => {
                  void handleInlineSignIn();
                }}
              />
              <View style={styles.authLinks}>
                <ThemedText type="small" themeColor="textSecondary">
                  New to SafeDeal?{" "}
                </ThemedText>
                <Link href="/(auth)/register">
                  <ThemedText type="linkPrimary">Create an account</ThemedText>
                </Link>
              </View>
            </Card>
          ) : acceptedDeal ? (
            <Card>
              <StatusBadge status={acceptedDeal.status} />
              <ThemedText type="smallBold">Deal Terms Accepted</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                The buyer has been notified to fund {formatKoboToNaira(acceptedDeal.amount_kobo)}{" "}
                into escrow.
              </ThemedText>
              <Button
                label="Open Deal Details"
                onPress={() =>
                  router.replace({
                    pathname: "/(app)/deals/[id]",
                    params: { id: acceptedDeal.id },
                  })
                }
              />
              {Platform.OS === "web" ? (
                <Card style={styles.installBanner}>
                  <ThemedText type="smallBold">Get the SafeDeal Mobile App</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    Install SafeDeal on iOS or Android for push alerts, camera proof uploads, and
                    full transaction history.
                  </ThemedText>
                </Card>
              ) : null}
            </Card>
          ) : isPreviewLoading ? (
            <View style={styles.centered}>
              <ActivityIndicator color={theme.text} />
            </View>
          ) : previewError || !preview ? (
            <Card style={styles.errorCard}>
              <ThemedText type="small" style={styles.errorText}>
                {previewError instanceof Error
                  ? previewError.message
                  : "Unable to load deal invite. It may have expired or already been accepted."}
              </ThemedText>
            </Card>
          ) : (
            <Card>
              <View style={styles.rowBetween}>
                <ThemedText type="smallBold">Invited by {preview.buyer_name}</ThemedText>
                <StatusBadge status={preview.status} />
              </View>
              <ThemedText type="subtitle">{preview.title}</ThemedText>
              <ThemedText type="default">{formatKoboToNaira(preview.amount_kobo)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Confirmation deadline: {new Date(preview.confirmation_deadline).toLocaleString()}
              </ThemedText>
              <ThemedText type="smallBold">Delivery Terms</ThemedText>
              <ThemedText type="small">{preview.delivery_terms}</ThemedText>
              {preview.description ? (
                <>
                  <ThemedText type="smallBold">Description</ThemedText>
                  <ThemedText type="small">{preview.description}</ThemedText>
                </>
              ) : null}
              {acceptError ? (
                <ThemedText type="small" style={styles.errorText}>
                  {acceptError}
                </ThemedText>
              ) : null}
              <Button
                isLoading={acceptDeal.isPending}
                label="Accept Deal Terms"
                onPress={() => {
                  void handleAccept();
                }}
              />
            </Card>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: Spacing.four },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  input: {
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  authLinks: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  installBanner: { marginTop: Spacing.two },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
