import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { useRaiseDispute } from "@/hooks/use-deal-mutations";
import { useDeal, useDealDispute } from "@/hooks/use-deals";
import { useTheme } from "@/hooks/use-theme";
import { raiseDisputeSchema, type RaiseDisputeInput } from "@/lib/validation";

export default function DealDisputeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();

  const { data: deal, isLoading: isDealLoading } = useDeal(id);
  const { data: dispute, isLoading: isDisputeLoading } = useDealDispute(id);
  const raiseDispute = useRaiseDispute();

  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RaiseDisputeInput>({
    defaultValues: { reason: "", evidenceNotes: "" },
  });

  const onSubmit = async (rawValues: RaiseDisputeInput) => {
    if (!id) {
      setFormError("Deal ID is missing");
      return;
    }

    setFormError(null);
    const parsed = raiseDisputeSchema.safeParse(rawValues);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "reason" || field === "evidenceNotes") {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    try {
      await raiseDispute.mutateAsync({ dealId: id, ...parsed.data });
      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to raise dispute");
    }
  };

  if (isDealLoading || isDisputeLoading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator color={theme.text} />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.headerRow}>
              <Button label="Back" onPress={() => router.back()} variant="secondary" />
              {deal ? <StatusBadge status={deal.status} /> : null}
            </View>

            <ThemedText type="subtitle">Dispute Resolution</ThemedText>

            {formError ? (
              <Card style={styles.errorCard}>
                <ThemedText type="small" style={styles.errorText}>
                  {formError}
                </ThemedText>
              </Card>
            ) : null}

            {dispute ? (
              <Card>
                <ThemedText type="smallBold">Dispute Status: {dispute.status}</ThemedText>
                <ThemedText type="smallBold" style={styles.label}>
                  Reason
                </ThemedText>
                <ThemedText type="small">{dispute.reason}</ThemedText>

                {dispute.evidence_notes ? (
                  <>
                    <ThemedText type="smallBold" style={styles.label}>
                      Evidence Notes
                    </ThemedText>
                    <ThemedText type="small">{dispute.evidence_notes}</ThemedText>
                  </>
                ) : null}

                {dispute.resolution_notes ? (
                  <>
                    <ThemedText type="smallBold" style={styles.label}>
                      Mediator Resolution
                    </ThemedText>
                    <ThemedText type="small">{dispute.resolution_notes}</ThemedText>
                  </>
                ) : (
                  <ThemedText type="small" themeColor="textSecondary">
                    A mediator will review the deal terms, delivery proof, and dispute notes.
                  </ThemedText>
                )}
              </Card>
            ) : (
              <View style={styles.form}>
                <ThemedText type="small" themeColor="textSecondary">
                  Raising a dispute freezes escrow release until a SafeDeal mediator reviews the
                  evidence.
                </ThemedText>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Dispute Reason</ThemedText>
                  <Controller
                    control={control}
                    name="reason"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        multiline
                        numberOfLines={4}
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="Describe the issue (at least 10 characters)"
                        placeholderTextColor={theme.textSecondary}
                        style={[
                          styles.input,
                          styles.multiline,
                          { backgroundColor: theme.backgroundElement, color: theme.text },
                        ]}
                        value={value}
                      />
                    )}
                  />
                  {errors.reason ? (
                    <ThemedText type="small" style={styles.errorText}>
                      {errors.reason.message}
                    </ThemedText>
                  ) : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Supporting Evidence Notes (optional)</ThemedText>
                  <Controller
                    control={control}
                    name="evidenceNotes"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        multiline
                        numberOfLines={3}
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="Tracking mismatch, chat reference, or delivery details"
                        placeholderTextColor={theme.textSecondary}
                        style={[
                          styles.input,
                          styles.multiline,
                          { backgroundColor: theme.backgroundElement, color: theme.text },
                        ]}
                        value={value ?? ""}
                      />
                    )}
                  />
                </View>

                <Button
                  isLoading={raiseDispute.isPending}
                  label="Submit Dispute"
                  onPress={() => {
                    void handleSubmit(onSubmit)();
                  }}
                  variant="danger"
                />
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  form: { gap: Spacing.three },
  field: { gap: Spacing.one },
  label: { marginTop: Spacing.one },
  input: {
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  multiline: { minHeight: 90, textAlignVertical: "top" },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
