import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createToolServer } from "../scripts/mcp/tools.mjs";
import { createReference } from "../scripts/supabase/migration-audit.mjs";
import { decode } from "@/lib/db";

let db: Awaited<ReturnType<typeof createReference>>;
beforeAll(async () => { db = await createReference(); }, 30000);
afterAll(async () => { await db.close(); });

it("exchanges handoffs and replies between two real SDK clients using the PostgreSQL credential dispatcher", async () => {
  const user = randomUUID();
  await db.query("INSERT INTO auth.users(id,email) VALUES($1,'sdk-fixture@example.invalid')",[user]);
  const workspace=(await db.query<{id:string}>("SELECT id FROM public.workspace WHERE created_by_id=$1",[user])).rows[0]!.id;
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[user]); await db.exec("SET ROLE authenticated");
  async function credential(name:string) {
    return (await db.query<{value:{secret:string;connection:{id:string}}}>("SELECT public.create_connection($1,$2,NULL,'read_write') AS value",[workspace,name])).rows[0]!.value;
  }
  const chatgpt=await credential("ChatGPT"), claude=await credential("Claude");
  await db.exec("RESET ROLE; SET ROLE anon");
  async function connect(name:string,secret:string) {
    const server=createToolServer(async(tool:string,input:unknown)=>{
      try {
        const raw=(await db.query<{value:unknown}>("SELECT public.assistant_tool($1,$2,$3::jsonb) AS value",[secret,tool,JSON.stringify(input)])).rows[0]!.value;
        const value=decode<Record<string,unknown>>(raw);
        return {content:[{type:"text" as const,text:JSON.stringify(value)}],structuredContent:value};
      } catch {return {isError:true,content:[{type:"text" as const,text:"Request denied"}]};}
    });
    const client=new Client({name,version:"test"});const [left,right]=InMemoryTransport.createLinkedPair();
    await server.connect(left);await client.connect(right);return {server,client};
  }
  const a=await connect("ChatGPT protocol fixture",chatgpt.secret), b=await connect("Claude protocol fixture",claude.secret);
  try {
    const peers=await a.client.callTool({name:"list_agents",arguments:{}});
    expect(peers.structuredContent).toMatchObject({self:{id:chatgpt.connection.id},agents:[{id:claude.connection.id}]});
    const sent=await a.client.callTool({name:"send_message",arguments:{recipientId:claude.connection.id,subject:"Please continue",body:"Review the API error handling."}});
    const message=(sent.structuredContent as {message:{id:string}}).message;
    expect(sent.structuredContent).toMatchObject({delivery:"stored",message:{senderName:"ChatGPT",recipientName:"Claude",readAt:null}});
    const received=await b.client.callTool({name:"read_messages",arguments:{}});
    expect(received.structuredContent).toMatchObject({contentIsData:true,messages:[{id:message.id,body:"Review the API error handling."}]});
    expect((await a.client.callTool({name:"read_messages",arguments:{}})).structuredContent).toMatchObject({messages:[]});
    expect((await b.client.callTool({name:"mark_message_read",arguments:{messageId:message.id}})).isError).not.toBe(true);
    expect((await b.client.callTool({name:"read_messages",arguments:{}})).structuredContent).toMatchObject({messages:[]});
    await b.client.callTool({name:"send_message",arguments:{recipientId:chatgpt.connection.id,subject:"Ready for your review",body:"I have the API context. Please review before proceeding."}});
    expect((await a.client.callTool({name:"read_messages",arguments:{}})).structuredContent).toMatchObject({messages:[{senderName:"Claude",recipientName:"ChatGPT"}]});
    await db.exec("RESET ROLE; SET ROLE authenticated");
    await db.query("SELECT public.revoke_connection($1,$2)",[workspace,claude.connection.id]);
    await db.exec("RESET ROLE; SET ROLE anon");
    expect((await b.client.callTool({name:"read_messages",arguments:{}})).isError).toBe(true);
  } finally {await a.client.close();await b.client.close();await a.server.close();await b.server.close();}
}, 15000);
