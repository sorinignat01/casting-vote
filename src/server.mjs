#!/usr/bin/env node
// Casting Vote: Claude, ChatGPT, Grok and Muse work as a team on your existing subscriptions, no API keys.
// Start: node casting-vote.mjs    Quit: Ctrl+C
import http from "node:http";
import {spawn} from "node:child_process";
import {randomBytes} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = os.homedir(), RESULTS = path.join(HOME, "Casting Vote");
const WORKDIR = fs.mkdtempSync(path.join(os.tmpdir(), "casting-vote-")); // empty folder the AIs run in
const TOKEN = randomBytes(24).toString("hex"), PORT = Number(process.env.PORT || 4848), TIMEOUT = 15 * 60 * 1000;
const ENV = {...process.env};
// Without these variables the tools use the subscription sign-in instead of a pay-as-you-go key.
for (const key of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY", "XAI_API_KEY", "CLAUDECODE"]) delete ENV[key];
ENV.PATH = [ENV.PATH, path.join(HOME, ".local/bin"), path.join(HOME, ".grok/bin"), "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(path.delimiter);
const find = name => ENV.PATH.split(path.delimiter).map(dir => path.join(dir, name)).find(file => {
  try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile() } catch { return false }
});

// The AIs may think, read and search the web. None of them is allowed to change files.
// Grok ends its whole turn when a tool needs a permission it does not have, so the tools it
// must not use are removed and reading web pages is allowed. List checked with Grok 1.0.122.
const GROK_REMOVED = "run_terminal_command,read_file,search_replace,write,list_dir,grep,kill_command_or_subagent,get_command_or_subagent_output,todo_write,scheduler_create,scheduler_delete,scheduler_list,monitor,search_tool,use_tool,workflow,enter_plan_mode,exit_plan_mode,ask_user_question,send_feedback,image_gen,image_edit,image_to_video,reference_to_video";
const TOOLS = {
  claude: {
    command: "claude", stdin: true,
    args: () => ["-p", "--output-format", "json", "--strict-mcp-config", "--no-session-persistence", "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch"],
    read: out => { const j = JSON.parse(out); if (j.is_error) throw new Error(j.result || j.subtype || "Claude error"); return j.result },
  },
  gpt: {
    command: "codex", stdin: true,
    args: file => ["exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--sandbox", "read-only", "-o", file + ".out", "-"],
    read: (out, file) => fs.readFileSync(file + ".out", "utf8"),
  },
  grok: {
    command: "grok",
    args: file => ["--prompt-file", file, "--output-format", "plain", "--sandbox", "read-only", "--permission-mode", "dontAsk", "--no-memory", "--no-plan", "--no-subagents",
      "--allow", "WebFetch", "--disallowed-tools", GROK_REMOVED],
    read: out => out,
  },
};

let count = 0;
const running = new Set();
function run(id, text, signal) {
  return new Promise((resolve, reject) => {
    const tool = TOOLS[id], bin = tool && find(tool.command);
    if (!bin) return reject(new Error("tool not installed"));
    const file = path.join(WORKDIR, "p" + ++count);
    fs.writeFileSync(file, text, {mode: 0o600});
    const child = spawn(bin, tool.args(file), {cwd: WORKDIR, env: ENV, detached: true, stdio: ["pipe", "pipe", "pipe"]});
    running.add(child);
    let out = "", err = "", killed = "";
    const kill = reason => { killed = reason; try { process.kill(-child.pid, "SIGTERM") } catch {} };
    const timer = setTimeout(() => kill("no reply within 15 minutes"), TIMEOUT);
    signal.addEventListener("abort", () => kill("stopped"));
    child.stdout.setEncoding("utf8").on("data", d => out += d);
    child.stderr.setEncoding("utf8").on("data", d => err += d);
    child.stdin.on("error", () => {});
    child.stdin.end(tool.stdin ? text : "");
    const cleanUp = () => { clearTimeout(timer); running.delete(child); for (const f of [file, file + ".out"]) fs.rmSync(f, {force: true}) };
    child.on("error", e => { cleanUp(); reject(e) });
    child.on("close", code => {
      try {
        if (killed) throw new Error(killed);
        let reply;
        // When the tool failed, an unreadable output matters less than its own error message.
        try { reply = tool.read(out, file) } catch (e) { if (code === 0 || !(e instanceof SyntaxError || e.code === "ENOENT")) throw e }
        if (code !== 0) throw new Error((err.trim() || out.trim() || "exit code " + code).slice(-500));
        if (!reply?.trim()) throw new Error("empty reply");
        resolve(reply.trim());
      } catch (e) { reject(e) } finally { cleanUp() }
    });
  });
}
process.on("exit", () => {
  for (const child of running) try { process.kill(-child.pid, "SIGTERM") } catch {}
  fs.rmSync(WORKDIR, {recursive: true, force: true});
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit(0));

const PAGE = "@@PAGE@@";
async function readBody(req) {
  let s = "";
  for await (const d of req.setEncoding("utf8")) { s += d; if (s.length > 5e6) throw new Error("too long") }
  return JSON.parse(s);
}

const server = http.createServer(async (req, res) => {
  const json = (code, body) => { res.writeHead(code, {"Content-Type": "application/json"}); res.end(JSON.stringify(body)) };
  if (req.headers.host !== `127.0.0.1:${PORT}`) return json(403, {});
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY"});
    return res.end(PAGE.replace("@@TOKEN@@", TOKEN));
  }
  if (req.headers["x-casting-vote"] !== TOKEN) return json(403, {});
  try {
    if (req.url === "/tools") return json(200, Object.fromEntries(Object.entries(TOOLS).map(([id, t]) => [id, !!find(t.command)])));
    if (req.url === "/save") {
      const {text} = await readBody(req);
      fs.mkdirSync(RESULTS, {recursive: true});
      const file = path.join(RESULTS, new Date().toLocaleString("sv").replace(/:/g, ".") + ".md");
      fs.writeFileSync(file, text, {flag: "wx"});
      return json(200, {file});
    }
    if (req.url === "/ask") {
      const {id, text} = await readBody(req), controller = new AbortController();
      res.on("close", () => controller.abort());
      // Leading spaces keep the connection alive during long replies; JSON ignores them.
      res.writeHead(200, {"Content-Type": "application/json"});
      res.write(" ");
      const heartbeat = setInterval(() => res.write(" "), 15000);
      let reply;
      try { reply = {text: await run(id, text, controller.signal)} } catch (e) { reply = {error: e.message} }
      clearInterval(heartbeat);
      return res.end(JSON.stringify(reply));
    }
    json(404, {});
  } catch (e) { if (!res.headersSent) json(500, {error: e.message}) }
});
server.on("error", e => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is busy. Casting Vote may already be open: http://127.0.0.1:${PORT}` : e.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`Casting Vote is ready: ${url}\nKeep this window open. To quit: Ctrl+C`);
  if (process.platform === "darwin" && !process.env.NO_OPEN) spawn("open", [url], {stdio: "ignore"});
});
