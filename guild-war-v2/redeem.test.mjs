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

import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {saveScan} from "../redeem/d1.mjs";

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL("../redeem/001_shadow.sql", import.meta.url),"utf8"));
  const db = {
    prepare: query => ({bind: (...args) => () => {
      const values = Object.fromEntries(args.map((x,i)=>["?"+(i+1),x]));
      const statement = sql.prepare(query);
      return query.includes("?1") ? statement.run(values) : statement.run(...args);
    }}),
    async batch(statements) {
      sql.exec("BEGIN");
      try { statements.forEach(run=>run()); sql.exec("COMMIT"); }
      catch (error) { sql.exec("ROLLBACK"); throw error; }
    }
  };
  return {db, get: query=>sql.prepare(query).get()};
}

test("baseline, replay, failures, state changes and atomic rollback",async t=>{
  const {db,get}=fixture(t);
  const rows=parseYar(feed);
  const scan=(day,items,error)=>saveScan(db,"yar","2026-12-"+day+"T00:00:00Z",items,error);
  await scan(10,[],"http_429");
  await scan(11,rows);
  await scan(12,rows);
  assert.equal(get("select count(*) n from pom_evidence where baseline=1 and last_changed=first_seen").n,1);
  await scan(13,[],"http_429");
  await scan(12,rows);
  assert.equal(get("select failures from pom_sources").failures,1);
  const changed={...rows[0],state:"expired"};
  await assert.rejects(scan(14,[changed,{...changed,code:"!"}]));
  assert.equal(get("select state from pom_evidence").state,"active");
  await scan(15,[changed,{...rows[0],code:"NEW1234"}]);
  assert.equal(get("select failures from pom_sources").failures,0);
  assert.equal(get("select code from pom_evidence where baseline=0").code,"NEW1234");
  assert.equal(get("select state from pom_evidence where baseline=1").state,"expired");
});

test("disabled by default, no fallback to Guild War, optional YouTube and partial failure",async t=>{
  const {db,get}=fixture(t);
  let calls=0;
  const mock=async url=>{
    calls++;
    if(url==="https://codes.yar.gg/api/codes") return Response.json(feed);
    assert.equal(new URL(url).origin,"https://www.googleapis.com");
    const ch="UC"+new URL(url).searchParams.get("playlistId").slice(2);
    assert.ok(channels.includes(ch));
    return ch===channels[0]?new Response(null,{status:429}):Response.json(playlist(ch,"Gift code: AB123abc"));
  };
  const env={REDEEM_DB:db};
  await runMonitor(env,mock);
  env.REDEEM_MODE="shadow";
  await assert.rejects(runMonitor({...env,GUILD_WAR_DB:db},mock),/missing_dedicated/);
  assert.equal(calls,0);
  await runMonitor(env,mock);
  assert.equal(calls,1);
  await assert.rejects(runMonitor({...env,YOUTUBE_API_KEY:"pilot"},mock),new RegExp(channels[0]+"$"));
  assert.equal(calls,7);
  assert.equal(get("select count(*) n from pom_evidence").n,5);
  assert.equal(get("select last_error from pom_sources where failures=1").last_error,"http_429");
});

import worker from "../redeem/worker.mjs";

test("dedicated cron ignores other schedules and only contacts yar.gg", async t => {
  const {db, get} = fixture(t);
  const env = { REDEEM_DB: db, REDEEM_MODE: "shadow", YOUTUBE_API_KEY: "unused" };
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    calls.push(url);
    return Response.json(feed);
  });
  const cron = "7,37 * * * *";
  await worker.scheduled({ cron: "0 11 * * FRI" }, env);
  await worker.scheduled({ cron }, { ...env, REDEEM_MODE: "off" });
  assert.equal(calls.length, 0);
  await worker.scheduled({ cron }, env);
  assert.deepEqual(calls, ["https://codes.yar.gg/api/codes"]);
  assert.equal(get("select count(*) n from pom_evidence").n, 1);
  assert.equal(worker.fetch, undefined);
});

test("manual redirects and provider challenges fail without importing HTML", async t => {
  const {db, get} = fixture(t);
  const env = { REDEEM_DB: db, REDEEM_MODE: "shadow" };
  await assert.rejects(runMonitor(env, async (_, options) => {
    assert.equal(options.redirect, "manual");
    return new Response("Verify", { status: 403, headers: { "cf-mitigated": "challenge" } });
  }), /Failed scans: yar/);
  assert.equal(get("select last_error from pom_sources").last_error, "provider_challenge");
  assert.equal(get("select count(*) n from pom_evidence").n, 0);
});
