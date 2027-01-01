import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {gearGuideApi} from "./gear-guide.mjs";

const origin = "https://example.org";
const guild = "100000000000000001", channel = "100000000000000002", message = "100000000000000003";
const post = {channel,name:"gear",body:"Hello",revision:0};
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(()=>db.close());
  for (const file of ["004_organizer_auth.sql","014_gear_guide.sql","014_gear_guide.sql"])
    db.exec(readFileSync(new URL(file,import.meta.url),"utf8"));
  db.exec("INSERT INTO organizers VALUES ('1','Organizer',1,'2026')");
  db.prepare("INSERT INTO organizer_sessions VALUES (?,'1','2099','2026')").run(createHash("sha256").update("ok").digest("hex"));
  const env = {DISCORD_CHANNEL_ID:"200000000000000001",DISCORD_BOT_TOKEN:"mock",DISCORD_CLIENT_ID:"300000000000000001",
    GUILD_WAR_DB:{prepare:sql=>({bind:(...args)=>({
      first:()=>db.prepare(sql).get(...args),
      all:()=>({results:db.prepare(sql).all(...args)}),
      run:()=>({meta:db.prepare(sql).run(...args)}),
    })})}};
  const calls = [];
  const state = {guild,status:200};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    if (options.method === "GET") {
      if (url.includes("/messages?")) return Response.json([{author:{id:env.DISCORD_CLIENT_ID},id:message,embeds:calls[0].data.embeds}]);
      return Response.json({id:channel,guild_id:url.endsWith(channel)?state.guild:guild,name:"gear",type:0});
    }
    calls.push({url,method:options.method,data:JSON.parse(options.body)});
    if (state.status === 0) throw Error("timeout");
    return Response.json({id:message},{status:state.status});
  });
  const send = (method,body,cookie="ok",site=origin,suffix="") => gearGuideApi(new Request(origin+"/api/discord/gear-guide"+suffix,
    {method,headers:{Origin:site,Cookie:"pom_organizer_session="+cookie},body:JSON.stringify(body)}),env);
  return {send,calls,state,db};
}

test("guide requires organizer, same origin, separate channel and matching guild",async t=>{
  const {send,calls,state} = fixture(t);
  assert.equal((await send("GET",undefined,"bad")).status,401);
  assert.equal((await send("POST",post,"ok","https://other.org")).status,403);
  assert.equal((await send("POST",{...post,channel:"200000000000000001"})).status,400);
  assert.equal((await send("POST",{...post,body:"x".repeat(4097)})).status,400);
  state.guild="400000000000000001";
  assert.equal((await send("POST",post)).status,400);
  assert.equal(calls.length,0);
});

test("guide publishes once, edits original only, and rejects stale writes",async t=>{
  const {send,calls,state} = fixture(t);
  const initial = await (await send("GET")).json();
  assert.ok(initial.body.endsWith("*ของจะเทพไม่เทพไม่รู้* แต่ทำไปก่อน555"));
  assert.ok(initial.body.length < 4096);
  const room = await (await send("GET",undefined,"ok",origin,"?channel="+channel)).json();
  assert.equal(room.name,"gear");
  const saved = await (await send("POST",{...post,body:initial.body})).json();
  assert.equal(saved.url,"https://discord.com/channels/"+guild+"/"+channel+"/"+message);
  assert.equal(calls[0].data.components[0].components.length,2);
  assert.deepEqual(calls[0].data.allowed_mentions,{parse:[]});
  assert.equal((await send("POST",post)).status,409);
  assert.equal((await send("PATCH",post)).status,409);
  const update = {revision:1,channel:"400000000000000001",body:"Updated"};
  assert.equal((await send("PATCH",update)).status,200);
  assert.equal(calls[1].url,"https://discord.com/api/v10/channels/"+channel+"/messages/"+message);
  assert.equal(calls[1].data.embeds[0].description,"Updated");
  state.status=404;
  assert.equal((await send("PATCH",{...update,revision:2,body:"Lost"})).status,502);
  assert.equal((await (await send("GET")).json()).body,"Updated");
  assert.deepEqual(calls.map(c=>c.method),["POST","PATCH","PATCH"]);
});

test("lost POST response recovers the original without sending twice",async t=>{
  const {send,calls,state,db}=fixture(t);
  state.status=0;
  assert.equal((await send("POST",post)).status,503);
  assert.equal((await send("POST",post)).status,409);
  db.exec("UPDATE discord_gear_guide SET locked_until=0");
  assert.equal((await (await send("POST",post)).json()).revision,1);
  assert.equal(calls.length,1);
});
