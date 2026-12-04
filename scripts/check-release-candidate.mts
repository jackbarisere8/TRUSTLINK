import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Run through npm so child commands use this installation's npm CLI on Windows
// as well as Unix, without a shell or interpolated command strings.
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error("Run this check with npm run release:check.");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", windowsHide: true }).trim();
if (git("status", "--porcelain=v1", "--untracked-files=all")) {
  throw new Error("Commit the reviewed candidate first. Release verification requires a clean working tree.");
}
const commit = git("rev-parse", "HEAD");
const tree = git("rev-parse", "HEAD^{tree}");
const startedAt = new Date().toISOString();
const directory = path.join("artifacts", "phase-0-release", commit.slice(0, 12), startedAt.replace(/[:.]/g, "-"));
await mkdir(directory, { recursive: true });
const hash = async (filename: string) => createHash("sha256").update(await readFile(filename)).digest("hex");
const migrationPaths = git("ls-files", "supabase/migrations/*.sql").split(/\r?\n/).filter(Boolean);
const migrations = await Promise.all(migrationPaths.map(async filename => ({ path: filename, sha256: await hash(filename) })));
const report = {
  status: "running" as "running" | "passed" | "failed",
  startedAt, finishedAt: "", commit, tree,
  node: process.version,
  npm: execFileSync(process.execPath, [npmCli, "--version"], { encoding: "utf8", windowsHide: true }).trim(),
  platform: `${process.platform}/${process.arch}`,
  lockfileSha256: await hash("package-lock.json"),
  migrations,
  environment: "Local development server and test-only loopback Supabase/PGlite fixture. No hosted verification.",
  checks: [] as { command: string; exitCode: number; signal: string | null; durationMs: number; log: string }[],
  sourceUnchanged: false,
};
const reportPath = path.join(directory, "report.json");
const save = () => writeFile(reportPath, JSON.stringify(report, null, 2) + "\n");
await save();

// Explicit empty values override .env.local in Next.js. The workflow runner
// overrides these again with its nonfunctional loopback fixture configuration.
// Never load a hosted project's credentials or email/cron configuration here.
const environment: NodeJS.ProcessEnv = {
  ...process.env,
  TRUSTLINK_STORAGE: "local",
  NEXT_PUBLIC_APP_URL: "http://127.0.0.1:3100",
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
  SUPABASE_SERVICE_ROLE_KEY: "",
  RESEND_API_KEY: "",
  TRUSTLINK_EMAIL_FROM: "",
  CRON_SECRET: "",
  NEXT_TELEMETRY_DISABLED: "1",
};
// Next's ProcessEnv declaration marks NODE_ENV readonly. Let each Next CLI
// command select its own development/production mode rather than inheriting it.
Reflect.deleteProperty(environment, "NODE_ENV");

async function check(script: string) {
  const start = Date.now();
  const logName = `${report.checks.length + 1}-${script.replace(/:/g, "-")}.log`;
  const log = createWriteStream(path.join(directory, logName));
  console.log(`\nChecking npm run ${script}`);
  try {
    const outcome = await new Promise<{ exitCode: number; signal: string | null }>((resolve, reject) => {
      const child = spawn(process.execPath, [npmCli!, "run", script], { env: environment, windowsHide: true });
      child.stdout.on("data", (data: Buffer) => { process.stdout.write(data); log.write(data); });
      child.stderr.on("data", (data: Buffer) => { process.stderr.write(data); log.write(data); });
      child.once("error", reject);
      child.once("close", (code, signal) => resolve({ exitCode: code ?? 1, signal }));
    });
    report.checks.push({ command: `npm run ${script}`, ...outcome, durationMs: Date.now() - start, log: logName });
    await save();
    return outcome.exitCode === 0;
  } finally {
    await new Promise<void>((resolve, reject) => { log.once("error", reject); log.end(resolve); });
  }
}

try {
  // Keep the browser suites sequential: both generate .next output. Workflow
  // tests build the production app first. Typecheck follows generated routes.
  for (const script of ["lint", "test", "test:browser", "test:workflow", "typecheck"]) {
    if (!await check(script)) throw new Error(`npm run ${script} failed; see ${reportPath}.`);
  }
  report.sourceUnchanged = git("rev-parse", "HEAD") === commit &&
    git("rev-parse", "HEAD^{tree}") === tree && !git("status", "--porcelain=v1", "--untracked-files=all");
  if (!report.sourceUnchanged) throw new Error("The candidate changed during verification. Review, commit, and rerun.");
  report.status = "passed";
  console.log(`\nRelease candidate ${commit} passed. Evidence: ${reportPath}`);
} catch (error) {
  report.status = "failed";
  process.exitCode = 1;
  console.error(error instanceof Error ? error.message : "Release verification failed.");
} finally {
  report.finishedAt = new Date().toISOString();
  await save();
}
