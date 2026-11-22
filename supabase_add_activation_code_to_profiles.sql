-- Store the latest manual PayPal activation code directly on each instructor profile.
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS activation_code TEXT;

-- Backfill the profile column from the newest saved manual activation claim.
UPDATE public.profiles AS profiles
SET activation_code = claims.stripe_session_id
FROM (
  SELECT DISTINCT ON (user_id)
    user_id,
    stripe_session_id
  FROM public.subscription_claims
  WHERE stripe_session_id IS NOT NULL
    AND btrim(stripe_session_id) <> ''
  ORDER BY user_id, created_at DESC
) AS claims
WHERE profiles.id = claims.user_id
  AND (profiles.activation_code IS NULL OR btrim(profiles.activation_code) = '');
