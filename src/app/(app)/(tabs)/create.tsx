import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useCreateAndSubmitDeal } from "@/hooks/use-deal-mutations";
import { useTheme } from "@/hooks/use-theme";
import { formatKoboToNaira } from "@/lib/currency";
import { buildDealInviteUrl } from "@/lib/links";
import { createDealSchema, type CreateDealFormInput } from "@/lib/validation";
import type { SubmitDealResult } from "@/types/deals";

const DEADLINE_PRESETS = [
  { label: "24 hours", days: 1 },
  { label: "3 days", days: 3 },
  { label: "7 days", days: 7 },
  { label: "14 days", days: 14 },
] as const;

function futureIsoFromDays(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export default function CreateDealScreen() {
  const router = useRouter();
  const theme = useTheme();
  const createDeal = useCreateAndSubmitDeal();
  const [selectedDays, setSelectedDays] = useState<number>(3);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmitDealResult | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  const {
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    formState: { errors },
  } = useForm<CreateDealFormInput>({
    defaultValues: {
      title: "",
      description: "",
      amountKobo: "",
      sellerContact: "",
      deliveryTerms: "",
      confirmationDeadlineIso: futureIsoFromDays(3),
    },
  });

  const handleSelectDeadline = (days: number) => {
    setSelectedDays(days);
    setValue("confirmationDeadlineIso", futureIsoFromDays(days), { shouldValidate: true });
  };

  const onSubmit = async (rawValues: CreateDealFormInput) => {
    if (createDeal.isPending) return;
    setFormError(null);
    const parsed = createDealSchema.safeParse({
      ...rawValues,
      confirmationDeadlineIso: futureIsoFromDays(selectedDays),
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          field === "title" ||
          field === "description" ||
          field === "amountKobo" ||
          field === "sellerContact" ||
          field === "deliveryTerms" ||
          field === "confirmationDeadlineIso"
        ) {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    try {
      const result = await createDeal.mutateAsync(parsed.data);
      setSubmitted(result);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create deal");
    }
  };

  const inviteUrl = submitted
    ? buildDealInviteUrl(submitted.deal.id, submitted.invite_token)
    : "";

  const handleShare = async () => {
    if (!submitted) return;
    try {
      await Share.share({
        message: `You've been invited to a SafeDeal transaction (${submitted.deal.title} — ${formatKoboToNaira(submitted.deal.amount_kobo)}): ${inviteUrl}`,
        url: inviteUrl,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to open share sheet");
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) return;
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(inviteUrl);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
      return;
    }
    await handleShare();
  };

  const handleCreateAnother = () => {
    setSubmitted(null);
    setFormError(null);
    setIsCopied(false);
    setSelectedDays(3);
    reset({
      title: "",
      description: "",
      amountKobo: "",
      sellerContact: "",
      deliveryTerms: "",
      confirmationDeadlineIso: futureIsoFromDays(3),
    });
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="subtitle">Create Deal</ThemedText>

            {formError ? (
              <Card style={styles.errorCard}>
                <ThemedText type="small" style={styles.errorText}>
                  {formError}
                </ThemedText>
              </Card>
            ) : null}

            {submitted ? (
              <Card>
                <ThemedText type="smallBold">Deal Created & Invite Ready</ThemedText>
                <ThemedText type="default">
                  {submitted.deal.title} · {formatKoboToNaira(submitted.deal.amount_kobo)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Share this one-time link with the seller so they can review and accept the terms:
                </ThemedText>
                <ThemedText selectable type="code">
                  {inviteUrl}
                </ThemedText>
                <Button
                  label="Share Invite Link"
                  onPress={() => {
                    void handleShare();
                  }}
                />
                {Platform.OS === "web" ? (
                  <Button
                    label={isCopied ? "Copied!" : "Copy Invite Link"}
                    onPress={() => {
                      void handleCopy();
                    }}
                    variant="secondary"
                  />
                ) : null}
                <Button
                  label="View Deal Details"
                  onPress={() =>
                    router.push({
                      pathname: "/(app)/deals/[id]",
                      params: { id: submitted.deal.id },
                    })
                  }
                  variant="secondary"
                />
                <Button label="Create Another Deal" onPress={handleCreateAnother} variant="secondary" />
              </Card>
            ) : (
              <View style={styles.form}>
                <View style={styles.field}>
                  <ThemedText type="smallBold">Item or Service Title</ThemedText>
                  <Controller
                    control={control}
                    name="title"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="e.g. iPhone 15 Pro 256GB"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                        value={value}
                      />
                    )}
                  />
                  {errors.title ? <ThemedText type="small" style={styles.errorText}>{errors.title.message}</ThemedText> : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Amount (₦)</ThemedText>
                  <Controller
                    control={control}
                    name="amountKobo"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        keyboardType="decimal-pad"
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="e.g. 25000 (min ₦1,000)"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                        value={value}
                      />
                    )}
                  />
                  {errors.amountKobo ? <ThemedText type="small" style={styles.errorText}>{errors.amountKobo.message}</ThemedText> : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Seller Phone or Email</ThemedText>
                  <Controller
                    control={control}
                    name="sellerContact"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        autoCapitalize="none"
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="08031234567 or seller@example.com"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                        value={value}
                      />
                    )}
                  />
                  {errors.sellerContact ? <ThemedText type="small" style={styles.errorText}>{errors.sellerContact.message}</ThemedText> : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Delivery Terms</ThemedText>
                  <Controller
                    control={control}
                    name="deliveryTerms"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        multiline
                        numberOfLines={3}
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="Waybill to Ikeja within 48 hours of funding"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.input, styles.multiline, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                        value={value}
                      />
                    )}
                  />
                  {errors.deliveryTerms ? <ThemedText type="small" style={styles.errorText}>{errors.deliveryTerms.message}</ThemedText> : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Description (optional)</ThemedText>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { onChange, onBlur, value } }) => (
                      <TextInput
                        multiline
                        numberOfLines={2}
                        onBlur={onBlur}
                        onChangeText={onChange}
                        placeholder="Condition, accessories included, etc."
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.input, styles.multiline, { backgroundColor: theme.backgroundElement, color: theme.text }]}
                        value={value ?? ""}
                      />
                    )}
                  />
                  {errors.description ? <ThemedText type="small" style={styles.errorText}>{errors.description.message}</ThemedText> : null}
                </View>

                <View style={styles.field}>
                  <ThemedText type="smallBold">Confirmation Window</ThemedText>
                  <View style={styles.chipsRow}>
                    {DEADLINE_PRESETS.map((preset) => {
                      const isSelected = selectedDays === preset.days;
                      return (
                        <Pressable
                          key={preset.days}
                          onPress={() => handleSelectDeadline(preset.days)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: isSelected ? theme.text : theme.backgroundElement,
                              borderColor: theme.backgroundSelected,
                            },
                          ]}>
                          <ThemedText
                            type="smallBold"
                            style={{ color: isSelected ? theme.background : theme.text }}>
                            {preset.label}
                          </ThemedText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <Button
                  isLoading={createDeal.isPending}
                  label="Create & Generate Invite Link"
                  onPress={() => {
                    void handleSubmit(onSubmit)();
                  }}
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
  flex: { flex: 1 },
  safeArea: { flex: 1, alignSelf: "center", width: "100%", maxWidth: MaxContentWidth },
  content: { padding: Spacing.four, gap: Spacing.three },
  form: { gap: Spacing.three },
  field: { gap: Spacing.one },
  input: { borderRadius: 10, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 4, fontSize: 16 },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.two },
  chip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2 },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
