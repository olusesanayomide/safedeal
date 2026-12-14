-- SafeDeal Migration 006: Private delivery-proofs Storage Bucket & RLS
-- Path convention: <deal_id>/<filename>

INSERT INTO storage.buckets (id, name, public)
VALUES ('delivery-proofs', 'delivery-proofs', false)
ON CONFLICT (id) DO NOTHING;

-- Only the seller of a FUNDED deal can upload proof into <deal_id>/...
CREATE POLICY "proof_bucket_insert_seller_funded"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'delivery-proofs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = (storage.foldername(name))[1]::uuid
        AND d.seller_id = auth.uid()
        AND d.status = 'FUNDED'
    )
  );

-- Only deal participants (buyer/seller) or mediators can read/sign proof URLs
CREATE POLICY "proof_bucket_select_participants"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'delivery-proofs'
    AND (
      public.is_mediator(auth.uid())
      OR (
        (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND EXISTS (
          SELECT 1 FROM public.deals d
          WHERE d.id = (storage.foldername(name))[1]::uuid
            AND (d.buyer_id = auth.uid() OR d.seller_id = auth.uid())
        )
      )
    )
  );
