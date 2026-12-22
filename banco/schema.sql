-- Click Upê: estrutura do banco (PostgreSQL / Supabase).
-- Cole tudo no SQL Editor do Supabase e clique em Run. Pode rodar de novo sem perder dados.

-- ---------- Tabelas ----------

create table if not exists public.tarefas (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titulo          text not null check (length(trim(titulo)) between 1 and 300),
  descricao       text not null default '',
  status          text not null default 'backlog' check (status in (
                    'backlog', 'transacoes', 'diaria', 'programada',
                    'prioridades', 'tempo_livre', 'dependencia', 'feito')),
  status_anterior text,
  prioridade      text check (prioridade in ('urgente', 'alta', 'normal', 'baixa')),
  etiquetas       text[] not null default '{}',
  data            date,
  recorrencia     jsonb,
  ordem           double precision not null default 0,
  concluida_em    timestamptz,
  criada_em       timestamptz not null default now(),
  -- Só as rotinas precisam de data, e rotina sempre tem recorrência.
  constraint rotina_tem_data check (
    status not in ('diaria', 'programada') or (data is not null and recorrencia is not null))
);
create index if not exists tarefas_por_conta on public.tarefas (user_id, status, ordem);

-- Uma linha para cada vez que uma tarefa foi feita ou passou sem ser feita.
create table if not exists public.historico (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tarefa_id      uuid references public.tarefas (id) on delete set null,
  titulo         text not null,
  status         text not null,
  resultado      text not null check (resultado in ('feita', 'passou')),
  data_prevista  date,
  dia            date not null,
  registrado_em  timestamptz not null default now()
);
create index if not exists historico_por_dia on public.historico (user_id, dia);
create index if not exists historico_por_tarefa on public.historico (tarefa_id);

create table if not exists public.visualizacoes (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome     text not null check (length(trim(nome)) between 1 and 60),
  tipo     text not null default 'quadro' check (tipo in ('quadro', 'lista')),
  filtros  jsonb not null,
  ordem    double precision not null default 0,
  unique (user_id, nome)
);

-- ---------- Segurança: cada conta só enxerga o que é dela ----------

alter table public.tarefas       enable row level security;
alter table public.historico     enable row level security;
alter table public.visualizacoes enable row level security;

revoke all on public.tarefas, public.historico, public.visualizacoes from anon;
grant select, insert, update, delete
  on public.tarefas, public.historico, public.visualizacoes to authenticated;

drop policy if exists "so a propria conta" on public.tarefas;
create policy "so a propria conta" on public.tarefas for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "so a propria conta" on public.historico;
create policy "so a propria conta" on public.historico for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "so a propria conta" on public.visualizacoes;
create policy "so a propria conta" on public.visualizacoes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------- Concluir, passar e desfazer ----------

-- Registra a ocorrência e atualiza a tarefa em um passo só.
-- p_proxima preenchida: a rotina é reagendada. p_proxima nula: a tarefa vai para Feito.
-- Se outro aparelho já registrou a mesma ocorrência, não faz nada e devolve nulo.
create or replace function public.registrar_ocorrencia(
  p_tarefa uuid, p_data_prevista date, p_proxima date, p_resultado text, p_dia date
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  t public.tarefas;
  novo uuid;
begin
  select * into t from public.tarefas where id = p_tarefa for update;
  if not found or t.status = 'feito' or t.data is distinct from p_data_prevista then
    return null;
  end if;

  if p_proxima is not null then
    update public.tarefas set data = p_proxima where id = p_tarefa;
  elsif p_resultado = 'feita' then
    update public.tarefas
       set status = 'feito', status_anterior = t.status, concluida_em = now()
     where id = p_tarefa;
  else
    raise exception 'Uma tarefa que passou precisa de uma próxima data';
  end if;

  insert into public.historico (tarefa_id, titulo, status, resultado, data_prevista, dia)
  values (t.id, t.titulo, t.status, p_resultado, t.data, p_dia)
  returning id into novo;
  return novo;
end;
$$;

create or replace function public.desfazer_conclusao(p_historico uuid) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  h public.historico;
begin
  delete from public.historico
   where id = p_historico and resultado = 'feita'
  returning * into h;
  if not found then
    return false;
  end if;

  update public.tarefas
     set status = case when status = 'feito' then h.status else status end,
         status_anterior = null,
         concluida_em = null,
         data = h.data_prevista
   where id = h.tarefa_id;
  return true;
end;
$$;

revoke execute on function public.registrar_ocorrencia(uuid, date, date, text, date) from public, anon;
revoke execute on function public.desfazer_conclusao(uuid) from public, anon;
grant execute on function public.registrar_ocorrencia(uuid, date, date, text, date) to authenticated;
grant execute on function public.desfazer_conclusao(uuid) to authenticated;

-- ---------- Tempo real: o que muda no celular aparece no PC ----------

do $$
declare
  tabela text;
begin
  foreach tabela in array array['tarefas', 'historico', 'visualizacoes'] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tabela
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tabela);
    end if;
  end loop;
end;
$$;
