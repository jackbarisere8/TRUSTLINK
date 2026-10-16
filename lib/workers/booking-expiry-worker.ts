import type { MarketplaceRepository } from "@/lib/domain/bookings";

export interface BookingExpiryWorkerResult {
  expiredRequestsCount: number;
  releasedHoldsCount: number;
  timestamp: string;
}

export async function processBookingExpirations(
  repo: Pick<MarketplaceRepository, "expireStaleBookings">,
  options?: { expiryIntervalHours?: number }
): Promise<BookingExpiryWorkerResult> {
  const result = await repo.expireStaleBookings(options?.expiryIntervalHours);
  return {
    expiredRequestsCount: result.expiredRequestsCount,
    releasedHoldsCount: result.releasedHoldsCount,
    timestamp: result.timestamp,
  };
}

