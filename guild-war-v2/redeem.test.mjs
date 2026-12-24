import {test} from "node:test";
import assert from "node:assert/strict";
import {parseVideos, parseYar, runMonitor, channels} from "../redeem/monitor.mjs";
const sample = {code:"AB123abc", addedAt:"2026-12-01T00:00:00Z"};
const feed = {active:[sample, sample], expired:[]};
const playlist = (id, description) => ({items:[{snippet:{channelId:id,
  resourceId:{videoId:"abcdefghijk"},title:"WWM",publishedAt:sample.addedAt,description}}]});

test("normalize and reject unreliable snapshots", () => {
  assert.deepEqual(parseYar(feed).map(r=>r.code),["AB123ABC"]);
  for (const data of [{}, {...feed,active:[]}, {...feed,expired:[sample]},
      {...feed,maintenance:{active:true}}]) assert.throws(()=>parseYar(data));
});
test("only contextual YouTube matches and never verified automatically", () => {
  const v = playlist(channels[0],"Gift code: ab123abc. My code AB123ABC. Redeem code 123456789");
  const rows = parseVideos(v,channels[0]);
  assert.equal(rows.length,1);
  assert.equal(rows[0].state,"candidate");
  assert.throws(()=>parseVideos(v,channels[1]));
  v.items[0].snippet.title="different game";
  assert.deepEqual(parseVideos(v,channels[0]),[]);
});
test("disabled by default, isolated failures, no Discord requests",async()=>{
  const calls=[];
  const env={SUPABASE_URL:"https://test.supabase.co", SUPABASE_SECRET_KEY:"secret",YOUTUBE_API_KEY:"pilot"};
  const mock=async (url,opts)=>{
    calls.push(url);
    if (url.startsWith("https://codes.yar.gg/")) return Response.json(feed);
    if (url.startsWith("https://www.googleapis.com/")) {
      const ch="UC"+new URL(url).searchParams.get("playlistId").slice(2);
      assert.ok(channels.includes(ch));
      return ch===channels[0]?new Response(null,{status:429}):Response.json(playlist(ch,"Gift code: AB123abc"));
    }
    assert.equal(url,env.SUPABASE_URL+"/rest/v1/rpc/pom_scan");
    const b=JSON.parse(opts.body);
    assert.equal(b.failure,b.source_id===channels[0]?"http_429":null);
    assert.equal(b.rows_in.length,b.failure?0:1);
    return new Response(null,{status:204});
  };
  await runMonitor(env,mock);
  assert.equal(calls.length,0);
  await assert.rejects(runMonitor({...env,REDEEM_MODE:"shadow"},mock),new RegExp(channels[0]+"$"));
  assert.equal(calls.length,12);
});
