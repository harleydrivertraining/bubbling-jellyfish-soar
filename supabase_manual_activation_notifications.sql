-- Notify every owner when an authenticated user submits a manual PayPal activation code.
-- The function performs the owner lookup server-side so profile RLS cannot prevent delivery.

CREATE OR REPLACE FUNCTION public.notify_manual_activation(p_activation_code TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  submitting_user RECORD;
  submitted_code TEXT := btrim(COALESCE(p_activation_code, ''));
  submitting_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be signed in to submit an activation code';
  END IF;

  IF submitted_code = '' OR char_length(submitted_code) > 500 THEN
    RAISE EXCEPTION 'Activation code is invalid';
  END IF;

  SELECT first_name, last_name, email
  INTO submitting_user
  FROM public.profiles
  WHERE id = auth.uid();

  submitting_name := NULLIF(btrim(COALESCE(submitting_user.first_name, '') || ' ' || COALESCE(submitting_user.last_name, '')), '');

  INSERT INTO public.notifications (user_id, title, message, type)
  SELECT
    owners.id,
    'Manual PayPal Activation',
    format(
      E'User: %s\nEmail: %s\nActivation code: %s',
      COALESCE(submitting_name, 'Unknown user'),
      COALESCE(submitting_user.email, 'Unknown email'),
      submitted_code
    ),
    'manual_activation'
  FROM public.profiles AS owners
  WHERE lower(owners.role) = 'owner';
END;
$$;

REVOKE ALL ON FUNCTION public.notify_manual_activation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_manual_activation(TEXT) TO authenticated;
