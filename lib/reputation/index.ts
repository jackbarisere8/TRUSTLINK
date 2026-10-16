import "server-only";
import { calculateReputation } from "./calculate";
import { db } from "@/lib/db";
import { marketplaceDb } from "@/lib/db/marketplace";
import type { JobAggregate } from "@/lib/db/repository";

export async function getProviderReputation(username: string) {
  const data = await db.getProfileByUsername(username);
  if (!data) return null;

  try {
    const metrics = await marketplaceDb.getProviderTrustMetrics(data.profile.userId);
    if (metrics) {
      return {
        ...data,
        ...metrics,
      };
    }
  } catch {
    // Fall back to aggregate calculation if RPC is unavailable
  }

  const jobs = (await db.listJobs(data.profile.userId)).filter(j => j.status === "COMPLETED");
  const records = (await Promise.all(jobs.map(j => db.getAggregate(j.id))))
    .filter((aggregate): aggregate is JobAggregate => aggregate !== null)
    .filter(aggregate => aggregate.job.status === "COMPLETED" && aggregate.job.providerId === data.profile.userId)
    .sort((a,b) => (b.job.completedAt || b.job.updatedAt).localeCompare(a.job.completedAt || a.job.updatedAt));

  return {
    ...data,
    ...calculateReputation(records),
    jobs: records.slice(0,6).map(record => {
      const review = record.reviews[0];
      return {
        publicId: record.job.publicId,
        title: record.terms.service,
        category: record.terms.serviceCategory,
        scope: record.terms.scope,
        completedAt: record.job.completedAt,
        rating: review?.rating,
        comment: review?.comment,
      };
    }),
    reviews: records.flatMap(record => record.reviews.map(r => ({
      reviewId: r.id,
      jobPublicId: record.job.publicId,
      service: record.terms.service,
      rating: r.rating,
      comment: r.comment,
      submittedAt: r.submittedAt,
      providerResponse: r.providerResponse,
      providerRespondedAt: r.providerRespondedAt,
    }))),
  };
}
