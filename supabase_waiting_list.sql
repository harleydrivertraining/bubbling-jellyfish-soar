-- Waiting list entries for general and month-specific student availability.
CREATE TABLE IF NOT EXISTS public.waiting_list_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  list_type TEXT NOT NULL CHECK (list_type IN ('general', 'monthly')),
  start_month DATE,
  availability JSONB NOT NULL DEFAULT '[]'::jsonb,
  lesson_length_minutes INTEGER NOT NULL DEFAULT 60,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT waiting_list_month_check CHECK (
    (list_type = 'general' AND start_month IS NULL)
    OR (list_type = 'monthly' AND start_month IS NOT NULL)
  )
);

ALTER TABLE public.waiting_list_entries
  ADD COLUMN IF NOT EXISTS lesson_length_minutes INTEGER NOT NULL DEFAULT 60;

CREATE INDEX IF NOT EXISTS waiting_list_entries_user_id_idx
  ON public.waiting_list_entries(user_id);

CREATE INDEX IF NOT EXISTS waiting_list_entries_start_month_idx
  ON public.waiting_list_entries(user_id, start_month);

ALTER TABLE public.waiting_list_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own waiting list" ON public.waiting_list_entries;
CREATE POLICY "Users can view their own waiting list"
  ON public.waiting_list_entries FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can add to their own waiting list" ON public.waiting_list_entries;
CREATE POLICY "Users can add to their own waiting list"
  ON public.waiting_list_entries FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.students
      WHERE public.students.id = student_id
        AND public.students.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update their own waiting list" ON public.waiting_list_entries;
CREATE POLICY "Users can update their own waiting list"
  ON public.waiting_list_entries FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.students
      WHERE public.students.id = student_id
        AND public.students.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete from their own waiting list" ON public.waiting_list_entries;
CREATE POLICY "Users can delete from their own waiting list"
  ON public.waiting_list_entries FOR DELETE
  USING (auth.uid() = user_id);
