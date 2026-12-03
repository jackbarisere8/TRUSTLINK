import "server-only";

import { getSupabaseClient } from "@/lib/db/supabase";

export interface PrivacyExportArchive {
  schemaVersion: "1";
  generatedAt: string;
  notice: string;
  account: { userId: string };
  profile: unknown;
  providerProfile: unknown;
  providerServices: unknown[];
  bookings: unknown[];
  transactions: {
    jobs: unknown[];
    participants: unknown[];
    terms: unknown[];
    payments: unknown[];
    deliveries: unknown[];
    revisions: unknown[];
    disputes: unknown[];
    trustEvents: unknown[];
    evidence: unknown[];
  };
  reviews: unknown[];
  notifications: unknown[];
  emailDeliveries: unknown[];
}

const notice = "This archive contains records linked to your account. Payment entries are reports recorded by participants; TrustLink does not verify that funds moved.";

function stripJobSecrets(rows: Array<Record<string, unknown>>) {
  return rows.map(row => {
    const copy = { ...row };
    delete copy.client_action_token_hash;
    return copy;
  });
}

export async function buildPrivacyExport(userId: string): Promise<PrivacyExportArchive> {
  const client = getSupabaseClient();

  const { data: profile, error: profileError } = await client
    .from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (profileError) throw new Error("Account profile export failed.");

  const { data: providerProfile, error: providerError } = await client
    .from("provider_profiles").select("*").eq("user_id", userId).maybeSingle();
  if (providerError) throw new Error("Provider profile export failed.");

  const [{ data: providerServices, error: servicesError }, { data: bookings, error: bookingsError }] = await Promise.all([
    client.from("provider_services").select("*").eq("provider_id", userId),
    client.from("booking_requests").select("*").or(`customer_id.eq.${userId},provider_id.eq.${userId}`),
  ]);
  if (servicesError) throw new Error("Provider services export failed.");
  if (bookingsError) throw new Error("Bookings export failed.");

  const { data: rawJobs, error: jobsError } = await client
    .from("jobs").select("*").or(`provider_id.eq.${userId},client_id.eq.${userId}`);
  if (jobsError) throw new Error("Transaction export failed.");
  const jobs = stripJobSecrets((rawJobs ?? []) as Array<Record<string, unknown>>);
  const jobIds = (rawJobs ?? []).map(job => job.id).filter((id): id is string => typeof id === "string");

  const empty = <T,>(): T[] => [];
  const scoped = async (table: "job_terms" | "payments" | "deliveries" | "revisions" | "disputes" | "trust_events" | "evidence_files") => {
    if (jobIds.length === 0) return empty<Record<string, unknown>>();
    const { data, error } = await client.from(table).select("*").in("job_id", jobIds);
    if (error) throw new Error(`${table} export failed.`);
    return (data ?? []) as Array<Record<string, unknown>>;
  };

  const [participantsResult, terms, payments, deliveries, revisions, disputes, trustEvents, evidence] = await Promise.all([
    jobIds.length === 0
      ? Promise.resolve({ data: empty<Record<string, unknown>>(), error: null })
      : client.from("job_participants").select("*").in("job_id", jobIds),
    scoped("job_terms"),
    scoped("payments"),
    scoped("deliveries"),
    scoped("revisions"),
    scoped("disputes"),
    scoped("trust_events"),
    scoped("evidence_files"),
  ]);
  if (participantsResult.error) throw new Error("Transaction participants export failed.");

  const participants = ((participantsResult.data ?? []) as Array<Record<string, unknown>>).map(row => {
    const copy = { ...row };
    delete copy.action_token_hash;
    return copy;
  });

  const reviews = jobIds.length === 0
    ? []
    : await client.from("reviews").select("*").in("job_id", jobIds).then(result => {
      if (result.error) throw new Error("Reviews export failed.");
      return result.data ?? [];
    });

  const [notificationsResult, emailResult] = await Promise.all([
    client.from("in_app_notifications").select("*").eq("recipient_user_id", userId),
    client.from("email_deliveries").select("*").eq("recipient_user_id", userId),
  ]);
  if (notificationsResult.error) throw new Error("Notification export failed.");
  if (emailResult.error) throw new Error("Email delivery export failed.");

  return {
    schemaVersion: "1",
    generatedAt: new Date().toISOString(),
    notice,
    account: { userId },
    profile: profile ?? null,
    providerProfile: providerProfile ?? null,
    providerServices: providerServices ?? [],
    bookings: bookings ?? [],
    transactions: { jobs, participants, terms, payments, deliveries, revisions, disputes, trustEvents, evidence },
    reviews,
    notifications: notificationsResult.data ?? [],
    emailDeliveries: emailResult.data ?? [],
  };
}
