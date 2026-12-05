import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const args = ["install"];
const isCi = process.env.CI === "true" || process.env.CI === "1";
if (isCi && existsSync("pnpm-lock.yaml")) {
  args.push("--frozen-lockfile");
}

const result = spawnSync("pnpm", args, {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error("Не удалось запустить pnpm:", result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
