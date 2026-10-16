"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { requestBookingAction, type BookingRequestActionState } from "@/app/actions/bookings";
import { Button } from "@/components/ui/button";
import type { NigeriaStateOption, PublicMarketplaceService } from "@/lib/domain/provider-marketplace";

type BookingDraft = {
  serviceId: string;
  date: string;
  time: string;
  duration: string;
  locationMode: "REMOTE" | "PROVIDER_LOCATION" | "CUSTOMER_LOCATION";
  stateCode: string;
  lgaCode: string;
  broadArea: string;
  budgetMin: string;
  budgetMax: string;
};

const initialActionState: BookingRequestActionState = {};
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const field = "mt-1 w-full rounded border border-surface-200 bg-white px-3 py-3 text-sm text-navy-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-500";

function nigeriaDate() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

function minutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function durationLabel(value: number) {
  if (value < 60) return `${value} minutes`;
  const hours = value / 60;
  return Number.isInteger(hours) ? `${hours} hour${hours === 1 ? "" : "s"}` : `${hours.toFixed(1)} hours`;
}

function priceLabel(service: PublicMarketplaceService) {
  if (service.pricingModel === "QUOTE_REQUIRED") return "Quote required";
  const amount = service.priceMin ? `₦${Number(service.priceMin).toLocaleString("en-NG")}` : "Price discussed with provider";
  if (service.pricingModel === "STARTING_AT") return `From ${amount}`;
  if (service.pricingModel === "HOURLY") return `${amount} / hour`;
  if (service.pricingModel === "DAILY") return `${amount} / day`;
  return amount;
}

export function BookingRequestForm({
  username,
  providerId,
  providerName,
  services,
  states,
  signedIn,
  currentUserId,
  initialServiceId,
  resumeRequested,
}: {
  username: string;
  providerId: string;
  providerName: string;
  services: PublicMarketplaceService[];
  states: NigeriaStateOption[];
  signedIn: boolean;
  currentUserId?: string;
  initialServiceId?: string;
  resumeRequested: boolean;
}) {
  const router = useRouter();
  const firstService = services.find(service => service.serviceId === initialServiceId) ?? services[0];
  const [actionState, formAction, pending] = useActionState(requestBookingAction, initialActionState);
  const [step, setStep] = useState(1);
  const [serviceId, setServiceId] = useState(firstService?.serviceId ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [duration, setDuration] = useState(firstService?.durations[0] ? String(firstService.durations[0].durationMinutes) : "");
  const [locationMode, setLocationMode] = useState<BookingDraft["locationMode"]>(firstService?.supportsRemote ? "REMOTE" : "CUSTOMER_LOCATION");
  const [stateCode, setStateCode] = useState("");
  const [lgaCode, setLgaCode] = useState("");
  const [broadArea, setBroadArea] = useState("");
  const [requestText, setRequestText] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [localError, setLocalError] = useState("");
  const [resumeNotice, setResumeNotice] = useState("");
  const [bookingId, setBookingId] = useState("");
  const [requestId, setRequestId] = useState("");
  const isSubmittingRef = useRef(false);
  const draftKey = `trustlink:booking-draft:${username}`;

  const service = services.find(item => item.serviceId === serviceId) ?? firstService;
  const serviceStates = useMemo(() => new Set((service?.serviceAreas ?? []).filter(area => !area.remoteService).map(area => area.stateCode).filter(Boolean)), [service]);
  const availableStates = states.filter(state => serviceStates.has(state.code));
  const selectedState = states.find(state => state.code === stateCode);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBookingId(crypto.randomUUID());
      setRequestId(crypto.randomUUID());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!resumeRequested || !signedIn) return;
    const timer = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(draftKey);
        if (!raw) return;
        const draft = JSON.parse(raw) as BookingDraft;
        if (!services.some(item => item.serviceId === draft.serviceId)) return;
        setServiceId(draft.serviceId);
        setDate(draft.date);
        setTime(draft.time);
        setDuration(draft.duration);
        setLocationMode(draft.locationMode);
        setStateCode(draft.stateCode);
        setLgaCode(draft.lgaCode);
        setBroadArea(draft.broadArea);
        setBudgetMin(draft.budgetMin);
        setBudgetMax(draft.budgetMax);
        setRequestText("");
        setStep(4);
        setResumeNotice("Your service, schedule and broad location were restored. For privacy, re-enter the work description, then review the request again.");
      } catch {
        sessionStorage.removeItem(draftKey);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [draftKey, resumeRequested, services, signedIn]);

  function handleSelectService(id: string) {
    setServiceId(id);
    setLocalError("");
    const selected = services.find(item => item.serviceId === id);
    if (selected) {
      if (!selected.durations.some(item => String(item.durationMinutes) === duration)) {
        setDuration(String(selected.durations[0]?.durationMinutes ?? ""));
      }
      if (locationMode === "REMOTE" && !selected.supportsRemote) setLocationMode("CUSTOMER_LOCATION");
      if (locationMode !== "REMOTE" && !selected.supportsOnsite) setLocationMode("REMOTE");
    }
  }

  function selectedSlotIsPublished() {
    if (!service || !date || !time || !duration) return false;
    const day = new Date(`${date}T12:00:00+01:00`).getDay();
    const start = minutes(time);
    const end = start + Number(duration);
    return service.availability.some(rule => rule.dayOfWeek === day
      && (!rule.effectiveFrom || date >= rule.effectiveFrom)
      && (!rule.effectiveTo || date <= rule.effectiveTo)
      && start >= minutes(rule.localStart)
      && end <= minutes(rule.localEnd));
  }

  function validate(target: number) {
    if (target > 1 && !service) return "Choose a service.";
    if (target > 2) {
      if (!date || !time || !duration) return "Choose a date, start time and duration.";
      if (date < nigeriaDate()) return "Choose a date that has not passed.";
      if (!selectedSlotIsPublished()) return "That time is outside the provider's published availability.";
    }
    if (target > 3 && locationMode !== "REMOTE") {
      if (!stateCode) return "Choose a state for this in-person request.";
      const covered = service?.serviceAreas.some(area => !area.remoteService && area.stateCode === stateCode && (!area.lgaCode || area.lgaCode === lgaCode));
      if (!covered) return "Choose a broad location this service covers.";
      if (locationMode === "CUSTOMER_LOCATION" && !broadArea.trim()) return "Enter a broad meeting area. Do not include an exact address.";
    }
    if (target > 4) {
      if (!requestText.trim()) return "Describe the work you need.";
      if (requestText.trim().length > 3000) return "Keep the description to 3,000 characters or fewer.";
      if (budgetMin && Number(budgetMin) <= 0) return "Enter a valid minimum budget.";
      if (budgetMax && (!budgetMin || Number(budgetMax) < Number(budgetMin))) return "The maximum budget must be at least the minimum budget.";
    }
    return "";
  }

  function moveTo(target: number) {
    const issue = validate(target);
    setLocalError(issue);
    if (!issue) setStep(target);
  }

  function saveSafeDraft() {
    const draft: BookingDraft = { serviceId, date, time, duration, locationMode, stateCode, lgaCode, broadArea, budgetMin, budgetMax };
    sessionStorage.setItem(draftKey, JSON.stringify(draft));
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    if (step !== 5 || !isSubmittingRef.current) {
      event.preventDefault();
      return;
    }
    isSubmittingRef.current = false;
    const issue = validate(5);
    if (issue) {
      event.preventDefault();
      setLocalError(issue);
      return;
    }
    if (!signedIn) {
      event.preventDefault();
      saveSafeDraft();
      const returnTo = `/p/${encodeURIComponent(username)}?booking=resume&service=${encodeURIComponent(serviceId)}#booking-request`;
      router.push(`/login?returnTo=${encodeURIComponent(returnTo)}`);
    }
  }

  if (!service) return null;
  const isSelf = currentUserId === providerId;
  const physical = locationMode !== "REMOTE";
  const requestedStart = date && time ? `${date}T${time}:00+01:00` : "";
  const when = date && time ? new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(requestedStart)) : "";
  const chosenArea = [selectedState?.name, selectedState?.lgas.find(lga => lga.code === lgaCode)?.name, broadArea].filter(Boolean).join(" · ");

  return <section id="booking-request" className="scroll-mt-24 border-t border-surface-200 py-10" aria-labelledby="booking-request-heading">
    <p className="eyebrow">Booking request</p>
    <h2 id="booking-request-heading" className="mt-3 text-2xl font-semibold text-navy-900">Request time with {providerName}</h2>
    <p className="mt-3 max-w-2xl text-sm leading-6 text-surface-600">This sends a request, not a confirmed booking. The provider will review it and send final TrustLink terms separately.</p>

    <ol className="mt-6 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5" aria-label="Booking request progress">
      {["Service", "When", "Where", "Details", "Review"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={`border-t-2 pt-2 ${step === index + 1 ? "border-teal-700 font-semibold text-teal-800" : step > index + 1 ? "border-navy-900 text-navy-900" : "border-surface-200 text-surface-500"}`}>{index + 1}. {label}</li>)}
    </ol>

    {resumeNotice && <p className="notice mt-6" role="status">{resumeNotice}</p>}
    {(localError || actionState.error) && <p className="mt-6 border border-red-200 bg-danger-light p-3 text-sm font-medium text-danger-text" role="alert">{localError || actionState.error}</p>}
    {isSelf && <p className="mt-6 border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">You cannot request your own provider service.</p>}

    <form action={formAction} onSubmit={submit} className="mt-7">
      <input type="hidden" name="bookingId" value={bookingId}/>
      <input type="hidden" name="requestId" value={requestId}/>
      <input type="hidden" name="providerId" value={providerId}/>
      <input type="hidden" name="providerServiceId" value={serviceId}/>
      <input type="hidden" name="requestedStart" value={requestedStart}/>
      <input type="hidden" name="durationMinutes" value={duration}/>
      <input type="hidden" name="locationMode" value={locationMode}/>
      <input type="hidden" name="stateCode" value={physical ? stateCode : ""}/>
      <input type="hidden" name="lgaCode" value={physical ? lgaCode : ""}/>
      <input type="hidden" name="broadArea" value={physical ? broadArea : ""}/>
      <input type="hidden" name="requestText" value={requestText}/>
      <input type="hidden" name="budgetMin" value={budgetMin}/>
      <input type="hidden" name="budgetMax" value={budgetMax}/>

      {step === 1 && <fieldset><legend className="text-lg font-semibold">Choose a service</legend><div className="mt-4 grid gap-3 sm:grid-cols-2">{services.map(item => <label key={item.serviceId} className={`cursor-pointer rounded border p-4 ${serviceId === item.serviceId ? "border-teal-600 bg-teal-50" : "border-surface-200 bg-white"}`}><input className="mr-2" type="radio" name="service-choice" value={item.serviceId} checked={serviceId === item.serviceId} onChange={() => handleSelectService(item.serviceId)}/><span className="font-semibold">{item.publicTitle}</span><span className="mt-2 block text-xs leading-5 text-surface-600">{item.categoryName} · {priceLabel(item)}</span></label>)}</div></fieldset>}

      {step === 2 && <fieldset><legend className="text-lg font-semibold">Choose a time</legend><p className="mt-2 text-sm text-surface-600">All times use Africa/Lagos (WAT). Availability is checked again when you submit.</p><div className="mt-5 grid gap-5 sm:grid-cols-3"><div><label htmlFor="booking-date" className="block text-sm font-medium">Date</label><input id="booking-date" className={field} type="date" min={nigeriaDate()} value={date} onChange={event => setDate(event.target.value)} required/></div><div><label htmlFor="booking-time" className="block text-sm font-medium">Start time</label><input id="booking-time" className={field} type="time" step="900" value={time} onChange={event => setTime(event.target.value)} required/></div><div><label htmlFor="booking-duration" className="block text-sm font-medium">Duration</label><select id="booking-duration" className={field} value={duration} onChange={event => setDuration(event.target.value)} required>{service.durations.map(item => <option key={item.durationMinutes} value={item.durationMinutes}>{item.label || durationLabel(item.durationMinutes)}</option>)}</select></div></div><div className="mt-5 text-xs leading-6 text-surface-600"><strong className="text-navy-900">Published hours:</strong> {service.availability.length ? service.availability.map(rule => `${dayNames[rule.dayOfWeek]} ${rule.localStart}–${rule.localEnd}`).join("; ") : "No request times are currently published."}</div></fieldset>}

      {step === 3 && <fieldset><legend className="text-lg font-semibold">Choose delivery and broad location</legend><div className="mt-4 grid gap-3 sm:grid-cols-3">{service.supportsRemote && <Mode value="REMOTE" current={locationMode} set={setLocationMode} label="Remote"/>}{service.supportsOnsite && <><Mode value="PROVIDER_LOCATION" current={locationMode} set={setLocationMode} label="At provider location"/><Mode value="CUSTOMER_LOCATION" current={locationMode} set={setLocationMode} label="At customer location"/></>}</div>{physical && <div className="mt-5 grid gap-5 sm:grid-cols-2"><div><label htmlFor="booking-state" className="block text-sm font-medium">State</label><select id="booking-state" className={field} value={stateCode} onChange={event => { setStateCode(event.target.value); setLgaCode(""); }} required><option value="">Choose state</option>{availableStates.map(state => <option key={state.code} value={state.code}>{state.name}</option>)}</select></div><div><label htmlFor="booking-lga" className="block text-sm font-medium">LGA or area council <span className="font-normal text-surface-500">(optional)</span></label><select id="booking-lga" className={field} value={lgaCode} onChange={event => setLgaCode(event.target.value)}><option value="">State-wide / not sure</option>{selectedState?.lgas.map(lga => <option key={lga.code} value={lga.code}>{lga.name}</option>)}</select></div>{locationMode === "CUSTOMER_LOCATION" && <div className="sm:col-span-2"><label htmlFor="booking-broad-area" className="block text-sm font-medium">Broad meeting area</label><input id="booking-broad-area" className={field} maxLength={160} value={broadArea} onChange={event => setBroadArea(event.target.value)} placeholder="For example: Ikeja, near the town centre" required/><span className="mt-2 block text-xs font-normal text-surface-500">Do not enter a house number or exact address. Exact meeting details belong in a confirmed transaction.</span></div>}</div>}</fieldset>}

      {step === 4 && <fieldset><legend className="text-lg font-semibold">Describe the request</legend><div className="mt-5"><label htmlFor="booking-request-text" className="block text-sm font-medium">What work do you need?</label><textarea id="booking-request-text" className={`${field} min-h-32 resize-y`} maxLength={3000} value={requestText} onChange={event => setRequestText(event.target.value)} placeholder="Describe the outcome, important constraints and anything the provider should know." required/><span className="mt-1 block text-right text-xs font-normal text-surface-500">{requestText.length} / 3,000</span></div><div className="mt-5 grid gap-5 sm:grid-cols-2"><div><label htmlFor="booking-budget-min" className="block text-sm font-medium">Minimum budget (NGN) <span className="font-normal text-surface-500">optional</span></label><input id="booking-budget-min" className={field} type="number" min="1" step="0.01" value={budgetMin} onChange={event => setBudgetMin(event.target.value)} placeholder="50000"/></div><div><label htmlFor="booking-budget-max" className="block text-sm font-medium">Maximum budget (NGN) <span className="font-normal text-surface-500">optional</span></label><input id="booking-budget-max" className={field} type="number" min="1" step="0.01" value={budgetMax} onChange={event => setBudgetMax(event.target.value)} placeholder="100000"/></div></div></fieldset>}

      {step === 5 && <section aria-labelledby="review-request-heading"><h3 id="review-request-heading" className="text-lg font-semibold">Review before requesting</h3><dl className="mt-5 divide-y divide-surface-200 border-y border-surface-200 text-sm">{[["Provider", providerName], ["Service", service.publicTitle], ["When", `${when} · ${durationLabel(Number(duration))} · Africa/Lagos`], ["Delivery", locationMode === "REMOTE" ? "Remote" : locationMode === "PROVIDER_LOCATION" ? "At provider location" : "At customer location"], ...(physical ? [["Broad area", chosenArea || "State selected"]] : []), ["Price", priceLabel(service)], ["Your budget", budgetMin ? `₦${Number(budgetMin).toLocaleString("en-NG")}${budgetMax ? `–₦${Number(budgetMax).toLocaleString("en-NG")}` : ""}` : "Not provided"], ["Request", requestText]].map(([label, value]) => <div key={label} className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr]"><dt className="font-semibold text-surface-600">{label}</dt><dd className="whitespace-pre-wrap break-words text-navy-900">{value}</dd></div>)}</dl><p className="mt-5 text-xs leading-5 text-surface-600">TrustLink will recheck the published service, service area and availability on the server. Sending this does not reserve the slot or confirm the booking.</p></section>}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        {step > 1 && <Button key="btn-back" type="button" variant="outline" onClick={() => { setLocalError(""); setStep(step - 1); }}>Back</Button>}
        {step < 5 ? (
          <Button key="btn-continue" type="button" onClick={() => moveTo(step + 1)}>Continue</Button>
        ) : (
          <Button key="btn-submit" type="submit" loading={pending} disabled={!bookingId || !requestId || isSelf} onClick={() => { isSubmittingRef.current = true; }}>Request booking</Button>
        )}
        <span className="text-xs text-surface-500">Step {step} of 5</span>
      </div>
    </form>
  </section>;
}

function Mode({ value, current, set, label }: { value: BookingDraft["locationMode"]; current: BookingDraft["locationMode"]; set: (value: BookingDraft["locationMode"]) => void; label: string }) {
  return <label className={`cursor-pointer rounded border p-4 text-sm font-semibold ${current === value ? "border-teal-600 bg-teal-50" : "border-surface-200 bg-white"}`}><input className="mr-2" type="radio" name="location-choice" value={value} checked={current === value} onChange={() => set(value)}/>{label}</label>;
}
