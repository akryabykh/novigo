alter table public.telegram_report_deliveries
  drop constraint telegram_report_deliveries_kind_check,
  add constraint telegram_report_deliveries_kind_check
    check (kind in ('day', 'week', 'month', 'plan'));
