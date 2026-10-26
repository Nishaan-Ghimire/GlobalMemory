// Explicitly sandbox-only. Admin access creates/removes synthetic test accounts;
// all product operations below use normal user sessions or scoped credentials.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
const project = 'xluihkgauxhelosikwca';
const endpoint = 'https://sandbox.globalmemory.io/mcp';
const keys = JSON.parse(execFileSync('supabase', ['projects', 'api-keys', '--project-ref', project, '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }));
const key = keys.find(k => k.name === 'anon')?.api_key;
const adminKey = keys.find(k => k.name === 'service_role')?.api_key;
if (!key || !adminKey) throw new Error('Sandbox API keys unavailable');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(`https://${project}.supabase.co`, adminKey, options);
const users = [], workspaces = [];
let stage = 'configuration';
const unwrap = ({data,error}) => { if(error) throw new Error('Sandbox operation failed'); return data; };
async function mcp(secret, method, params = {}, id = 1) {
  const response = await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version':'2025-11-25' }, body: JSON.stringify({jsonrpc:'2.0',id,method,params}), signal: AbortSignal.timeout(20000) });
  return { status: response.status, body: await response.json() };
}
try {
  const clients = [];
  for (let i=0;i<2;i++) {
    stage = `synthetic account ${i+1}`;
    const email = `sandbox-smoke-${randomBytes(8).toString('hex')}@example.invalid`;
    const password = randomBytes(32).toString('base64url');
    const created = unwrap(await admin.auth.admin.createUser({email,password,email_confirm:true}));
    users.push(created.user.id);
    const db = createClient(`https://${project}.supabase.co`, key, options);
    unwrap(await db.auth.signInWithPassword({email,password}));
    const workspace = unwrap(await db.from('workspace').select('id').single());
    workspaces.push(workspace.id); clients.push(db);
  }
  const [a,b] = clients, [workspace] = workspaces;
  stage = 'confirmed memory and workspace isolation';
  const memory = unwrap(await a.rpc('memory_write',{p_workspace_id:workspace,p_operation:'create',p_input:{type:'preference',content:'Sandbox synthetic preference: use concise TypeScript examples.',status:'confirmed'}}));
  assert.equal(unwrap(await b.from('memory').select('id').eq('id',memory.id)).length,0);
  const credential = async (db,ws,name,permission) => unwrap(await db.rpc('create_connection',{p_workspace_id:ws,p_name:name,p_project_id:null,p_permission:permission}));
  const writer = await credential(a,workspace,'Sandbox smoke writer','read_write');
  const reader = await credential(a,workspace,'Sandbox smoke reader','read');
  const other = await credential(b,workspaces[1],'Sandbox other workspace','read');
  stage = 'hosted MCP initialization and discovery';
  const init = await mcp(reader.secret,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'sandbox-smoke',version:'1.0.0'}});
  assert.equal(init.status,200); assert.ok(init.body.result);
  const list = await mcp(reader.secret,'tools/list');
  assert.equal(list.body.result.tools.length,6);
  stage = 'shared retrieval and cross-workspace denial';
  const read = await mcp(reader.secret,'tools/call',{name:'get_memory',arguments:{memoryId:memory.id}});
  assert.equal(read.body.result.isError,undefined);
  assert.ok(JSON.stringify(read.body.result).includes('concise TypeScript'));
  const isolated = await mcp(other.secret,'tools/call',{name:'get_memory',arguments:{memoryId:memory.id}});
  assert.equal(isolated.body.result.isError,true);
  stage = 'read-only write denial and proposed writes';
  const input = {type:'fact',content:'Sandbox synthetic proposal for smoke verification.',reviewReason:'ambiguous'};
  const denied = await mcp(reader.secret,'tools/call',{name:'save_memory',arguments:input});
  assert.equal(denied.body.result.isError,true);
  const saved = await mcp(writer.secret,'tools/call',{name:'save_memory',arguments:input});
  assert.notEqual(saved.body.result.isError,true);
  const proposed = unwrap(await a.from('memory').select('id,status,version').eq('content',input.content).single());
  assert.equal(proposed.status,'proposed');
  stage = 'review and second connection retrieval';
  unwrap(await a.rpc('memory_write',{p_workspace_id:workspace,p_memory_id:proposed.id,p_expected_version:proposed.version,p_operation:'update',p_input:{status:'confirmed'}}));
  const shared = await mcp(reader.secret,'tools/call',{name:'search_memory',arguments:{query:'Sandbox synthetic proposal'}});
  assert.ok(JSON.stringify(shared.body.result).includes(input.content));
  stage = 'workspace review configuration';
  assert.equal(unwrap(await a.from('workspace').select('memory_review_mode').eq('id',workspace).single()).memory_review_mode,'review_sensitive');
  const routine = {type:'preference',content:'Use short paragraphs for synthetic examples.'};
  const resultMemory = result => result.body.result.structuredContent ?? JSON.parse(result.body.result.content[0].text);
  assert.equal(resultMemory(await mcp(writer.secret,'tools/call',{name:'save_memory',arguments:routine})).status,'confirmed');
  unwrap(await a.rpc('configure_workspace',{p_workspace_id:workspace,p_name:'Synthetic smoke workspace',p_memory_review_mode:'review_all'}));
  assert.equal(resultMemory(await mcp(writer.secret,'tools/call',{name:'save_memory',arguments:routine})).status,'proposed');
  unwrap(await a.rpc('configure_workspace',{p_workspace_id:workspace,p_name:'Synthetic smoke workspace',p_memory_review_mode:'accept_all'}));
  assert.equal(resultMemory(await mcp(writer.secret,'tools/call',{name:'save_memory',arguments:input})).status,'confirmed');
    stage = 'immediate revocation';
  unwrap(await a.rpc('revoke_connection',{p_workspace_id:workspace,p_connection_id:writer.connection.id}));
  assert.equal((await mcp(writer.secret,'tools/list')).status,401);
  console.log('PASS: sandbox Auth sessions, workspace isolation, six hosted MCP tools, shared retrieval, proposed writes, all three review modes, read-only denial and revocation.');
} catch {
  console.error(`FAIL: ${stage}. No credentials or memory payloads logged.`); process.exitCode=1;
} finally {
  let cleanupFailed = false;
  for(const id of workspaces) if((await admin.from('workspace').delete().eq('id',id)).error) cleanupFailed=true;
  for(const id of users) if((await admin.auth.admin.deleteUser(id)).error) cleanupFailed=true;
  if(cleanupFailed) {console.error('Synthetic sandbox cleanup needs operator review.');process.exitCode=1;}
  else console.log('Synthetic accounts and workspaces removed.');
}
