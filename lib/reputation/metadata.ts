import type { Metadata } from "next";
import { getProviderReputation } from "@/lib/reputation";
import { exampleRecord } from "@/lib/examples";

export async function getProviderProfileMetadata(username: string): Promise<Metadata> {
  const example = username === "amaka";
  const data = example ? null : await getProviderReputation(username);

  if (!example && (!data || !data.providerProfile || data.providerProfile.moderationStatus === "SUSPENDED" || data.providerProfile.moderationStatus === "REJECTED")) {
    return {
      title: "Provider Not Found",
      robots: { index: false, follow: false },
    };
  }

  const name = example ? "Amaka Okafor" : data!.profile.displayName;
  const headline = example ? exampleRecord.provider.headline : data?.providerProfile?.headline || "";
  const title = `${name} — Trust Profile | TrustLink`;
  const description = example
    ? `Illustrative example profile for ${name} on TrustLink. Not a live provider and not transaction evidence.`
    : headline
      ? `${headline}. Recorded transaction history and client reviews for ${name} on TrustLink.`
      : `Recorded transaction history and client reviews for ${name} on TrustLink.`;

  return {
    title,
    description,
    ...(example ? { robots: { index: false, follow: false } } : {}),
    alternates: {
      canonical: `/p/${encodeURIComponent(username)}`,
    },
    openGraph: {
      title,
      description,
      url: `/p/${encodeURIComponent(username)}`,
      siteName: "TrustLink",
      locale: "en_NG",
      type: "profile",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export async function generateProviderProfileMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  return getProviderProfileMetadata(username);
}

