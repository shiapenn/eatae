-- Deduplicate existing rows, keeping the earliest signup per email
DELETE FROM public.waitlist_signups a
USING public.waitlist_signups b
WHERE a.ctid > b.ctid
  AND lower(a.email) = lower(b.email);

-- Enforce case-insensitive uniqueness on email
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_signups_email_unique
  ON public.waitlist_signups (lower(email));