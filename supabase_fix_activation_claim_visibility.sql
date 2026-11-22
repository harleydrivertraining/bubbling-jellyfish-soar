-- Fix owner visibility for manual activation claims in an existing Supabase project.
-- Run this after supabase_subscription_claims.sql has already been applied.

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND lower(role) = 'owner'
  );
$$;

DROP POLICY IF EXISTS "Owners can manage all claims" ON public.subscription_claims;
CREATE POLICY "Owners can manage all claims"
ON public.subscription_claims
FOR ALL
TO authenticated
USING (public.is_owner())
WITH CHECK (public.is_owner());
