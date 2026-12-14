-- Dedicated demo objects. No existing application tables or policies are changed.
create schema if not exists wayhome_private;
revoke all on schema wayhome_private from public, anon, authenticated;

create table wayhome_private.rooms (
  id text primary key check (id ~ '^[a-f0-9]{24}$'),
  presenter_hash text not null, phone_hash text not null,
  host_sequence bigint not null default 0,
  state jsonb not null,
  expires_at timestamptz not null default (now() + interval '4 hours')
);
create table public.wayhome_room_snapshots (
  id text primary key references wayhome_private.rooms(id) on delete cascade,
  state jsonb not null,
  expires_at timestamptz not null
);
create table wayhome_private.members (
  room_id text references wayhome_private.rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  primary key (room_id, user_id)
);
create table wayhome_private.presence (
  room_id text references wayhome_private.rooms(id) on delete cascade,
  connection_id text not null,
  user_id uuid not null,
  role text not null check (role in ('presenter','phone')),
  seen_at timestamptz not null default now(),
  primary key (room_id, connection_id)
);
create table wayhome_private.rates (key text primary key, count integer not null, expires_at timestamptz not null);

alter table public.wayhome_room_snapshots enable row level security;
revoke all on public.wayhome_room_snapshots from anon, authenticated;
grant select on public.wayhome_room_snapshots to authenticated;
create function public.wayhome_can_read_room(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from wayhome_private.members m
    join wayhome_private.rooms r on r.id=m.room_id
    where m.room_id=p_id and m.user_id=(select auth.uid()) and r.expires_at>now());
$$;
revoke all on function public.wayhome_can_read_room(text) from public, anon;
grant execute on function public.wayhome_can_read_room(text) to authenticated;
create policy wayhome_room_members_only on public.wayhome_room_snapshots
  for select to authenticated using (public.wayhome_can_read_room(id));

create function wayhome_private.add_event(s jsonb, message text) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_set(s, '{activity}', (select coalesce(jsonb_agg(item),'[]'::jsonb) from (
    select value as item from jsonb_array_elements(jsonb_build_array(jsonb_build_object(
      'id',gen_random_uuid()::text,'text',message,'at',floor(extract(epoch from now())*1000))) || coalesce(s->'activity','[]'::jsonb)) limit 20
  ) a));
$$;

create function public.wayhome_create_room(p_id text, p_presenter_hash text, p_phone_hash text, p_rate_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s jsonb; expiry timestamptz:=now()+interval '4 hours'; n integer;
begin
  delete from wayhome_private.rooms where expires_at<=now();
  delete from wayhome_private.rates where expires_at<=now();
  insert into wayhome_private.rates values(p_rate_key,1,now()+interval '1 hour')
    on conflict (key) do update set count=wayhome_private.rates.count+1 returning count into n;
  if n>20 then return jsonb_build_object('error','Too many sessions. Try again later.','status',429); end if;
  if (select count(*) from wayhome_private.rooms)>200 then return jsonb_build_object('error','Demo service is busy.','status',503); end if;
  s:=jsonb_build_object('id',p_id,'revision',0,'expiresAt',floor(extract(epoch from expiry)*1000),
    'ended',false,'presenterOnline',false,'phoneOnline',false,
    'slide',jsonb_build_object('id','promise','title','Ready when you are.','index',0,'total',16),
    'incident',jsonb_build_object('key',null,'active',false),'call',null,'activity','[]'::jsonb);
  s:=wayhome_private.add_event(s,'Demo session created');
  insert into wayhome_private.rooms(id,presenter_hash,phone_hash,state,expires_at) values(p_id,p_presenter_hash,p_phone_hash,s,expiry);
  insert into public.wayhome_room_snapshots values(p_id,s,expiry);
  return s;
end $$;

-- Only the Vercel server can call this function. One locked row serializes all
-- commands, even when simultaneous requests execute in different server instances.
create function public.wayhome_room_action(p_id text,p_hash text,p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r wayhome_private.rooms%rowtype; s jsonb; before_state jsonb; role_name text;
  uid uuid; connection text; c jsonb; target text; current_key text; projection jsonb; rate_count integer;
begin
  select * into r from wayhome_private.rooms where id=p_id for update;
  if not found or r.expires_at<=now() then return jsonb_build_object('error','This demo session expired. Scan a new QR code.','status',410); end if;
  role_name:=case when p_hash=r.presenter_hash then 'presenter' when p_hash=r.phone_hash then 'phone' else null end;
  if role_name is null then return jsonb_build_object('error','Invalid session link.','status',401); end if;
  if p_action<>'get' then
    insert into wayhome_private.rates values ('action:'||p_id||':'||role_name||':'||floor(extract(epoch from now())/60)::text,1,now()+interval '2 minutes')
      on conflict(key) do update set count=wayhome_private.rates.count+1 returning count into rate_count;
    if rate_count>240 then return jsonb_build_object('error','Too many requests. Try again shortly.','status',429); end if;
  end if;
  s:=r.state; before_state:=s;
  if (s->>'ended')::boolean then
    if p_action='get' then return s; end if;
    return jsonb_build_object('error','This demo session has ended.','status',410);
  end if;
  delete from wayhome_private.presence where room_id=p_id and seen_at<now()-interval '25 seconds';
  if p_action in ('join','pulse','leave') then
    uid:=(p_payload->>'userId')::uuid; connection:=p_payload->>'connectionId';
    if connection is null or connection !~ '^[a-f0-9]{24}$' then return jsonb_build_object('error','Invalid connection.','status',400); end if;
    if p_action='join' then
      if (select count(*) from wayhome_private.presence where room_id=p_id)>=8 then return jsonb_build_object('error','Close an unused screen before joining.','status',429); end if;
      insert into wayhome_private.members values(p_id,uid) on conflict do nothing;
      insert into wayhome_private.presence values(p_id,connection,uid,role_name,now()) on conflict(room_id,connection_id) do update set seen_at=now();
    elsif p_action='pulse' then
      update wayhome_private.presence set seen_at=now() where room_id=p_id and connection_id=connection and user_id=uid and role=role_name;
      if not found then return jsonb_build_object('error','Reconnect this screen to continue.','status',409); end if;
    else delete from wayhome_private.presence where room_id=p_id and connection_id=connection and user_id=uid and role=role_name;
    end if;
  end if;
  s:=s || jsonb_build_object(
    'presenterOnline',exists(select 1 from wayhome_private.presence where room_id=p_id and role='presenter'),
    'phoneOnline',exists(select 1 from wayhome_private.presence where room_id=p_id and role='phone'));
  if p_action='sync' then
    if role_name<>'presenter' then return jsonb_build_object('error','This screen cannot publish slides.','status',403); end if;
    if (p_payload->>'sequence')::bigint>r.host_sequence then
      projection:=p_payload;
      if coalesce((projection->'incident'->>'active')::boolean,false) and
        (not (s->'incident'->>'active')::boolean or s->'incident'->>'key' is distinct from projection->'incident'->>'key') then
        s:=wayhome_private.add_event(s,'Simulated SOS requested · caregiver review required');
      elsif (s->'incident'->>'active')::boolean and not (projection->'incident'->>'active')::boolean then
        s:=wayhome_private.add_event(s,'Presenter recorded explicit caregiver resolution');
      end if;
      if s->'slide'->>'id' is distinct from projection->'slide'->>'id' then s:=wayhome_private.add_event(s,'Presentation: '||(projection->'slide'->>'title')); end if;
      s:=s || jsonb_build_object('slide',projection->'slide','incident',projection->'incident');
      c:=projection->'call';
      if c<>'null'::jsonb and (s->'call'='null'::jsonb or s->'call'->>'id' is distinct from c->>'id') then
        s:=s || jsonb_build_object('call',c||jsonb_build_object('status','ringing','answeredAt',null));
        s:=wayhome_private.add_event(s,'Incoming simulated call');
      elsif c='null'::jsonb and s->'call'<>'null'::jsonb and s->'call'->>'status'<>'ended' then
        s:=jsonb_set(s,'{call,status}','"ended"'::jsonb); s:=wayhome_private.add_event(s,'Simulated call ended');
      end if;
      update wayhome_private.rooms set host_sequence=(p_payload->>'sequence')::bigint where id=p_id;
    end if;
  elsif p_action='call' then
    if role_name<>'phone' then return jsonb_build_object('error','Only the caregiver phone can answer.','status',403); end if;
    c:=s->'call'; current_key:=s->'incident'->>'key';
    if c='null'::jsonb or c->>'id' is distinct from p_payload->>'callId' or c->>'incidentKey' is distinct from current_key or not (s->'incident'->>'active')::boolean then
      return jsonb_build_object('error','This call is no longer current.','status',409);
    end if;
    if not (s->>'presenterOnline')::boolean then return jsonb_build_object('error','The presenter is offline. Wait for reconnection.','status',409); end if;
    target:=case p_payload->>'action' when 'answer' then 'answered' when 'decline' then 'declined' when 'hangup' then 'ended' else null end;
    if target is null then return jsonb_build_object('error','Invalid call action.','status',400); end if;
    if c->>'status' is distinct from target then
      if (target='ended' and c->>'status'<>'answered') or (target<>'ended' and c->>'status'<>'ringing') then
        return jsonb_build_object('error','This call has already changed.','status',409);
      end if;
      c:=c||jsonb_build_object('status',target,'answeredAt',case when target='answered' then to_jsonb(floor(extract(epoch from now())*1000)) else c->'answeredAt' end);
      s:=s||jsonb_build_object('call',c);
      s:=wayhome_private.add_event(s,case target when 'answered' then 'Caregiver answered · SOS remains active' when 'declined' then 'Call declined · SOS remains active' else 'Call ended · SOS remains active' end);
    end if;
  elsif p_action='end' then
    if role_name<>'presenter' then return jsonb_build_object('error','Only the presenter can end the room.','status',403); end if;
    s:=s||jsonb_build_object('ended',true);
    if s->'call'<>'null'::jsonb then s:=jsonb_set(s,'{call,status}','"ended"'::jsonb); end if;
    s:=wayhome_private.add_event(s,'Demo session ended');
  elsif p_action not in ('get','join','pulse','leave') then return jsonb_build_object('error','Unknown session action.','status',400);
  end if;
  if s is distinct from before_state then
    s:=jsonb_set(s,'{revision}',to_jsonb((before_state->>'revision')::bigint+1));
    update wayhome_private.rooms set state=s where id=p_id;
    update public.wayhome_room_snapshots set state=s where id=p_id;
  end if;
  return s;
end $$;
revoke all on function public.wayhome_create_room(text,text,text,text) from public,anon,authenticated;
revoke all on function public.wayhome_room_action(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.wayhome_create_room(text,text,text,text) to service_role;
grant execute on function public.wayhome_room_action(text,text,text,jsonb) to service_role;
-- Add only the safe snapshot table to Realtime; capabilities never leave private storage.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.wayhome_room_snapshots;
  end if;
end $$;

-- Private objects are also protected if schema exposure is changed later.
alter table wayhome_private.rooms enable row level security;
alter table wayhome_private.members enable row level security;
alter table wayhome_private.presence enable row level security;
alter table wayhome_private.rates enable row level security;
