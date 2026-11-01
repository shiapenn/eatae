-- Weekly export cleanup authorization: single-use, five-minute codes.
-- Only the SHA-256 hash and expiry are stored; the code itself is returned once to the caller.
CREATE TABLE public.export_cleanup_codes (
  code_hash bytea PRIMARY KEY CHECK (octet_length(code_hash) = 32),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.export_cleanup_codes FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.export_cleanup_codes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.export_cleanup_codes IS 'Hashes of single-use export cleanup codes (5 min). No client access; reached only through issue/consume_export_cleanup_code.';

CREATE OR REPLACE FUNCTION public.issue_export_cleanup_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := encode(extensions.gen_random_bytes(32), 'hex');
BEGIN
  DELETE FROM public.export_cleanup_codes WHERE expires_at <= now();
  INSERT INTO public.export_cleanup_codes (code_hash, expires_at)
  VALUES (pg_catalog.sha256(pg_catalog.convert_to(v_code, 'UTF8')), now() + interval '5 minutes');
  RETURN v_code;
END
$$;

CREATE OR REPLACE FUNCTION public.consume_export_cleanup_code(p_code text)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  DELETE FROM public.export_cleanup_codes WHERE expires_at <= now();
  IF p_code IS NULL OR p_code !~ '^[0-9a-f]{64}$' THEN
    RETURN false;
  END IF;
  -- Atomic single use: the matching row is deleted; a concurrent replay finds nothing.
  DELETE FROM public.export_cleanup_codes
  WHERE code_hash = pg_catalog.sha256(pg_catalog.convert_to(p_code, 'UTF8'))
    AND expires_at > now();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END
$$;

REVOKE ALL ON FUNCTION public.issue_export_cleanup_code() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_export_cleanup_code(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_export_cleanup_code() TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_export_cleanup_code(text) TO service_role;