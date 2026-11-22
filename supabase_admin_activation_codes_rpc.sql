-- Owner-only RPCs for retrieving activation codes across all instructors.
-- These functions bypass row-level profile/claim SELECT policies after checking ownership.

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS activation_code TEXT;

CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND lower(role) = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION public.get_all_users_with_activation_codes()
RETURNS TABLE (
  id UUID,
  first_name TEXT,
  last_name TEXT,
  email TEXT,
  logo_url TEXT,
  role TEXT,
  updated_at TIMESTAMPTZ,
  subscription_status TEXT,
  subscription_expiry DATE,
  activation_code TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    profiles.id,
    profiles.first_name,
    profiles.last_name,
    profiles.email,
    profiles.logo_url,
    profiles.role,
    profiles.updated_at,
    profiles.subscription_status,
    profiles.subscription_expiry,
    COALESCE(
      NULLIF(btrim(profiles.activation_code), ''),
      NULLIF(btrim(latest_claim.stripe_session_id), '')
    ) AS activation_code
  FROM public.profiles AS profiles
  LEFT JOIN LATERAL (
    SELECT claims.stripe_session_id
    FROM public.subscription_claims AS claims
    WHERE claims.user_id = profiles.id
      AND claims.stripe_session_id IS NOT NULL
      AND btrim(claims.stripe_session_id) <> ''
    ORDER BY claims.created_at DESC NULLS LAST
    LIMIT 1
  ) AS latest_claim ON true
  WHERE public.is_owner()
  ORDER BY profiles.updated_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_activation_entries()
RETURNS TABLE (
  claim_id UUID,
  user_id UUID,
  activation_code TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  first_name TEXT,
  last_name TEXT,
  email TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    claims.id,
    claims.user_id,
    btrim(claims.stripe_session_id),
    claims.status,
    claims.created_at,
    profiles.first_name,
    profiles.last_name,
    profiles.email
  FROM public.subscription_claims AS claims
  LEFT JOIN public.profiles AS profiles ON profiles.id = claims.user_id
  WHERE public.is_owner()
    AND claims.stripe_session_id IS NOT NULL
    AND btrim(claims.stripe_session_id) <> ''
  ORDER BY claims.created_at DESC NULLS LAST;
$$;

GRANT EXECUTE ON FUNCTION public.get_all_users_with_activation_codes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_activation_entries() TO authenticated;
