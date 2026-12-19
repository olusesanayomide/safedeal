import * as Linking from "expo-linking";
import { Platform } from "react-native";

/**
 * Builds a shareable HTTP/HTTPS invite link for `/deal/[id]?token=...` when a
 * web origin or `EXPO_PUBLIC_APP_URL` is available, falling back to the
 * native scheme URL in local Expo Go development.
 */
export function buildDealInviteUrl(dealId: string, inviteToken: string): string {
  const configuredUrl = process.env.EXPO_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  const encodedToken = encodeURIComponent(inviteToken);

  if (configuredUrl) {
    return `${configuredUrl}/deal/${dealId}?token=${encodedToken}`;
  }

  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/deal/${dealId}?token=${encodedToken}`;
  }

  return Linking.createURL(`/deal/${dealId}`, {
    queryParams: { token: inviteToken },
  });
}
