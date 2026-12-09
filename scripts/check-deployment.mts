import { hostedHttpsOrigin } from "./support/hosted-checks";

const origin = process.env.NEXT_PUBLIC_APP_URL?.trim();
const expectedCommit = process.argv.find(value => value.startsWith("--commit="))?.slice(9);
if (!hostedHttpsOrigin(origin)) throw new Error("Set NEXT_PUBLIC_APP_URL to the staging HTTPS origin.");
if (expectedCommit && !/^[a-f0-9]{40}$/i.test(expectedCommit)) throw new Error("Expected commit must be a full Git SHA.");

const results = await Promise.all(["/api/health", "/providers", "/login"].map(async route => {
  try {
    const response = await fetch(new URL(route, origin), { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    const body = await response.text();
    let passed = response.status === 200;
    if (route === "/api/health") {
      const health = JSON.parse(body);
      passed &&= health.database === "HEALTHY" && ["HEALTHY", "WARNING"].includes(health.status);
      if (expectedCommit) passed &&= health.commit === expectedCommit.toLowerCase();
    } else if (route === "/providers") {
      // Next can stream an error boundary after already sending HTTP 200.
      passed &&= body.includes("Find a provider for the work") && !body.includes("We could not load provider results.");
    } else {
      passed &&= body.includes("Welcome back");
    }
    return { route, passed, status: response.status };
  } catch {
    return { route, passed: false, status: "unreachable or invalid response" };
  }
}));
for (const result of results) console.log(`${result.passed ? "PASS" : "FAIL"}: ${result.route} (${result.status})`);
if (results.some(result => !result.passed)) process.exitCode = 1;
