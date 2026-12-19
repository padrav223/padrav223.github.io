alter table public.orders
  add column if not exists purchase_type text not null default 'normal';

alter table public.orders
  drop constraint if exists orders_purchase_type_check;

alter table public.orders
  add constraint orders_purchase_type_check
  check (purchase_type in ('normal', 'vip'));
