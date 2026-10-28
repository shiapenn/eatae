CREATE TABLE IF NOT EXISTS public.export_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  menu_id uuid REFERENCES public.saved_menus(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  type text NOT NULL,
  format text NOT NULL DEFAULT 'pdf',
  content_hash text NOT NULL,
  template_version text NOT NULL DEFAULT 'v1',
  language text NOT NULL DEFAULT 'en',
  storage_path text,
  file_size_bytes integer,
  duration_ms integer,
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
  error_code text,
  error_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS export_jobs_request_id_idx ON public.export_jobs(request_id);
CREATE INDEX IF NOT EXISTS export_jobs_cache_lookup_idx ON public.export_jobs(menu_id, type, format, content_hash, template_version, language, status);

COMMENT ON TABLE public.export_jobs IS 'Audit, idempotency and telemetry ledger for unified export pipeline; Phase 5.';

GRANT ALL ON public.export_jobs TO service_role;
GRANT SELECT ON public.export_jobs TO authenticated;
REVOKE ALL ON public.export_jobs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.export_jobs FROM authenticated;

ALTER TABLE public.export_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY export_jobs_owner_select ON public.export_jobs
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
