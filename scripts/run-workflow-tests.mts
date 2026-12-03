import { spawn } from "node:child_process";
import { workflowEnvironment } from "../tests/support/workflow-environment";

async function run(script: string, args: string[]) {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      env: { ...process.env, ...workflowEnvironment },
      stdio: "inherit",
      windowsHide: true,
    });
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });
}

// Build before starting either QA server. NEXT_PUBLIC_* values are embedded
// during compilation; the fixture and production app must share these values.
const built = await run("node_modules/next/dist/bin/next", ["build"]);
process.exitCode = built || await run("node_modules/@playwright/test/cli.js", [
  "test", "--config=playwright.workflow.config.ts", ...process.argv.slice(2),
]);
