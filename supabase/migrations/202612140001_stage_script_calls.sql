-- Adds staged calls independently of SOS. Existing rooms, policies and grants are preserved.
create or replace function public.wayhome_room_action(p_id text,p_hash text,p_action text,p_payload jsonb default '{}'::jsonb)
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
    if c='null'::jsonb or c->>'id' is distinct from p_payload->>'callId' or not (case when c->>'kind'='script' then
        not (s->'incident'->>'active')::boolean and s->'slide'->>'id'='call'
      else c->>'incidentKey' is not distinct from current_key and (s->'incident'->>'active')::boolean end) then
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
      s:=wayhome_private.add_event(s,(case target when 'answered' then 'Caregiver answered' when 'declined' then 'Call declined' else 'Call ended' end) || (case when (s->'incident'->>'active')::boolean then ' · SOS remains active' else ' · stage script' end));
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
