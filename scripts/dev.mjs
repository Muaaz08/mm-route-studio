import { spawn, spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cwd = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";
const npm = isWindows ? "npm.cmd" : "npm";
const children = new Set();
let startedAstro = false;
let stopping = false;

function astro(...args) {
  return spawnSync(npm, ["run", "astro", "--", ...args], { cwd, stdio: "inherit", shell: isWindows });
}

function startAstro() {
  const result = spawnSync(npm, ["run", "astro", "--", "dev", "--background"], {
    cwd,
    encoding: "utf8",
    shell: isWindows,
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.status !== 0) process.exit(result.status ?? 1);
  return !`${result.stdout ?? ""}${result.stderr ?? ""}`.includes("already running");
}

function start(command, args) {
  const child = spawn(command, args, {
    cwd,
    stdio: "inherit",
    shell: isWindows,
    detached: !isWindows,
  });
  children.add(child);
  child.once("exit", (code, signal) => {
    if (!stopping) shutdown(code ?? (signal ? 1 : 0));
  });
}

function stopChildren() {
  for (const child of children) {
    if (child.exitCode !== null || !child.pid) continue;
    try {
      if (isWindows) child.kill();
      else process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
}

function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  stopChildren();
  if (startedAstro) astro("dev", "stop");
  process.exit(code);
}

startedAstro = startAstro();

start(npm, ["run", "astro", "--", "dev", "logs", "--follow"]);
start(npm, ["run", "backend"]);

process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));
