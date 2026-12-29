-- MEU CRM DE ACORDOS - Esquema PostgreSQL para Supabase
-- Execute este script completo no SQL Editor do seu projeto Supabase.

create table if not exists public.agreements (
  id text primary key,
  code text not null unique,
  negotiation_date date not null,
  client_name text not null,
  client_cpf text not null,
  client_phone text not null,
  client_email text not null default '',
  total_amount numeric(12, 2) not null check (total_amount > 0),
  origin text not null check (origin in ('VOZ', 'CHAT')),
  mode text not null check (mode in ('A_VISTA', 'PARCELADO', 'ENTRADA_PARCELAS')),
  installment_count integer not null check (installment_count >= 1),
  remaining_installment_count integer not null check (remaining_installment_count >= 0),
  down_payment_amount numeric(12, 2) not null default 0 check (down_payment_amount >= 0),
  down_payment_due_date date not null,
  recurring_due_day integer not null default 10 check (recurring_due_day between 1 and 31),
  notes text not null default '',
  status text not null check (status in ('PAGO', 'PARCIALMENTE_PAGO', 'NAO_PAGO', 'EM_ATRASO', 'CANCELADO', 'DEVOLVIDO')),
  cancelled boolean not null default false,
  cancelled_at date,
  cancellation_reason text,
  auto_cancelled boolean not null default false,
  returned boolean not null default false,
  returned_at date,
  return_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.installments (
  id text primary key,
  agreement_id text not null references public.agreements(id) on delete cascade,
  number integer not null check (number >= 1),
  label text not null,
  is_down_payment boolean not null default false,
  expected_amount numeric(12, 2) not null check (expected_amount > 0),
  due_date date not null,
  status text not null check (status in ('PENDENTE', 'PAGA', 'VENCIDA', 'CANCELADA')),
  payment_date date,
  received_amount numeric(12, 2) check (received_amount is null or received_amount > 0),
  payment_notes text,
  paid_at timestamptz,
  unique (agreement_id, number)
);

create table if not exists public.agreement_audit_logs (
  id text primary key,
  agreement_id text not null references public.agreements(id) on delete cascade,
  action text not null check (action in ('CRIACAO', 'EDICAO', 'PAGAMENTO', 'CANCELAMENTO', 'DEVOLUCAO', 'BACKUP_RESTAURADO')),
  description text not null,
  created_at timestamptz not null default now()
);

-- Atualização segura caso as tabelas já tenham sido criadas anteriormente
alter table public.agreements add column if not exists auto_cancelled boolean not null default false;
alter table public.agreements add column if not exists returned boolean not null default false;
alter table public.agreements add column if not exists returned_at date;
alter table public.agreements add column if not exists return_reason text;

alter table public.agreements drop constraint if exists agreements_status_check;
alter table public.agreements add constraint agreements_status_check
  check (status in ('PAGO', 'PARCIALMENTE_PAGO', 'NAO_PAGO', 'EM_ATRASO', 'CANCELADO', 'DEVOLVIDO'));

alter table public.agreement_audit_logs drop constraint if exists agreement_audit_logs_action_check;
alter table public.agreement_audit_logs add constraint agreement_audit_logs_action_check
  check (action in ('CRIACAO', 'EDICAO', 'PAGAMENTO', 'CANCELAMENTO', 'DEVOLUCAO', 'BACKUP_RESTAURADO'));

-- Índices para consultas rápidas de Dashboard, Colchão e Relatórios Mensais
create index if not exists idx_agreements_negotiation_date on public.agreements (negotiation_date desc);
create index if not exists idx_agreements_client_cpf on public.agreements (client_cpf);
create index if not exists idx_agreements_status on public.agreements (status);
create index if not exists idx_installments_agreement_id on public.installments (agreement_id);
create index if not exists idx_installments_due_date on public.installments (due_date);
create index if not exists idx_installments_payment_date on public.installments (payment_date) where payment_date is not null;
create index if not exists idx_audit_logs_agreement_id on public.agreement_audit_logs (agreement_id, created_at desc);

-- Segurança por linha (RLS): bloqueia acesso anônimo direto pelo navegador.
-- O servidor utiliza SUPABASE_SERVICE_ROLE_KEY (server-side) para ler/gravar com segurança.
alter table public.agreements enable row level security;
alter table public.installments enable row level security;
alter table public.agreement_audit_logs enable row level security;

revoke all on public.agreements from anon;
revoke all on public.installments from anon;
revoke all on public.agreement_audit_logs from anon;

grant usage on schema public to service_role;
grant all on table public.agreements to service_role;
grant all on table public.installments to service_role;
grant all on table public.agreement_audit_logs to service_role;
