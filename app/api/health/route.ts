import { NextResponse } from "next/server";
import { marketplaceDb } from "@/lib/db/marketplace";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = await marketplaceDb.getSystemHealth();
    const httpStatus = health.overallStatus === "DEGRADED" ? 503 : 200;

    return NextResponse.json(
      {
        status: health.overallStatus,
        database: health.databaseStatus,
        emailQueue: health.emailQueue,
        operations: health.operations,
        timestamp: health.timestamp,
      },
      { status: httpStatus, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        status: "DEGRADED",
        database: "DOWN",
        error: "Health check failed.",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

