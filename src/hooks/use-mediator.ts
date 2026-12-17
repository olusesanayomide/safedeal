import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { dealKeys } from "@/hooks/use-deals";
import { supabase } from "@/lib/supabase";
import type { ResolveDisputeInput } from "@/lib/validation";
import type { Deal, Dispute, Profile } from "@/types/deals";

export interface DisputedDealItem {
  deal: Deal;
  dispute: Dispute | null;
}

export const mediatorKeys = {
  profile: (userId: string) => ["profile", userId] as const,
  queue: ["mediator", "queue"] as const,
};

export function useProfile() {
  const { user } = useAuth();

  return useQuery({
    queryKey: mediatorKeys.profile(user?.id ?? ""),
    enabled: Boolean(user),
    queryFn: async (): Promise<Profile | null> => {
      if (!user) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });
}

export function useMediatorQueue(isMediator: boolean) {
  return useQuery({
    queryKey: mediatorKeys.queue,
    enabled: isMediator,
    queryFn: async (): Promise<DisputedDealItem[]> => {
      const { data: deals, error: dealsError } = await supabase
        .from("deals")
        .select("*")
        .in("status", ["DISPUTED", "REFUND_PENDING"])
        .order("updated_at", { ascending: false });

      if (dealsError) throw dealsError;
      const dealList = (deals ?? []) as Deal[];
      if (dealList.length === 0) return [];

      const { data: disputes, error: disputesError } = await supabase
        .from("disputes")
        .select("*")
        .in(
          "deal_id",
          dealList.map((d) => d.id),
        );

      if (disputesError) throw disputesError;
      const disputeByDeal = new Map((disputes ?? []).map((d) => [d.deal_id, d]));

      return dealList.map((deal) => ({
        deal,
        dispute: disputeByDeal.get(deal.id) ?? null,
      }));
    },
  });
}

export function useResolveDispute() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { dealId: string } & ResolveDisputeInput): Promise<Deal> => {
      const { data, error } = await supabase.rpc("resolve_dispute", {
        p_deal_id: params.dealId,
        p_decision: params.decision,
        p_resolution_notes: params.resolutionNotes,
      });

      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: mediatorKeys.queue });
      void queryClient.invalidateQueries({ queryKey: dealKeys.all });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
      void queryClient.invalidateQueries({ queryKey: dealKeys.ledger });
    },
  });
}

export function useCompleteRefund() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { dealId: string; refundNotes?: string }): Promise<Deal> => {
      const { data, error } = await supabase.rpc("complete_refund", {
        p_deal_id: params.dealId,
        p_refund_notes: params.refundNotes,
      });

      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: mediatorKeys.queue });
      void queryClient.invalidateQueries({ queryKey: dealKeys.all });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
      void queryClient.invalidateQueries({ queryKey: dealKeys.ledger });
    },
  });
}
