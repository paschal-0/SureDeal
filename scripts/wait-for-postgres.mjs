import { spawnSync } from "node:child_process";

const CONTAINER = "suredeal-postgres";
const timeoutMs = 180000;
const intervalMs = 3000;

function inspectHealth() {
  const result = spawnSync(
    "docker",
    ["inspect", CONTAINER, "--format", "{{.State.Health.Status}}"],
    { encoding: "utf-8" }
  );

  if (result.status !== 0) {
    return { ok: false, status: "unknown", error: result.stderr || result.stdout };
  }

  return { ok: true, status: result.stdout.trim() };
}

const start = Date.now();
let lastStatus = "unknown";

while (Date.now() - start < timeoutMs) {
  const result = inspectHealth();
  if (!result.ok) {
    console.error("Could not inspect postgres container health.");
    console.error(result.error);
    process.exit(1);
  }

  lastStatus = result.status;
  if (lastStatus === "healthy") {
    console.log("Postgres container is healthy.");
    process.exit(0);
  }

  process.stdout.write(`Waiting for postgres health: ${lastStatus}\n`);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, intervalMs);
}

console.error(`Timed out waiting for postgres to become healthy. Last status: ${lastStatus}`);
console.error("Recent container logs:");
const logs = spawnSync("docker", ["logs", "--tail", "120", CONTAINER], {
  encoding: "utf-8",
});
if (logs.stdout) console.error(logs.stdout);
if (logs.stderr) console.error(logs.stderr);
process.exit(1);
