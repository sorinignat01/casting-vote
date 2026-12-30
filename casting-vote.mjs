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

const PAGE = "<!DOCTYPE html>\n\
<html lang=\"en\">\n\
<head>\n\
<meta charset=\"utf-8\">\n\
<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n\
<title>Casting Vote</title>\n\
<style>\n\
:root{--bg:#f6f7f5;--card:#fff;--ink:#1c211e;--mute:#5d665f;--line:#d9ded9;--acc:#1f5f4a;--bad:#a3341f;\n\
--claude:#b4552d;--gpt:#1f7a5c;--muse:#2c62c9;--grok:#59506e}\n\
@media(prefers-color-scheme:dark){:root{--bg:#141816;--card:#1d2320;--ink:#e9eeea;--mute:#a0aba4;--line:#343d38;--acc:#7cc9ab;--bad:#f0917d;\n\
--claude:#e8936c;--gpt:#6fcbA8;--muse:#8db0ff;--grok:#b9aed6}}\n\
*{box-sizing:border-box}\n\
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}\n\
main{max-width:920px;margin:0 auto;padding:32px 20px 80px}\n\
h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:36px 0 10px}\n\
p{margin:0 0 12px}.mute{color:var(--mute)}.small{font-size:14px}\n\
label{display:block;font-weight:600;margin:14px 0 5px}\n\
input,textarea,select{width:100%;font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}\n\
textarea{min-height:130px;resize:vertical}\n\
input[type=checkbox]{width:auto;margin-right:8px}\n\
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}\n\
button{font:inherit;font-weight:600;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:9px 16px;cursor:pointer}\n\
button.go{background:var(--acc);border-color:var(--acc);color:var(--bg)}\n\
button:disabled{opacity:.5;cursor:default}\n\
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:14px}\n\
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 16px}\n\
details{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:12px 16px;margin:12px 0}\n\
summary{cursor:pointer;font-weight:600}\n\
.scroll{overflow-x:auto}\n\
table{border-collapse:collapse;width:100%;font-size:15px}\n\
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid var(--line);vertical-align:top}\n\
td.n,th.n{text-align:center;font-variant-numeric:tabular-nums}\n\
td.win{font-weight:700;text-decoration:underline;text-underline-offset:3px}\n\
.ai{font-weight:700}\n\
.claude{color:var(--claude)}.gpt{color:var(--gpt)}.muse{color:var(--muse)}.grok{color:var(--grok)}\n\
#log{list-style:none;margin:0;padding:0;font-size:15px}\n\
#log li{padding:7px 0;border-bottom:1px solid var(--line)}\n\
.err{color:var(--bad)}\n\
.out{overflow-wrap:anywhere}.out pre{overflow-x:auto;background:var(--bg);padding:12px;border-radius:8px;font-size:14px}\n\
.out h3,.out h4{margin:16px 0 6px}\n\
.handoff{background:var(--card);border:2px solid var(--acc);border-radius:10px;padding:14px 16px;margin:12px 0}\n\
#final{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px 20px}\n\
[hidden]{display:none!important}\n\
</style>\n\
</head>\n\
<body><main>\n\
<h1>Casting Vote</h1>\n\
<p class=\"mute\">Describe a job. Claude, ChatGPT, Grok and Muse vote on who is best for each part, do the work and check each other.</p>\n\
\n\
<details id=\"settings\"><summary>Settings</summary>\n\
<p class=\"small mute\">\"Automatic\" uses the command-line tool with your subscription. \"Copy and paste\" makes you the go-between with the app.</p>\n\
<div class=\"grid\" id=\"modes\"></div>\n\
<label for=\"limit\">Maximum requests per job</label>\n\
<input id=\"limit\" type=\"number\" min=\"5\" step=\"5\">\n\
<p class=\"small mute\">Protects your plan limits. A job usually takes between 8 and 35 requests.</p>\n\
<div class=\"row\"><button id=\"reset\">Reset track record</button></div>\n\
</details>\n\
\n\
<label for=\"job\">The job</label>\n\
<textarea id=\"job\" placeholder=\"For example: plan the opening of a neighborhood bakery, with competitor research, prices, website copy and five ideas for social posts.\"></textarea>\n\
<div class=\"row\"><button class=\"go\" id=\"start\">Start the team</button><button id=\"stop\" hidden>Stop</button><span id=\"status\" class=\"mute\" role=\"status\"></span></div>\n\
\n\
<section id=\"handoffs\" hidden><h2>Your turn</h2><div id=\"handoff-list\"></div></section>\n\
<section id=\"plan\" hidden><h2>Who does what</h2>\n\
<p class=\"small mute\">Automatic AIs score everyone from 0 to 10. Their vote for themselves does not count. Votes are combined with the track record from past jobs, and the highest score wins.</p>\n\
<div class=\"scroll\"><table><thead id=\"plan-head\"></thead><tbody id=\"plan-body\"></tbody></table></div></section>\n\
<section id=\"result\" hidden><h2>Final result</h2><div id=\"final\" class=\"out\"></div>\n\
<div class=\"row\"><button id=\"copy\">Copy</button><span id=\"saved\" class=\"small mute\"></span></div></section>\n\
<section id=\"parts\" hidden><h2>Work by each AI</h2><div id=\"part-list\"></div></section>\n\
<section id=\"talk\" hidden><h2>What they told each other</h2><ul id=\"log\"></ul></section>\n\
</main>\n\
<script>\n\
\"use strict\";\n\
const AI = {claude: {name: \"Claude\"}, gpt: {name: \"ChatGPT\"}, grok: {name: \"Grok\"}, muse: {name: \"Muse\"}};\n\
const ALL = Object.keys(AI);\n\
const CATEGORIES = [\"research\", \"analysis\", \"writing\", \"creativity\", \"code\", \"numbers\", \"organization\"];\n\
const TOKEN = \"@@TOKEN@@\";\n\
let team = [];          // every AI taking part\n\
let auto = [];          // the ones driven automatically\n\
let lead = \"claude\";    // plans the job and assembles the result\n\
\n\
const $ = id => document.getElementById(id);\n\
const api = (url, body, signal) => fetch(url, {method: \"POST\", signal, headers: {\"X-Casting-Vote\": TOKEN}, body: JSON.stringify(body || {})}).then(r => r.json());\n\
const store = {\n\
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(\"casting-vote.\" + key)) ?? fallback } catch { return fallback } },\n\
  set(key, value) { try { localStorage.setItem(\"casting-vote.\" + key, JSON.stringify(value)) } catch {} },\n\
  remove(key) { try { localStorage.removeItem(\"casting-vote.\" + key) } catch {} },\n\
};\n\
\n\
/* ---------- settings ---------- */\n\
const modes = store.get(\"modes\", {});\n\
$(\"limit\").value = store.get(\"limit\", 60);\n\
function saveSettings() { store.set(\"modes\", modes); store.set(\"limit\", +$(\"limit\").value || 60) }\n\
$(\"limit\").onchange = saveSettings;\n\
$(\"reset\").onclick = () => { store.remove(\"record\"); $(\"reset\").textContent = \"Track record reset\" };\n\
\n\
api(\"/tools\").then(found => {\n\
  for (const id of ALL) {\n\
    const box = el(\"div\"), label = el(\"label\", \"\", AI[id].name), select = el(\"select\");\n\
    label.htmlFor = select.id = \"mode-\" + id;\n\
    for (const [value, text] of [[\"auto\", found[id] ? \"Automatic\" : \"Automatic (tool not found)\"], [\"manual\", \"Copy and paste\"], [\"off\", \"Not on the team\"]]) {\n\
      const option = new Option(text, value);\n\
      if (value === \"auto\" && !found[id]) option.disabled = true;\n\
      select.add(option);\n\
    }\n\
    select.value = found[id] ? (modes[id] || \"auto\") : (modes[id] === \"off\" ? \"off\" : \"manual\");\n\
    select.onchange = () => { modes[id] = select.value; saveSettings() };\n\
    box.append(label, select);\n\
    $(\"modes\").append(box);\n\
  }\n\
}).catch(() => { $(\"status\").textContent = \"The program in the terminal is closed. Start it again and reload this page.\" });\n\
\n\
/* ---------- interface helpers ---------- */\n\
function el(tag, cls, text) {\n\
  const e = document.createElement(tag);\n\
  if (cls) e.className = cls;\n\
  if (text != null) e.textContent = text;\n\
  return e;\n\
}\n\
const who = id => el(\"span\", \"ai \" + id, AI[id].name);\n\
function log(id, text, isError) {\n\
  const li = el(\"li\", isError ? \"err\" : \"\");\n\
  li.append(who(id), \" \", text);\n\
  $(\"log\").append(li);\n\
  $(\"talk\").hidden = false;\n\
}\n\
const escapeHtml = s => s.replace(/[&<>\"']/g, c => \"&#\" + c.charCodeAt(0) + \";\");\n\
// Minimal Markdown. Everything is escaped before any tag is added.\n\
function markdown(s) {\n\
  return s.split(/```/).map((block, i) => i % 2\n\
    ? \"<pre>\" + escapeHtml(block.replace(/^[\\w-]*\\n\
/, \"\")) + \"</pre>\"\n\
    : escapeHtml(block)\n\
      .replace(/^#{1,2} (.+)$/gm, \"<h3>$1</h3>\").replace(/^#{3,6} (.+)$/gm, \"<h4>$1</h4>\")\n\
      .replace(/\\*\\*(.+?)\\*\\*/g, \"<strong>$1</strong>\").replace(/^\\s*[-*] (.+)$/gm, \"• $1\")\n\
      .replace(/\\n\
/g, \"<br>\").replace(/(<\\/h[34]>)(<br>)+/g, \"$1\")).join(\"\");\n\
}\n\
\n\
/* ---------- asking an AI ---------- */\n\
let controller = null, used = 0, limit = 60;\n\
class Stop extends Error {}   // ends the whole job, unlike an error from a single AI\n\
const isStop = e => e instanceof Stop;\n\
\n\
async function ask(id, system, prompt) {\n\
  if (controller.signal.aborted) throw new Stop(\"Stopped by you.\");\n\
  if (!auto.includes(id)) return askByHand(id, system + \"\\n\
\\n\
\" + prompt);\n\
  if (used >= limit) throw new Stop(\"Reached the maximum of \" + limit + \" requests.\");\n\
  used++;\n\
  showUsage();\n\
  let reply;\n\
  try {\n\
    reply = await api(\"/ask\", {id, text: system + \"\\n\
\\n\
Reply directly with the requested text: do not create or change files.\\n\
\\n\
\" + prompt}, controller.signal);\n\
  } catch {\n\
    throw new Stop(controller.signal.aborted ? \"Stopped by you.\" : \"The program in the terminal is not responding. Start it again and reload this page.\");\n\
  }\n\
  if (reply.error || !reply.text) throw new Error(reply.error || \"empty reply\");\n\
  return reply.text;\n\
}\n\
\n\
function askByHand(id, text) {\n\
  return new Promise((resolve, reject) => {\n\
    const card = el(\"div\", \"handoff\"), answer = el(\"textarea\"), intro = el(\"p\"), row = el(\"div\", \"row\");\n\
    const close = () => {\n\
      card.remove();\n\
      $(\"handoffs\").hidden = !$(\"handoff-list\").children.length;\n\
      controller.signal.removeEventListener(\"abort\", stop);\n\
    };\n\
    const stop = () => { close(); reject(new Stop(\"Stopped by you.\")) };\n\
    intro.append(\"Copy the text, paste it into the \", who(id), \" app and bring the reply back here.\");\n\
    answer.setAttribute(\"aria-label\", \"Reply from \" + AI[id].name);\n\
    answer.placeholder = \"Paste the reply from \" + AI[id].name + \" here\";\n\
    const copy = el(\"button\", \"go\", \"Copy the text for \" + AI[id].name), send = el(\"button\", \"\", \"Hand in the reply\"), skip = el(\"button\", \"\", \"Skip: pass to another AI\");\n\
    copy.onclick = async () => {\n\
      try { await navigator.clipboard.writeText(text); copy.textContent = \"Copied\" }\n\
      catch { answer.value = text; answer.select(); copy.textContent = \"Copy it from the box\" }\n\
    };\n\
    send.onclick = () => {\n\
      const value = answer.value.trim();\n\
      if (!value || value === text.trim()) return answer.focus();\n\
      close();\n\
      resolve(value);\n\
    };\n\
    skip.onclick = () => { close(); reject(new Error(\"skipped by you\")) };\n\
    row.append(copy, send, skip);\n\
    card.append(intro, answer, row);\n\
    $(\"handoff-list\").append(card);\n\
    $(\"handoffs\").hidden = false;\n\
    controller.signal.addEventListener(\"abort\", stop);\n\
  });\n\
}\n\
\n\
function parseJson(s) {\n\
  const a = s.indexOf(\"{\"), b = s.lastIndexOf(\"}\");\n\
  if (a < 0 || b < a) throw new Error(\"unreadable format\");\n\
  return JSON.parse(s.slice(a, b + 1));\n\
}\n\
async function askJson(id, system, prompt, validate) {\n\
  let last;\n\
  for (let attempt = 0; attempt < 2; attempt++) {\n\
    const reply = await ask(id, system, prompt + (attempt ? \"\\n\
\\n\
Your previous reply was not valid. Reply ONLY with the requested JSON.\" : \"\"));\n\
    try { const json = parseJson(reply); validate(json); return json } catch (e) { last = e }\n\
  }\n\
  throw new Error(\"invalid reply (\" + last.message + \")\");\n\
}\n\
\n\
// Finished work must sit between two markers. This exposes partial replies and\n\
// announcements such as \"I will check the sources now\".\n\
const BEGIN = \"<<<BEGIN>>>\", END = \"<<<END>>>\";\n\
function extract(s) {\n\
  const b = s.lastIndexOf(END);\n\
  if (b < 0) return null;\n\
  const a = s.lastIndexOf(BEGIN, b);\n\
  return a < 0 ? null : s.slice(a + BEGIN.length, b).trim() || null;\n\
}\n\
async function deliver(id, system, prompt, mayAsk) {\n\
  if (!auto.includes(id)) return ask(id, system, prompt);\n\
  const rule = `\\n\
\\n\
First do all the research and checks you need, without announcing them. Then, in a single reply, write ${BEGIN}, the complete work and ${END}.`\n\
    + (mayAsk ? \" If you ask the question instead, write only the JSON.\" : \"\");\n\
  for (let attempt = 0; attempt < 2; attempt++) {\n\
    const reply = await ask(id, system, prompt + rule + (attempt ? \"\\n\
\\n\
Your previous reply did not contain the complete work between the two markers. Deliver all of it now.\" : \"\"));\n\
    const work = extract(reply);\n\
    if (work) return work;\n\
    if (mayAsk && reply.length < 3000 && reply.includes('\"ask\"')) return reply;\n\
    log(id, attempt ? \"did not deliver complete work on the second try either.\" : \"gave an incomplete reply: asking again.\", true);\n\
  }\n\
  throw new Error(\"incomplete work\");\n\
}\n\
\n\
/* ---------- votes and track record ---------- */\n\
const recordOf = (id, category) => store.get(\"record\", {})[id + \".\" + category] || {sum: 0, n: 0};\n\
function addToRecord(id, category, score, weight) {\n\
  const record = store.get(\"record\", {}), key = id + \".\" + category, r = record[key] || {sum: 0, n: 0};\n\
  r.sum += score * weight;\n\
  r.n += weight;\n\
  record[key] = r;\n\
  store.set(\"record\", record);\n\
}\n\
const toScore = n => {\n\
  if (n === null || n === \"\" || !Number.isFinite(Number(n))) throw new Error(\"missing score\");\n\
  return Math.max(0, Math.min(10, Number(n)));\n\
};\n\
// The average vote weighs as much as 3 reviews; the track record weighs up to 9.\n\
function scoresFor(part, votes) {\n\
  const scores = {};\n\
  for (const id of team) {\n\
    const received = Object.entries(votes).filter(([voter]) => voter !== id).map(([, v]) => v[part.id][id]);\n\
    const vote = received.length ? received.reduce((a, b) => a + b, 0) / received.length : 5;\n\
    const r = recordOf(id, part.category), weight = Math.min(r.n, 9);\n\
    scores[id] = (vote * 3 + (r.n ? r.sum / r.n : 0) * weight) / (3 + weight);\n\
  }\n\
  return scores;\n\
}\n\
\n\
/* ---------- the team at work ---------- */\n\
const intro = id => `You are ${AI[id].name}, part of a team with ${team.filter(x => x !== id).map(x => AI[x].name).join(\", \")}. You work together on a job given by a person. Write in the language of the job. Do not invent facts, sources or numbers: if you do not know something, say so.`;\n\
const leadIntro = () => intro(lead) + \" You are the coordinator.\";\n\
\n\
async function makePlan(job) {\n\
  const prompt = `JOB:\\n\
${job}\\n\
\\n\
Split it into 2-6 parts, only as many as it really needs, each one doable by a single AI. Do not decide who does them: the team will vote. Reply only with JSON:\\n\
{\"parts\":[{\"id\":\"1\",\"title\":\"short\",\"instructions\":\"what to produce, in detail\",\"category\":\"one of ${CATEGORIES.join(\", \")}\",\"depends_on\":[\"ids of earlier parts whose result is needed\"]}]}`;\n\
  const plan = await askJson(lead, leadIntro(), prompt, json => {\n\
    if (!Array.isArray(json.parts) || !json.parts.length || json.parts.length > 8) throw new Error(\"missing parts\");\n\
    const seen = new Set();\n\
    for (const p of json.parts) {\n\
      p.id = String(p.id);\n\
      if (!p.title || !p.instructions || seen.has(p.id)) throw new Error(\"incomplete part\");\n\
      if (!CATEGORIES.includes(p.category)) p.category = \"organization\";\n\
      p.depends_on = (p.depends_on || []).map(String).filter(x => seen.has(x)); // earlier parts only, so no cycles\n\
      seen.add(p.id);\n\
    }\n\
  });\n\
  return plan.parts;\n\
}\n\
\n\
async function vote(job, parts) {\n\
  const votes = {};\n\
  await Promise.all(auto.map(async id => {\n\
    try {\n\
      const prompt = `OVERALL JOB:\\n\
${job}\\n\
\\n\
PARTS:\\n\
${parts.map(p => `${p.id}. ${p.title} (${p.category}): ${p.instructions}`).join(\"\\n\
\")}\\n\
\\n\
For each part, score every AI from 0 to 10 on how well suited it is to do it (${team.map(x => `${x} = ${AI[x].name}`).join(\", \")}). Be honest and use the whole scale. Reply only with JSON:\\n\
{\"votes\":{\"<part id>\":{${team.map(x => `\"${x}\":0`).join(\",\")}}},\"reason\":\"one sentence on who you prefer and why\"}`;\n\
      const json = await askJson(id, intro(id), prompt, j => { for (const p of parts) for (const x of team) j.votes[p.id][x] = toScore(j.votes[p.id][x]) });\n\
      votes[id] = json.votes;\n\
      log(id, \"voted. \" + (json.reason || \"\"));\n\
    } catch (e) {\n\
      if (isStop(e)) throw e;\n\
      log(id, \"did not vote: \" + e.message, true);\n\
    }\n\
  }));\n\
  return votes;\n\
}\n\
\n\
async function doPart(job, part, done) {\n\
  const inputs = part.depends_on.map(d => `RESULT FROM ${AI[done[d].by].name} (${done[d].title}):\\n\
${done[d].text}`).join(\"\\n\
\\n\
\");\n\
  const context = `OVERALL JOB:\\n\
${job}\\n\
\\n\
${inputs}\\n\
\\n\
YOUR PART: ${part.title}\\n\
${part.instructions}`;\n\
  for (const id of part.ranking) {\n\
    try {\n\
      setRow(part, id, \"working\");\n\
      const others = auto.filter(x => x !== id), mayAsk = auto.includes(id) && others.length > 0;\n\
      let work = await deliver(id, intro(id), context + \"\\n\
\\n\
Do only your part.\" + (mayAsk\n\
        ? ` If you really need another AI's input, you may ask ONE question by replying only with JSON {\"ask\":\"${others.join(\"|\")}\",\"question\":\"...\"}. Otherwise deliver the work directly.`\n\
        : \" Deliver the work directly.\"), mayAsk);\n\
      let question = null;\n\
      if (mayAsk && work.length < 3000 && work.includes('\"ask\"')) try { question = parseJson(work) } catch {}\n\
      if (question?.question) {\n\
        let answer = \"No answer available.\";\n\
        if (others.includes(question.ask)) {\n\
          log(id, `asks ${AI[question.ask].name}: ${question.question}`);\n\
          try {\n\
            answer = await ask(question.ask, intro(question.ask), `OVERALL JOB:\\n\
${job}\\n\
\\n\
${AI[id].name} asks you: ${question.question}\\n\
Answer concisely.`);\n\
            log(question.ask, `answers ${AI[id].name}: ${answer}`);\n\
          } catch (e) {\n\
            if (isStop(e)) throw e;\n\
            log(question.ask, \"did not answer: \" + e.message, true);\n\
          }\n\
        }\n\
        work = await deliver(id, intro(id), context + `\\n\
\\n\
You asked: ${question.question}\\n\
Answer: ${answer}\\n\
\\n\
Now deliver the complete work, with no more questions.`);\n\
      }\n\
      log(id, `delivered \"${part.title}\".`);\n\
      return await review(part, id, work, context);\n\
    } catch (e) {\n\
      if (isStop(e)) throw e;\n\
      log(id, `could not do \"${part.title}\": ${e.message}. It goes to the next in the ranking.`, true);\n\
    }\n\
  }\n\
  throw new Error(`no AI managed to do \"${part.title}\"`);\n\
}\n\
\n\
async function review(part, id, text, context) {\n\
  const reviewer = part.ranking.find(x => x !== id && auto.includes(x));\n\
  const result = {by: id, title: part.title, text, notes: \"\"};\n\
  if (!reviewer) { setRow(part, id, \"done, not reviewed\"); return result }\n\
  setRow(part, id, \"under review by \" + AI[reviewer].name);\n\
  let verdict = null;\n\
  try {\n\
    verdict = await askJson(reviewer, intro(reviewer), `${context}\\n\
\\n\
WORK BY ${AI[id].name}:\\n\
${text}\\n\
\\n\
Review it strictly: mistakes, gaps, unsupported claims. Reply only with JSON {\"score\":0-10,\"corrections\":\"what to change, empty if it is fine\"}`, j => { j.score = toScore(j.score) });\n\
    log(reviewer, `gives ${verdict.score}/10 to ${AI[id].name} for \"${part.title}\". ${verdict.corrections || \"\"}`);\n\
    addToRecord(id, part.category, verdict.score, 1);\n\
  } catch (e) {\n\
    if (isStop(e)) throw e;\n\
    log(reviewer, \"could not review: \" + e.message, true);\n\
  }\n\
  if (verdict?.corrections) {\n\
    result.notes = verdict.corrections; // goes to the coordinator unless it gets applied here\n\
    if (verdict.score < 8) {\n\
      // The author corrects first; if that fails, the reviewer does it.\n\
      for (const fixer of auto.includes(id) ? [id, reviewer] : [reviewer]) {\n\
        setRow(part, fixer, \"correcting\");\n\
        try {\n\
          const fixed = await deliver(fixer, intro(fixer), `${context}\\n\
\\n\
FIRST VERSION BY ${AI[id].name}:\\n\
${text}\\n\
\\n\
CORRECTIONS FROM ${AI[reviewer].name}:\\n\
${verdict.corrections}\\n\
\\n\
Apply the ones that are right, ignore the ones that are wrong, and deliver only the complete updated version.`);\n\
          if (fixed.length < text.length / 2) throw new Error(\"the correction is much shorter than the original\");\n\
          result.text = fixed;\n\
          result.notes = \"\";\n\
          log(fixer, `corrected \"${part.title}\".`);\n\
          break;\n\
        } catch (e) {\n\
          if (isStop(e)) throw e;\n\
          log(fixer, `could not correct \"${part.title}\": ${e.message}.`, true);\n\
        }\n\
      }\n\
      if (result.notes) log(id, `keeps the first version of \"${part.title}\".`, true);\n\
    }\n\
  }\n\
  setRow(part, id, \"done\" + (verdict ? `, ${verdict.score}/10 from ${AI[reviewer].name}` : \", not reviewed\"));\n\
  return result;\n\
}\n\
\n\
async function assemble(job, parts, done) {\n\
  const work = parts.map(p => {\n\
    const d = done[p.id];\n\
    return `PART \"${p.title}\" (by ${AI[d.by].name}):\\n\
${d.text}` + (d.notes ? \"\\n\
\\n\
REVIEWER'S NOTES NOT APPLIED YET (judge them yourself):\\n\
\" + d.notes : \"\");\n\
  }).join(\"\\n\
\\n\
\");\n\
  try {\n\
    return await deliver(lead, leadIntro(), `JOB:\\n\
${job}\\n\
\\n\
${work}\\n\
\\n\
Combine the parts into one finished, consistent piece of work without repetition. Resolve contradictions, and at the end list only what the person needs to verify. Do not leave any part out: if one looks missing or incomplete, say so instead of quietly redoing it. Deliver only the work.`);\n\
  } catch (e) {\n\
    if (isStop(e)) throw e;\n\
    log(lead, \"could not combine the parts: they follow one another in the result.\", true);\n\
    return parts.map(p => `# ${p.title}\\n\
\\n\
${done[p.id].text}`).join(\"\\n\
\\n\
\");\n\
  }\n\
}\n\
\n\
/* ---------- table and results ---------- */\n\
function showPlan(parts) {\n\
  const head = el(\"tr\");\n\
  head.append(el(\"th\", \"\", \"Part\"), ...team.map(id => el(\"th\", \"n\", AI[id].name)), el(\"th\", \"\", \"Status\"));\n\
  $(\"plan-head\").replaceChildren(head);\n\
  $(\"plan-body\").replaceChildren(...parts.map(p => {\n\
    p.row = el(\"tr\");\n\
    p.status = el(\"td\", \"\", \"waiting\");\n\
    p.row.append(el(\"td\", \"\", p.title), ...team.map(id => { const td = el(\"td\", \"n\", p.scores[id].toFixed(1)); td.dataset.ai = id; return td }), p.status);\n\
    return p.row;\n\
  }));\n\
  $(\"plan\").hidden = false;\n\
}\n\
function setRow(part, id, text) {\n\
  part.row.querySelectorAll(\"[data-ai]\").forEach(td => td.classList.toggle(\"win\", td.dataset.ai === id));\n\
  part.status.replaceChildren(who(id), \": \" + text);\n\
}\n\
function showPart(part, d) {\n\
  const box = el(\"details\"), summary = el(\"summary\"), out = el(\"div\", \"out\"), row = el(\"div\", \"row\");\n\
  summary.append(who(d.by), \" · \" + d.title);\n\
  out.innerHTML = markdown(d.text);\n\
  row.append(el(\"span\", \"small mute\", \"Your rating counts more than the AIs':\"));\n\
  for (const [text, score] of [[\"Good\", 10], [\"Poor\", 2]]) {\n\
    const button = el(\"button\", \"\", text);\n\
    button.onclick = () => { addToRecord(d.by, part.category, score, 3); row.replaceChildren(el(\"span\", \"small mute\", \"Added to the track record.\")) };\n\
    row.append(button);\n\
  }\n\
  box.append(summary, out, row);\n\
  $(\"part-list\").append(box);\n\
  $(\"parts\").hidden = false;\n\
}\n\
let phase = \"\", final = \"\";\n\
function showUsage() { $(\"status\").className = \"mute\"; $(\"status\").textContent = `${phase} Requests used: ${used}` }\n\
function setPhase(text) { phase = text; showUsage() }\n\
\n\
/* ---------- a whole job ---------- */\n\
async function start() {\n\
  const job = $(\"job\").value.trim();\n\
  team = ALL.filter(id => $(\"mode-\" + id) && $(\"mode-\" + id).value !== \"off\");\n\
  auto = team.filter(id => $(\"mode-\" + id).value === \"auto\");\n\
  lead = auto.includes(\"claude\") ? \"claude\" : auto[0];\n\
  if (!lead || team.length < 2) { $(\"settings\").open = true; $(\"status\").textContent = \"The team needs at least two AIs, one of them automatic.\"; return }\n\
  if (!job) { $(\"job\").focus(); $(\"status\").textContent = \"Describe the job first.\"; return }\n\
  saveSettings();\n\
  controller = new AbortController();\n\
  used = 0;\n\
  limit = +$(\"limit\").value || 60;\n\
  final = \"\";\n\
  $(\"saved\").textContent = \"\";\n\
  for (const id of [\"handoffs\", \"plan\", \"result\", \"parts\", \"talk\"]) $(id).hidden = true;\n\
  for (const id of [\"log\", \"part-list\", \"plan-body\", \"handoff-list\"]) $(id).replaceChildren();\n\
  $(\"start\").disabled = true;\n\
  $(\"stop\").hidden = false;\n\
  try {\n\
    setPhase(AI[lead].name + \" is splitting the job.\");\n\
    const parts = await makePlan(job);\n\
    log(lead, `split the job into ${parts.length} parts.`);\n\
\n\
    setPhase(\"The team is voting on who does what.\");\n\
    const votes = await vote(job, parts), load = Object.fromEntries(team.map(id => [id, 0]));\n\
    for (const p of parts) {\n\
      p.scores = scoresFor(p, votes);\n\
      p.ranking = [...team].sort((a, b) => p.scores[b] - p.scores[a] || load[a] - load[b]);\n\
      load[p.ranking[0]]++;\n\
    }\n\
    showPlan(parts);\n\
\n\
    setPhase(\"The team is working.\");\n\
    const done = {}, running = {};\n\
    for (const p of parts) running[p.id] = (async () => {\n\
      await Promise.all(p.depends_on.map(d => running[d]));\n\
      done[p.id] = await doPart(job, p, done);\n\
      showPart(p, done[p.id]);\n\
    })();\n\
    const failed = (await Promise.allSettled(Object.values(running))).find(x => x.status === \"rejected\");\n\
    if (failed) throw failed.reason;\n\
\n\
    setPhase(AI[lead].name + \" is putting the result together.\");\n\
    final = await assemble(job, parts, done);\n\
    $(\"final\").innerHTML = markdown(final);\n\
    $(\"result\").hidden = false;\n\
    setPhase(\"Done.\");\n\
    const notSaved = \"Not saved: use Copy.\";\n\
    api(\"/save\", {text: final}).then(r => { $(\"saved\").textContent = r.file ? \"Saved to \" + r.file : notSaved }).catch(() => { $(\"saved\").textContent = notSaved });\n\
  } catch (e) {\n\
    setPhase((e.message[0].toUpperCase() + e.message.slice(1)).replace(/\\.?$/, \".\"));\n\
    $(\"status\").className = \"err\";\n\
  } finally {\n\
    controller.abort();\n\
    $(\"start\").disabled = false;\n\
    $(\"stop\").hidden = true;\n\
  }\n\
}\n\
$(\"start\").onclick = start;\n\
$(\"stop\").onclick = () => controller.abort();\n\
$(\"copy\").onclick = async () => {\n\
  try { await navigator.clipboard.writeText(final); $(\"copy\").textContent = \"Copied\" } catch { $(\"copy\").textContent = \"Copy failed\" }\n\
  setTimeout(() => { $(\"copy\").textContent = \"Copy\" }, 2000);\n\
};\n\
</script></body></html>\n\
";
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
