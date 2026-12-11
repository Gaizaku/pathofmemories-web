import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {memberRegistration} from './member-registration.mjs';
import {readApi} from './read-api.mjs';
import {GAME,ensureWeekend,slotOf,validSlots} from './weekend.mjs';
const clock=new Date('2026-09-08T10:00:00Z');
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['001_registration.sql','002_registration_claims.sql','009_weekend_registration.sql','013_war_schedule.sql'])sql.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
 sql.exec(`INSERT INTO games VALUES ('${GAME}','WWM'); INSERT INTO players (game_id,id,character_name,nickname) VALUES ('${GAME}','p1','Hero','Golf'); INSERT INTO weapons VALUES ('${GAME}','w1','Sword'),('${GAME}','w2','Spear'); INSERT INTO loadouts (game_id,id,player_id,role,main_weapon_id,sub_weapon_id) VALUES ('${GAME}','l1','p1','DPS','w1','w2');`);
 const db={prepare(query){return {bind(...args){return {all:async()=>({results:sql.prepare(query).all(...args)}),run:async()=>({meta:sql.prepare(query).run(...args)}),first:async()=>sql.prepare(query).get(...args)};}};},async batch(statements){sql.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const env={GUILD_WAR_DB:db};
 const post=async(action,body,origin='https://example.com')=>{
  if(action==='save'&&!Object.hasOwn(body,'scheduleVersion'))body={...body,scheduleVersion:(await ensureWeekend(db,clock)).scheduleVersion};
  return memberRegistration(new Request('https://example.com/api/v2/games/'+GAME+'/member-registration/'+action,{method:'POST',headers:{Origin:origin},body:JSON.stringify(body)}),env,clock);
 };
 return {sql,db,env,post};
}
test('weekends contain exactly four rounds each; normalization preserves IDs and history',async()=>{
 const f=fixture();try{
 f.sql.exec(`INSERT INTO events VALUES ('${GAME}','legacy','2026-09-12T20:05:00+07:00','2026-09-12','2026-09-07','Matching','open',30);`);
 const a=await ensureWeekend(f.db,new Date('2026-09-08T10:00:00Z'));
 assert.equal(a.events.length,8);assert.deepEqual(a.events.slice(0,4).map(e=>e.war_type),['League','Rank','Rank','Rank']);assert.equal(a.events[1].id,'legacy');assert.equal(slotOf(a.events[1]),'6:2');
 await ensureWeekend(f.db,new Date('2026-09-08T10:00:00Z'));assert.equal(f.sql.prepare('SELECT count(*) AS n FROM events').get().n,8);
 }finally{f.sql.close();}
});
test('saves a whole week, remembers exact slots, rejects stale writes, and withdrawals beat regulars',async()=>{
 const f=fixture();try{
 const {events,weekStart}=await ensureWeekend(f.db,clock);
 const selected=events.filter(e=>new Date(e.starts_at)>clock).slice(0,2).map(e=>e.id);
 const body={playerId:'p1',weekStart,selected,loadoutIds:['l1'],preferredRole:'DPS',preferredTeam:'ATTACK_1',note:'Hello',regular:true,revision:0};
 const save=await f.post('save',body);assert.equal(save.status,200);const claim=await save.json();
 assert.equal(f.sql.prepare("SELECT count(*) AS n FROM attendance_choices WHERE status='attending'").get().n,selected.length);
 assert.equal((await f.post('save',body)).status,409);
 const loaded=await (await f.post('lookup',{playerId:'p1',token:claim.token})).json();assert.deepEqual(loaded.selected,selected);assert.deepEqual(loaded.regularSlots,selected);
 const update=await f.post('save',{...body,token:claim.token,revision:1,selected:[],regular:true,regularSlots:selected});assert.equal(update.status,200);
 const temporary=await (await f.post('lookup',{playerId:'p1',token:claim.token})).json();assert.deepEqual(temporary.selected,[]);assert.deepEqual(temporary.regularSlots,selected);
 assert.equal((await f.post('save',{...body,token:claim.token,revision:1})).status,409);
 assert.equal(f.sql.prepare("SELECT count(*) AS n FROM attendance_choices WHERE status='attending'").get().n,0);
 const e=events.find(e=>selected.includes(e.id));f.sql.prepare('DELETE FROM attendance_choices').run();f.sql.prepare('UPDATE member_preferences SET regular=1,slots_json=?').run(JSON.stringify([slotOf(e)]));
 const url='https://example.com/api/v2/games/'+GAME+'/war/events/'+e.id+'/registrations';
 const roster=await (await readApi(new Request(url),f.env)).json();assert.equal(roster.registrations[0].attendance_status,'expected');assert.equal(roster.registrations[0].loadouts[0].id,'l1');
 f.sql.prepare('INSERT INTO attendance_choices (game_id,event_id,player_id,status,updated_at,updated_by) VALUES (?,?,?,?,?,?)').run(GAME,e.id,'p1','unavailable','now','member');
 assert.equal((await (await readApi(new Request(url),f.env)).json()).registrations.length,0);
 }finally{f.sql.close();}
});
test('uses organizer regular rules for member defaults and team expectations',async()=>{
 const f=fixture();try{
  const {events,weekStart}=await ensureWeekend(f.db,clock);
  f.sql.exec("INSERT INTO regular_rules (game_id,player_id,enabled) VALUES ('where-winds-meet','p1',1); INSERT INTO regular_slots (game_id,player_id,weekday,war_type) VALUES ('where-winds-meet','p1',6,'Matching');");
  const lookup=await f.post('lookup',{playerId:'p1'});assert.equal(lookup.status,200);
  const profile=await lookup.json();
  const expected=events.filter(e=>e.local_date==='2026-09-12'&&e.round_number>1).map(e=>e.id);
  assert.equal(profile.regular,true);assert.deepEqual(profile.regularSlots,expected);assert.deepEqual(profile.selected,expected);
  const roster=await (await readApi(new Request('https://example.com/api/v2/games/where-winds-meet/war/events/'+expected[0]+'/registrations'),f.env)).json();
  assert.equal(roster.registrations[0].player_id,'p1');assert.equal(roster.registrations[0].attendance_status,'expected');
  const saved=await f.post('save',{playerId:'p1',weekStart,selected:expected,regularSlots:expected,loadoutIds:['l1'],preferredRole:'DPS',preferredTeam:'',note:'',regular:true,revision:profile.revision});
  assert.equal(saved.status,200);
  assert.deepEqual(f.sql.prepare("SELECT weekday,war_type FROM regular_slots WHERE player_id='p1'").all().map(row=>({weekday:row.weekday,war_type:row.war_type})),[{weekday:6,war_type:'Matching'}]);
 }finally{f.sql.close();}
});
test('rejects invalid slots and cross-origin changes',async()=>{
 assert.equal(validSlots(['6:2','6:3','0:4']),true);assert.equal(validSlots(['6:2','6:2']),false);assert.equal(validSlots(['5:1']),false);
 const f=fixture();try{assert.equal((await f.post('save',{},'https://evil.example')).status,403);}finally{f.sql.close();}
});
test('allows a member to be opened and updated from another device',async()=>{
 const f=fixture();try{
  const {events,weekStart}=await ensureWeekend(f.db,clock);
  const selected=[events[0].id];
  const body={playerId:'p1',weekStart,selected,loadoutIds:['l1'],preferredRole:'DPS',preferredTeam:'ATTACK_1',note:'',regular:false,revision:0};
  assert.equal((await f.post('save',body)).status,200);
  const lookup=await f.post('lookup',{playerId:'p1'});assert.equal(lookup.status,200);
  const profile=await lookup.json();assert.equal(profile.revision,1);
  assert.equal((await f.post('save',{...body,selected:[],revision:profile.revision})).status,200);
 }finally{f.sql.close();}
});
test('carries a member note into a new week without overriding a current-week cleared note',async()=>{
 const f=fixture();try{
  const {events}=await ensureWeekend(f.db,clock);
  f.sql.prepare('INSERT INTO events (game_id,id,starts_at,local_date,week_start,war_type,status,capacity) VALUES (?,?,?,?,?,?,?,?)').run(GAME,'previous-week','2026-09-05T19:30:00+07:00','2026-09-05','2026-08-31','League','closed',30);
  f.sql.prepare('INSERT INTO attendance_choices (game_id,event_id,player_id,status,note,updated_at,updated_by) VALUES (?,?,?,?,?,?,?)').run(GAME,'previous-week','p1','attending','Please keep me in mind','2026-09-05T12:00:00.000Z','member');
  f.sql.prepare('INSERT INTO attendance_choices (game_id,event_id,player_id,status,note,updated_at,updated_by) VALUES (?,?,?,?,?,?,?)').run(GAME,events[0].id,'p1','attending','','2026-09-08T10:00:00.000Z','organizer');
  const initial=await (await f.post('lookup',{playerId:'p1'})).json();
  assert.equal(initial.note,'Please keep me in mind');
  f.sql.prepare('INSERT INTO attendance_choices (game_id,event_id,player_id,status,note,updated_at,updated_by) VALUES (?,?,?,?,?,?,?)').run(GAME,events[1].id,'p1','attending','','2026-09-08T11:00:00.000Z','member');
  const cleared=await (await f.post('lookup',{playerId:'p1'})).json();
  assert.equal(cleared.note,'');
 }finally{f.sql.close();}
});
test('adds a loadout for an imported player before any registration profile exists',async()=>{
 const f=fixture();try{
  const created=await f.post('loadout',{playerId:'p1',role:'Tank',mainWeapon:'w1',subWeapon:'w2'});
  assert.equal(created.status,201);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM loadouts WHERE player_id=? AND active=1').get('p1').n,2);
 }finally{f.sql.close();}
});
test('deactivates only the selected player’s active loadout',async()=>{
 const f=fixture();try{
  const deleted=await f.post('loadout/delete',{playerId:'p1',loadoutId:'l1'});
  assert.equal(deleted.status,200);
  assert.equal(f.sql.prepare("SELECT active FROM loadouts WHERE id='l1'").get().active,0);
  assert.equal((await f.post('loadout/delete',{playerId:'p1',loadoutId:'l1'})).status,404);
 }finally{f.sql.close();}
});
test('allows editing a legacy role when its old loadout is no longer available',async()=>{
 const f=fixture();try{
  const {events,weekStart}=await ensureWeekend(f.db,clock);
  const body={playerId:'p1',weekStart,selected:[events[0].id],loadoutIds:[],preferredRole:'DPS',preferredTeam:'',note:'',regular:false,revision:0};
  assert.equal((await f.post('save',body)).status,200);
 }finally{f.sql.close();}
});
test('normalizes the old ANY role and team values while saving',async()=>{
 const f=fixture();try{
  const {events,weekStart}=await ensureWeekend(f.db,clock);
  const body={playerId:'p1',weekStart,selected:[events[0].id],loadoutIds:['l1'],preferredRole:'ANY',preferredTeam:'ANY',note:'legacy',regular:false,revision:0};
  assert.equal((await f.post('save',body)).status,200);
  const lookup=await (await f.post('lookup',{playerId:'p1'})).json();
  assert.equal(lookup.preferredRole,'');assert.equal(lookup.preferredTeam,'');
 }finally{f.sql.close();}
});
test('allows regular schedule edits after the current week closes',async()=>{
 const f=fixture(),late=new Date('2026-09-13T15:00:00Z');try{
  await ensureWeekend(f.db,clock);
  const {events,weekStart,scheduleVersion}=await ensureWeekend(f.db,late);
  const body={playerId:'p1',weekStart,scheduleVersion,selected:[],regularSlots:[events[0].id,events[4].id],loadoutIds:['l1'],preferredRole:'DPS',preferredTeam:'',note:'',regular:true,revision:0};
  assert.equal((await memberRegistration(new Request('https://example.com/api/v2/games/'+GAME+'/member-registration/save',{method:'POST',headers:{Origin:'https://example.com'},body:JSON.stringify(body)}),f.env,late)).status,200);
 }finally{f.sql.close();}
});

test('catalog exposes the new fan and drum and saves both paired and mixed custom loadouts',async()=>{
 const f=fixture();try{
  const catalog=readFileSync(new URL('011_weapon_catalog.sql',import.meta.url),'utf8');
  f.sql.exec(catalog);f.sql.exec(catalog);
  const profile=await (await f.post('lookup',{playerId:'p1'})).json();
  assert.deepEqual(profile.weapons.filter(weapon=>['Willowbend Fan','Museflow Waist Drum'].includes(weapon.name)).map(weapon=>[weapon.id,weapon.name]).sort(),[['W021','Willowbend Fan'],['W022','Museflow Waist Drum']]);
  const pair=await f.post('loadout',{playerId:'p1',role:'Heal',mainWeapon:'W021',subWeapon:'W022'});
  assert.equal(pair.status,201);
  const mixed=await f.post('loadout',{playerId:'p1',role:'DPS',mainWeapon:'W022',subWeapon:'w1'});
  assert.equal(mixed.status,201);
  const builds=(await (await f.post('lookup',{playerId:'p1'})).json()).loadouts;
  assert.ok(builds.some(build=>build.main_weapon_name==='Willowbend Fan'&&build.sub_weapon_name==='Museflow Waist Drum'));
  assert.ok(builds.some(build=>build.main_weapon_name==='Museflow Waist Drum'&&build.sub_weapon_name==='Sword'));
  assert.ok(builds.some(build=>build.id==='l1'&&build.main_weapon_name==='Sword'&&build.sub_weapon_name==='Spear'));
 }finally{f.sql.close();}
});

test('catalog exposes both new spears and saves paired and mixed loadouts',async()=>{
 const f=fixture();try{
  f.sql.exec(readFileSync(new URL('011_weapon_catalog.sql',import.meta.url),'utf8'));
  const profile=await (await f.post('lookup',{playerId:'p1'})).json();
  assert.deepEqual(profile.weapons.filter(weapon=>['W023','W024'].includes(weapon.id)).map(weapon=>[weapon.id,weapon.name]).sort(),[['W023','Trialedge Spear'],['W024','Peakwane Spear']]);
  assert.equal((await f.post('loadout',{playerId:'p1',role:'DPS',mainWeapon:'W023',subWeapon:'W024'})).status,201);
  assert.equal((await f.post('loadout',{playerId:'p1',role:'DPS',mainWeapon:'w1',subWeapon:'W023'})).status,201);
  assert.equal((await f.post('loadout',{playerId:'p1',role:'DPS',mainWeapon:'W024',subWeapon:'w1'})).status,201);
 }finally{f.sql.close();}
});
