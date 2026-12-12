-- Deterministic Core reports. The public entry point and source readers run as the
-- caller; helpers retain all underlying RLS policies and only query the role's lane.
create function private.daily_metric(k text, l text, v numeric, u text, s text, b text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('key',k,'label',l,'value',v,'unit',u,'source',s,'basis',b)
$$;

create function private.daily_reference(p_id uuid, p_label text, p_kind text, p_href text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id',p_id,'label',p_label,'kind',p_kind,'href',p_href)
$$;

create function private.daily_finding(k text, t text, d text, l text, n bigint, r jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when n > 0 then jsonb_build_array(jsonb_build_object(
    'key',k,'title',t,'detail',d,'level',l,'count',n,'references',r
  )) else '[]'::jsonb end
$$;

create function private.daily_section(k text, t text, m jsonb, f jsonb, r jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object('id',k,'title',t,'metrics',m,'findings',f,'references',r)
$$;

create function private.daily_project_role(p_project uuid)
returns public.siteflow_role language sql stable set search_path = '' as $$
  select case when private.has_company_role(p.company_id,array['company_admin']::public.siteflow_role[])
    then 'company_admin'::public.siteflow_role else (
      select m.role from public.project_memberships m
      where m.project_id = p.id and m.user_id = (select auth.uid()) and m.status = 'approved'
    ) end
  from public.projects p where p.id = p_project and private.can_read_project(p.id)
$$;

-- Gate can see approved historical scheduling references despite current routing
-- RLS. This narrow exception returns only ID and reference from published loads
-- in the caller's approved Gate workspace. Unpublished routing and prices stay hidden.
create function private.daily_gate_schedule(p_project uuid, p_day date, p_start timestamptz, p_until timestamptz)
returns table(id uuid,reference text) language sql stable security definer set search_path = '' as $$
  select l.id,l.reference
  from public.op_loads l
  where private.can_read_project(p_project)
    and private.has_project_role(p_project,array['traffic_marshal']::public.siteflow_role[])
    and l.project_id=p_project and l.created_at<p_until
    and (case when l.scheduled_for is null then l.scheduled_date=p_day
      else l.scheduled_for>=p_start and l.scheduled_for<((p_day+1)::timestamp at time zone 'Europe/London') end)
    and (l.approved_at<p_until or exists (
      select 1 from public.op_routing_versions v where v.project_id=l.project_id
        and v.load_id=l.id and v.published_at<p_until
    ) or exists (
      select 1 from public.op_bulk_routing_portions bp
      join public.op_bulk_routing_batches b on (b.project_id,b.id)=(bp.project_id,bp.batch_id)
      left join public.op_bulk_routing_batches replacement
        on (replacement.project_id,replacement.id)=(bp.project_id,bp.replaced_in_batch_id)
      where bp.project_id=l.project_id and bp.load_id=l.id and b.published_at<p_until
        and (replacement.published_at is null or replacement.published_at>=p_until or exists (
          select 1 from public.op_bulk_routing_uses used where used.project_id=bp.project_id
            and used.portion_id=bp.id and used.consumed_quantity>0 and used.recorded_at<p_until
        ))
    ))
$$;

create function private.daily_project_sections(p_project uuid, p_day date, p_start timestamptz, p_until timestamptz)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  role_name public.siteflow_role := private.daily_project_role(p_project);
  base text := '/app/projects/' || p_project;
  day_basis text := 'Recorded on the report day';
  end_basis text := 'Known by the report cutoff';
  sections jsonb := '[]';
  packed jsonb;
begin
  if role_name is null then
    raise exception 'This daily project report is unavailable.' using errcode = '42501';
  end if;

  if role_name in ('traffic_marshal','site_manager','supervisor','company_admin') then
    with visits as materialized (
      select id, reference, purpose, arrived_at, departed_at, arrival_evidence_status, departure_evidence_status
      from public.op_visits where project_id = p_project and arrived_at < p_until
        and (arrived_at >= p_start or departed_at is null or departed_at >= p_start)
    ), counts as (
      select count(*) filter (where arrived_at >= p_start) arrivals,
        count(*) filter (where departed_at >= p_start and departed_at < p_until) departures,
        count(*) filter (where arrived_at >= p_start and purpose in ('material-delivery','plant-delivery')) deliveries,
        count(*) filter (where departed_at is null or departed_at >= p_until) on_site,
        count(*) filter (where arrived_at <= p_until - interval '24 hours' and (departed_at is null or departed_at >= p_until)) overdue,
        count(*) filter (where (arrived_at >= p_start and arrival_evidence_status in ('historical','exception'))
          or (departed_at >= p_start and departed_at < p_until and departure_evidence_status = 'exception')) incomplete,
        count(*) filter (where departed_at >= p_start and departed_at < p_until
          and departed_at-arrived_at >= interval '2 hours') longer_turnaround,
        round(avg(extract(epoch from (departed_at-arrived_at))/60)
          filter (where departed_at >= p_start and departed_at < p_until),1) turnaround
      from visits
    ), visitors as (
      select count(*) filter (where arrived_at >= p_start) arrivals,
        count(*) filter (where departed_at is null or departed_at >= p_until) on_site
      from public.project_visitor_visits where project_id = p_project and arrived_at < p_until
    ), movements as (
      select count(*) filter (where movement = 'delivery') equipment_arrivals,
        count(*) filter (where movement = 'collection') equipment_collections
      from public.op_equipment_movements where project_id = p_project
        and created_at >= p_start and created_at < p_until
    )
    select private.daily_section('gate','Gate operations',jsonb_build_array(
      private.daily_metric('vehicle_arrivals','Vehicle arrivals',c.arrivals,'visits','op_visits.arrived_at',day_basis),
      private.daily_metric('vehicle_departures','Vehicle departures',c.departures,'visits','op_visits.departed_at',day_basis),
      private.daily_metric('delivery_arrivals','Delivery vehicle arrivals',c.deliveries,'visits','op_visits.purpose + arrived_at',day_basis),
      private.daily_metric('vehicles_on_site','Open vehicle visits',c.on_site,'visits','op_visits arrival and departure',end_basis),
      private.daily_metric('turnaround_minutes','Mean recorded turnaround',c.turnaround,'minutes','op_visits departure minus arrival','Visits departed on the report day'),
      private.daily_metric('long_turnaround','Visits lasting two hours or longer',c.longer_turnaround,'visits',
        'op_visits departure minus arrival','Visits departed on the report day; review threshold'),
      private.daily_metric('visitor_registrations','Visitor registrations',v.arrivals,'visits','project_visitor_visits.arrived_at',day_basis),
      private.daily_metric('visitors_on_site','Visitors on site',v.on_site,'visits','project_visitor_visits arrival and departure',end_basis),
      private.daily_metric('equipment_arrivals','Equipment deliveries recorded',m.equipment_arrivals,'assets','op_equipment_movements.created_at',day_basis),
      private.daily_metric('equipment_collections','Equipment collections recorded',m.equipment_collections,'assets','op_equipment_movements.created_at',day_basis),
      private.daily_metric('incomplete_evidence','Visits with incomplete evidence',c.incomplete,'visits','op_visits evidence statuses',day_basis)
    ),
    private.daily_finding('overdue_departures','Open vehicle visits older than 24 hours',
      'These visits have an arrival but no departure by the cutoff. Check the Gate register before updating a visit.','attention',c.overdue,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
        order by x.arrived_at,x.id) from (select * from visits where arrived_at <= p_until - interval '24 hours'
          and (departed_at is null or departed_at >= p_until) order by arrived_at,id limit 25) x),'[]'))
    || private.daily_finding('open_vehicle_visits','Vehicle visits still open',
      'These vehicles have recorded arrivals and no departure by the cutoff.','info',c.on_site,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
        order by x.arrived_at,x.id) from (select * from visits where departed_at is null or departed_at>=p_until
        order by arrived_at,id limit 25) x),'[]'))
    || private.daily_finding('long_turnaround','Visits lasting two hours or longer',
      'Check the arrival and departure records for context on these completed visits.','info',c.longer_turnaround,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
        order by x.arrived_at,x.id) from (select * from visits where departed_at>=p_start and departed_at<p_until
        and departed_at-arrived_at>=interval '2 hours' order by departed_at-arrived_at desc,id limit 25) x),'[]'))
    || private.daily_finding('incomplete_evidence','Gate evidence to review',
      'These recorded visits contain a photo exception or predate required arrival evidence.','attention',c.incomplete,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
        order by x.arrived_at,x.id) from (select * from visits
          where (arrived_at >= p_start and arrival_evidence_status in ('historical','exception'))
            or (departed_at >= p_start and departed_at < p_until and departure_evidence_status = 'exception')
          order by arrived_at,id limit 25) x),'[]')),
    coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
      order by x.arrived_at,x.id)
      from (select * from visits order by arrived_at desc,id limit 15) x),'[]'))
    into packed from counts c cross join visitors v cross join movements m;
    sections := sections || jsonb_build_array(packed);
  end if;

  if role_name = 'traffic_marshal' then
    with schedule as materialized (select * from private.daily_gate_schedule(p_project,p_day,p_start,p_until))
    select private.daily_section('schedule','Delivery schedule',jsonb_build_array(
      private.daily_metric('scheduled_activities','Scheduled activities',(select count(*) from schedule),
        'loads','op_loads and routing publication history','Published routing for the report day')
    ),'[]',coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'load',base || '/gate')
      order by x.reference,x.id) from (select * from schedule order by reference,id limit 15) x),'[]'))
    into packed;
    sections := sections || jsonb_build_array(packed);
  elsif role_name in ('site_manager','supervisor','company_admin') then
    with scheduling as materialized (
      select l.id,l.reference,l.quantity,l.approved_at,l.scheduled_for,
        l.approved_at<p_until or exists (
          select 1 from public.op_routing_versions rv where rv.project_id=p_project
            and rv.load_id=l.id and rv.published_at<p_until
        ) direct_route
      from public.op_loads l
      where l.project_id = p_project and l.created_at < p_until
        and (case when l.scheduled_for is null then l.scheduled_date = p_day
          else l.scheduled_for >= p_start and l.scheduled_for < ((p_day + 1)::timestamp at time zone 'Europe/London') end)
    ), allocations as (
      select s.id,coalesce(sum(case
        when b.id is null then 0
        when replacement.published_at is null or replacement.published_at>=p_until then bp.quantity
        else coalesce(used.quantity,0) end),0) allocated
      from scheduling s left join public.op_bulk_routing_portions bp on bp.project_id = p_project and bp.load_id = s.id
      left join public.op_bulk_routing_batches b on (b.project_id,b.id) = (bp.project_id,bp.batch_id) and b.published_at < p_until
      left join public.op_bulk_routing_batches replacement on (replacement.project_id,replacement.id) = (bp.project_id,bp.replaced_in_batch_id)
      left join lateral (select sum(u.consumed_quantity) quantity from public.op_bulk_routing_uses u
        where u.project_id=bp.project_id and u.portion_id=bp.id and u.recorded_at<p_until) used
        on replacement.published_at<p_until
      group by s.id
    ), states as (
      select s.*,a.allocated from scheduling s join allocations a using(id)
    ), totals as (
      select count(*) scheduled,
        count(*) filter (where not coalesce(direct_route,false) and allocated = 0) unrouted,
        count(*) filter (where allocated > 0 and allocated < quantity) partial
      from states
    )
    select private.daily_section('schedule','Delivery schedule',jsonb_build_array(
      private.daily_metric('scheduled_activities','Scheduled activities',t.scheduled,'loads','op_loads schedule',
        'Schedule recorded by cutoff for the report day'),
      private.daily_metric('missing_routing','Loads without published routing',t.unrouted,'loads','op_routing_versions and op_bulk_routing_batches',end_basis),
      private.daily_metric('partial_allocations','Partially allocated loads',t.partial,'loads','op_bulk_routing_portions and publish history',end_basis)
    ),
      private.daily_finding('missing_routing','Published routing needed',
        'The scheduled loads below have no approved routing by the cutoff.','attention',t.unrouted,
        coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'load',base || '/site-management#routing-' || x.id)
          order by x.reference,x.id) from (select * from states where not coalesce(direct_route,false) and allocated=0
          order by reference,id limit 25) x),'[]'))
      || private.daily_finding('partial_allocations','Partial bulk allocations',
        'Confirmed portions cover part of the scheduled quantity. Check the remaining routing before publishing new instructions.','info',t.partial,
        coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'load',base || '/site-management#routing-' || x.id)
          order by x.reference,x.id) from (select * from states where allocated>0 and allocated<quantity
          order by reference,id limit 25) x),'[]')),
    coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'load',
      base || '/site-management#routing-' || x.id)
      order by x.reference,x.id) from (select * from states order by reference,id limit 15) x),'[]'))
    into packed from totals t;
    sections := sections || jsonb_build_array(packed);
  end if;

  if role_name in ('site_manager','supervisor','procurement','finance','commercial','company_admin') then
    with receipts as materialized (
      select r.id,r.reference,r.accepted_quantity,r.delivered_quantity,r.scheduled_quantity,r.shortage_quantity,
        r.rejected_quantity,r.damage,l.unit
      from public.op_receipts r
      join public.op_loads l on (l.project_id,l.id) = (r.project_id,r.load_id)
      where r.project_id = p_project and r.approved_at >= p_start and r.approved_at < p_until
    ), quantities as (
      select unit,sum(accepted_quantity) accepted,sum(delivered_quantity) delivered,sum(rejected_quantity) rejected
      from receipts group by unit
    ), totals as (
      select count(*) received,count(*) filter (where shortage_quantity>0 or rejected_quantity>0 or damage<>'') exceptions
      from receipts
    )
    select private.daily_section('receiving','Goods receiving',jsonb_build_array(
      private.daily_metric('approved_receipts','Receipts approved',t.received,'receipts','op_receipts.approved_at',day_basis),
      private.daily_metric('receipt_exceptions','Receipts with quantity or damage exceptions',t.exceptions,'receipts','op_receipts shortage, rejected quantity and damage',day_basis)
    ) || coalesce((select jsonb_agg(private.daily_metric(x.key || ':' || q.unit,x.label,x.amount,q.unit,'op_receipts quantity and scheduled unit',day_basis)
      order by q.unit,x.key) from quantities q cross join lateral (values
        ('delivered_quantity','Delivered quantity',q.delivered),('accepted_quantity','Accepted quantity',q.accepted),
        ('rejected_quantity','Rejected quantity',q.rejected)) x(key,label,amount)),'[]'),
    private.daily_finding('receipt_shortages','Receipt discrepancies recorded',
      'These approvals contain a shortage, rejection or damage. Compare the scheduled and accepted quantities in the source record.','attention',t.exceptions,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'receipt',
        base || case when role_name in ('finance','commercial') then '/finance' when role_name='procurement'
          then '/orders' else '/site-management' end || '?record=' || x.id)
        order by x.reference,x.id) from (select * from receipts where shortage_quantity>0 or rejected_quantity>0 or damage<>''
        order by reference,id limit 25) x),'[]')),
    coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'receipt',
      base || case when role_name in ('finance','commercial') then '/finance' when role_name='procurement'
        then '/orders' else '/site-management' end || '?record=' || x.id)
      order by x.reference,x.id) from (select * from receipts order by reference,id limit 15) x),'[]'))
    into packed from totals t;
    sections := sections || jsonb_build_array(packed);
  end if;

  if role_name in ('procurement','finance','commercial','company_admin') then
    with orders as materialized (
      select id,reference,created_at from public.op_orders where project_id=p_project and created_at<p_until
    ), item_totals as (
      select i.unit,sum(i.quantity) filter (where o.created_at>=p_start) ordered,
        sum(greatest(i.quantity-coalesce(r.accepted,0),0)) pending
      from orders o join public.op_order_items i on (i.project_id,i.order_id)=(p_project,o.id)
      left join lateral (select sum(accepted_quantity) accepted from public.op_receipts
        where project_id=p_project and item_id=i.id and approved_at<p_until) r on true
      group by i.unit
    ), deliveries as (
      select count(*) awaited from public.op_loads l where l.project_id=p_project and l.created_at<p_until
        and l.scheduled_date<=p_day and not exists (
          select 1 from public.op_visits v where v.project_id=p_project and v.load_id=l.id and v.arrived_at<p_until
          union all
          select 1 from public.op_visit_loads vl join public.op_visits v on (v.project_id,v.id)=(vl.project_id,vl.visit_id)
          where vl.project_id=p_project and vl.load_id=l.id and v.arrived_at<p_until and vl.linked_at<p_until
        )
    )
    select private.daily_section('procurement','Orders and commitments',jsonb_build_array(
      private.daily_metric('orders_created','Orders created',(select count(*) from orders where created_at>=p_start),
        'orders','op_orders.created_at',day_basis),
      private.daily_metric('outstanding_deliveries','Scheduled activities awaiting arrival',d.awaited,
        'loads','op_loads and registered op_visits','Scheduled through the report date, open by cutoff')
    ) || coalesce((select jsonb_agg(private.daily_metric(x.key || ':' || i.unit,x.label,x.amount,i.unit,
      'op_order_items and approved op_receipts',x.basis) order by i.unit,x.key)
      from item_totals i cross join lateral (values
        ('ordered_quantity','Quantity ordered',coalesce(i.ordered,0),day_basis),
        ('outstanding_quantity','Ordered quantity outstanding',i.pending,
          'Ordered minus approved receipts by cutoff, floored per line')) x(key,label,amount,basis)),'[]'),
    '[]',coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'order',base || '/orders?record=' || x.id)
      order by x.reference,x.id) from (select * from orders where created_at>=p_start order by reference,id limit 15) x),'[]'))
    into packed from deliveries d;
    sections := sections || jsonb_build_array(packed);
  end if;

  if role_name in ('site_manager','supervisor','procurement','finance','commercial','company_admin') then
    with assets as materialized (
      select a.id,a.reference,a.hired,a.off_hired_at,a.off_hire_effective_at,a.expected_collection_date,
        coalesce(nullif(btrim(a.supplier_name),''),'Supplier not recorded') supplier,
        v.departed_at collected_at,h.agreed_start_at,h.billing_ends_on,h.updated_at terms_recorded_at
      from public.op_equipment_assets a
      left join public.op_equipment_movements m on (m.project_id,m.asset_id)=(a.project_id,a.id)
        and m.movement='collection' and m.created_at<p_until
      left join public.op_visits v on (v.project_id,v.id)=(m.project_id,m.visit_id)
      left join public.op_equipment_hires h on (h.project_id,h.asset_id)=(a.project_id,a.id)
        and role_name in ('company_admin','procurement','finance','commercial')
      where a.project_id=p_project and a.created_at<p_until
    ), repairs as (
      select a.id,a.reference,count(*) repair_count
      from assets a join public.op_equipment_events e on e.project_id=p_project and e.asset_id=a.id
      where e.event_type='repair' and e.occurred_at>=p_start-interval '30 days'
        and e.occurred_at<p_until and e.created_at<p_until
      group by a.id,a.reference having count(*) > 1
    ), supplier_intervals as (
      select supplier,count(*) samples,round(avg(extract(epoch from (collected_at-off_hire_effective_at))/3600),1) mean_hours
      from assets where role_name in ('procurement','commercial','company_admin')
        and collected_at>=p_start and collected_at<p_until and off_hire_effective_at<=collected_at
      group by supplier
    ), numbers as (
      select count(*) filter (where hired) hire_register,
        count(*) filter (where hired and agreed_start_at<p_until and terms_recorded_at<p_until
          and (case when billing_ends_on='off_hire' then off_hire_effective_at else collected_at end
            is null or case when billing_ends_on='off_hire' then off_hire_effective_at else collected_at end>=p_until)) active_agreements,
        count(*) filter (where off_hired_at<p_until and (collected_at is null or collected_at>=p_until)) awaiting,
        count(*) filter (where off_hired_at<p_until and expected_collection_date<p_day
          and (collected_at is null or collected_at>=p_until)) overdue,
        count(*) filter (where collected_at>=p_start and collected_at<p_until
          and off_hire_effective_at<=collected_at) measured_collections,
        round(avg(extract(epoch from (collected_at-off_hire_effective_at))/3600)
          filter (where collected_at>=p_start and collected_at<p_until and off_hire_effective_at<=collected_at),1) collection_hours
      from assets
    )
    select private.daily_section('equipment','Equipment and services',jsonb_build_array(
      private.daily_metric('hired_assets_registered','Hired assets registered',n.hire_register,'assets','op_equipment_assets.created_at',end_basis),
      private.daily_metric('equipment_awaiting_collection','Off-hire assets awaiting collection',n.awaiting,
        'assets','op_equipment_assets.off_hired_at and collection departure',end_basis),
      private.daily_metric('equipment_late_collections','Open collections past expected date',
        case when p_day=(statement_timestamp() at time zone 'Europe/London')::date then n.overdue end,
        'assets','op_equipment_assets.expected_collection_date','Current collection schedules only'),
      private.daily_metric('completed_collection_intervals','Collections with a measured interval',n.measured_collections,'assets',
        'op_equipment_assets.off_hire_effective_at and collection departure','Collections completed on the report day'),
      private.daily_metric('collection_interval_hours','Mean off-hire to collection interval',n.collection_hours,'hours',
        'op_equipment_assets.off_hire_effective_at and collection departure','Measured collections completed on the report day'),
      private.daily_metric('repairs_recorded','Equipment repairs recorded',(
        select count(*) from public.op_equipment_events where project_id=p_project and event_type='repair'
          and occurred_at>=p_start and occurred_at<p_until and created_at<p_until),'events','op_equipment_events.occurred_at',day_basis)
    ) || case when role_name in ('procurement','finance','commercial','company_admin') then jsonb_build_array(
      private.daily_metric('active_hire_agreements','Active hire agreements with recorded terms',
        case when p_day=(statement_timestamp() at time zone 'Europe/London')::date then n.active_agreements end,'assets',
        'op_equipment_hires and recorded off-hire or collection endpoint','Current recorded terms only')
    ) else '[]'::jsonb end
    || coalesce((select jsonb_agg(private.daily_metric('supplier_collection_hours:' || supplier,
      supplier || ' mean collection interval',mean_hours,'hours','Recorded off-hire effective time and collection departure',
      samples || ' measured collections completed on report day') order by supplier) from supplier_intervals),'[]'),
    private.daily_finding('equipment_awaiting_collection','Equipment awaiting collection',
      'An off-hire request is recorded for these assets and no completed collection is recorded by the cutoff.','attention',n.awaiting,
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'asset',base || '/equipment?record=' || x.id)
        order by x.reference,x.id) from (select * from assets where off_hired_at<p_until
        and (collected_at is null or collected_at>=p_until) order by reference,id limit 25) x),'[]'))
    || private.daily_finding('repeat_equipment_repairs','Repeat repair records',
      'These assets have more than one repair event in the observation window starting 30 days before the report date.','info',
      (select count(*) from repairs),
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'asset',base || '/equipment?record=' || x.id)
        order by x.reference,x.id) from (select * from repairs order by reference,id limit 25) x),'[]')),
    '[]') into packed from numbers n;
    sections := sections || jsonb_build_array(packed);
  end if;

  if role_name in ('finance','commercial','company_admin') then
    -- Invoice documents group existing invoice lines, so use the invoice/payment ledger once.
    with bill_lines as materialized (
      select i.id,i.reference,i.invoice_date,i.subtotal_pence,i.variance_pence,i.matched,
        mapping.document_id,mapping.repair_event_id,doc.reference document_reference,
        coalesce(resolution.credit_pence,0) credit,resolution.id resolution_id,coalesce(payment.amount,0) paid
      from public.op_invoices i
      left join public.op_invoice_document_lines mapping on (mapping.project_id,mapping.invoice_id)=(i.project_id,i.id)
      left join public.op_invoice_documents doc on (doc.project_id,doc.id)=(mapping.project_id,mapping.document_id)
      left join public.op_invoice_resolutions resolution on (resolution.project_id,resolution.invoice_id)=(i.project_id,i.id)
        and resolution.resolved_at<p_until
      left join lateral (select sum(amount_pence) amount from public.op_invoice_payments
        where project_id=p_project and invoice_id=i.id and paid_on<=p_day and recorded_at<p_until) payment on true
      where i.project_id=p_project and i.invoice_date<=p_day and i.created_at<p_until
    ), balances as (
      select count(distinct coalesce(document_id,id)) filter (where invoice_date=p_day) invoice_count,
        sum(subtotal_pence) filter (where invoice_date=p_day) invoice_value,
        sum(subtotal_pence-credit-paid) outstanding,
        count(*) filter (where not matched and resolution_id is null) disputed,
        sum(variance_pence) filter (where not matched and resolution_id is null and variance_pence>0) overbilled,
        sum(subtotal_pence-credit) filter (where repair_event_id is not null and invoice_date=p_day) repair_cost
      from bill_lines
    ), commits as (
      select sum(round(i.quantity*i.unit_rate_pence)) amount
      from public.op_orders o join public.op_order_items i on (i.project_id,i.order_id)=(o.project_id,o.id)
      where o.project_id=p_project and o.created_at>=p_start and o.created_at<p_until
    ), accepted as (
      select sum(round(r.accepted_quantity*i.unit_rate_pence)) amount
      from public.op_receipts r join public.op_order_items i on (i.project_id,i.id)=(r.project_id,r.item_id)
      where r.project_id=p_project and r.approved_at>=p_start and r.approved_at<p_until
    ), hire as (
      select sum(estimated_pence) amount,count(*) filter (where estimated_pence is not null) estimated,
        count(*) filter (where estimated_pence is null) unpriced
      from public.op_equipment_hire_estimates where project_id=p_project
        and p_day=(statement_timestamp() at time zone 'Europe/London')::date
    )
    select private.daily_section('finance','Finance and reconciliation',jsonb_build_array(
      private.daily_metric('ordered_value','Value of orders created',coalesce(c.amount,0)/100,'GBP',
        'op_order_items quantity and unit rate','Orders created on report day, excluding VAT'),
      private.daily_metric('accepted_value','Value of accepted goods',coalesce(a.amount,0)/100,'GBP',
        'op_receipts accepted quantity at the order unit rate','Receipts approved on report day, excluding VAT'),
      private.daily_metric('invoices_recorded','Invoices dated on report day',b.invoice_count,'invoices',
        'op_invoice_documents and legacy op_invoices','Invoice date on report day, record saved by cutoff'),
      private.daily_metric('invoice_value','Value invoiced',coalesce(b.invoice_value,0)/100,'GBP',
        'op_invoices.subtotal_pence','Invoice date on report day, excluding VAT'),
      private.daily_metric('recorded_payments','Recorded payments dated on report day',(
        select sum(amount_pence) from public.op_invoice_payments where project_id=p_project
          and paid_on=p_day and recorded_at<p_until)/100,'GBP','op_invoice_payments.paid_on','Payment date on report day, record saved by cutoff'),
      private.daily_metric('outstanding_liabilities','Outstanding invoice balance',coalesce(b.outstanding,0)/100,'GBP',
        'Invoice lines less recorded supplier credits and allocated payments','Invoice, resolution and payment records known by cutoff'),
      private.daily_metric('unresolved_invoice_lines','Unresolved invoice lines',b.disputed,'lines',
        'op_invoices matching status and op_invoice_resolutions',end_basis),
      private.daily_metric('unresolved_overbilling','Unresolved positive invoice variance',coalesce(b.overbilled,0)/100,'GBP',
        'op_invoices variance and op_invoice_resolutions','Invoice amount above accepted quantity at order rate, open by cutoff'),
      private.daily_metric('recorded_repair_cost','Invoiced repairs',b.repair_cost/100,'GBP',
        'Invoice lines explicitly linked to equipment repairs','Invoice date on report day, excluding VAT. No recorded link yields an unavailable value.'),
      private.daily_metric('estimated_hire','Current priced hire estimate',h.amount/100,'GBP','op_equipment_hire_estimates',
        'Current terms and recorded events only. Excludes unpriced hire. Historical estimates are unavailable.'),
      private.daily_metric('unpriced_hire_estimates','Hire estimates missing usage',
        case when p_day=(statement_timestamp() at time zone 'Europe/London')::date then h.unpriced end,
        'assets','op_equipment_hire_estimates','Current estimates only')
    ),
    private.daily_finding('invoice_discrepancies','Unresolved invoice discrepancies',
      'These invoice lines differ from the accepted quantity or the purchase order unit rate. Review the matched records and any supplier credit.','attention',b.disputed,
      coalesce((select jsonb_agg(private.daily_reference(x.id,coalesce(x.document_reference,x.reference),'invoice',
        base || '/finance?' || case when x.document_id is null then 'invoice=' || x.id else 'document=' || x.document_id end)
        order by x.invoice_date,x.id) from (select * from bill_lines where not matched and resolution_id is null
        order by invoice_date desc,id limit 25) x),'[]')),
    coalesce((select jsonb_agg(private.daily_reference(x.id,coalesce(x.document_reference,x.reference),'invoice',
      base || '/finance?' || case when x.document_id is null then 'invoice=' || x.id else 'document=' || x.document_id end)
      order by x.invoice_date,x.id) from (select distinct on (coalesce(document_id,id)) * from bill_lines
        where invoice_date=p_day order by coalesce(document_id,id),id limit 15) x),'[]'))
    into packed from balances b cross join commits c cross join accepted a cross join hire h;
    sections := sections || jsonb_build_array(packed);
  end if;
  return sections;
end
$$;

create function private.daily_personal_section(p_project uuid, p_start timestamptz, p_until timestamptz)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  role_name public.siteflow_role := private.daily_project_role(p_project);
  base text := '/app/projects/' || p_project;
  result jsonb;
begin
  if role_name is null then
    raise exception 'This daily activity report is unavailable.' using errcode = '42501';
  end if;
  -- Use the recorded actor from each contributing source. Keep private visitor
  -- details, commercially restricted records, and raw audit payloads out.
  with entries as materialized (
    select 'arrivals' k,'Vehicle arrivals recorded' l,'op_visits.recorded_by and arrived_at' s,
      id,reference,'visit' kind,base || '/gate?record=' || id href,arrived_at event_at
    from public.op_visits where role_name in ('traffic_marshal','site_manager','supervisor','company_admin')
      and project_id=p_project and recorded_by=actor and arrived_at>=p_start and arrived_at<p_until
    union all
    select 'departures','Vehicle departures recorded','op_visits.departure_recorded_by and departed_at',
      id,reference,'visit',base || '/gate?record=' || id,departed_at
    from public.op_visits where role_name in ('traffic_marshal','site_manager','supervisor','company_admin')
      and project_id=p_project and departure_recorded_by=actor and departed_at>=p_start and departed_at<p_until
    union all
    select 'visitor_arrivals','Visitor arrivals registered','project_visitor_visits.arrived_by and arrived_at',
      null,null,null,null,arrived_at
    from public.project_visitor_visits where role_name in ('traffic_marshal','site_manager','supervisor','company_admin')
      and project_id=p_project and arrived_by=actor and arrived_at>=p_start and arrived_at<p_until
    union all
    select 'visitor_departures','Visitor departures recorded','project_visitor_visits.departed_by and departed_at',
      null,null,null,null,departed_at
    from public.project_visitor_visits where role_name in ('traffic_marshal','site_manager','supervisor','company_admin')
      and project_id=p_project and departed_by=actor and departed_at>=p_start and departed_at<p_until
    union all
    select 'equipment_movements','Equipment movements recorded','op_equipment_movements.recorded_by and created_at',
      a.id,a.reference,'asset',base || '/equipment?record=' || a.id,m.created_at
    from public.op_equipment_movements m join public.op_equipment_assets a on (a.project_id,a.id)=(m.project_id,m.asset_id)
    where role_name in ('traffic_marshal','site_manager','supervisor','procurement','finance','commercial','company_admin')
      and m.project_id=p_project and m.recorded_by=actor and m.created_at>=p_start and m.created_at<p_until
    union all
    select 'orders','Purchase orders created','op_orders.created_by and created_at',
      id,reference,'order',base || '/orders?record=' || id,created_at
    from public.op_orders where role_name in ('procurement','company_admin')
      and project_id=p_project and created_by=actor and created_at>=p_start and created_at<p_until
    union all
    select 'schedules','Loads scheduled','op_loads.created_by and created_at',
      id,reference,'load',base || '/orders?record=' || id,created_at
    from public.op_loads where role_name in ('procurement','company_admin')
      and project_id=p_project and created_by=actor and created_at>=p_start and created_at<p_until
    union all
    select 'routing','Routing versions published','op_routing_versions.published_by and published_at',
      l.id,l.reference,'load',base || '/site-management#routing-' || l.id,v.published_at
    from public.op_routing_versions v join public.op_loads l on (l.project_id,l.id)=(v.project_id,v.load_id)
    where role_name in ('site_manager','supervisor','company_admin')
      and v.project_id=p_project and v.published_by=actor and v.published_at>=p_start and v.published_at<p_until
    union all
    select 'bulk_routing','Bulk allocations published','op_bulk_routing_batches.published_by and published_at',
      id,'Allocation version ' || version,'allocation',base || '/allocation',published_at
    from public.op_bulk_routing_batches where role_name in ('site_manager','supervisor','company_admin')
      and project_id=p_project and published_by=actor and published_at>=p_start and published_at<p_until
    union all
    select 'receipts','Receipts approved','op_receipts.approved_by and approved_at',
      id,reference,'receipt',base || '/site-management?record=' || id,approved_at
    from public.op_receipts where role_name in ('site_manager','supervisor','company_admin')
      and project_id=p_project and approved_by=actor and approved_at>=p_start and approved_at<p_until
    union all
    select 'invoices','Invoice lines entered','op_invoices.recorded_by and created_at',
      id,reference,'invoice',base || '/finance?invoice=' || id,created_at
    from public.op_invoices where role_name in ('finance','commercial','company_admin')
      and project_id=p_project and recorded_by=actor and created_at>=p_start and created_at<p_until
    union all
    select 'reconciliation','Invoice discrepancies resolved','op_invoice_resolutions.resolved_by and resolved_at',
      i.id,i.reference,'invoice',base || '/finance?invoice=' || i.id,r.resolved_at
    from public.op_invoice_resolutions r join public.op_invoices i on (i.project_id,i.id)=(r.project_id,r.invoice_id)
    where role_name in ('finance','commercial','company_admin')
      and r.project_id=p_project and r.resolved_by=actor and r.resolved_at>=p_start and r.resolved_at<p_until
    union all
    select 'payments','Invoice payment allocations recorded','op_invoice_payments.recorded_by and recorded_at',
      i.id,i.reference,'invoice',base || '/finance?invoice=' || i.id,p.recorded_at
    from public.op_invoice_payments p join public.op_invoices i on (i.project_id,i.id)=(p.project_id,p.invoice_id)
    where role_name in ('finance','commercial','company_admin')
      and p.project_id=p_project and p.recorded_by=actor and p.recorded_at>=p_start and p.recorded_at<p_until
  ), kinds as (
    select k,l,s,count(*) amount from entries group by k,l,s
  ), own_open as materialized (
    select id,reference,arrived_at from public.op_visits
    where role_name in ('traffic_marshal','site_manager','supervisor','company_admin')
      and project_id=p_project and recorded_by=actor and arrived_at<p_until
      and (departed_at is null or departed_at>=p_until)
  )
  select jsonb_build_array(private.daily_section('personal','My activity',
    jsonb_build_array(private.daily_metric('recorded_actions','Actions recorded',(select count(*) from entries),'actions',
      'Verified recorded actor on role-specific source rows','Saved by you on this report day and within this project'))
    || coalesce((select jsonb_agg(private.daily_metric(k,l,amount,'actions',s,'Saved by you on this report day') order by k)
      from kinds),'[]')
    || case when role_name in ('traffic_marshal','site_manager','supervisor','company_admin') then jsonb_build_array(
      private.daily_metric('own_open_vehicle_visits','Open visits you recorded',(select count(*) from own_open),'visits',
        'op_visits.recorded_by and arrival/departure times','Arrivals you recorded that are open at cutoff')
    ) else '[]'::jsonb end,
    private.daily_finding('own_open_vehicle_visits','Your open vehicle visits',
      'You recorded these arrivals and there is no departure by the cutoff.','info',(select count(*) from own_open),
      coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,'visit',base || '/gate?record=' || x.id)
        order by x.arrived_at,x.id) from (select * from own_open order by arrived_at,id limit 25) x),'[]')),
    coalesce((select jsonb_agg(private.daily_reference(x.id,x.reference,x.kind,x.href) order by x.event_at desc,x.id,x.k)
      from (select * from entries where id is not null order by event_at desc,id,k limit 25) x),'[]')))
  into result;
  return result;
end
$$;

-- Existing AI diagnostics expose a bounded recent queue. Count the retained
-- classified events without returning their records or any tenant identifiers.
create function private.daily_ai_security_count(p_start timestamptz,p_until timestamptz)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when private.is_platform_owner() and p_start>=statement_timestamp()-interval '90 days' then (
    select count(*) from private.ai_security_events
    where occurred_at>=p_start and occurred_at<p_until and event_kind in (
      'unauthorised_access','cross_company_access','prompt_injection','repeated_permission_violation',
      'invitation_abuse','subscription_abuse','security_incident'
    )
  ) end
$$;

create function private.daily_platform_sections(p_day date, p_start timestamptz, p_until timestamptz)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  usage jsonb := '{}';
  registry jsonb;
  money jsonb;
  api jsonb;
  security jsonb;
  current_day boolean := p_day=(statement_timestamp() at time zone 'Europe/London')::date;
begin
  if not private.is_platform_owner() then
    raise exception 'Platform daily reporting is unavailable.' using errcode = '42501';
  end if;
  if p_until>p_start then
    usage := public.platform_ai_usage(p_start,p_until,null,null);
  end if;
  select private.daily_section('platform_accounts','Companies and subscriptions',jsonb_build_array(
    private.daily_metric('companies_registered','Company registrations',count(*) filter (where created_at>=p_start),
      'companies','companies.created_at','Accounts registered on the report day'),
    private.daily_metric('registered_companies','Registered companies',count(*),'companies','companies.created_at',
      'Registrations known by cutoff'),
    private.daily_metric('active_project_subscriptions','Current active project subscriptions',case when current_day then (
      select count(*) from public.subscriptions where status in ('active','trialing','cancelling')
        and current_period_end>=p_until and current_period_start<p_until) end,'subscriptions','subscriptions current status and period',
      'Current snapshot only. Historical subscription states require a status ledger.'),
    private.daily_metric('new_subscription_records','New subscription records',(
      select count(*) from public.subscriptions where created_at>=p_start and created_at<p_until),
      'subscriptions','subscriptions.created_at','Subscription rows created on the report day')
  ),'[]','[]') into registry
  from public.companies where created_at<p_until;

  with payments as (
    select currency,sum(amount_minor) filter (where status='succeeded') collected,
      count(*) filter (where status='failed') failed
    from public.subscription_billing_records where record_type='payment' and occurred_at>=p_start and occurred_at<p_until
    group by currency
  ), commercial as (
    select case when c->>'infrastructure_minor' is not null then private.daily_metric('infrastructure_cost:' || (c->>'currency'),
      'Recorded infrastructure cost',(c->>'infrastructure_minor')::numeric,upper(c->>'currency') || ' minor units',
      'Platform AI commercial ledger','Ledger entries recorded for the report day') end metric
    from jsonb_array_elements(coalesce(usage->'commercial','[]')) c
  )
  select private.daily_section('platform_finance','Platform billing',jsonb_build_array(
    private.daily_metric('failed_subscription_payments','Failed subscription payment records',coalesce((select sum(failed) from payments),0),
      'payments','subscription_billing_records.status','Provider payment records for the report day')
  ) || coalesce((select jsonb_agg(private.daily_metric('subscription_collections:' || currency,'Successful subscription payments',
    collected,upper(currency) || ' minor units','subscription_billing_records.amount_minor',
    'Provider payment records marked succeeded on the report day') order by currency) from payments where collected is not null),'[]')
  || coalesce((select jsonb_agg(metric order by metric->>'key') from commercial where metric is not null),'[]'),'[]','[]')
  into money;

  select private.daily_section('platform_ai','Provider activity and cost',jsonb_build_array(
    private.daily_metric('ai_messages','Recorded AI messages',coalesce((usage->>'messages')::numeric,0),
      'messages','AI usage ledger','Messages started on the report day'),
    private.daily_metric('provider_requests','Recorded AI provider requests',coalesce((usage->>'provider_requests')::numeric,0),
      'requests','AI provider usage ledger','Provider calls started on the report day'),
    private.daily_metric('provider_rate_limits','AI provider rate limits',coalesce((usage->>'rate_limit_events')::numeric,0),
      'events','AI provider usage ledger','Recorded rate limit outcomes on provider calls started on the report day'),
    private.daily_metric('provider_errors','AI provider errors',coalesce((usage->>'provider_errors')::numeric,0),
      'events','AI provider usage ledger','Recorded provider error outcomes on calls started on the report day'),
    private.daily_metric('requests_without_cost','Provider requests without recorded cost',coalesce((usage->>'calls_missing_cost')::numeric,0),
      'requests','AI provider usage ledger','Calls that have neither an actual nor an estimated cost')
  ) || coalesce((select jsonb_agg(private.daily_metric('provider_cost:' || (x->>'currency'),
    'Recorded AI provider cost',(x->>'economic_cost_micros')::numeric / 1000000,upper(x->>'currency'),
    'AI provider usage ledger','Recorded actual cost, with estimate used where actual is unavailable') order by x->>'currency')
    from jsonb_array_elements(coalesce(usage->'costs','[]')) x),'[]')
  || coalesce((select jsonb_agg(private.daily_metric('provider_latency:' || (x->>'provider') || ':' || (x->>'model'),
    (x->>'provider') || ' ' || (x->>'model') || ' mean latency',(x->>'average_latency_ms')::numeric,'ms',
    'AI provider usage ledger','Calls with recorded latency, grouped by provider and model') order by x->>'provider',x->>'model')
    from jsonb_array_elements(coalesce(usage->'by_model','[]')) x),'[]'),'[]','[]') into api;

  security := private.daily_section('platform_coverage','Platform coverage',jsonb_build_array(
    private.daily_metric('ai_security_events','Recorded AI security events',
      private.daily_ai_security_count(p_start,p_until),'events','AI security event classifications',
      'Classified security events on report day, within the retained 90-day history'),
    private.daily_metric('platform_availability','Platform-wide availability',null,'percent','No availability ledger connected',
      'A platform uptime history is unavailable'),
    private.daily_metric('security_events','Platform-wide security events',null,'events','No platform-wide security event ledger connected',
      'A verified cross-platform security event count is unavailable')
  ),'[]','[]');
  return jsonb_build_array(registry,money,api,security);
end
$$;

create function private.get_daily_intelligence(p_scope text, p_report_date date, p_company_id uuid, p_project_id uuid)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  p_start timestamptz;
  p_until timestamptz;
  actor_role text;
  report_company uuid;
  report_project uuid;
  report_title text;
  sections jsonb := '[]';
  suggestions jsonb := '[]';
  project record;
begin
  if not public.is_verified_user() then
    raise exception 'Sign in with a verified account to view daily reports.' using errcode = '42501';
  end if;
  if p_report_date is null or not isfinite(p_report_date)
    or p_report_date>(statement_timestamp() at time zone 'Europe/London')::date then
    raise exception 'Choose a valid report date up to today.' using errcode = '22023';
  end if;
  p_start := p_report_date::timestamp at time zone 'Europe/London';
  p_until := least((p_report_date+1)::timestamp at time zone 'Europe/London',statement_timestamp());

  case p_scope
  when 'project', 'personal' then
    select id,company_id,name into report_project,report_company,report_title
    from public.projects where id=p_project_id and private.can_read_project(id)
      and (p_company_id is null or company_id=p_company_id);
    actor_role := private.daily_project_role(report_project)::text;
    if actor_role is null then
      raise exception 'This daily project report is unavailable.' using errcode = '42501';
    end if;
    if p_scope='personal' then
      report_title := 'My activity';
      sections := private.daily_personal_section(report_project,p_start,p_until);
    else
      sections := private.daily_project_sections(report_project,p_report_date,p_start,p_until);
    end if;
  when 'company' then
    if p_project_id is not null or not private.has_company_role(p_company_id,array['company_admin']::public.siteflow_role[]) then
      raise exception 'This daily company report is unavailable.' using errcode = '42501';
    end if;
    select id,name into report_company,report_title from public.companies where id=p_company_id;
    actor_role := 'company_admin';
    sections := jsonb_build_array(private.daily_section('company','Company projects',jsonb_build_array(
      private.daily_metric('registered_projects','Registered projects',(
        select count(*) from public.projects where company_id=report_company and created_at<p_until
          and private.can_read_project(id)),'projects','projects.created_at','Accessible projects created before cutoff')
    ),'[]','[]'));
    for project in
      select id,name from public.projects where company_id=report_company and created_at<p_until
        and private.can_read_project(id) order by name,id
    loop
      -- Prefix the section IDs so each project can be compared without mixing or
      -- losing the references and units attached to its metrics.
      sections := sections || (select coalesce(jsonb_agg(x.value || jsonb_build_object(
        'id',project.id || ':' || (x.value->>'id'),'title',project.name || ' · ' || (x.value->>'title'),
        'project_id',project.id) order by x.ordinality),'[]')
        from jsonb_array_elements(private.daily_project_sections(project.id,p_report_date,p_start,p_until))
          with ordinality x(value,ordinality));
    end loop;
  when 'platform' then
    if p_company_id is not null or p_project_id is not null or not private.is_platform_owner() then
      raise exception 'Platform daily reporting is unavailable.' using errcode = '42501';
    end if;
    actor_role := 'platform_owner';
    report_title := 'Platform operations';
    sections := private.daily_platform_sections(p_report_date,p_start,p_until);
  else
    raise exception 'Choose an available daily report scope.' using errcode = '22023';
  end case;

  with available as (
    select f.f,
      case f.f->>'key'
        when 'missing_routing' then 'Which scheduled loads still need published routing?'
        when 'overdue_departures' then 'Which open vehicle visits need a departure check?'
        when 'open_vehicle_visits' then 'Which vehicles are still on site?'
        when 'own_open_vehicle_visits' then 'Which arrivals I recorded are still open?'
        when 'long_turnaround' then 'Which completed visits lasted two hours or longer?'
        when 'receipt_shortages' then 'Which receipt approvals recorded shortages, rejection or damage?'
        when 'invoice_discrepancies' then 'Which invoice lines still need reconciliation?'
        when 'partial_allocations' then 'Which loads are only partly allocated?'
        when 'incomplete_evidence' then 'Which visits have incomplete gate evidence?'
        when 'equipment_awaiting_collection' then 'Which off-hire assets still await collection?'
        when 'repeat_equipment_repairs' then 'Which equipment has multiple recorded repair events?'
      end as prompt,
      coalesce(s.s->>'project_id','') as project,
      case when f.f->>'level'='attention' then 0 else 1 end priority
    from jsonb_array_elements(sections) s(s)
    cross join lateral jsonb_array_elements(s.s->'findings') f(f)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key',case when a.project='' then a.f->>'key' else a.project || ':' || (a.f->>'key') end,
    'prompt',a.prompt,'context',(a.f->>'count') || ' recorded. ' || (a.f->>'detail'),
    'references',a.f->'references'
  ) order by a.priority,a.project,a.f->>'key'),'[]') into suggestions
  from (select * from available where prompt is not null order by priority,project,f->>'key' limit 12) a;

  return jsonb_build_object('scope',p_scope,'report_date',p_report_date,'timezone','Europe/London',
    'as_of',p_until,'company_id',report_company,'project_id',report_project,'role',actor_role,'title',report_title,
    'sections',sections,'suggestions',suggestions);
end
$$;

create function public.get_daily_intelligence(
  p_scope text, p_report_date date, p_company_id uuid default null, p_project_id uuid default null
) returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.get_daily_intelligence(p_scope,p_report_date,p_company_id,p_project_id)
$$;

revoke all on function
  private.daily_metric(text,text,numeric,text,text,text), private.daily_reference(uuid,text,text,text),
  private.daily_finding(text,text,text,text,bigint,jsonb), private.daily_section(text,text,jsonb,jsonb,jsonb),
  private.daily_project_role(uuid), private.daily_gate_schedule(uuid,date,timestamptz,timestamptz), private.daily_project_sections(uuid,date,timestamptz,timestamptz),
  private.daily_personal_section(uuid,timestamptz,timestamptz), private.daily_platform_sections(date,timestamptz,timestamptz),
  private.daily_ai_security_count(timestamptz,timestamptz),
  private.get_daily_intelligence(text,date,uuid,uuid), public.get_daily_intelligence(text,date,uuid,uuid)
from public, anon, authenticated, service_role;
grant execute on function
  private.daily_metric(text,text,numeric,text,text,text), private.daily_reference(uuid,text,text,text),
  private.daily_finding(text,text,text,text,bigint,jsonb), private.daily_section(text,text,jsonb,jsonb,jsonb),
  private.daily_project_role(uuid), private.daily_gate_schedule(uuid,date,timestamptz,timestamptz), private.daily_project_sections(uuid,date,timestamptz,timestamptz),
  private.daily_personal_section(uuid,timestamptz,timestamptz), private.daily_platform_sections(date,timestamptz,timestamptz),
  private.daily_ai_security_count(timestamptz,timestamptz),
  private.get_daily_intelligence(text,date,uuid,uuid), public.get_daily_intelligence(text,date,uuid,uuid)
to authenticated;
