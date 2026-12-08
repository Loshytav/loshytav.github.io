-- Kasongo Fight Night - online game server inside Supabase (Postgres)
-- Run this once in a new Supabase project (SQL editor). It creates the tables and the kf_* functions.
-- The browser can ONLY call the kf_* functions below; all tables are locked with row level security.
-- Demo credits only. For real money, the wallet must be the BezBets wallet (see README).

create extension if not exists pgcrypto with schema extensions;

create table public.kf_config (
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
insert into public.kf_config default values;

create table public.kf_players (
  id uuid primary key default gen_random_uuid(),
  secret uuid not null default gen_random_uuid(),
  name text not null,
  balance numeric(14,2) not null default 1000,
  last_seen timestamptz not null default now(),
  last_refill timestamptz,
  created_at timestamptz not null default now()
);

create table public.kf_rounds (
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

create table public.kf_bets (
  id bigserial primary key,
  round_id bigint not null references public.kf_rounds(id),
  player_id uuid not null references public.kf_players(id),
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
create index on public.kf_bets (round_id);
create index on public.kf_bets (player_id);

create table public.kf_sides (
  round_id bigint not null references public.kf_rounds(id),
  player_id uuid not null references public.kf_players(id),
  amount numeric(14,2) not null,
  result numeric(14,2) not null default 0,
  primary key (round_id, player_id)
);
create index on public.kf_sides (player_id);
create index on public.kf_players (last_seen);

alter table public.kf_config enable row level security;
alter table public.kf_players enable row level security;
alter table public.kf_rounds enable row level security;
alter table public.kf_bets enable row level security;
alter table public.kf_sides enable row level security;

create or replace function public.kf_now_ms() returns bigint language sql volatile set search_path = public as
$$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;
create or replace function public.kf_ms(t timestamptz) returns bigint language sql immutable set search_path = public as
$$ select (extract(epoch from t) * 1000)::bigint $$;
create or replace function public.kf_key(p uuid) returns text language sql immutable set search_path = public as
$$ select substr(md5(p::text), 1, 10) $$;
create or replace function public.kf_mask(n text) returns text language sql immutable set search_path = public as $$
  select case when length(split_part(n,' ',1)) <= 2 then left(n,1) || '*'
              else left(split_part(n,' ',1),1) || '***' || right(split_part(n,' ',1),1) end
         || case when position(' ' in n) > 0 then ' ' || substr(n, position(' ' in n) + 1) else '' end
$$;

-- new round: secret seed, published hash, crash point and golden multiplier (same maths as engine-core.js)
create or replace function public.kf_new_round() returns public.kf_rounds
language plpgsql security definer set search_path = public, extensions as $$
declare c public.kf_config; s text; h text; r double precision; u double precision; k double precision;
  cp numeric; b int; rid bigint; t0 timestamptz := clock_timestamp(); rr public.kf_rounds;
  e timestamptz; rv timestamptz; st timestamptz; ca timestamptz;
begin
  select * into c from public.kf_config where id = 1;
  rid := nextval('public.kf_rounds_id_seq');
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
  insert into public.kf_rounds (id, seed, hash, client_seed, crash_point, bonus, betting_at, ends_at, reveal_at, starts_at, crash_at, next_at, house_edge, bonus_chance, bonus_x3_share)
  values (rid, s, encode(extensions.digest(s, 'sha256'), 'hex'), c.client_seed, cp, b, t0, e, rv, st, ca,
          ca + make_interval(secs => (c.crash_ms + case when cp >= c.max_mult then 1100 else 0 end) / 1000.0),
          c.house_edge, c.bonus_chance, c.bonus_x3_share)
  returning * into rr;
  return rr;
end $$;

-- settle a finished round: auto cash-outs are always honoured, everything else running is lost
create or replace function public.kf_settle(rr public.kf_rounds) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare c public.kf_config; bt record; w numeric; bm int := rr.bonus; maxed boolean;
begin
  select * into c from public.kf_config where id = 1;
  maxed := rr.crash_point >= c.max_mult;
  for bt in select * from public.kf_bets where round_id = rr.id and not done for update loop
    if maxed then
      w := floor(bt.live * c.max_mult * bm * 100) / 100;
      update public.kf_bets set win = win + w, live = 0, at = c.max_mult, done = true where id = bt.id;
      update public.kf_players set balance = balance + w where id = bt.player_id;
    elsif bt.auto >= 1.01 and bt.auto <= rr.crash_point then
      w := floor(bt.live * bt.auto * bm * 100) / 100;
      update public.kf_bets set win = win + w, live = 0, at = bt.auto, done = true where id = bt.id;
      update public.kf_players set balance = balance + w where id = bt.player_id;
    else
      update public.kf_bets set live = 0, done = true, lost = true where id = bt.id;
    end if;
  end loop;
  for bt in select * from public.kf_sides where round_id = rr.id and result = 0 for update loop
    if rr.crash_point < c.tow_line then
      w := round(bt.amount * c.tow_pay, 2);
      update public.kf_sides set result = w where round_id = bt.round_id and player_id = bt.player_id;
      update public.kf_players set balance = balance + w where id = bt.player_id;
    else
      update public.kf_sides set result = -1 where round_id = bt.round_id and player_id = bt.player_id;
    end if;
  end loop;
  update public.kf_rounds set settled = true where id = rr.id;
end $$;

-- moves the game forward from the clock; every call is serialised with an advisory lock
create or replace function public.kf_advance() returns public.kf_rounds
language plpgsql security definer set search_path = public, extensions as $$
declare rr public.kf_rounds; n timestamptz;
begin
  perform pg_advisory_xact_lock(424243);
  n := clock_timestamp();
  select * into rr from public.kf_rounds order by id desc limit 1;
  if rr.id is null then return public.kf_new_round(); end if;
  if n >= rr.crash_at and not rr.settled then perform public.kf_settle(rr); rr.settled := true; end if;
  if n >= rr.next_at then rr := public.kf_new_round(); end if;
  return rr;
end $$;

create or replace function public.kf_auth(p_id uuid, p_secret uuid) returns public.kf_players
language plpgsql security definer set search_path = public as $$
declare p public.kf_players;
begin
  select * into p from public.kf_players where id = p_id and secret = p_secret;
  if p.id is null then raise exception 'Unknown player' using errcode = 'P0001'; end if;
  update public.kf_players set last_seen = now() where id = p_id;
  return p;
end $$;

create or replace function public.kf_state_json(rr public.kf_rounds) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.kf_config; n timestamptz := clock_timestamp(); ph text; j jsonb;
begin
  select * into c from public.kf_config where id = 1;
  ph := case when n < rr.ends_at then 'betting' when n < rr.starts_at then 'intro' when n < rr.crash_at then 'running' else 'crashed' end;
  j := jsonb_build_object('phase', ph, 'roundId', rr.id, 'hash', rr.hash, 'clientSeed', rr.client_seed,
        'serverTime', public.kf_now_ms(), 'bettingAt', public.kf_ms(rr.betting_at), 'endsAt', public.kf_ms(rr.ends_at),
        'growth', c.growth, 'maxMultiplier', c.max_mult, 'towLine', c.tow_line, 'towPay', c.tow_pay,
        'houseEdge', c.house_edge, 'bonusChance', c.bonus_chance, 'bonusX3Share', c.bonus_x3_share,
        'minBet', c.min_bet, 'maxBet', c.max_bet);
  if ph <> 'betting' then
    j := j || jsonb_build_object('bonus', rr.bonus, 'introAt', public.kf_ms(rr.ends_at), 'revealAt', public.kf_ms(rr.reveal_at), 'startsAt', public.kf_ms(rr.starts_at));
  end if;
  if ph in ('running', 'crashed') then j := j || jsonb_build_object('startedAt', public.kf_ms(rr.starts_at), 'speed', 1); end if;
  if ph = 'crashed' then
    j := j || jsonb_build_object('crashPoint', rr.crash_point, 'serverSeed', rr.seed, 'crashedAt', public.kf_ms(rr.crash_at), 'nextAt', public.kf_ms(rr.next_at), 'forced', false);
  end if;
  return j;
end $$;

create or replace function public.kf_bet_json(p_round bigint, p_player uuid, p_slot int) returns jsonb
language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('ok', true,
    'balance', (select balance from public.kf_players where id = p_player),
    'bet', (select jsonb_build_object('slot', slot, 'stake', stake, 'live', live, 'win', win, 'done', done, 'lost', lost, 'auto', auto, 'at', at)
            from public.kf_bets where round_id = p_round and player_id = p_player and slot = p_slot))
$$;

/* ---------------- public API (called from the browser) ---------------- */

create or replace function public.kf_join(p_name text, p_id uuid default null, p_secret uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; nm text; c public.kf_config;
begin
  select * into c from public.kf_config where id = 1;
  if p_id is not null then
    select * into p from public.kf_players where id = p_id and secret = p_secret;
  end if;
  if p.id is null then
    nm := regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9 _.-]', '', 'g');
    nm := btrim(regexp_replace(nm, '\s+', ' ', 'g'));
    if length(nm) < 2 then nm := 'Player' || (floor(random() * 9000) + 1000)::int; end if;
    nm := left(nm, 16);
    insert into public.kf_players (name, balance) values (nm, c.start_balance) returning * into p;
  end if;
  return jsonb_build_object('id', p.id, 'secret', p.secret, 'name', p.name, 'key', public.kf_key(p.id), 'balance', p.balance);
end $$;

create or replace function public.kf_poll(p_id uuid, p_secret uuid, p_hist boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; j jsonb;
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  select balance into p.balance from public.kf_players where id = p_id;
  j := jsonb_build_object(
    'state', public.kf_state_json(rr),
    'balance', p.balance,
    'key', public.kf_key(p.id),
    'online', (select count(*) from public.kf_players where last_seen > now() - interval '30 seconds'),
    'my', coalesce((select jsonb_agg(jsonb_build_object('slot', slot, 'stake', stake, 'live', live, 'win', win, 'done', done, 'lost', lost, 'auto', auto, 'at', at))
                    from public.kf_bets where round_id = rr.id and player_id = p.id), '[]'::jsonb),
    'side', (select jsonb_build_object('amount', amount, 'result', result) from public.kf_sides where round_id = rr.id and player_id = p.id),
    'feed', coalesce((select jsonb_agg(jsonb_build_object('key', public.kf_key(b.player_id) || ':' || b.slot, 'name', public.kf_mask(pl.name),
                        'amount', b.stake, 'win', b.win, 'at', b.at, 'done', b.done, 'lost', b.lost) order by b.stake desc, b.id)
                     from public.kf_bets b join public.kf_players pl on pl.id = b.player_id where b.round_id = rr.id), '[]'::jsonb)
  );
  if p_hist then
    j := j || jsonb_build_object('history', coalesce((select jsonb_agg(jsonb_build_object('roundId', id, 'crashPoint', crash_point, 'bonus', bonus, 'hash', hash,
           'serverSeed', seed, 'clientSeed', client_seed, 'forced', false,
           'houseEdge', house_edge, 'bonusChance', bonus_chance, 'bonusX3Share', bonus_x3_share) order by id desc)
           from (select * from public.kf_rounds where crash_at <= clock_timestamp() order by id desc limit 20) h), '[]'::jsonb));
  end if;
  return j;
end $$;

create or replace function public.kf_bet(p_id uuid, p_secret uuid, p_slot int, p_amount numeric, p_auto numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; c public.kf_config; a numeric := round(p_amount, 2); au numeric := round(coalesce(p_auto, 0), 2);
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  select * into c from public.kf_config where id = 1;
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  if p_slot < 0 or p_slot > 1 then return jsonb_build_object('ok', false, 'error', 'Invalid bet panel.'); end if;
  if a is null or a < c.min_bet or a > c.max_bet then return jsonb_build_object('ok', false, 'error', 'Bet must be between ' || c.min_bet || ' and ' || c.max_bet || '.'); end if;
  if au < 1.01 then au := 0; end if;
  if exists (select 1 from public.kf_bets where round_id = rr.id and player_id = p.id and slot = p_slot) then return jsonb_build_object('ok', false, 'error', 'This panel already has a bet.'); end if;
  update public.kf_players set balance = balance - a where id = p.id and balance >= a;
  if not found then return jsonb_build_object('ok', false, 'error', 'Insufficient balance.'); end if;
  insert into public.kf_bets (round_id, player_id, slot, stake, live, auto) values (rr.id, p.id, p_slot, a, a, au);
  return public.kf_bet_json(rr.id, p.id, p_slot);
end $$;

create or replace function public.kf_cancel(p_id uuid, p_secret uuid, p_slot int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; b public.kf_bets;
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  delete from public.kf_bets where round_id = rr.id and player_id = p.id and slot = p_slot returning * into b;
  if b.id is null then return jsonb_build_object('ok', false, 'error', 'Nothing to cancel.'); end if;
  update public.kf_players set balance = balance + b.stake where id = p.id;
  return public.kf_bet_json(rr.id, p.id, p_slot);
end $$;

create or replace function public.kf_cashout(p_id uuid, p_secret uuid, p_slot int, p_fraction numeric default 1, p_at numeric default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; c public.kf_config; b public.kf_bets; n timestamptz := clock_timestamp();
  m numeric; x numeric; part numeric; w numeric;
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  select * into c from public.kf_config where id = 1;
  if n < rr.starts_at then return jsonb_build_object('ok', false, 'error', 'The fight has not started yet.'); end if;
  if n >= rr.crash_at then return jsonb_build_object('ok', false, 'error', 'Too late, he has already been knocked out.'); end if;
  select * into b from public.kf_bets where round_id = rr.id and player_id = p.id and slot = p_slot for update;
  if b.id is null or b.done then return jsonb_build_object('ok', false, 'error', 'No running bet in this panel.'); end if;
  m := floor(exp(c.growth * extract(epoch from (n - rr.starts_at))) * 100) / 100;
  m := least(m, rr.crash_point);
  x := m;
  if coalesce(p_at, 0) >= 1.01 and p_at <= m then x := round(p_at, 2); end if;
  if p_fraction < 1 and b.live >= 0.02 then part := floor(b.live * 0.5 * 100) / 100; else part := b.live; end if;
  w := floor(part * x * rr.bonus * 100) / 100;
  update public.kf_bets set win = win + w, live = live - part, at = x, done = (live - part) <= 0 where id = b.id;
  update public.kf_players set balance = balance + w where id = p.id;
  return public.kf_bet_json(rr.id, p.id, p_slot) || jsonb_build_object('mult', x, 'win', w);
end $$;

create or replace function public.kf_side(p_id uuid, p_secret uuid, p_amount numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; c public.kf_config; a numeric := round(p_amount, 2);
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  select * into c from public.kf_config where id = 1;
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  if a is null or a < c.min_bet or a > c.max_bet then return jsonb_build_object('ok', false, 'error', 'Bet must be between ' || c.min_bet || ' and ' || c.max_bet || '.'); end if;
  if exists (select 1 from public.kf_sides where round_id = rr.id and player_id = p.id) then return jsonb_build_object('ok', false, 'error', 'You already have a side bet.'); end if;
  update public.kf_players set balance = balance - a where id = p.id and balance >= a;
  if not found then return jsonb_build_object('ok', false, 'error', 'Insufficient balance.'); end if;
  insert into public.kf_sides (round_id, player_id, amount) values (rr.id, p.id, a);
  return jsonb_build_object('ok', true, 'balance', (select balance from public.kf_players where id = p.id));
end $$;

create or replace function public.kf_unside(p_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; rr public.kf_rounds; s public.kf_sides;
begin
  p := public.kf_auth(p_id, p_secret);
  rr := public.kf_advance();
  if clock_timestamp() >= rr.ends_at then return jsonb_build_object('ok', false, 'error', 'Betting is closed for this round.'); end if;
  delete from public.kf_sides where round_id = rr.id and player_id = p.id returning * into s;
  if s.round_id is null then return jsonb_build_object('ok', false, 'error', 'Nothing to cancel.'); end if;
  update public.kf_players set balance = balance + s.amount where id = p.id;
  return jsonb_build_object('ok', true, 'balance', (select balance from public.kf_players where id = p.id));
end $$;

create or replace function public.kf_refill(p_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; c public.kf_config;
begin
  p := public.kf_auth(p_id, p_secret);
  select * into c from public.kf_config where id = 1;
  if p.balance >= c.min_bet then return jsonb_build_object('ok', false, 'error', 'You can top up when your balance runs out.'); end if;
  if p.last_refill is not null and p.last_refill > now() - interval '5 minutes' then return jsonb_build_object('ok', false, 'error', 'Free credits are available every 5 minutes.'); end if;
  update public.kf_players set balance = balance + c.start_balance, last_refill = now() where id = p.id;
  return jsonb_build_object('ok', true);
end $$;


/* ---------------- chat ---------------- */
create table public.kf_chat (
  id bigserial primary key,
  player_id uuid references public.kf_players(id) on delete set null,
  name text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index on public.kf_chat (player_id, created_at);
alter table public.kf_chat enable row level security;

create or replace function public.kf_chat_send(p_id uuid, p_secret uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.kf_players; t text; r public.kf_chat;
begin
  p := public.kf_auth(p_id, p_secret);
  t := regexp_replace(coalesce(p_text, ''), '[[:cntrl:]]', ' ', 'g');
  t := regexp_replace(t, '(https?://|www\.)\S*', '***', 'gi');
  t := regexp_replace(t, '\m[A-Za-z0-9-]+\.(com|net|org|co|zw|io|me|ly|link|xyz|info|biz)(\.[a-z]{2})?\M\S*', '***', 'gi');
  t := regexp_replace(t, '(\+?\d[\d\s-]{7,}\d)', '***', 'g');
  t := btrim(regexp_replace(t, '\s+', ' ', 'g'));
  t := left(t, 160);
  if length(t) = 0 then return jsonb_build_object('ok', false, 'error', 'Type a message first.'); end if;
  if exists (select 1 from public.kf_chat where player_id = p.id and created_at > now() - interval '2 seconds') then
    return jsonb_build_object('ok', false, 'error', 'Slow down a little.');
  end if;
  if (select count(*) from public.kf_chat where player_id = p.id and created_at > now() - interval '1 minute') >= 12 then
    return jsonb_build_object('ok', false, 'error', 'Too many messages. Wait a minute.');
  end if;
  insert into public.kf_chat (player_id, name, body) values (p.id, public.kf_mask(p.name), t) returning * into r;
  delete from public.kf_chat where created_at < now() - interval '1 day';
  return jsonb_build_object('ok', true, 'msg', jsonb_build_object('id', r.id, 'name', r.name, 'text', r.body, 'key', public.kf_key(p.id), 'at', public.kf_ms(r.created_at)));
end $$;

-- newest messages after p_after (or the last 40 when p_after is 0)
create or replace function public.kf_chat_poll(p_after bigint default 0) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'text', body, 'key', case when player_id is null then '' else public.kf_key(player_id) end, 'at', public.kf_ms(created_at)) order by id), '[]'::jsonb)
  from (select * from public.kf_chat where id > coalesce(p_after, 0) order by id desc limit 40) m
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'kf\_%' loop
    execute 'revoke all on function '||f.sig||' from public, anon, authenticated';
  end loop; end $$;
grant execute on function public.kf_join(text, uuid, uuid), public.kf_poll(uuid, uuid, boolean),
  public.kf_bet(uuid, uuid, int, numeric, numeric), public.kf_cancel(uuid, uuid, int),
  public.kf_cashout(uuid, uuid, int, numeric, numeric), public.kf_refill(uuid, uuid),
  public.kf_chat_send(uuid, uuid, text), public.kf_chat_poll(bigint) to anon, authenticated;

update public.kf_config set house_edge=0.06, bonus_chance=0.04, bonus_x3_share=0.25, client_seed='bezbets-fight-night';
