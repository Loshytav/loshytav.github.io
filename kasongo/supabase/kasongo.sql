-- Kasongo Kombi Chase - online game server inside Supabase (Postgres)
-- Run this once in a new Supabase project (SQL editor). It creates the tables and the kg_* functions.
-- The browser can ONLY call the kg_* functions below; all tables are locked with row level security.
-- Demo credits only. For real money, the wallet must be the BezBets wallet (see README).

create extension if not exists pgcrypto with schema extensions;

create table public.kg_config (
  id int primary key default 1 check (id = 1),
  bet_ms int not null default 8000,
  intro_ms int not null default 2400,
  bonus_intro_ms int not null default 3000,
  crash_ms int not null default 4400,
  growth double precision not null default 0.12,
  max_mult numeric not null default 100000,
  house_edge double precision not null default 0.06,
  bonus_chance double precision not null default 0.04,
  bonus_x3_share double precision not null default 0.25,
  tow_line numeric not null default 2,
  tow_pay numeric not null default 1.84,
  min_bet numeric not null default 1,
  max_bet numeric not null default 1000,
  start_balance numeric not null default 1000,
  client_seed text not null default 'bezbets-kasongo'
);
insert into public.kg_config default values;

create table public.kg_players (
  id uuid primary key default gen_random_uuid(),
  secret uuid not null default gen_random_uuid(),
  name text not null,
  balance numeric(14,2) not null default 1000,
  last_seen timestamptz not null default now(),
  last_refill timestamptz,
  created_at timestamptz not null default now()
);

create table public.kg_rounds (
  id bigserial primary key,
  seed text not null,
  hash text not null,
  client_seed text not null,
  crash_point numeric(14,2) not null,
  bonus int not null,
  betting_at timestamptz not null,
  ends_at timestamptz not null,
  reveal_at timestamptz not null,
  starts_at timestamptz not null,
  crash_at timestamptz not null,
  next_at timestamptz not null,
  settled boolean not null default false,
  house_edge double precision,
  bonus_chance double precision,
  bonus_x3_share double precision
);

create table public.kg_bets (
  id bigserial primary key,
  round_id bigint not null references public.kg_rounds(id),
  player_id uuid not null references public.kg_players(id),
  slot int not null check (slot between 0 and 9),
  stake numeric(14,2) not null,
  live numeric(14,2) not null,
  win numeric(14,2) not null default 0,
  auto numeric(14,2) not null default 0,
  at numeric(14,2) not null default 0,
  done boolean not null default false,
  lost boolean not null default false,
  created_at timestamptz not null default now(),
  unique (round_id, player_id, slot)
);
create index on public.kg_bets (round_id);
create index on public.kg_bets (player_id);

create table public.kg_sides (
  round_id bigint not null references public.kg_rounds(id),
  player_id uuid not null references public.kg_players(id),
  amount numeric(14,2) not null,
  result numeric(14,2) not null default 0,
  primary key (round_id, player_id)
);
create index on public.kg_sides (player_id);
create index on public.kg_players (last_seen);

alter table public.kg_config enable row level security;
alter table public.kg_players enable row level security;
alter table public.kg_rounds enable row level security;
alter table public.kg_bets enable row level security;
alter table public.kg_sides enable row level security;

create or replace function public.kg_now_ms() returns bigint language sql volatile set search_path = public as
$$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;
create or replace function public.kg_ms(t timestamptz) returns bigint language sql immutable set search_path = public as
$$ select (extract(epoch from t) * 1000)::bigint $$;
create or replace function public.kg_key(p uuid) returns text language sql immutable set search_path = public as
$$ select substr(md5(p::text), 1, 10) $$;
create or replace function public.kg_mask(n text) returns text language sql immutable set search_path = public as $$
  select case when length(split_part(n,' ',1)) <= 2 then left(n,1) || '*'
              else left(split_part(n,' ',1),1) || '***' || right(split_part(n,' ',1),1) end
         || case when position(' ' in n) > 0 then ' ' || substr(n, position(' ' in n) + 1) else '' end
$$;

-- new round: secret seed, published hash, crash point and golden multiplier (same maths as engine-core.js)
create or replace function public.kg_new_round() returns public.kg_rounds
language plpgsql security definer set search_path = public, extensions as $$
declare c public.kg_config; s text; h text; r double precision; u double precision; k double precision;
  cp numeric; b int; rid bigint; t0 timestamptz := clock_timestamp(); rr public.kg_rounds;
  e timestamptz; rv timestamptz; st timestamptz; ca timestamptz;
begin
  select * into c from public.kg_config where id = 1;
  rid := nextval('public.kg_rounds_id_seq');
  s := encode(extensions.gen_random_bytes(32), 'hex');
  h := encode(extensions.hmac(c.client_seed || ':' || rid, s, 'sha256'), 'hex');
  r := (('x' || lpad(substr(h, 1, 13), 16, '0'))::bit(64)::bigint)::double precision / 4503599627370496.0;
  k := round((100 * (1 - c.house_edge) * 100)::numeric) / 100.0;
  cp := floor(k / (1 - r)) / 100.0;
  cp := greatest(1, least(c.max_mult, cp));
  u := (('x' || lpad(substr(h, 14, 8), 16, '0'))::bit(64)::bigint)::double precision / 4294967296.0;
  b := case when u < c.bonus_chance then (case when u < c.bonus_chance * (1 - c.bonus_x3_share) then 2 else 3 end) else 1 end;
  e := t0 + make_interval(secs => c.bet_ms / 1000.0);
  rv := e + make_interval(secs => (case when b > 1 then c.bonus_intro_ms else 0 end) / 1000.0);
  st := rv + make_interval(secs => c.intro_ms / 1000.0);
  ca := st + make_interval(secs => ln(cp::double precision) / c.growth);
  insert into public.kg_rounds (id, seed, hash, client_seed, crash_point, bonus, betting_at, ends_at, reveal_at, starts_at, crash_at, next_at, house_edge, bonus_chance, bonus_x3_share)
  values (rid, s, encode(extensions.digest(s, 'sha256'), 'hex'), c.client_seed, cp, b, t0, e, rv, st, ca,
          ca + make_interval(secs => (c.crash_ms + case when cp >= c.max_mult then 1100 else 0 end) / 1000.0),
          c.house_edge, c.bonus_chance, c.bonus_x3_share)
  returning * into rr;
  return rr;
end $$;

-- settle a finished round: auto cash-outs are always honoured, everything else running is lost
create or replace function public.kg_settle(rr public.kg_rounds) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare c public.kg_config; bt record; w numeric; bm int := rr.bonus; maxed boolean;
begin
  select * into c from public.kg_config where id = 1;
  maxed := rr.crash_point >= c.max_mult;
  for bt in select * from public.kg_bets where round_id = rr.id and not done for update loop
    if maxed then
      w := floor(bt.live * c.max_mult * bm * 100) / 100;
      update public.kg_bets set win = win + w, live = 0, at = c.max_mult, done = true where id = bt.id;
      update public.kg_players set balance = balance + w where id = bt.player_id;
    elsif bt.auto >= 1.01 and bt.auto <= rr.crash_point then
      w := floor(bt.live * bt.auto * bm * 100) / 100;
      update public.kg_bets set win = win + w, live = 0, at = bt.auto, done = true where id = bt.id;
      update public.kg_players set balance = balance + w where id = bt.player_id;
    else
      update public.kg_bets set live = 0, done = true, lost = true where id = bt.id;
    end if;
  end loop;
  for bt in select * from public.kg_sides where round_id = rr.id and result = 0 for update loop
    if rr.crash_point < c.tow_line then
      w := round(bt.amount * c.tow_pay, 2);
      update public.kg_sides set result = w where round_id = bt.round_id and player_id = bt.player_id;
      update public.kg_players set balance = balance + w where id = bt.player_id;
    else
      update public.kg_sides set result = -1 where round_id = bt.round_id and player_id = bt.player_id;
    end if;
  end loop;
  update public.kg_rounds set settled = true where id = rr.id;
end $$;

-- moves the game forward from the clock; every call is serialised with an advisory lock
create or replace function public.kg_advance() returns public.kg_rounds
language plpgsql security definer set search_path = public, extensions as $$
declare rr public.kg_rounds; n timestamptz;
begin
  perform pg_advisory_xact_lock(424242);
  n := clock_timestamp();
  select * into rr from public.kg_rounds order by id desc limit 1;
  if rr.id is null then return public.kg_new_round(); end if;
  if n >= rr.crash_at and not rr.settled then perform public.kg_settle(rr); rr.settled := true; end if;
  if n >= rr.next_at then rr := public.kg_new_round(); end if;
  return rr;
end $$;

create or replace function public.kg_auth(p_id uuid, p_secret uuid) returns public.kg_players
language plpgsql security definer set search_path = public as $$
declare p public.kg_players;
begin
  select * into p from public.kg_players where id = p_id and secret = p_secret;
  if p.id is null then raise exception 'Unknown player' using errcode = 'P0001'; end if;
  update public.kg_players set last_seen = now() where id = p_id;
  return p;
end $$;

create or replace function public.kg_state_json(rr public.kg_rounds) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.kg_config; n timestamptz := clock_timestamp(); ph text; j jsonb;
begin
  select * into c from public.kg_config where id = 1;
  ph := case when n < rr.ends_at then 'betting' when n < rr.starts_at then 'intro' when n < rr.crash_at then 'running' else 'crashed' end;
  j := jsonb_build_object('phase', ph, 'roundId', rr.id, 'hash', rr.hash, 'clientSeed', rr.client_seed,
        'serverTime', public.kg_now_ms(), 'bettingAt', public.kg_ms(rr.betting_at), 'endsAt', public.kg_ms(rr.ends_at),
        'growth', c.growth, 'maxMultiplier', c.max_mult, 'towLine', c.tow_line, 'towPay', c.tow_pay,
        'houseEdge', c.house_edge, 'bonusChance', c.bonus_chance, 'bonusX3Share', c.bonus_x3_share,
        'minBet', c.min_bet, 'maxBet', c.max_bet);
  if ph <> 'betting' then
    j := j || jsonb_build_object('bonus', rr.bonus, 'introAt', public.kg_ms(rr.ends_at), 'revealAt', public.kg_ms(rr.reveal_at), 'startsAt', public.kg_ms(rr.starts_at));
  end if;
  if ph in ('running', 'crashed') then j := j || jsonb_build_object('startedAt', public.kg_ms(rr.starts_at), 'speed', 1); end if;
  if ph = 'crashed' then
    j := j || jsonb_build_object('crashPoint', rr.crash_point, 'serverSeed', rr.seed, 'crashedAt', public.kg_ms(rr.crash_at), 'nextAt', public.kg_ms(rr.next_at), 'forced', false);
  end if;
  return j;
end $$;

create or replace function public.kg_bet_json(p_round bigint, p_player uuid, p_slot int) returns jsonb
language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('ok', true,
    'balance', (select balance from public.kg_players where id = p_player),
    'bet', (select jsonb_build_object('slot', slot, 'stake', stake, 'live', live, 'win', win, 'done', done, 'lost', lost, 'auto', auto, 'at', at)
            from public.kg_bets where round_id = p_round and player_id = p_player and slot = p_slot))
$$;

/* ---------------- public API (called from the browser) ---------------- */

create or replace function public.kg_join(p_name text, p_id uuid default null, p_secret uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; nm text; c public.kg_config;
begin
  select * into c from public.kg_config where id = 1;
  if p_id is not null then
    select * into p from public.kg_players where id = p_id and secret = p_secret;
  end if;
  if p.id is null then
    nm := regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9 _.-]', '', 'g');
    nm := btrim(regexp_replace(nm, '\s+', ' ', 'g'));
    if length(nm) < 2 then nm := 'Player' || (floor(random() * 9000) + 1000)::int; end if;
    nm := left(nm, 16);
    insert into public.kg_players (name, balance) values (nm, c.start_balance) returning * into p;
  end if;
  return jsonb_build_object('id', p.id, 'secret', p.secret, 'name', p.name, 'key', public.kg_key(p.id), 'balance', p.balance);
end $$;

create or replace function public.kg_poll(p_id uuid, p_secret uuid, p_hist boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; j jsonb;
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  select balance into p.balance from public.kg_players where id = p_id;
  j := jsonb_build_object(
    'state', public.kg_state_json(rr),
    'balance', p.balance,
    'key', public.kg_key(p.id),
    'online', (select count(*) from public.kg_players where last_seen > now() - interval '30 seconds'),
    'my', coalesce((select jsonb_agg(jsonb_build_object('slot', slot, 'stake', stake, 'live', live, 'win', win, 'done', done, 'lost', lost, 'auto', auto, 'at', at))
                    from public.kg_bets where round_id = rr.id and player_id = p.id), '[]'::jsonb),
    'side', (select jsonb_build_object('amount', amount, 'result', result) from public.kg_sides where round_id = rr.id and player_id = p.id),
    'feed', coalesce((select jsonb_agg(jsonb_build_object('key', public.kg_key(b.player_id) || ':' || b.slot, 'name', public.kg_mask(pl.name),
                        'amount', b.stake, 'win', b.win, 'at', b.at, 'done', b.done, 'lost', b.lost) order by b.stake desc, b.id)
                     from public.kg_bets b join public.kg_players pl on pl.id = b.player_id where b.round_id = rr.id), '[]'::jsonb)
  );
  if p_hist then
    j := j || jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('roundId', id, 'crashPoint', crash_point, 'bonus', bonus, 'hash', hash,
           'serverSeed', seed, 'clientSeed', client_seed, 'forced', false,
           'houseEdge', house_edge, 'bonusChance', bonus_chance, 'bonusX3Share', bonus_x3_share) order by id desc)
           from (select * from public.kg_rounds where crash_at <= clock_timestamp() order by id desc limit 20) h), '[]'::jsonb));
  end if;
  return j;
end $$;

create or replace function public.kg_bet(p_id uuid, p_secret uuid, p_slot int, p_amount numeric, p_auto numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; c public.kg_config; a numeric := round(p_amount, 2); au numeric := round(coalesce(p_auto, 0), 2);
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  select * into c from public.kg_config where id = 1;
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  if p_slot < 0 or p_slot > 1 then return jsonb_build_object('ok', false, 'error', 'Invalid bet panel.'); end if;
  if a is null or a < c.min_bet or a > c.max_bet then return jsonb_build_object('ok', false, 'error', 'Bet must be between ' || c.min_bet || ' and ' || c.max_bet || '.'); end if;
  if au < 1.01 then au := 0; end if;
  if exists (select 1 from public.kg_bets where round_id = rr.id and player_id = p.id and slot = p_slot) then return jsonb_build_object('ok', false, 'error', 'This panel already has a bet.'); end if;
  update public.kg_players set balance = balance - a where id = p.id and balance >= a;
  if not found then return jsonb_build_object('ok', false, 'error', 'Insufficient balance.'); end if;
  insert into public.kg_bets (round_id, player_id, slot, stake, live, auto) values (rr.id, p.id, p_slot, a, a, au);
  return public.kg_bet_json(rr.id, p.id, p_slot);
end $$;

create or replace function public.kg_cancel(p_id uuid, p_secret uuid, p_slot int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; b public.kg_bets;
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  delete from public.kg_bets where round_id = rr.id and player_id = p.id and slot = p_slot returning * into b;
  if b.id is null then return jsonb_build_object('ok', false, 'error', 'Nothing to cancel.'); end if;
  update public.kg_players set balance = balance + b.stake where id = p.id;
  return public.kg_bet_json(rr.id, p.id, p_slot);
end $$;

create or replace function public.kg_cashout(p_id uuid, p_secret uuid, p_slot int, p_fraction numeric default 1, p_at numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; c public.kg_config; b public.kg_bets; n timestamptz := clock_timestamp();
  m numeric; x numeric; part numeric; w numeric;
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  select * into c from public.kg_config where id = 1;
  if n < rr.starts_at then return jsonb_build_object('ok', false, 'error', 'The chase has not started yet.'); end if;
  if n >= rr.crash_at then return jsonb_build_object('ok', false, 'error', 'Too late, he was towed.'); end if;
  select * into b from public.kg_bets where round_id = rr.id and player_id = p.id and slot = p_slot for update;
  if b.id is null or b.done then return jsonb_build_object('ok', false, 'error', 'No running bet in this panel.'); end if;
  m := floor(exp(c.growth * extract(epoch from (n - rr.starts_at))) * 100) / 100;
  m := least(m, rr.crash_point);
  x := m;
  if coalesce(p_at, 0) >= 1.01 and p_at <= m then x := round(p_at, 2); end if;
  if p_fraction < 1 and b.live >= 0.02 then part := floor(b.live * 0.5 * 100) / 100; else part := b.live; end if;
  w := floor(part * x * rr.bonus * 100) / 100;
  update public.kg_bets set win = win + w, live = live - part, at = x, done = (live - part) <= 0 where id = b.id;
  update public.kg_players set balance = balance + w where id = p.id;
  return public.kg_bet_json(rr.id, p.id, p_slot) || jsonb_build_object('mult', x, 'win', w);
end $$;

create or replace function public.kg_side(p_id uuid, p_secret uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; c public.kg_config; a numeric := round(p_amount, 2);
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  select * into c from public.kg_config where id = 1;
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  if a is null or a < c.min_bet or a > c.max_bet then return jsonb_build_object('ok', false, 'error', 'Bet must be between ' || c.min_bet || ' and ' || c.max_bet || '.'); end if;
  if exists (select 1 from public.kg_sides where round_id = rr.id and player_id = p.id) then return jsonb_build_object('ok', false, 'error', 'You already have a tow truck bet.'); end if;
  update public.kg_players set balance = balance - a where id = p.id and balance >= a;
  if not found then return jsonb_build_object('ok', false, 'error', 'Insufficient balance.'); end if;
  insert into public.kg_sides (round_id, player_id, amount) values (rr.id, p.id, a);
  return jsonb_build_object('ok', true, 'balance', (select balance from public.kg_players where id = p.id));
end $$;

create or replace function public.kg_unside(p_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; rr public.kg_rounds; s public.kg_sides;
begin
  p := public.kg_auth(p_id, p_secret);
  rr := public.kg_advance();
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  delete from public.kg_sides where round_id = rr.id and player_id = p.id returning * into s;
  if s.round_id is null then return jsonb_build_object('ok', false, 'error', 'Nothing to cancel.'); end if;
  update public.kg_players set balance = balance + s.amount where id = p.id;
  return jsonb_build_object('ok', true, 'balance', (select balance from public.kg_players where id = p.id));
end $$;

create or replace function public.kg_refill(p_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; c public.kg_config;
begin
  p := public.kg_auth(p_id, p_secret);
  select * into c from public.kg_config where id = 1;
  if p.balance >= c.min_bet then return jsonb_build_object('ok', false, 'error', 'You can top up when your balance runs out.'); end if;
  if p.last_refill is not null and p.last_refill > now() - interval '5 minutes' then return jsonb_build_object('ok', false, 'error', 'Free credits are available every 5 minutes.'); end if;
  update public.kg_players set balance = balance + c.start_balance, last_refill = now() where id = p.id;
  return jsonb_build_object('ok', true);
end $$;


/* ---------------- chat ---------------- */
create table public.kg_chat (
  id bigserial primary key,
  player_id uuid references public.kg_players(id) on delete set null,
  name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.kg_chat (player_id, created_at);
alter table public.kg_chat enable row level security;

create or replace function public.kg_chat_send(p_id uuid, p_secret uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kg_players; t text; r public.kg_chat;
begin
  p := public.kg_auth(p_id, p_secret);
  t := regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', ' ', 'g');
  t := regexp_replace(t, '(https?://|www\.)\S*', '***', 'gi');
  t := regexp_replace(t, '\m[A-Za-z0-9-]+\.(com|net|org|co|zw|io|me|ly|link|xyz|info|biz)(\.[a-z]{2})?\M\S*', '***', 'gi');
  t := regexp_replace(t, '(\+?\d[\d\s-]{7,}\d)', '***', 'g');
  t := btrim(regexp_replace(t, '\s+', ' ', 'g'));
  t := left(t, 160);
  if length(t) = 0 then return jsonb_build_object('ok', false, 'error', 'Type a message first.'); end if;
  if exists (select 1 from public.kg_chat where player_id = p.id and created_at > now() - interval '2 seconds') then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little.');
  end if;
  if (select count(*) from public.kg_chat where player_id = p.id and created_at > now() - interval '1 minute') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'Too many messages. Wait a minute.');
  end if;
  insert into public.kg_chat (player_id, name, body) values (p.id, public.kg_mask(p.name), t) returning * into r;
  delete from public.kg_chat where created_at < now() - interval '1 day';
  return jsonb_build_object('ok', true, 'msg', jsonb_build_object('id', r.id, 'name', r.name, 'text', r.body, 'key', public.kg_key(p.id), 'at', public.kg_ms(r.created_at)));
end $$;

-- newest messages after p_after (or the last 40 when p_after is 0)
create or replace function public.kg_chat_poll(p_after bigint default 0) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'text', body, 'key', case when player_id is null then '' else public.kg_key(player_id) end, 'at', public.kg_ms(created_at)) order by id), '[]'::jsonb)
  from (select * from public.kg_chat where id > coalesce(p_after, 0) order by id desc limit 40) m
$$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.kg_join(text, uuid, uuid), public.kg_poll(uuid, uuid, boolean),
  public.kg_bet(uuid, uuid, int, numeric, numeric), public.kg_cancel(uuid, uuid, int),
  public.kg_cashout(uuid, uuid, int, numeric, numeric), public.kg_side(uuid, uuid, numeric),
  public.kg_unside(uuid, uuid), public.kg_refill(uuid, uuid),
  public.kg_chat_send(uuid, uuid, text), public.kg_chat_poll(bigint) to anon, authenticated;
