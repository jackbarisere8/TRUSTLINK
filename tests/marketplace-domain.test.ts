import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { BookingService, bookingTransitions, type MarketplaceActor } from "../lib/domain/bookings";
import { ConflictError } from "../lib/domain/errors";
import { MemoryMarketplaceRepository } from "../lib/db/marketplace-memory";

const customer:MarketplaceActor={id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",type:"CUSTOMER"};
const otherCustomer:MarketplaceActor={id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",type:"CUSTOMER"};
const provider:MarketplaceActor={id:"11111111-1111-4111-8111-111111111111",type:"PROVIDER"};
const otherProvider:MarketplaceActor={id:"22222222-2222-4222-8222-222222222222",type:"PROVIDER"};
const serviceId="20000000-0000-4000-8000-000000000001";
const now=new Date("2026-10-05T09:00:00.000Z");

function setup(capacity=1) {
  const repository=new MemoryMarketplaceRepository({
    providers:[{id:provider.id,name:"Ada Provider",username:"ada-provider",providerLocation:"Ikeja, Lagos, Nigeria",priorTransactionCount:0,serviceTitle:"Business website development",categoryName:"Technology & Digital",capacity}],
    services:[{id:serviceId,providerId:provider.id,title:"Business website development",categoryName:"Technology & Digital",published:true}],
  });
  return {repository,bookings:new BookingService(repository,()=>new Date(now))};
}

const requestInput=(bookingId:string,start="2026-10-10T09:00:00.000Z")=>({
  bookingId,providerId:provider.id,providerServiceId:serviceId,requestText:"Build a five-page business website.",
  requestedStart:start,durationMinutes:120,locationMode:"CUSTOMER_LOCATION" as const,stateCode:"NG025",lgaCode:"NG025011",
  broadArea:"Ikeja",privateAddress:"12 Private Street",budgetMin:"150000",budgetMax:"250000",
});
const terms={scope:"Design and build the agreed five-page website.",deliverables:["Responsive website","Deployment"],price:"200000",deadline:"2099-11-30",revisions:2,cancellationTerms:"Cancel before work begins for a full refund.",confirmed:true as const};

test("booking state graph contains only the approved lifecycle",()=>{
  assert.deepEqual(bookingTransitions,{
    REQUESTED:["DECLINED","CANCELLED","EXPIRED","TERMS_SENT"],
    TERMS_SENT:["CANCELLED","EXPIRED","CONFIRMED"],
    DECLINED:[],CANCELLED:[],EXPIRED:[],CONFIRMED:[],
  });
});

test("booking creation is customer-only, isolated, idempotent, and location-private",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID(),requestId=randomUUID();
  const created=await bookings.request(customer,requestInput(bookingId),{id:requestId,expectedVersion:0});
  assert.equal(created.booking.status,"REQUESTED");
  assert.equal(created.booking.expiresAt,"2026-10-08T09:00:00.000Z");
  assert.equal(created.replayed,false);
  const replay=await bookings.request(customer,requestInput(bookingId),{id:requestId,expectedVersion:0});
  assert.equal(replay.replayed,true);
  assert.equal(repository.eventsFor(bookingId).length,1);
  await assert.rejects(bookings.request(provider,requestInput(randomUUID()),{id:randomUUID(),expectedVersion:0}),/customer/);
  await assert.rejects(bookings.request({id:provider.id,type:"CUSTOMER"},requestInput(randomUUID()),{id:randomUUID(),expectedVersion:0}),/own provider service/);
  await assert.rejects(bookings.get(bookingId,otherCustomer),/access/);
  await assert.rejects(bookings.get(bookingId,otherProvider),/access/);
  assert.equal((await bookings.get(bookingId,provider)).privateAddress,undefined);
  assert.equal((await bookings.get(bookingId,customer)).privateAddress,"12 Private Street");
  assert.equal((await bookings.list(otherCustomer)).length,0);
  await assert.rejects(
    bookings.request(customer,{...requestInput(bookingId),requestText:"Different work"},{id:requestId,expectedVersion:0}),
    /identifier.*different/i,
  );
  const confirmation=await bookings.confirmation(created.booking.publicId,customer);
  assert.equal(confirmation.booking.status,"REQUESTED");
  assert.equal(confirmation.serviceTitle,"Business website development");
  await assert.rejects(bookings.confirmation(created.booking.publicId,otherCustomer),/not found/i);
});

test("booking request content is bounded and rendered as inert data by the React profile flow",async()=>{
  const {bookings}=setup();
  await assert.rejects(bookings.request(customer,{...requestInput(randomUUID()),requestText:"x".repeat(3001)},{id:randomUUID(),expectedVersion:0}),/3,000|3000|characters/i);
  const created=await bookings.request(customer,{...requestInput(randomUUID()),requestText:"<script>alert('xss')</script> Please build the site."},{id:randomUUID(),expectedVersion:0});
  assert.equal(created.booking.requestText,"<script>alert('xss')</script> Please build the site.");
});

test("decline and cancel enforce participant roles, versions, and exact retries",async()=>{
  const {bookings}=setup();
  const declinedId=randomUUID(),declineRequest=randomUUID();
  await bookings.request(customer,requestInput(declinedId),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.decline(declinedId,customer,{id:randomUUID(),expectedVersion:0}),/permission/);
  await assert.rejects(bookings.decline(declinedId,provider,{id:randomUUID(),expectedVersion:1}),ConflictError);
  const declined=await bookings.decline(declinedId,provider,{id:declineRequest,expectedVersion:0});
  assert.equal(declined.booking.status,"DECLINED");
  assert.equal((await bookings.decline(declinedId,provider,{id:declineRequest,expectedVersion:0})).replayed,true);
  await assert.rejects(bookings.cancel(declinedId,customer,{id:randomUUID(),expectedVersion:1}),/no longer available/);

  const cancelledId=randomUUID();
  await bookings.request(customer,requestInput(cancelledId,"2026-10-10T13:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.cancel(cancelledId,provider,{id:randomUUID(),expectedVersion:0}),/permission/);
  assert.equal((await bookings.cancel(cancelledId,customer,{id:randomUUID(),expectedVersion:0})).booking.status,"CANCELLED");
});

test("conversion creates one transaction and hold, blocks overlap, releases on expiry, and confirms from transaction acceptance",async()=>{
  const {repository,bookings}=setup();
  const firstId=randomUUID(),conversionRequest=randomUUID();
  await bookings.request(customer,requestInput(firstId),{id:randomUUID(),expectedVersion:0});
  const converted=await bookings.prepareTerms(firstId,provider,terms,{id:conversionRequest,expectedVersion:0});
  assert.equal(converted.booking.status,"TERMS_SENT");
  assert.equal(converted.booking.linkedJobId,firstId);
  assert.ok(converted.token);
  assert.equal(repository.linkedTransaction(firstId)?.job.sourceChannel,"TrustLink Marketplace");
  assert.equal(repository.holdFor(firstId)?.expiresAt,"2026-10-06T09:00:00.000Z");
  assert.deepEqual(repository.eventsFor(firstId).map(event=>event.eventType),["REQUEST_CREATED","TERMS_SENT","SLOT_HOLD_CREATED"]);
  const replay=await bookings.prepareTerms(firstId,provider,terms,{id:conversionRequest,expectedVersion:0});
  assert.equal(replay.replayed,true);
  assert.equal(replay.token,undefined);
  assert.equal(repository.eventsFor(firstId).length,3);

  const overlappingId=randomUUID();
  await bookings.request(customer,requestInput(overlappingId),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.prepareTerms(overlappingId,provider,terms,{id:randomUUID(),expectedVersion:0}),/slot.*available/);

  repository.confirmLinkedTransaction(firstId,"2026-10-05T10:00:00.000Z");
  assert.equal((await bookings.get(firstId,provider)).status,"CONFIRMED");
  assert.equal((await bookings.get(firstId,provider)).privateAddress,"12 Private Street");
  assert.equal(repository.holdFor(firstId)?.status,"CONFIRMED");
  assert.deepEqual(repository.eventsFor(firstId).slice(-2).map(event=>event.eventType),["CLIENT_ACCEPTED_TRANSACTION","SLOT_HOLD_CONFIRMED"]);
});

test("conversion rollback leaves no partial transaction, booking event, or slot hold",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId,"2026-10-11T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  repository.simulateNextConversionFailure();
  await assert.rejects(bookings.prepareTerms(bookingId,provider,terms,{id:randomUUID(),expectedVersion:0}),/Simulated/);
  assert.equal((await bookings.get(bookingId,customer)).status,"REQUESTED");
  assert.equal(repository.linkedTransaction(bookingId),undefined);
  assert.equal(repository.holdFor(bookingId),undefined);
  assert.deepEqual(repository.eventsFor(bookingId).map(event=>event.eventType),["REQUEST_CREATED"]);
});

test("expired requests and terms holds become terminal and release capacity",async()=>{
  const {repository,bookings}=setup();
  const rawId=randomUUID();
  await bookings.request(customer,requestInput(rawId,"2026-10-12T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  assert.equal(await bookings.expire(new Date("2026-10-08T09:00:01.000Z")),1);
  assert.equal((await bookings.get(rawId,customer)).status,"EXPIRED");

  const heldId=randomUUID();
  await bookings.request(customer,requestInput(heldId,"2026-10-12T13:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(heldId,provider,terms,{id:randomUUID(),expectedVersion:0});
  assert.equal(await bookings.expire(new Date("2026-10-06T09:00:01.000Z")),1);
  assert.equal((await bookings.get(heldId,customer)).status,"EXPIRED");
  assert.equal(repository.holdFor(heldId)?.status,"EXPIRED");
  assert.throws(()=>repository.confirmLinkedTransaction(heldId,"2026-10-06T09:00:02.000Z"),/no longer active/);
});

test("wrong provider access is rejected for listing, reading, declining, and converting",async()=>{
  const {bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.listProviderRequests(provider.id,otherProvider),/access/i);
  await assert.rejects(bookings.getProviderRequest(bookingId,provider.id,otherProvider),/access/i);
  await assert.rejects(bookings.decline(bookingId,otherProvider,{id:randomUUID(),expectedVersion:0}),/access|permission/i);
  await assert.rejects(bookings.prepareTerms(bookingId,otherProvider,terms,{id:randomUUID(),expectedVersion:0}),/access|selected provider/i);
});

test("provider decline accepts optional bounded reason and rejects unbounded reason",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.decline(bookingId,provider,{id:randomUUID(),expectedVersion:0},"x".repeat(501)),/500/);
  const result=await bookings.decline(bookingId,provider,{id:randomUUID(),expectedVersion:0},"Fully booked on this day.");
  assert.equal(result.booking.status,"DECLINED");
  assert.equal(result.booking.declineReason,"Fully booked on this day.");
  const declineEvent=repository.eventsFor(bookingId).find(e=>e.eventType==="PROVIDER_DECLINED");
  assert.equal(declineEvent?.metadata?.reason,"Fully booked on this day.");
});

test("duplicate conversion on non-requested booking is rejected",async()=>{
  const {bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(bookingId,provider,terms,{id:randomUUID(),expectedVersion:0});
  await assert.rejects(bookings.prepareTerms(bookingId,provider,terms,{id:randomUUID(),expectedVersion:1}),/requested booking/i);
});

test("provider decline and customer cancel race fails closed on stale version",async()=>{
  const {bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  // Provider declines first
  await bookings.decline(bookingId,provider,{id:randomUUID(),expectedVersion:0});
  // Customer attempts cancel with stale version 0
  await assert.rejects(bookings.cancel(bookingId,customer,{id:randomUUID(),expectedVersion:0}),ConflictError);

  const secondId=randomUUID();
  await bookings.request(customer,requestInput(secondId,"2026-10-15T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  // Customer cancels first
  await bookings.cancel(secondId,customer,{id:randomUUID(),expectedVersion:0});
  // Provider attempts decline with stale version 0
  await assert.rejects(bookings.decline(secondId,provider,{id:randomUUID(),expectedVersion:0}),ConflictError);
});

test("slot holds release on cancellation and allow another booking to convert",async()=>{
  const {repository,bookings}=setup(1);
  const firstId=randomUUID();
  await bookings.request(customer,requestInput(firstId,"2026-10-18T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(firstId,provider,terms,{id:randomUUID(),expectedVersion:0});
  assert.equal(repository.holdFor(firstId)?.status,"ACTIVE");

  const secondId=randomUUID();
  await bookings.request(customer,requestInput(secondId,"2026-10-18T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  // Overlapping conversion is blocked because capacity is 1
  await assert.rejects(bookings.prepareTerms(secondId,provider,terms,{id:randomUUID(),expectedVersion:0}),/slot.*available/i);

  // Customer cancels the first booking
  await bookings.cancel(firstId,customer,{id:randomUUID(),expectedVersion:1});
  assert.equal(repository.holdFor(firstId)?.status,"RELEASED");

  // Now second booking can convert!
  const secondConverted=await bookings.prepareTerms(secondId,provider,terms,{id:randomUUID(),expectedVersion:0});
  assert.equal(secondConverted.booking.status,"TERMS_SENT");
  assert.equal(repository.holdFor(secondId)?.status,"ACTIVE");
});

test("request snapshot to transaction mapping preserves all agreed terms",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId,"2026-10-20T10:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  const customTerms={
    scope:"Full rebranding and website redesign.",
    deliverables:["Brand guidelines","Logo vector","Landing page","Contact form"],
    price:"350000",
    deadline:"2099-12-15",
    revisions:3,
    cancellationTerms:"Non-refundable after milestone 1.",
    confirmed:true as const,
  };
  await bookings.prepareTerms(bookingId,provider,customTerms,{id:randomUUID(),expectedVersion:0});
  const tx=repository.linkedTransaction(bookingId);
  assert.ok(tx);
  assert.equal(tx.job.id,bookingId);
  assert.equal(tx.job.providerId,provider.id);
  assert.equal(tx.job.sourceChannel,"TrustLink Marketplace");
  assert.equal(tx.terms.scope,customTerms.scope);
  assert.deepEqual(tx.terms.deliverables,customTerms.deliverables);
  assert.equal(tx.terms.price,customTerms.price);
  assert.equal(tx.terms.deadline,customTerms.deadline);
  assert.equal(tx.terms.revisionsIncluded,customTerms.revisions);
  assert.equal(tx.terms.cancellationTerms,customTerms.cancellationTerms);
  assert.equal(tx.job.providerLocation,"Ikeja, Lagos, Nigeria");
});

test("linked transaction acceptance synchronization is idempotent",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(bookingId,provider,terms,{id:randomUUID(),expectedVersion:0});

  // First acceptance confirms booking and slot hold
  repository.confirmLinkedTransaction(bookingId,"2026-10-05T12:00:00.000Z");
  assert.equal((await bookings.get(bookingId,provider)).status,"CONFIRMED");
  const eventCount=repository.eventsFor(bookingId).length;

  // Second acceptance (idempotent replay) does not throw and leaves events unchanged
  repository.confirmLinkedTransaction(bookingId,"2026-10-05T12:00:00.000Z");
  assert.equal((await bookings.get(bookingId,provider)).status,"CONFIRMED");
  assert.equal(repository.eventsFor(bookingId).length,eventCount);
});

test("provider request inbox listing, filtering, and unread state",async()=>{
  const {bookings}=setup();
  const firstId=randomUUID(),secondId=randomUUID();
  await bookings.request(customer,requestInput(firstId,"2026-10-22T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await bookings.request(customer,requestInput(secondId,"2026-10-23T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});

  const list=await bookings.listProviderRequests(provider.id,provider);
  assert.equal(list.length,2);
  assert.equal(list[0].isUnread,true);
  assert.equal(list[1].isUnread,true);

  // Reading the request marks it as read
  const detail=await bookings.getProviderRequest(firstId,provider.id,provider);
  assert.equal(detail.booking.id,firstId);
  assert.equal(detail.isUnread,false);

  const updatedList=await bookings.listProviderRequests(provider.id,provider);
  assert.equal(updatedList.find(r=>r.booking.id===firstId)?.isUnread,false);
  assert.equal(updatedList.find(r=>r.booking.id===secondId)?.isUnread,true);
});

test("customer booking listing, reading, and ownership isolation",async()=>{
  const {bookings}=setup();
  const firstId=randomUUID(),secondId=randomUUID();
  await bookings.request(customer,requestInput(firstId,"2026-10-22T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await bookings.request(customer,requestInput(secondId,"2026-10-23T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});

  // Customer can list own bookings
  const list=await bookings.listCustomerBookings(customer.id,customer);
  assert.equal(list.length,2);
  assert.equal(list[0].providerName,"Ada Provider");
  assert.equal(list[0].serviceTitle,"Business website development");

  // Wrong actor cannot access workspace
  await assert.rejects(bookings.listCustomerBookings(customer.id,otherCustomer),/access/);
  await assert.rejects(bookings.listCustomerBookings(customer.id,provider),/access/);

  // Customer can read own booking detail with events
  const detail=await bookings.getCustomerBooking(firstId,customer.id,customer);
  assert.equal(detail.booking.id,firstId);
  assert.equal(detail.events.length,1);
  assert.equal(detail.events[0].eventType,"REQUEST_CREATED");

  // Ownership isolation gate: other customer cannot read this booking and gets "Booking not found."
  await assert.rejects(bookings.getCustomerBooking(firstId,otherCustomer.id,otherCustomer),/Booking not found/);
});

test("customer cancellation where policy permits and restrictions",async()=>{
  const {repository,bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});

  // Customer can cancel on REQUESTED with reason
  const cancelResult=await bookings.cancel(
    bookingId,
    customer,
    {id:randomUUID(),expectedVersion:0},
    "Need to postpone this project."
  );
  assert.equal(cancelResult.booking.status,"CANCELLED");

  const events=repository.eventsFor(bookingId);
  const cancelEvent=events.find(e=>e.eventType==="CUSTOMER_CANCELLED");
  assert.ok(cancelEvent);
  assert.equal(cancelEvent.metadata.reason,"Need to postpone this project.");

  // Cannot cancel already cancelled booking
  await assert.rejects(
    bookings.cancel(bookingId,customer,{id:randomUUID(),expectedVersion:1}),
    /no longer available/
  );

  // Customer can also cancel on TERMS_SENT
  const secondBookingId=randomUUID();
  await bookings.request(customer,requestInput(secondBookingId,"2026-10-25T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(secondBookingId,provider,terms,{id:randomUUID(),expectedVersion:0});
  assert.equal((await bookings.get(secondBookingId,customer)).status,"TERMS_SENT");

  const cancelTermsResult=await bookings.cancel(
    secondBookingId,
    customer,
    {id:randomUUID(),expectedVersion:1},
    "Scope exceeds our budget."
  );
  assert.equal(cancelTermsResult.booking.status,"CANCELLED");
  assert.equal(repository.holdFor(secondBookingId)?.status,"RELEASED");

  // Cannot cancel with reason exceeding 500 characters
  const thirdBookingId=randomUUID();
  await bookings.request(customer,requestInput(thirdBookingId,"2026-10-26T09:00:00.000Z"),{id:randomUUID(),expectedVersion:0});
  await assert.rejects(
    bookings.cancel(thirdBookingId,customer,{id:randomUUID(),expectedVersion:0},"x".repeat(501)),
    /500/
  );
});

test("customer transaction listing returns transactions for customer",async()=>{
  const {bookings}=setup();
  const bookingId=randomUUID();
  await bookings.request(customer,requestInput(bookingId),{id:randomUUID(),expectedVersion:0});
  await bookings.prepareTerms(bookingId,provider,terms,{id:randomUUID(),expectedVersion:0});

  // Convert creates transaction with customer as client
  const txList=await bookings.listCustomerTransactions(customer.id,customer);
  assert.equal(txList.length,1);
  assert.equal(txList[0].id,bookingId);
  assert.equal(txList[0].price,terms.price);
  assert.equal(txList[0].providerName,"Ada Provider");

  // Other customer has no transactions
  const otherTxList=await bookings.listCustomerTransactions(otherCustomer.id,otherCustomer);
  assert.equal(otherTxList.length,0);
});


