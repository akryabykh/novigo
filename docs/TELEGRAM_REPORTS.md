# Личные отчёты Novigo в Telegram

В 07:00 по Хошимину бот отправляет итоги вчерашнего дня. В понедельник добавляет итоги прошлой недели, в первое число месяца добавляет итоги прошлого месяца. Отчёт содержит количество выполненных задач, процент прогресса целей по кольцу Novigo и кнопку перехода в статистику.

В 08:00 по Хошимину бот присылает открытые задачи на сегодня, текущую неделю и текущий месяц. Если задач нет, приходит сообщение об этом. За день отправляется один план.

## Подключение

1. Создай отдельного бота через [BotFather](https://t.me/BotFather) и нажми «Старт» в личном чате с новым ботом.
2. Добавь его токен в [Edge Function Secrets](https://supabase.com/dashboard/project/tiskzzothxpunkxkogmx/functions/secrets) под именем `NOVIGO_TELEGRAM_BOT_TOKEN`.
3. Выполни [миграцию 0023](../supabase/migrations/0023_telegram_reports.sql) в SQL Editor. Она создаёт расписание, журналы и ключ запуска в Vault. Затем выполни [миграцию 0024](../supabase/migrations/0024_telegram_reports_at_7.sql) для запуска итогов с 07:00 и [миграцию 0026](../supabase/migrations/0026_telegram_morning_plan.sql) для журнала утренних планов.
4. Для ручной привязки добавь в `public.telegram_report_settings` UUID аккаунта Novigo, имя Telegram без @ в нижнем регистре и хэш ключа из Vault. Для персональной настройки эти данные можно добавить в миграцию перед `commit`.

```sql
insert into public.telegram_report_settings (user_id, telegram_username, hook_key_hash)
select '<UUID аккаунта Novigo>'::uuid, '<telegram_username>',
  encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex')
from vault.decrypted_secrets
where name = 'novigo_telegram_hook_key';
```

## Первая отправка

После «Старта» можно сразу отправить текущую сводку из SQL Editor. Запрос возвращает номер вызова. Он использует ключ из Vault.

```sql
select net.http_post(
  url := 'https://tiskzzothxpunkxkogmx.supabase.co/functions/v1/novigo-telegram-reports',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-novigo-report-key', decrypted_secret
  ),
  body := '{"mode":"send"}'::jsonb,
  timeout_milliseconds := 30000
)
from vault.decrypted_secrets
where name = 'novigo_telegram_hook_key';
```

После выполнения проверь полученное сообщение в Telegram. Повторный запуск за те же периоды пропустит уже обработанные отчёты. При временном отказе Telegram следующая попытка состоится через 15 минут в окне с 07:00 до 10:00.

## Проверки и повторное развёртывание

Проверки расчёта периодов, привязки чата и отправки на вымышленных данных запускаются командой `node --test scripts/telegram-reports.test.mjs`.

Edge Function использует `src/core/logic/index.ts` для расчёта прогресса. При повторной загрузке включи этот модуль вместе с файлами функции. Запросы к функции проверяются по ключу `x-novigo-report-key`.
