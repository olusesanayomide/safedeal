import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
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
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useSubmitDeliveryProof } from "@/hooks/use-deal-mutations";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";
import { deliveryProofSchema } from "@/lib/validation";

interface ProofFormValues {
  trackingInfo: string;
  notes: string;
}

export default function DeliveryProofScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const submitProof = useSubmitDeliveryProof();

  const [selectedAsset, setSelectedAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { control, handleSubmit } = useForm<ProofFormValues>({
    defaultValues: { trackingInfo: "", notes: "" },
  });

  const handlePickImage = async (useCamera: boolean) => {
    setFormError(null);
    try {
      if (useCamera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setFormError("Camera permission is required to take a delivery photo.");
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.8,
        });
        if (!result.canceled && result.assets[0]) {
          setSelectedAsset(result.assets[0]);
        }
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFormError("Photo library permission is required to select a delivery photo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        setSelectedAsset(result.assets[0]);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to select image");
    }
  };

  const onSubmit = async (values: ProofFormValues) => {
    if (!id) {
      setFormError("Deal ID is missing");
      return;
    }
    if (!selectedAsset) {
      setFormError("Please select or capture a delivery proof photo.");
      return;
    }

    setFormError(null);
    setIsUploading(true);

    try {
      const ext = selectedAsset.mimeType?.split("/")[1] ?? "jpg";
      // Storage RLS requires path prefix: <deal_id>/<filename>
      const storagePath = `${id}/proof-${Date.now()}.${ext}`;

      const parsed = deliveryProofSchema.safeParse({
        storagePath,
        trackingInfo: values.trackingInfo,
        notes: values.notes,
      });

      if (!parsed.success) {
        setFormError(parsed.error.issues[0]?.message ?? "Invalid delivery proof input");
        return;
      }

      const fileResponse = await fetch(selectedAsset.uri);
      const arrayBuffer = await fileResponse.arrayBuffer();

      const { error: uploadError } = await supabase.storage
        .from("delivery-proofs")
        .upload(parsed.data.storagePath, arrayBuffer, {
          contentType: selectedAsset.mimeType ?? "image/jpeg",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      await submitProof.mutateAsync({
        dealId: id,
        ...parsed.data,
      });

      router.back();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to upload delivery proof");
    } finally {
      setIsUploading(false);
    }
  };

  const isBusy = isUploading || submitProof.isPending;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.flex}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.headerRow}>
              <Button label="Back" onPress={() => router.back()} variant="secondary" />
            </View>

            <ThemedText type="subtitle">Upload Delivery Proof</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Attach a photo of the package or waybill so the buyer can verify delivery.
            </ThemedText>

            {formError ? (
              <Card style={styles.errorCard}>
                <ThemedText type="small" style={styles.errorText}>
                  {formError}
                </ThemedText>
              </Card>
            ) : null}

            <Card>
              {selectedAsset ? (
                <Image
                  contentFit="cover"
                  source={{ uri: selectedAsset.uri }}
                  style={styles.preview}
                />
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  No photo selected yet.
                </ThemedText>
              )}

              <View style={styles.pickerButtons}>
                <Button
                  label="Choose from Library"
                  onPress={() => {
                    void handlePickImage(false);
                  }}
                  variant="secondary"
                />
                {Platform.OS !== "web" ? (
                  <Button
                    label="Take Photo"
                    onPress={() => {
                      void handlePickImage(true);
                    }}
                    variant="secondary"
                  />
                ) : null}
              </View>
            </Card>

            <View style={styles.field}>
              <ThemedText type="smallBold">Tracking / Waybill Info (optional)</ThemedText>
              <Controller
                control={control}
                name="trackingInfo"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="e.g. GIGL-994821 or Rider phone"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { backgroundColor: theme.backgroundElement, color: theme.text },
                    ]}
                    value={value}
                  />
                )}
              />
            </View>

            <View style={styles.field}>
              <ThemedText type="smallBold">Delivery Notes (optional)</ThemedText>
              <Controller
                control={control}
                name="notes"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    multiline
                    numberOfLines={3}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="Dispatched via GIG Logistics, ETA tomorrow 2pm"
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
            </View>

            <Button
              isLoading={isBusy}
              label="Submit Delivery Proof"
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
            />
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
  headerRow: { flexDirection: "row" },
  preview: { width: "100%", height: 220, borderRadius: 10 },
  pickerButtons: { gap: Spacing.two },
  field: { gap: Spacing.one },
  input: {
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  errorCard: { borderColor: "#DC2626" },
  errorText: { color: "#DC2626" },
});
