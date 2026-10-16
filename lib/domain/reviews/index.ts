import { randomUUID } from "node:crypto";
import type { JobAggregate } from "../../db/repository";
import type { JobCommand } from "../../validation/schemas";
import type { Actor } from "../participants";

import { DomainError } from "../errors";

export function appendReview(a: JobAggregate, actor: Actor, command: Extract<JobCommand, { type: "REVIEW" }>, now: string) {
  const comment = command.comment?.trim();
  a.reviews.push({
    id: randomUUID(), jobId: a.job.id, reviewerId: actor.id,
    reviewerName: a.job.clientName || "Client", rating: command.rating,
    ...(comment ? { comment } : {}), submittedAt: now,
  });
}

export function respondToReview(a: JobAggregate, actor: Actor, reviewId: string, response: string, now: string) {
  if (actor.type !== "PROVIDER") throw new DomainError("Only the transaction provider can respond to a review.");
  const review = a.reviews.find(r => r.id === reviewId);
  if (!review) throw new DomainError("Review not found.");
  if (review.providerResponse) throw new DomainError("A response has already been submitted for this review.");
  const cleaned = response.trim();
  if (!cleaned) throw new DomainError("Response cannot be empty.");
  if (cleaned.length > 2000) throw new DomainError("Response cannot exceed 2000 characters.");
  review.providerResponse = cleaned;
  review.providerRespondedAt = now;
}
