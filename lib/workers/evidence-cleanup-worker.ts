import type { MarketplaceRepository } from "@/lib/domain/bookings";

export interface EvidenceCleanupWorkerResult {
  cleanedCount: number;
  dryRun: boolean;
  details: string[];
}

export async function processEvidenceCleanup(
  repo: Pick<MarketplaceRepository, "cleanupOrphanEvidence">,
  options?: { adminId?: string; dryRun?: boolean }
): Promise<EvidenceCleanupWorkerResult> {
  const result = await repo.cleanupOrphanEvidence(options?.adminId, options?.dryRun);
  return {
    cleanedCount: result.cleanedCount,
    dryRun: result.dryRun,
    details: result.details,
  };
}

