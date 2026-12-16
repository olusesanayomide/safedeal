import { Link } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { MaxContentWidth, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { supabase } from "@/lib/supabase";
import { registerSchema, type RegisterInput } from "@/lib/validation";

export default function RegisterScreen() {
  const theme = useTheme();
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    defaultValues: { fullName: "", email: "", phone: "", password: "" },
  });

  const onSubmit = async (rawValues: RegisterInput) => {
    setFormError(null);
    setInfoMessage(null);
    const parsed = registerSchema.safeParse(rawValues);

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          field === "fullName" ||
          field === "email" ||
          field === "phone" ||
          field === "password"
        ) {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: {
          full_name: parsed.data.fullName,
          phone: parsed.data.phone,
        },
      },
    });

    if (error) {
      setFormError(error.message);
      return;
    }

    if (!data.session) {
      setInfoMessage("Account created. Check your email to confirm your address before signing in.");
    }
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.keyboardView}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled">
            <View style={styles.header}>
              <ThemedText type="subtitle">Create account</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Join SafeDeal for protected peer-to-peer Naira deals
              </ThemedText>
            </View>

            {formError ? (
              <View style={styles.errorBanner}>
                <ThemedText type="small" style={styles.errorText}>
                  {formError}
                </ThemedText>
              </View>
            ) : null}

            {infoMessage ? (
              <View style={styles.infoBanner}>
                <ThemedText type="small" style={styles.infoText}>
                  {infoMessage}
                </ThemedText>
              </View>
            ) : null}

            <View style={styles.field}>
              <ThemedText type="smallBold">Full name</ThemedText>
              <Controller
                control={control}
                name="fullName"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoComplete="name"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="Ada Lovelace"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { backgroundColor: theme.backgroundElement, color: theme.text },
                    ]}
                    value={value}
                  />
                )}
              />
              {errors.fullName ? (
                <ThemedText type="small" style={styles.errorText}>
                  {errors.fullName.message}
                </ThemedText>
              ) : null}
            </View>

            <View style={styles.field}>
              <ThemedText type="smallBold">Email</ThemedText>
              <Controller
                control={control}
                name="email"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="you@example.com"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { backgroundColor: theme.backgroundElement, color: theme.text },
                    ]}
                    value={value}
                  />
                )}
              />
              {errors.email ? (
                <ThemedText type="small" style={styles.errorText}>
                  {errors.email.message}
                </ThemedText>
              ) : null}
            </View>

            <View style={styles.field}>
              <ThemedText type="smallBold">Nigerian phone (optional)</ThemedText>
              <Controller
                control={control}
                name="phone"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoComplete="tel"
                    keyboardType="phone-pad"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="08031234567"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { backgroundColor: theme.backgroundElement, color: theme.text },
                    ]}
                    value={value ?? ""}
                  />
                )}
              />
              {errors.phone ? (
                <ThemedText type="small" style={styles.errorText}>
                  {errors.phone.message}
                </ThemedText>
              ) : null}
            </View>

            <View style={styles.field}>
              <ThemedText type="smallBold">Password</ThemedText>
              <Controller
                control={control}
                name="password"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextInput
                    autoCapitalize="none"
                    autoComplete="new-password"
                    onBlur={onBlur}
                    onChangeText={onChange}
                    placeholder="At least 8 characters"
                    placeholderTextColor={theme.textSecondary}
                    secureTextEntry
                    style={[
                      styles.input,
                      { backgroundColor: theme.backgroundElement, color: theme.text },
                    ]}
                    value={value}
                  />
                )}
              />
              {errors.password ? (
                <ThemedText type="small" style={styles.errorText}>
                  {errors.password.message}
                </ThemedText>
              ) : null}
            </View>

            <Pressable
              disabled={isSubmitting}
              onPress={() => {
                void handleSubmit(onSubmit)();
              }}
              style={[
                styles.button,
                { backgroundColor: theme.text, opacity: isSubmitting ? 0.6 : 1 },
              ]}>
              {isSubmitting ? (
                <ActivityIndicator color={theme.background} />
              ) : (
                <ThemedText type="smallBold" style={{ color: theme.background }}>
                  Create Account
                </ThemedText>
              )}
            </Pressable>

            <View style={styles.footer}>
              <ThemedText type="small" themeColor="textSecondary">
                Already have an account?{" "}
              </ThemedText>
              <Link href="/(auth)/login">
                <ThemedText type="linkPrimary">Sign in</ThemedText>
              </Link>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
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
  keyboardView: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: Spacing.four,
    gap: Spacing.three,
  },
  header: { gap: Spacing.one, marginBottom: Spacing.two },
  field: { gap: Spacing.one },
  input: {
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
    fontSize: 16,
  },
  button: {
    borderRadius: 10,
    paddingVertical: Spacing.three,
    alignItems: "center",
    justifyContent: "center",
    marginTop: Spacing.one,
  },
  errorBanner: {
    backgroundColor: "rgba(220, 38, 38, 0.12)",
    borderRadius: 10,
    padding: Spacing.three,
  },
  errorText: { color: "#DC2626" },
  infoBanner: {
    backgroundColor: "rgba(22, 163, 74, 0.12)",
    borderRadius: 10,
    padding: Spacing.three,
  },
  infoText: { color: "#15803D" },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: Spacing.two,
  },
});
