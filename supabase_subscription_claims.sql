-- Table to track users who have completed the Stripe checkout
CREATE TABLE IF NOT EXISTS subscription_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  stripe_session_id TEXT,
  status TEXT DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE subscription_claims ENABLE ROW LEVEL SECURITY;

-- Users can insert their own claims
CREATE POLICY "Users can insert own claims" ON subscription_claims
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can view their own claims
CREATE POLICY "Users can view own claims" ON subscription_claims
  FOR SELECT USING (auth.uid() = user_id);

-- Resolve owner access through a SECURITY DEFINER helper so profile RLS cannot
-- hide newly submitted claims from the owner page.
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

DROP POLICY IF EXISTS "Owners can manage all claims" ON subscription_claims;
CREATE POLICY "Owners can manage all claims" ON subscription_claims
  FOR ALL
  TO authenticated
  USING (public.is_owner())
  WITH CHECK (public.is_owner());