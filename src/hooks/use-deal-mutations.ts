import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/hooks/use-auth";
import { dealKeys } from "@/hooks/use-deals";
import { supabase } from "@/lib/supabase";
import {
  type CreateDealInput,
  type DeliveryProofInput,
  type RaiseDisputeInput,
  submitDealRpcSchema,
} from "@/lib/validation";
import type { Deal, DealStatus, SubmitDealResult } from "@/types/deals";

export function useCreateAndSubmitDeal() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (input: CreateDealInput): Promise<SubmitDealResult> => {
      if (!user) throw new Error("You must be signed in to create a deal");

      const { data: draft, error: insertError } = await supabase
        .from("deals")
        .insert({
          buyer_id: user.id,
          title: input.title,
          description: input.description ?? null,
          amount_kobo: input.amountKobo,
          seller_contact: input.sellerContact,
          delivery_terms: input.deliveryTerms,
          confirmation_deadline: input.confirmationDeadlineIso,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      const { data: submitted, error: rpcError } = await supabase.rpc("submit_deal", {
        p_deal_id: draft.id,
      });

      if (rpcError) throw rpcError;

      const parsedRpc = submitDealRpcSchema.safeParse(submitted);
      if (!parsedRpc.success) {
        throw new Error("Unexpected response from submit_deal");
      }

      return {
        deal: {
          ...(draft as Deal),
          id: parsedRpc.data.deal_id,
          status: parsedRpc.data.status as DealStatus,
          invite_expires_at: parsedRpc.data.invite_expires_at ?? null,
        },
        invite_token: parsedRpc.data.invite_token,
      };
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(result.deal.id) });
    },
  });
}

export function useAcceptDeal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { dealId: string; inviteToken?: string }): Promise<Deal> => {
      const { data, error } = await supabase.rpc("accept_deal", {
        p_deal_id: params.dealId,
        p_invite_token: params.inviteToken,
      });

      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
    },
  });
}

export function useSubmitDeliveryProof() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { dealId: string } & DeliveryProofInput): Promise<Deal> => {
      const { data, error } = await supabase.rpc("submit_delivery_proof", {
        p_deal_id: params.dealId,
        p_storage_path: params.storagePath,
        p_tracking_info: params.trackingInfo,
        p_notes: params.notes,
      });

      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
      void queryClient.invalidateQueries({ queryKey: dealKeys.proofs(deal.id) });
    },
  });
}

export function useReleaseDeal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (dealId: string): Promise<Deal> => {
      const { data, error } = await supabase.rpc("release_deal", { p_deal_id: dealId });
      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
      void queryClient.invalidateQueries({ queryKey: dealKeys.ledger });
    },
  });
}

export function useRaiseDispute() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: { dealId: string } & RaiseDisputeInput): Promise<Deal> => {
      const { data, error } = await supabase.rpc("raise_dispute", {
        p_deal_id: params.dealId,
        p_reason: params.reason,
        p_evidence_notes: params.evidenceNotes,
      });

      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
      void queryClient.invalidateQueries({ queryKey: dealKeys.dispute(deal.id) });
    },
  });
}

export function useCancelDeal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (dealId: string): Promise<Deal> => {
      const { data, error } = await supabase.rpc("cancel_deal", { p_deal_id: dealId });
      if (error) throw error;
      return data as Deal;
    },
    onSuccess: (deal) => {
      void queryClient.invalidateQueries({ queryKey: dealKeys.list() });
      void queryClient.invalidateQueries({ queryKey: dealKeys.detail(deal.id) });
    },
  });
}

export function useInitializePaystackCheckout() {
  return useMutation({
    mutationFn: async (params: {
      dealId: string;
      callbackUrl?: string;
    }): Promise<{ authorization_url: string; reference: string }> => {
      const { data, error } = await supabase.functions.invoke("paystack-init", {
        body: {
          dealId: params.dealId,
          callbackUrl: params.callbackUrl,
        },
      });

      if (error) throw error;
      if (!data?.authorization_url || !data?.reference) {
        throw new Error("Missing Paystack checkout URL from server");
      }

      return data as { authorization_url: string; reference: string };
    },
  });
}
