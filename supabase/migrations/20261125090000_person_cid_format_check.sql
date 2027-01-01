-- A CID is an 8-digit Imperial CID or an ICUPID id. Placeholders such as 'N/A'
-- (seen in purchase exports) must never be stored: one stored 'N/A' once
-- attached every later 'N/A' purchase to a single person. Mirrors
-- normalizeCidOrNull in lib/utils.ts.
alter table public.person
  add constraint person_cid_format_check
  check (cid is null or cid ~ '^(\d{8}|ICUPID\d+)$');
