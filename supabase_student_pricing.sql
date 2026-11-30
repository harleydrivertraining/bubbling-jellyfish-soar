-- Add three optional hourly rates that can be assigned to individual students.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS custom_hourly_rate_1 NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS custom_hourly_rate_2 NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS custom_hourly_rate_3 NUMERIC(10, 2);

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS pricing_option TEXT NOT NULL DEFAULT 'default';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'students_pricing_option_check'
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_pricing_option_check
      CHECK (pricing_option IN ('default', 'custom_1', 'custom_2', 'custom_3'));
  END IF;
END $$;
