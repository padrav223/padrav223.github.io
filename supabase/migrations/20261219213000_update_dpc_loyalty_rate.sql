create or replace function private.dpc_award_loyalty_points()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_points integer;
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    -- 1 point per tranche complète de 10 FCFA confirmés.
    v_points := floor(greatest(new.total_xof, 0)::numeric / 10)::integer;
    if v_points > 0 then
      insert into public.dpc_loyalty_ledger(user_id, order_id, points, reason, description)
      values(new.user_id, new.id, v_points, 'purchase', 'Points gagnés après achat confirmé')
      on conflict (order_id) where reason = 'purchase' and order_id is not null do nothing;
    end if;
  end if;
  return new;
end;
$function$;
