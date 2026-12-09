import { NextResponse } from "next/server";
import { marketplaceDb } from "@/lib/db/marketplace";
import { deploymentCommit } from "@/lib/deployment";

export const dynamic = "force-dynamic";

export async function GET() {
  const commit = deploymentCommit();
  try {
    const health = await marketplaceDb.getSystemHealth();
    const httpStatus = health.overallStatus === "DEGRADED" ? 503 : 200;

    return NextResponse.json(
      {
        status: health.overallStatus,
        commit,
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
        commit,
        database: "DOWN",
        error: "Health check failed.",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

