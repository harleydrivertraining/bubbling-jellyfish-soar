-- Public, privacy-safe data source for the Upcoming Lessons embed.
-- Apply this migration in the Supabase SQL editor before using the generated embed code.

CREATE OR REPLACE FUNCTION public.get_public_upcoming_lessons(instructor_identifier text)
RETURNS TABLE (
  id text,
  start_time timestamptz,
  end_time timestamptz,
  lesson_type text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    b.id::text,
    b.start_time,
    b.end_time,
    b.lesson_type::text
  FROM public.bookings AS b
  INNER JOIN public.profiles AS p ON p.id = b.user_id
  WHERE p.is_public = true
    AND (p.public_slug = instructor_identifier OR p.id::text = instructor_identifier)
    AND b.status = 'scheduled'
    AND b.start_time >= now()
  ORDER BY b.start_time ASC
  LIMIT 20;
$$;

REVOKE ALL ON FUNCTION public.get_public_upcoming_lessons(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_upcoming_lessons(text) TO anon, authenticated;
