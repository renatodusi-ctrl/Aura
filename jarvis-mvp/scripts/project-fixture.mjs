import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// Isolated browser/HTTP fixture: no real credentials, providers, repositories or database.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "aura-project-ui-"));
const app = path.resolve(import.meta.dirname, "..");
for (const name of fs.readdirSync(app)) {
  if (["server", "assets"].includes(name) || /\.(?:js|css|html)$/.test(name)) fs.cpSync(path.join(app, name), path.join(root, name), { recursive: true });
}
const projectsRoot = path.join(root, "projects");
const accounts = [
  { id: "pessoal", label: "Pessoal", login: "fixture-personal", repo: "Personal/Aura" },
  { id: "fusion", label: "Fusion", login: "fixture-fusion", repo: "Fusion/project" },
  { id: "claro", label: "Claro", login: "fixture-claro", repo: "Claro/project" }
].map(account => ({ ...account, root: path.join(projectsRoot, account.label) }));
for (const account of accounts) {
  fs.mkdirSync(account.root, { recursive: true });
  for (const args of [["init", account.root], ["-C", account.root, "remote", "add", "origin", `https://github.com/${account.repo}.git`]]) {
    const result = spawnSync("git", args, { encoding: "utf8" });
    if (result.status) throw new Error("Could not initialize fixture repository.");
  }
}
const bin = path.join(root, "bin");
fs.mkdirSync(bin);
const program = path.join(bin, "cli.mjs");
fs.writeFileSync(program, `import readline from 'node:readline';
const [tool,...args]=process.argv.slice(2);
if(tool==='gh'&&args[0]==='auth'&&args[1]==='token'){
 const login=args[args.indexOf('--user')+1];
 if(['fixture-fusion','fixture-claro'].includes(login)){console.log(login);process.exit(0);}process.exit(1);
}
if(tool==='grok'){
 if(args[0]==='--version'){console.log('Grok fixture');process.exit(0);}
 const format=args[args.indexOf('--output-format')+1];
 if(format==='json'&&args.includes('--model')&&args.includes('--tools')&&args[args.indexOf('--tools')+1]===''&&args.includes('dontAsk')&&!args.includes('--json-schema')){
   const input=(await import('node:fs')).readFileSync(args[args.indexOf('--prompt-file')+1],'utf8');
   if(input.includes('fixture-fail')){console.error('stderr diagnostic');process.exit(7);}
   if(input.includes('fixture-log')){console.log('stack diagnostic');process.exit(0);}
   console.log(JSON.stringify({text:'Grok fixture'}));process.exit(0);
 }
 if(format==='json'&&args.includes('--json-schema')){
   console.log(JSON.stringify({structuredOutput:{findings:['Grok JSON'],risks:[],open_questions:[],recommendation:'revisar',confidence:'medium'}}));process.exit(0);
 }
 console.error('Invalid format');process.exit(2);
}
if(tool==='claude'){
 if(args[0]==='--version'){console.log('Claude fake');process.exit(0);}
 const input=(await import('node:fs')).readFileSync(0,'utf8');
 if(!args.includes('--print')||!args.includes('--tools')||args[args.indexOf('--tools')+1]!==''||!args.includes('--strict-mcp-config')||!args.includes('--no-session-persistence')||!input)process.exit(2);
 if(input.includes('fixture-claude-fail'))process.exit(1);
 const result=JSON.stringify({findings:['Claude avaliou'],risks:[],open_questions:[],recommendation:'Recomendação Claude',confidence:'high'});
 console.log(JSON.stringify({type:'result',result,usage:{input_tokens:50,output_tokens:12},total_cost_usd:0.12,modelUsage:{'claude-alpha':{inputTokens:40,outputTokens:10,costUSD:0.1},'claude-beta':{inputTokens:10,outputTokens:2,costUSD:0.02}}}));process.exit(0);
}
if(tool==='openrouter'&&args[0]==='version'){console.log('proxy fixture');process.exit(0);}
if(tool==='openrouter'){
 const input=(await import('node:fs')).readFileSync(0,'utf8');
 if(args[0]!=='code'||!args.includes('--print')||!args.includes('--tools')||!args.includes('json')||!input)process.exit(2);
 if(input.includes('fixture-help')){console.log('Usage: openrouter [command]');process.exit(0);}
 const result=args.includes('--model')?'Resposta do proxy':JSON.stringify({findings:['router'],risks:[],open_questions:[],recommendation:'revisar',confidence:'high'});
 console.log('Executing claude command');
 console.log(JSON.stringify({type:'result',result,is_error:false}));process.exit(0);
}
if(tool==='codex'&&args[0]==='--version'){console.log('codex-cli fixture');process.exit(0);}
if(tool==='gemini'&&args[0]==='--version'){console.log('gemini fixture');process.exit(0);}
if(tool==='gemini'&&args[0]==='-p'&&args[1].includes("fixture-stale")){
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(${JSON.stringify(path.join(root, "data", "aura.sqlite"))});
 process.on('SIGTERM',()=>{});
 db.prepare("UPDATE jobs SET updated_at=datetime('now','-11 minutes') WHERE status='running' AND goal='fixture-stale'").run();
 db.close();
 setTimeout(()=>process.exit(9),25000);
 await new Promise(()=>{});
}
if(tool==='gemini'&&args[0]==='-p'){
 console.log(JSON.stringify({findings:['fixture finding'],risks:[],open_questions:[],recommendation:'revisar',confidence:'high'}));process.exit(0);
}
if(tool==='gemini'&&args[0]==='-m'){
 if(!args.includes('plan')||!args.includes('-p')||args.some(a=>a.includes('private-job'))) process.exit(1);
 if(args[1]==='fixture-b'&&args.some(a=>a.includes('sem acesso'))){console.error('model not available');process.exit(3);}
 console.error('fixture diagnostics');
 console.log(JSON.stringify({response:'fixture reply '+args[1]}));process.exit(0);
}
if(tool==='codex'&&args[0]==='app-server'){
 const rl=readline.createInterface({input:process.stdin});
 rl.on('line',line=>{const m=JSON.parse(line);if(!m.id)return;
 const result=m.method==='thread/list'?{data:[{id:'fixture-thread',name:'Evolucao externa do Codex',cwd:${JSON.stringify(accounts[1].root)},updatedAt:1700000000}],nextCursor:null}:m.method==='thread/turns/list'?{data:[{status:'completed'}]}:{};
 console.log(JSON.stringify({id:m.id,result}));});
}else{process.exit(1);}
`);
for (const name of ["gh", "codex", "gemini", "grok", "openrouter", "claude"]) {
  if (process.platform === "win32") fs.writeFileSync(path.join(bin, `${name}.cmd`), `@"${process.execPath}" "${program}" ${name} %*\r\n`);
  else fs.writeFileSync(path.join(bin, name), `#!/bin/sh\nexec "${process.execPath}" "${program}" ${name} "$@"\n`, { mode: 0o700 });
}
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
process.env.AURA_CODEX_BIN = "codex";
process.env.AURA_GROK_BIN = "grok";
process.env.AURA_CHAT_MODELS_GROK = "grok-fixture";
process.env.AURA_CLAUDE_BIN = "claude";
process.env.AURA_GEMINI_BIN = "gemini";
process.env.AURA_OPENROUTER_BIN = "openrouter";
process.env.AURA_CHAT_MODELS_OPENROUTER = "vendor/model";
process.env.AURA_ENABLE_EXTERNAL_CHAT = "1";
process.env.AURA_CHAT_MODELS_GEMINI = "fixture-a,fixture-b";
for (const key of Object.keys(process.env)) if (/(?:TOKEN|API_KEY)$/.test(key)) delete process.env[key];
const { config, ensureRuntime } = await import(pathToFileURL(path.join(root, "server/config.js")));
config.localReadRoots = [projectsRoot];
config.openaiApiKey = "";
config.geminiApiKey = "";
config.voiceProvider = "openai";
config.host = "127.0.0.1";
const requestedPort = Number(process.argv.find(arg => arg.startsWith("--port="))?.split("=")[1]);
if (requestedPort) config.port = requestedPort;
else {
  const reserve = net.createServer();
  await new Promise(resolve => reserve.listen(0, config.host, resolve));
  config.port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
}
ensureRuntime();
fs.writeFileSync(path.join(root, "data/project-accounts.json"), JSON.stringify({ accounts }));
const states = new Map();
globalThis.fetch = async (url, options = {}) => {
  const endpoint = new URL(url);
  if (endpoint.origin !== "https://api.github.com") throw new Error("Fixture blocks external access.");
  const login = options.headers.Authorization?.replace("Bearer ", "");
  const account = accounts.find(item => item.login === login && item.id !== "pessoal");
  if (!account) return new Response("{}", { status: 401 });
  if (endpoint.pathname === "/user") return Response.json({ login });
  const prefix = `/repos/${account.repo}`;
  if (!endpoint.pathname.startsWith(`${prefix}/`) && endpoint.pathname !== prefix) return new Response("{}", { status: 403 });
  if (endpoint.pathname === prefix) return Response.json({ permissions: { push: true } });
  const issue = number => ({ number, title: `Melhoria de teste ${number}`, body: `Descricao completa da issue ${number}`, state: states.get(`${account.repo}/${number}`) || "open", html_url: `https://github.com/${account.repo}/issues/${number}`, updated_at: "2026-09-09T12:00:00Z" });
  if (endpoint.pathname === `${prefix}/issues`) return Response.json([issue(7), issue(8)].filter(item => endpoint.searchParams.get("state") === "all" || item.state === endpoint.searchParams.get("state")));
  const number = Number(endpoint.pathname.split("/").at(-1));
  if (![7, 8].includes(number)) return new Response("{}", { status: 404 });
  if (options.method === "PATCH") states.set(`${account.repo}/${number}`, JSON.parse(options.body).state);
  return Response.json(issue(number));
};
const cleanup = () => { try { fs.rmSync(root, { recursive: true, force: true }); } finally { process.exit(0); } };
process.on("SIGTERM", cleanup);
process.on("SIGINT", cleanup);
await import(pathToFileURL(path.join(root, "server/index.js")));
