import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/lib/supabase";
import type { Deal, DeliveryProof, Dispute, LedgerEntry } from "@/types/deals";

export const dealKeys = {
  all: ["deals"] as const,
  list: () => [...dealKeys.all, "list"] as const,
  detail: (id: string) => [...dealKeys.all, "detail", id] as const,
  proofs: (dealId: string) => [...dealKeys.all, "proofs", dealId] as const,
  dispute: (dealId: string) => [...dealKeys.all, "dispute", dealId] as const,
  ledger: ["ledger"] as const,
};

export function useDeals() {
  const { user } = useAuth();

  return useQuery({
    queryKey: dealKeys.list(),
    enabled: Boolean(user),
    queryFn: async (): Promise<Deal[]> => {
      const { data, error } = await supabase
        .from("deals")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data ?? []) as Deal[];
    },
  });
}

export function useDeal(dealId: string | undefined) {
  const { user } = useAuth();

  return useQuery({
    queryKey: dealKeys.detail(dealId ?? ""),
    enabled: Boolean(user && dealId),
    queryFn: async (): Promise<Deal> => {
      if (!dealId) throw new Error("Deal ID is required");

      const { data, error } = await supabase.from("deals").select("*").eq("id", dealId).single();
      if (error) throw error;
      return data as Deal;
    },
  });
}

export function useDealProofs(dealId: string | undefined) {
  const { user } = useAuth();

  return useQuery({
    queryKey: dealKeys.proofs(dealId ?? ""),
    enabled: Boolean(user && dealId),
    queryFn: async (): Promise<DeliveryProof[]> => {
      if (!dealId) throw new Error("Deal ID is required");

      const { data, error } = await supabase
        .from("delivery_proofs")
        .select("*")
        .eq("deal_id", dealId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDealDispute(dealId: string | undefined) {
  const { user } = useAuth();

  return useQuery({
    queryKey: dealKeys.dispute(dealId ?? ""),
    enabled: Boolean(user && dealId),
    queryFn: async (): Promise<Dispute | null> => {
      if (!dealId) throw new Error("Deal ID is required");

      const { data, error } = await supabase
        .from("disputes")
        .select("*")
        .eq("deal_id", dealId)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });
}

export function useLedgerEntries() {
  const { user } = useAuth();

  return useQuery({
    queryKey: dealKeys.ledger,
    enabled: Boolean(user),
    queryFn: async (): Promise<LedgerEntry[]> => {
      const { data, error } = await supabase
        .from("ledger_entries")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });
}
