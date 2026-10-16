import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createAggregate } from "../lib/domain/jobs";
import { acceptAggregate } from "./support/lifecycle";

const providerId="11111111-1111-4111-8111-111111111111";
const otherProviderId="22222222-2222-4222-8222-222222222222";
const customerId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const otherCustomerId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const serviceId="30000000-0000-4000-8000-000000000001";
const serviceDefinitionId="20000000-0000-4000-8000-000000000001";
const occurredAt=new Date().toISOString();

async function marketplaceDatabase() {
  const pg=new PGlite();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb);
    CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE FUNCTION public.uuid_generate_v4() RETURNS uuid LANGUAGE sql AS 'SELECT gen_random_uuid()';`);
  const migrations=(await readdir("supabase/migrations")).filter(file=>file.endsWith(".sql")).sort();
  for (const migration of migrations) {
    let sql=await readFile(`supabase/migrations/${migration}`,"utf8");
    if (migration==="20260917000000_v0_core.sql") sql=sql.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',"");
    await pg.exec(sql);
  }
  for (const id of [providerId,otherProviderId,customerId,otherCustomerId]) await pg.query("INSERT INTO auth.users VALUES ($1,'{}')",[id]);
  for (const id of [providerId,otherProviderId]) await pg.query(
    "SELECT public.tl_enable_provider($1,$2::jsonb)",
    [id,JSON.stringify({headline:"Independent professional",serviceArea:"Lagos"})],
  );
  await pg.query(`UPDATE public.profiles SET
    username=CASE user_id WHEN $1 THEN 'ada-provider' WHEN $2 THEN 'other-provider' WHEN $3 THEN 'customer-one' ELSE 'customer-two' END,
    display_name=CASE user_id WHEN $1 THEN 'Ada Provider' WHEN $2 THEN 'Other Provider' WHEN $3 THEN 'Customer One' ELSE 'Customer Two' END,
    state='Lagos',city=CASE user_id WHEN $1 THEN 'Ikeja' WHEN $2 THEN 'Surulere' WHEN $3 THEN 'Ikeja' ELSE 'Yaba' END
    WHERE user_id IN ($1,$2,$3,$4)`,[providerId,otherProviderId,customerId,otherCustomerId]);
  await pg.query(`UPDATE public.provider_profiles SET headline=CASE WHEN user_id=$1 THEN 'Web developer' ELSE 'Designer' END,
    service_area='Lagos',verification_status='IDENTITY_PROVIDED',marketplace_status='PUBLISHED',moderation_status='APPROVED',published_at=$3
    WHERE user_id IN ($1,$2)`,[providerId,otherProviderId,occurredAt]);
  await pg.query(`INSERT INTO public.provider_services(id,provider_id,service_definition_id,public_title,description,pricing_model,price_min,currency,supports_remote,supports_onsite,status,published_at)
    VALUES ($1,$2,$3,'Business website development','Web design and development','STARTING_AT',150000,'NGN',true,true,'PUBLISHED',$4)`,[serviceId,providerId,serviceDefinitionId,occurredAt]);
  await pg.query("INSERT INTO public.provider_service_durations(provider_service_id,duration_minutes,sort_order) VALUES ($1,120,0)",[serviceId]);
  await pg.query(`INSERT INTO public.provider_service_areas(provider_id,provider_service_id,state_code,remote_service,approximate_origin,radius_km) VALUES
    ($1,$2,NULL,true,NULL,NULL),($1,$2,'NG025',false,'Ikeja',30)`,[providerId,serviceId]);
  await pg.query(`INSERT INTO public.provider_availability_rules(provider_id,provider_service_id,day_of_week,local_start,local_end)
    SELECT $1,$2,day,'00:00','23:59' FROM generate_series(0,6) AS day`,[providerId,serviceId]);
  return pg;
}

function booking(id:string,publicId:string,start="2099-10-10T09:00:00.000Z") {
  return {
    id,public_id:publicId,customer_id:customerId,provider_id:providerId,provider_service_id:serviceId,
    request_text:"Build a five-page business website.",requested_start:start,
    requested_end:new Date(Date.parse(start)+120*60_000).toISOString(),timezone:"Africa/Lagos",duration_minutes:120,
    location_mode:"CUSTOMER_LOCATION",state_code:"NG025",lga_code:"NG025011" as string | null,broad_area:"Ikeja",
    private_address:"12 Private Street",budget_min:"150000",budget_max:"250000",currency:"NGN",
    status:"REQUESTED",version:0,expires_at:new Date(Date.parse(occurredAt)+72*3600_000).toISOString(),linked_job_id:null,hold_expires_at:null,
    created_at:occurredAt,updated_at:occurredAt,
  };
}

const createBooking=(pg:PGlite,record:ReturnType<typeof booking>,requestId:string,hash="a".repeat(64))=>
  pg.query<{value:{booking:Record<string,unknown>;replayed:boolean} }>("SELECT public.tl_create_booking($1::jsonb,$2,$3,$4) AS value",[JSON.stringify(record),customerId,requestId,hash]);

function transaction(bookingId:string,repeatUse:"FIRST"|"PROMPTED"="FIRST") {
  return createAggregate({
    creationId:bookingId,providerId,title:"Business website development",category:"Technology & Digital",
    scope:"Design and build the website.",deliverables:["Responsive website","Deployment"],price:"200000",
    deadline:"2099-11-30",revisions:2,cancellationTerms:"Cancel before work begins.",
    sourceChannel:"TrustLink Marketplace",repeatUse,providerLocation:"Ikeja, Lagos, Nigeria",
  });
}

test("marketplace schema seeds authoritative references and remains browser-default-deny",async()=>{
  const pg=await marketplaceDatabase();
  try {
    assert.deepEqual((await pg.query<{states:number;lgas:number;area_councils:number}>(`SELECT
      (SELECT count(*)::integer FROM public.nigeria_states) AS states,
      (SELECT count(*)::integer FROM public.nigeria_lgas) AS lgas,
      (SELECT count(*)::integer FROM public.nigeria_lgas WHERE kind='AREA_COUNCIL') AS area_councils`)).rows,[{states:37,lgas:774,area_councils:6}]);
    assert.deepEqual((await pg.query<{state:string;units:number}>("SELECT state.name AS state,count(*)::integer AS units FROM public.nigeria_lgas lga JOIN public.nigeria_states state ON state.code=lga.state_code WHERE state.kind='FCT' GROUP BY state.name")).rows,[{state:"Federal Capital Territory",units:6}]);
    const release=(await pg.query<{license:string;source_sha256:string;normalized_sha256:string}>("SELECT license,source_sha256,normalized_sha256 FROM public.reference_data_releases")).rows[0];
    assert.equal(release.license,"CC-BY-4.0");
    assert.equal(release.source_sha256,"334f3dfec7c518b6b0602a2c9d265fb030a0347e4919e5d16e58e76125798f95");
    assert.equal(release.normalized_sha256,"cc9cf5c6977ea68a8ff2c038368bf61d781b83a9cf1813bf7fe9f5bef3e203bb");
    const website=await pg.query<{aliases:string[]}>("SELECT approved_aliases AS aliases FROM public.service_definitions WHERE slug='website-development'");
    assert.ok(website.rows[0].aliases.includes("web developer"));
    assert.equal((await pg.query<{count:number}>("SELECT count(*)::integer AS count FROM public.service_categories WHERE active")).rows[0].count,6);

    const protectedTables=["reference_data_releases","nigeria_states","nigeria_lgas","service_categories","service_definitions","provider_services","provider_service_durations","provider_service_areas","provider_availability_rules","provider_unavailability","marketplace_settings","booking_requests","booking_events","booking_slot_holds"];
    const security=await pg.query<{relname:string;relrowsecurity:boolean;relforcerowsecurity:boolean}>("SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class relation JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace WHERE namespace.nspname='public' AND relname=ANY($1::text[]) ORDER BY relname",[protectedTables]);
    assert.equal(security.rows.length,protectedTables.length);
    assert.ok(security.rows.every(table=>table.relrowsecurity&&table.relforcerowsecurity));
    for (const role of ["anon","authenticated"]) {
      assert.equal((await pg.query<{allowed:boolean}>("SELECT has_table_privilege($1,'public.booking_requests','SELECT') AS allowed",[role])).rows[0].allowed,false);
      assert.equal((await pg.query<{allowed:boolean}>("SELECT has_function_privilege($1,'public.tl_create_booking(jsonb,uuid,uuid,text)','EXECUTE') AS allowed",[role])).rows[0].allowed,false);
    }
    assert.equal((await pg.query<{allowed:boolean}>("SELECT has_table_privilege('service_role','public.booking_requests','INSERT') AS allowed")).rows[0].allowed,false);
    assert.equal((await pg.query<{allowed:boolean}>("SELECT has_function_privilege('service_role','public.tl_create_booking(jsonb,uuid,uuid,text)','EXECUTE') AS allowed")).rows[0].allowed,true);
  } finally { await pg.close(); }
});

test("database booking commands enforce role isolation, versions, and exact idempotency",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const id="40000000-0000-4000-8000-000000000001",requestId="50000000-0000-4000-8000-000000000001";
    const created=await createBooking(pg,booking(id,"111111111111111111111111"),requestId);
    assert.equal(created.rows[0].value.replayed,false);
    assert.equal((await createBooking(pg,booking(id,"222222222222222222222222"),requestId)).rows[0].value.replayed,true);
    assert.equal((await pg.query<{count:number}>("SELECT count(*)::integer AS count FROM public.booking_events WHERE booking_id=$1",[id])).rows[0].count,1);
    await assert.rejects(createBooking(pg,{...booking(id,"333333333333333333333333"),request_text:"Different"},requestId,"b".repeat(64)),/identifier.*different/i);
    await assert.rejects(pg.query("SELECT public.tl_read_booking($1,$2,'CUSTOMER')",[id,otherCustomerId]),/access/);
    await assert.rejects(pg.query("SELECT public.tl_read_booking($1,$2,'PROVIDER')",[id,otherProviderId]),/access/);
    const providerView=(await pg.query<{value:{private_address:null} }>("SELECT public.tl_read_booking($1,$2,'PROVIDER') AS value",[id,providerId])).rows[0].value;
    assert.equal(providerView.private_address,null);
    const customerView=(await pg.query<{value:{private_address:string} }>("SELECT public.tl_read_booking($1,$2,'CUSTOMER') AS value",[id,customerId])).rows[0].value;
    assert.equal(customerView.private_address,"12 Private Street");
    await assert.rejects(pg.query("SELECT public.tl_transition_booking($1,$2,'PROVIDER','DECLINED',1,$3,$4,$5)",[id,providerId,"50000000-0000-4000-8000-000000000002","c".repeat(64),occurredAt]),/Concurrent change/);
    await assert.rejects(pg.query("SELECT public.tl_transition_booking($1,$2,'CUSTOMER','DECLINED',0,$3,$4,$5)",[id,customerId,"50000000-0000-4000-8000-000000000003","d".repeat(64),occurredAt]),/Illegal or unauthorized/);
    const declined=await pg.query<{value:{booking:{status:string};replayed:boolean} }>("SELECT public.tl_transition_booking($1,$2,'PROVIDER','DECLINED',0,$3,$4,$5) AS value",[id,providerId,"50000000-0000-4000-8000-000000000004","e".repeat(64),occurredAt]);
    assert.equal(declined.rows[0].value.booking.status,"DECLINED");
    assert.equal((await pg.query<{value:{replayed:boolean} }>("SELECT public.tl_transition_booking($1,$2,'PROVIDER','DECLINED',0,$3,$4,$5) AS value",[id,providerId,"50000000-0000-4000-8000-000000000004","e".repeat(64),occurredAt])).rows[0].value.replayed,true);
  } finally { await pg.close(); }
});

test("booking creation revalidates self-booking, live service choices, area, schedule, and persisted confirmation",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const selfRecord={...booking("41000000-0000-4000-8000-000000000001","121212121212121212121212"),customer_id:providerId};
    await assert.rejects(
      pg.query("SELECT public.tl_create_booking($1::jsonb,$2,$3,$4)",[JSON.stringify(selfRecord),providerId,"51000000-0000-4000-8000-000000000001","1".repeat(64)]),
      /cannot request your own/i,
    );

    const invalidDuration=booking("41000000-0000-4000-8000-000000000002","232323232323232323232323");
    invalidDuration.duration_minutes=90;
    invalidDuration.requested_end=new Date(Date.parse(invalidDuration.requested_start)+90*60_000).toISOString();
    await assert.rejects(createBooking(pg,invalidDuration,"51000000-0000-4000-8000-000000000002"),/duration is no longer offered/i);

    const outsideArea={...booking("41000000-0000-4000-8000-000000000003","343434343434343434343434"),state_code:"NG001",lga_code:null,broad_area:"Umuahia"};
    await assert.rejects(createBooking(pg,outsideArea,"51000000-0000-4000-8000-000000000003"),/outside this service area/i);

    const blocked=booking("41000000-0000-4000-8000-000000000004","454545454545454545454545","2099-10-15T09:00:00.000Z");
    await pg.query("INSERT INTO public.provider_unavailability(provider_id,starts_at,ends_at,reason) VALUES ($1,$2,$3,'Unavailable')",[providerId,blocked.requested_start,blocked.requested_end]);
    await assert.rejects(createBooking(pg,blocked,"51000000-0000-4000-8000-000000000004"),/no longer available/i);

    const id="41000000-0000-4000-8000-000000000005";
    await createBooking(pg,booking(id,"565656565656565656565656","2099-10-16T09:00:00.000Z"),"51000000-0000-4000-8000-000000000005");
    const owner=(await pg.query<{value:{booking:{status:string;private_address:string};provider_username:string;service_title:string} }>("SELECT public.tl_read_booking_confirmation($1,$2) AS value",["565656565656565656565656",customerId])).rows[0].value;
    assert.equal(owner.booking.status,"REQUESTED");
    assert.equal(owner.booking.private_address,"12 Private Street");
    assert.equal(owner.provider_username,"ada-provider");
    assert.equal(owner.service_title,"Business website development");
    assert.equal((await pg.query<{value:null}>("SELECT public.tl_read_booking_confirmation($1,$2) AS value",["565656565656565656565656",otherCustomerId])).rows[0].value,null);

    await pg.query("UPDATE public.provider_services SET status='ARCHIVED',published_at=NULL WHERE id=$1",[serviceId]);
    await assert.rejects(createBooking(pg,booking("41000000-0000-4000-8000-000000000006","676767676767676767676767","2099-10-17T09:00:00.000Z"),"51000000-0000-4000-8000-000000000006"),/not bookable/i);
  } finally { await pg.close(); }
});

test("database conversion is atomic, capacity-safe, retry-safe, and linked to canonical acceptance",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const id="40000000-0000-4000-8000-000000000010",requestId="50000000-0000-4000-8000-000000000010",conversionId="60000000-0000-4000-8000-000000000010";
    await createBooking(pg,booking(id,"aaaaaaaaaaaaaaaaaaaaaaaa"),requestId);
    const created=transaction(id),convert=()=>pg.query<{value:{booking:{status:string;linked_job_id:string};replayed:boolean} }>("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6) AS value",[id,providerId,conversionId,"f".repeat(64),JSON.stringify(created.aggregate),occurredAt]);
    const converted=await convert();
    assert.deepEqual(converted.rows[0].value,{booking:{...converted.rows[0].value.booking,status:"TERMS_SENT",linked_job_id:id},replayed:false});
    assert.equal((await convert()).rows[0].value.replayed,true);
    assert.equal((await pg.query<{count:number}>("SELECT count(*)::integer AS count FROM public.jobs WHERE id=$1",[id])).rows[0].count,1);
    assert.deepEqual((await pg.query<{event_type:string}>("SELECT event_type FROM public.booking_events WHERE booking_id=$1 ORDER BY event_sequence",[id])).rows.map(row=>row.event_type),["REQUEST_CREATED","TERMS_SENT","SLOT_HOLD_CREATED"]);
    await assert.rejects(pg.query("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6)",[id,providerId,"60000000-0000-4000-8000-000000000011","0".repeat(64),JSON.stringify(created.aggregate),occurredAt]),/Only a requested booking/);

    const accepted=acceptAggregate(created.aggregate,created.token,{name:"Customer One",email:"customer@example.test"});
    await pg.query("SELECT public.tl_commit_job($1::jsonb,0)",[JSON.stringify(accepted)]);
    assert.deepEqual((await pg.query<{status:string;hold_expires_at:string|null}>("SELECT status,hold_expires_at FROM public.booking_requests WHERE id=$1",[id])).rows,[{status:"CONFIRMED",hold_expires_at:null}]);
    assert.equal((await pg.query<{status:string}>("SELECT status FROM public.booking_slot_holds WHERE booking_id=$1",[id])).rows[0].status,"CONFIRMED");

    const overlapId="40000000-0000-4000-8000-000000000011";
    await createBooking(pg,booking(overlapId,"bbbbbbbbbbbbbbbbbbbbbbbb"),"50000000-0000-4000-8000-000000000011");
    const overlapTransaction=transaction(overlapId,"PROMPTED");
    await assert.rejects(pg.query("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6)",[overlapId,providerId,"60000000-0000-4000-8000-000000000012","1".repeat(64),JSON.stringify(overlapTransaction.aggregate),occurredAt]),/slot.*available/i);
    assert.equal((await pg.query<{count:number}>("SELECT count(*)::integer AS count FROM public.jobs WHERE id=$1",[overlapId])).rows[0].count,0);

    const rollbackId="40000000-0000-4000-8000-000000000012";
    await createBooking(pg,booking(rollbackId,"cccccccccccccccccccccccc","2099-10-11T09:00:00.000Z"),"50000000-0000-4000-8000-000000000012");
    await pg.query(`INSERT INTO public.booking_slot_holds(booking_id,provider_id,starts_at,ends_at,status,expires_at,created_at,updated_at,released_at)
      VALUES ($1,$2,'2099-10-11T09:00:00Z','2099-10-11T11:00:00Z','RELEASED',NULL,$3,$3,$3)`,[rollbackId,providerId,occurredAt]);
    const rollbackTransaction=transaction(rollbackId,"PROMPTED");
    await assert.rejects(pg.query("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6)",[rollbackId,providerId,"60000000-0000-4000-8000-000000000013","2".repeat(64),JSON.stringify(rollbackTransaction.aggregate),occurredAt]),/unique|duplicate/i);
    assert.equal((await pg.query<{count:number}>("SELECT count(*)::integer AS count FROM public.jobs WHERE id=$1",[rollbackId])).rows[0].count,0);
    assert.equal((await pg.query<{status:string}>("SELECT status FROM public.booking_requests WHERE id=$1",[rollbackId])).rows[0].status,"REQUESTED");
    assert.deepEqual((await pg.query<{event_type:string}>("SELECT event_type FROM public.booking_events WHERE booking_id=$1 ORDER BY event_sequence",[rollbackId])).rows.map(row=>row.event_type),["REQUEST_CREATED"]);

    const expiryId="40000000-0000-4000-8000-000000000013";
    await createBooking(pg,booking(expiryId,"dddddddddddddddddddddddd","2099-10-12T09:00:00.000Z"),"50000000-0000-4000-8000-000000000013");
    const expiryTransaction=transaction(expiryId,"PROMPTED");
    await pg.query("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6)",[expiryId,providerId,"60000000-0000-4000-8000-000000000014","3".repeat(64),JSON.stringify(expiryTransaction.aggregate),occurredAt]);
    assert.equal((await pg.query<{value:number}>("SELECT public.tl_expire_bookings($1) AS value",[new Date(Date.parse(occurredAt) + 25 * 3600_000).toISOString()])).rows[0].value,1);
    assert.equal((await pg.query<{status:string}>("SELECT status FROM public.booking_slot_holds WHERE booking_id=$1",[expiryId])).rows[0].status,"EXPIRED");
    const lateAcceptance=acceptAggregate(expiryTransaction.aggregate,expiryTransaction.token,{name:"Customer One",email:"late@example.test"});
    await assert.rejects(pg.query("SELECT public.tl_commit_job($1::jsonb,0)",[JSON.stringify(lateAcceptance)]),/hold is no longer active/);
    assert.equal((await pg.query<{status:string}>("SELECT status FROM public.jobs WHERE id=$1",[expiryId])).rows[0].status,"SENT");
  } finally { await pg.close(); }
});

test("database provider requests inbox, decline with reason, and read state",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const id="40000000-0000-4000-8000-000000000020",requestId="50000000-0000-4000-8000-000000000020";
    await createBooking(pg,booking(id,"eeeeeeeeeeeeeeeeeeeeeeee"),requestId);

    // List provider requests
    const listRes=await pg.query<{value:Array<{booking:{id:string;status:string};customer_name:string;service_title:string;is_unread:boolean}>}>(
      "SELECT public.tl_list_provider_requests($1) AS value",[providerId]
    );
    const item=listRes.rows[0].value.find(r=>r.booking.id===id);
    assert.ok(item);
    assert.equal(item.customer_name,"Customer One");
    assert.equal(item.service_title,"Business website development");
    assert.equal(item.is_unread,true);

    // Read provider request - marks as read
    const detailRes=await pg.query<{value:{booking:{id:string;status:string;private_address:string|null};customer_name:string;is_unread:boolean;events:Array<{event_type:string}>} }>(
      "SELECT public.tl_read_provider_request($1,$2) AS value",[id,providerId]
    );
    const detail=detailRes.rows[0].value;
    assert.ok(detail);
    assert.equal(detail.customer_name,"Customer One");
    assert.equal(detail.is_unread,false);
    assert.equal(detail.booking.private_address,null); // Hidden before confirmed!
    assert.deepEqual(detail.events.map(e=>e.event_type),["REQUEST_CREATED"]);

    // Wrong provider cannot read
    const wrongRes=await pg.query<{value:null}>("SELECT public.tl_read_provider_request($1,$2) AS value",[id,otherProviderId]);
    assert.equal(wrongRes.rows[0].value,null);

    // Provider declines with bounded reason
    const declineId="50000000-0000-4000-8000-000000000021";
    await pg.query("SELECT public.tl_transition_booking($1,$2,'PROVIDER','DECLINED',0,$3,$4,$5,$6)",[
      id,providerId,declineId,"a".repeat(64),occurredAt,"Schedule is full this week."
    ]);

    const checkDeclined=await pg.query<{status:string;decline_reason:string}>("SELECT status,decline_reason FROM public.booking_requests WHERE id=$1",[id]);
    assert.equal(checkDeclined.rows[0].status,"DECLINED");
    assert.equal(checkDeclined.rows[0].decline_reason,"Schedule is full this week.");

    const events=(await pg.query<{event_type:string;metadata:Record<string,unknown>}>("SELECT event_type,metadata FROM public.booking_events WHERE booking_id=$1 ORDER BY event_sequence",[id])).rows;
    assert.equal(events[1].event_type,"PROVIDER_DECLINED");
    assert.equal(events[1].metadata.reason,"Schedule is full this week.");
  } finally { await pg.close(); }
});

test("database customer bookings list, read with ownership isolation, and cancellation",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const id="40000000-0000-4000-8000-000000000030",requestId="50000000-0000-4000-8000-000000000030";
    await createBooking(pg,booking(id,"ffffffffffffffffffffffff"),requestId);

    // Customer can list own bookings
    const listRes=await pg.query<{value:Array<{booking:{id:string;status:string};provider_name:string;service_title:string}>}>(
      "SELECT public.tl_list_customer_bookings($1) AS value",[customerId]
    );
    const item=listRes.rows[0].value.find(r=>r.booking.id===id);
    assert.ok(item);
    assert.equal(item.provider_name,"Ada Provider");
    assert.equal(item.service_title,"Business website development");

    // Other customer listing does not contain this booking
    const otherListRes=await pg.query<{value:Array<{booking:{id:string}}>}>(
      "SELECT public.tl_list_customer_bookings($1) AS value",[otherCustomerId]
    );
    assert.equal(otherListRes.rows[0].value.some(r=>r.booking.id===id),false);

    // Customer can read own booking with full details and events
    const detailRes=await pg.query<{value:{booking:{id:string;status:string;private_address:string};provider_name:string;events:Array<{event_type:string}>} }>(
      "SELECT public.tl_read_customer_booking($1,$2) AS value",[id,customerId]
    );
    const detail=detailRes.rows[0].value;
    assert.ok(detail);
    assert.equal(detail.provider_name,"Ada Provider");
    assert.equal(detail.booking.private_address,"12 Private Street");
    assert.deepEqual(detail.events.map(e=>e.event_type),["REQUEST_CREATED"]);

    // Ownership isolation gate: other customer gets NULL
    const wrongCustomerRes=await pg.query<{value:null}>(
      "SELECT public.tl_read_customer_booking($1,$2) AS value",[id,otherCustomerId]
    );
    assert.equal(wrongCustomerRes.rows[0].value,null);

    // Active hold is placed
    await pg.query(`INSERT INTO public.booking_slot_holds(booking_id,provider_id,starts_at,ends_at,status,expires_at,created_at,updated_at)
      VALUES ($1,$2,'2099-10-10T09:00:00.000Z','2099-10-10T11:00:00.000Z','ACTIVE',now() + interval '24 hours',now(),now())`,[id,providerId]);

    // Customer can cancel with bounded reason
    const cancelId="50000000-0000-4000-8000-000000000031";
    await pg.query("SELECT public.tl_transition_booking($1,$2,'CUSTOMER','CANCELLED',0,$3,$4,$5,$6)",[
      id,customerId,cancelId,"b".repeat(64),occurredAt,"Need to change the appointment."
    ]);

    const checkCancelled=await pg.query<{status:string}>("SELECT status FROM public.booking_requests WHERE id=$1",[id]);
    assert.equal(checkCancelled.rows[0].status,"CANCELLED");

    // Hold was released
    const holdRes=await pg.query<{status:string}>("SELECT status FROM public.booking_slot_holds WHERE booking_id=$1",[id]);
    assert.equal(holdRes.rows[0].status,"RELEASED");

    const events=(await pg.query<{event_type:string;metadata:Record<string,unknown>}>("SELECT event_type,metadata FROM public.booking_events WHERE booking_id=$1 ORDER BY event_sequence",[id])).rows;
    assert.equal(events[1].event_type,"CUSTOMER_CANCELLED");
    assert.equal(events[1].metadata.reason,"Need to change the appointment.");
  } finally { await pg.close(); }
});

test("database customer transaction listing and isolation",async()=>{
  const pg=await marketplaceDatabase();
  try {
    const id="40000000-0000-4000-8000-000000000040",requestId="50000000-0000-4000-8000-000000000040";
    await createBooking(pg,booking(id,"11223344556677889900aabb"),requestId);

    // Convert booking to transaction
    const conversionTx=transaction(id,"FIRST");
    const convertReqId="50000000-0000-4000-8000-000000000041";
    await pg.query("SELECT public.tl_convert_booking($1,$2,0,$3,$4,$5::jsonb,$6)",[
      id,providerId,convertReqId,"c".repeat(64),JSON.stringify(conversionTx.aggregate),occurredAt
    ]);

    // Customer can list transaction
    const txListRes=await pg.query<{value:Array<{id:string;provider_name:string;service:string;price:string}>}>(
      "SELECT public.tl_list_customer_transactions($1) AS value",[customerId]
    );
    const txItem=txListRes.rows[0].value.find(t=>t.id===id);
    assert.ok(txItem);
    assert.equal(txItem.provider_name,"Ada Provider");
    assert.equal(txItem.service,"Business website development");
    assert.equal(String(txItem.price),"200000");

    // Other customer cannot see this transaction
    const otherTxListRes=await pg.query<{value:Array<{id:string}>}>(
      "SELECT public.tl_list_customer_transactions($1) AS value",[otherCustomerId]
    );
    assert.equal(otherTxListRes.rows[0].value.some(t=>t.id===id),false);
  } finally { await pg.close(); }
});


