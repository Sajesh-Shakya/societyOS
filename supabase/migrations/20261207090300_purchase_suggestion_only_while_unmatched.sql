-- A saved name suggestion only makes sense while the purchase is unmatched.
update public.purchase
   set suggested_person_id = null
 where suggested_person_id is not null
   and match_status <> 'unmatched';

alter table public.purchase
  add constraint purchase_suggestion_only_unmatched
  check (suggested_person_id is null or match_status = 'unmatched');
