-- Local development only. Never apply fixture identities to a hosted project.
-- All accounts and observations are synthetic. Passwords are random until locally configured.
insert into auth.users (
  instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at,
  confirmation_token,recovery_token,email_change,email_change_token_new
)
select '00000000-0000-0000-0000-000000000000'::uuid, id::uuid,'authenticated','authenticated',
  email, extensions.crypt(coalesce(nullif(current_setting(password_setting,true),''),gen_random_uuid()::text),extensions.gen_salt('bf')),now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('email_verified',true),now(),now(),'','','',''
from (values
  ('11111111-1111-4111-8111-111111111111','alex@example.invalid','eluniva.fixture_password_a'),
  ('22222222-2222-4222-8222-222222222222','sam@example.invalid','eluniva.fixture_password_b')
) as fixtures(id,email,password_setting)
on conflict (id) do update set encrypted_password=excluded.encrypted_password
where case auth.users.id
  when '11111111-1111-4111-8111-111111111111' then nullif(current_setting('eluniva.fixture_password_a',true),'') is not null
  when '22222222-2222-4222-8222-222222222222' then nullif(current_setting('eluniva.fixture_password_b',true),'') is not null
  else false
end;

insert into auth.identities (id,user_id,provider_id,identity_data,provider,last_sign_in_at,created_at,updated_at)
select id,id,id::text,jsonb_build_object('sub',id::text,'email',email,'email_verified',true),
  'email',now(),now(),now() from auth.users
where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')
on conflict (provider_id,provider) do nothing;

insert into public.steps_logs (id,owner_id,local_date,steps) values
 ('71111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','2026-12-07',2300),
 ('72222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','2026-12-07',1800)
on conflict (id) do nothing;

-- A dated plan for each account; fixed IDs make repeated local seeding harmless.
insert into public.weekly_plans (id,owner_id,week_start,time_zone,revision,days,status)
select plan_id::uuid, owner_id::uuid, '2026-12-07'::date, 'Asia/Kolkata', 1,
  (select jsonb_agg(jsonb_build_object(
      'date',to_char('2026-12-07'::date + n,'YYYY-MM-DD'),
      'workout',case when n in (0,2,4) then fitness else 'Recovery day' end,
      'meal',meal
    ) order by n) from generate_series(0,6) g(n)),
  'active'
from (values
  ('51111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','Studio strength','Dal and jeera rice'),
  ('52222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','Easy movement','Chickpea wrap')
) as fixtures(plan_id,owner_id,fitness,meal)
on conflict (id) do nothing;
