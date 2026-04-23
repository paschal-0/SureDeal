import { spawnSync } from "node:child_process";

const result = spawnSync("docker", ["info"], { stdio: "pipe" });

if (result.status !== 0) {
  console.error("Docker engine is not available.");
  console.error("Start Docker Desktop (or Docker daemon) and run the command again.");
  process.exit(1);
}

console.log("Docker engine is available.");
