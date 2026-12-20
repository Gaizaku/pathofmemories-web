import {useEffect,useRef,useState} from 'react';
import './GuildWarRegistration.css';
import {useGuildWarOverlay} from './GuildWarOverlay';
import {reconcileRegistrationRounds} from './GuildWarRegistrationSchedule';
type Player={id:string;character_name:string;nickname?:string;loadouts:Loadout[]};
type Loadout={id:string;role:string;main_weapon_name:string;sub_weapon_name:string};
type Round={id:string;starts_at:string;local_date:string;war_type:string;status:string;round_number:number;ends_at:string};
type Weapon={id:string;name:string};
const base='/api/v2/games/where-winds-meet';
const teamNames=[['','ทีมไหนก็ได้','Any team'],['ATTACK_1','บุก 1','Attack 1'],['ATTACK_2','บุก 2','Attack 2'],['ATTACK_3','บุก 3','Attack 3'],['DEFENSE_1','กัน 1','Defense 1'],['DEFENSE_2','กัน 2','Defense 2'],['FOREST','ป่า','Forest'],['STANDBY','สำรอง','Standby']];
const completionMessages=[
  ['เรียบร้อยแล้วน้า อย่าบิดกันล่ะ OwO','All set! Don’t bail on us, OwO'],
  ['บันทึกเสร็จแล้ว รอเล่นด้วยกันอยู่น้า','Saved! Looking forward to playing together.'],
  ['เสร็จแล้วครับ อาทิตย์นี้เตรียมวอร์กันมันส์ๆเลย','Done! Let’s get ready for an exciting War this week.'],
  ['บันทึกเรียบร้อย ไว้เจอกันตอนวอร์น้า >w<','Saved! See you at War, >w<'],
  ['กราบขอบพระคุณท่านผู้เจริญ ซึ่งมากไปด้วยสติปัญญา','Our deepest thanks to you, wise and noble one.']
] as const;
const weaponThai:Record<string,string>={
  'Nameless Sword':'ดาบไร้นาม','Strategic Sword':'ดาบเลือด','Infernal Twinblades':'ดาบคู่ปั่นๆ','Nameless Spear':'หอกไร้นาม','Heavenquaker Spear':'หอกเลือด','Stormbreaker Spear':'หอกแทงค์','Panacea Fan':'พัดฮิล','Inkwell Fan':'พัดดาเมจ','Vernal Umbrella':'ร่มยิง','Soulshade Umbrella':'ร่มฮิล','Everspring Umbrella':'ร่มปา','Mortal Rope Dart':'โซ่หนู','Unfettered Rope Dart':'โซ่ร่มปา','Skygrasp Rope Dart':'โซ่หมัด','Thundercry Blade':'ดาบโม่','Phalanxbane Blade':'ดาบโม่ถัง','Snowparting Blade':'ดาบถัง','Heavenwill Gauntlets':'หมัดชาร์จ','Skystrike Gauntlets':'หมัดเมา','Riven Twinblades':'ดาบคู่ตัดนํ้า',
  'Willowbend Fan':'พัดกลอง','Museflow Waist Drum':'กลองผ้า',
  'Trialedge Spear':'หอกคู่แดง','Peakwane Spear':'หอกคู่ฟ้า'
};
const weaponSets=[
  ['Nameless Sword','Nameless Spear'],['Strategic Sword','Heavenquaker Spear'],['Panacea Fan','Soulshade Umbrella'],['Inkwell Fan','Vernal Umbrella'],['Infernal Twinblades','Mortal Rope Dart'],['Thundercry Blade','Stormbreaker Spear'],['Snowparting Blade','Phalanxbane Blade'],['Heavenwill Gauntlets','Skygrasp Rope Dart'],['Everspring Umbrella','Unfettered Rope Dart'],['Skystrike Gauntlets','Riven Twinblades'],
  ['Willowbend Fan','Museflow Waist Drum'],
  ['Trialedge Spear','Peakwane Spear']
];
async function json(url:string,body?:unknown){const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||'request_failed');return d;}
function credentials(playerId:string){return {playerId};}
function playerChoices(data:{players:Array<{id:string;character_name:string;nickname?:string}>}):Player[]{return data.players.map(player=>({...player,loadouts:[]}));}
export function GuildWarRegistration({language}:{language:'th'|'en'}) {
  const th=language==='th',t=(a:string,b:string)=>th?a:b;
  const randomCompletionMessage=()=>{const item=completionMessages[Math.floor(Math.random()*completionMessages.length)];return t(item[0],item[1]);};
  const {notify,confirm}=useGuildWarOverlay();
  const [players,setPlayers]=useState<Player[]>([]),[events,setEvents]=useState<Round[]>([]),[weekStart,setWeek]=useState('');
  const [scheduleVersion,setScheduleVersion]=useState('');
  const [playerId,setPlayer]=useState(''),[search,setSearch]=useState(''),[selected,setSelected]=useState<string[]>([]),[regularSlots,setRegularSlots]=useState<string[]>([]),[loadoutIds,setLoadouts]=useState<string[]>([]);
  const [role,setRole]=useState(''),[team,setTeam]=useState(''),[note,setNote]=useState(''),[regular,setRegular]=useState(false),[editingRegular,setEditingRegular]=useState(false),[revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(true),[loadingProfile,setLoadingProfile]=useState(false),[ready,setReady]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
  const [newPlayer,setNewPlayer]=useState(false),[name,setName]=useState(''),[nickname,setNickname]=useState('');
  const [newBuild,setNewBuild]=useState(false),[weapons,setWeapons]=useState<Weapon[]>([]),[buildRole,setBuildRole]=useState('DPS'),[main,setMain]=useState(''),[sub,setSub]=useState(''),[weaponSet,setWeaponSet]=useState(''),[customWeapons,setCustomWeapons]=useState(false);
  const generation=useRef(0),player=players.find(p=>p.id===playerId);
  const error=(e:unknown)=>{setFailed(true);const code=e instanceof Error?e.message:'';setMessage(code==='schedule_changed'?t('ตารางรอบวอร์เปลี่ยนแล้ว อัปเดตรอบให้แล้ว กรุณาตรวจรอบที่เลือกและกดบันทึกอีกครั้ง','The War schedule changed. Review the updated rounds and save again.'):code==='conflict'?t('ข้อมูลเปลี่ยนแล้ว กรุณาเลือกตัวละครใหม่เพื่อโหลดข้อมูลล่าสุด','Data changed. Select the character again to reload.'):code==='name_exists'?t('มีชื่อตัวละครนี้แล้ว กรุณาเลือกจากรายชื่อ','This character already exists. Select it from the list.'):code==='invalid_loadout'?t('Loadout ไม่ถูกต้อง กรุณาเลือกอาวุธคนละชิ้น','Invalid Loadout. Choose two different weapons.'):code==='save_profile_first'?t('กรุณาบันทึกการลงทะเบียนก่อน แล้วลองเพิ่ม Loadout อีกครั้ง','Save the registration first, then add the Loadout again.'):t('บันทึกหรือโหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่','Could not load or save. Please retry.'));};
  async function initialize(){setBusy(true);try{const [rounds,data]=await Promise.all([json(base+'/member-registration'),json(base+'/registration-players')]);setEvents(rounds.events);setWeek(rounds.weekStart);setScheduleVersion(rounds.scheduleVersion);setPlayers(playerChoices(data));setMessage('');setFailed(false);}catch(e){error(e);}finally{setBusy(false);}}
  useEffect(()=>{void initialize();},[]);
  useEffect(()=>{if(message)notify(message,failed?'error':'success');},[message,failed,notify]);
  useEffect(()=>{const version=++generation.current;setReady(false);setSaved(false);setOffer(false);setLoadingProfile(false);setCustomWeapons(false);setSelected([]);setRegularSlots([]);setEditingRegular(false);setLoadouts([]);setRole('');setTeam('');setNote('');setRegular(false);setMessage('');setNewBuild(false);if(!playerId)return;setLoadingProfile(true);
    json(base+'/member-registration/lookup',credentials(playerId)).then(d=>{if(version!==generation.current)return;setEvents(d.events);setWeek(d.weekStart);setScheduleVersion(d.scheduleVersion);setRevision(d.revision);setSelected(d.selected);setRegularSlots(d.regularSlots||[]);setLoadouts(d.loadoutIds);setRole(d.preferredRole);setTeam(d.preferredTeam);setRegular(d.regular);setNote(d.note);setWeapons(d.weapons);setPlayers(current=>current.map(item=>item.id===playerId?{...item,loadouts:d.loadouts||[]}:item));setReady(true);
      if(!d.revision&&!d.loadouts?.length&&!d.selected.length){
        try{setOffer(!localStorage.getItem(guideKey));}catch{setOffer(true);}
      }
      setSaved(Boolean(d.revision&&d.selected.length));setFailed(false);}).catch(e=>{if(version===generation.current)error(e);}).finally(()=>{if(version===generation.current)setLoadingProfile(false);});
  },[playerId]);
  async function save(selectedForWeek=selected,successMessage?:string){if(!ready)return;setBusy(true);setMessage('');try{const d=await json(base+'/member-registration/save',{...credentials(playerId),weekStart,scheduleVersion,selected:selectedForWeek,regularSlots,loadoutIds,preferredRole:role,preferredTeam:team,note,regular,revision});setSelected(selectedForWeek);setRevision(d.revision);setEditingRegular(false);setFailed(false);setSaved(true);setStep(null);dismissOffer();setSummary(successMessage||randomCompletionMessage());}catch(e){if(e instanceof Error&&e.message==='schedule_changed'){try{const next=await json(base+'/member-registration/lookup',credentials(playerId));const previous=events.map(event=>event.id),ids:string[]=next.events.map((event:Round)=>event.id);setEvents(next.events);setWeek(next.weekStart);setScheduleVersion(next.scheduleVersion);setSelected(current=>reconcileRegistrationRounds(current,previous,ids,next.selected));setRegularSlots(current=>reconcileRegistrationRounds(current,previous,ids,next.regularSlots));}catch{error(new Error('request_failed'));return;}}error(e);}finally{setBusy(false);}}
  async function markUnavailableThisWeek(){
    if(!await confirm({title:t('ไม่ว่างสัปดาห์นี้','Unavailable this week'),message:t('ยืนยันว่าไม่ว่างทุก War รอบสัปดาห์นี้? รอบขาประจำจะยังคงใช้ต่อในสัปดาห์หน้า','Mark unavailable for every War round this week? Your regular schedule will continue next week.'),confirmLabel:t('ยืนยัน','Confirm'),cancelLabel:t('ยกเลิก','Cancel'),danger:true}))return;
    await save([],t('ไว้มาเล่นด้วยกันสัปดาห์หน้าน้า','See you next week!'));
  }
  async function addPlayer(){setBusy(true);try{const d=await json(base+'/member-registration/player',{characterName:name,nickname});const p=await json(base+'/registration-players');setPlayers(playerChoices(p));setSearch('');setPlayer(d.playerId);setNewPlayer(false);setName('');setNickname('');}catch(e){error(e);}finally{setBusy(false);}}
  async function addBuild(){setBusy(true);try{await json(base+'/member-registration/loadout',{...credentials(playerId),role:buildRole,mainWeapon:main,subWeapon:sub});const profile=await json(base+'/member-registration/lookup',credentials(playerId));setPlayers(current=>current.map(item=>item.id===playerId?{...item,loadouts:profile.loadouts||[]}:item));setNewBuild(false);setStep(current=>current===4?5:current);}catch(e){error(e);}finally{setBusy(false);}}
  async function deleteBuild(loadoutId:string){
    if(!await confirm({title:t('ลบ Loadout','Remove Loadout'),message:t('ลบ Loadout นี้? ประวัติการลงทะเบียนรอบเก่าจะยังคงอยู่','Remove this Loadout? Past registration history will be kept.'),confirmLabel:t('ลบ','Delete'),cancelLabel:t('ยกเลิก','Cancel'),danger:true}))return;
    setBusy(true);setMessage('');
    try{
      await json(base+'/member-registration/loadout/delete',{...credentials(playerId),loadoutId});
      const profile=await json(base+'/member-registration/lookup',credentials(playerId));
      setPlayers(current=>current.map(item=>item.id===playerId?{...item,loadouts:profile.loadouts||[]}:item));
      setLoadouts(ids=>ids.filter(id=>id!==loadoutId));setSaved(false);
      setRole(current=>profile.loadouts?.some((loadout:Loadout)=>loadoutIds.includes(loadout.id)&&loadout.role===current)?current:'');
      setFailed(false);setMessage(t('ลบ Loadout แล้ว','Loadout removed.'));
    }catch(e){error(e);}finally{setBusy(false);}
  }
  const available=(e:Round)=>e.status==='open'&&new Date(e.starts_at)>new Date();
  const selectable=(e:Round)=>editingRegular||available(e);
  const shownRounds=editingRegular?regularSlots:selected;
  function toggleRound(id:string){
    const next=shownRounds.includes(id)?shownRounds.filter(value=>value!==id):[...shownRounds,id];
    if(editingRegular){setRegularSlots(next);setSelected(next);}
    else setSelected(next);
  }
  function toggleRegular(){setSaved(false);
    if(!regular){setRegular(true);setRegularSlots(selected);setEditingRegular(true);return;}
    setEditingRegular(value=>!value);
  }
  function chooseWeaponSet(value:string){
    setWeaponSet(value);setCustomWeapons(false);
    const pair=value?weaponSets[Number(value)]:undefined;
    const mainWeapon=weapons.find(w=>w.name===pair?.[0]);
    const subWeapon=weapons.find(w=>w.name===pair?.[1]);
    setMain(mainWeapon?.id||'');setSub(subWeapon?.id||'');
  }
  const weaponLabel=(name:string)=>weaponThai[name]?name+' · '+weaponThai[name]:name;
  const [step,setStep]=useState<number|null>(null);
  const [offer,setOffer]=useState(false);
  const [saved,setSaved]=useState(false);
  const [summary,setSummary]=useState('');
  const receipt=useRef<HTMLDialogElement>(null);
  const root=useRef<HTMLElement>(null);
  const builds=player?.loadouts ?? [];
  const chosen=builds.filter(build=>loadoutIds.includes(build.id));
  const hasRole=chosen.some(build=>build.role===role);
  const hasRounds=shownRounds.length>0;
  const guideKey='pom:war-guide:'+playerId;
  const weeklyTip=t(
    'ไม่ว่างบางรอบสัปดาห์นี้? ในโหมดปกติ ติ๊กออกรอบที่ไม่ว่างแล้วกด “บันทึกการลงทะเบียน” สัปดาห์หน้าระบบจะเลือกรอบเดิมให้อัตโนมัติ',
    'Busy this week? Outside regular editing mode, untick the rounds you’ll miss and press Save registration. They return automatically next week.'
  );
  const regularTip=editingRegular
    ? t('ติ๊กเฉพาะรอบที่อยากลงทุกสัปดาห์ กด “เสร็จสิ้นการแก้ไขขาประจำ” แล้วบันทึกการลงทะเบียน','Choose your weekly rounds, press Done editing regular rounds, then save your registration.')
    : regular ? weeklyTip : t(
      'ไม่อยากลงทะเบียนทุกสัปดาห์? กด “★ ตั้งเป็นขาประจำจากรอบที่เลือก” แล้วบันทึกการลงทะเบียน ระบบจะลงรอบเดิมให้ทุกสัปดาห์',
      'Want to register automatically each week? Press ★ Make selected rounds regular, then save your registration.'
    );
  const steps=[
    [t('ตัวละคร','Character'),t('ค้นหาแล้วเลือกชื่อจากรายการ ถ้ายังไม่มีชื่อ กด “สมัคร Player ใหม่”','Search and select your character. Choose New player if you are missing.')],
    [t('รอบ War','Rounds'),regular&&!editingRegular?weeklyTip:t('ติ๊กรอบที่มาได้ เลือกได้หลายรอบ เวลาที่แสดงเป็นเวลาไทย','Tick all rounds you can attend. Times are in Bangkok time.')],
    [t('★ ตั้งขาประจำ (ไม่บังคับ)','★ Weekly registration (optional)'),regularTip],
    [t('ชุดอาวุธ','Loadout'),builds.length?t('มีชุดอาวุธแล้ว กดถัดไปเพื่อเลือกใช้ หรือเพิ่มชุดใหม่','Continue with an existing loadout or add a new one.'):t('กด “เพิ่มชุดอาวุธแรกของคุณ” เพื่อสร้าง Loadout','Click Add your first loadout to create a weapon build.')],
    [t('จัดชุดอาวุธ','Build'),t('เลือก Role และ Weapon Set หรือเลือกอาวุธเองใน Custom แล้วกดบันทึก Loadout','Pick a role and a standard set or two custom weapons, then save the loadout.')],
    [t('Role ที่อยากเล่น','Preferred role'),t('ติ๊กชุดอาวุธที่พร้อมเล่นได้หลายชุด แล้วเลือก Role ที่อยากเล่น','Tick one or more loadouts, then choose your preferred role.')],
    [t('ทีม','Team'),t('เลือกทีมและเขียนหมายเหตุได้ หรือกดถัดไปหากอยู่ทีมไหนก็ได้','Optionally choose a team and add a note, or continue with any team.')],
    [t('บันทึก','Save'),t('ตรวจสอบข้อมูลแล้วกด “บันทึกการลงทะเบียน” เพื่อยืนยัน','Review your choices and press Save registration to confirm.')]
  ];
  const tasks=[
    {index:0,done:ready},{index:1,done:ready&&hasRounds},
    {index:3,done:ready&&builds.length>0},{index:5,done:ready&&hasRole},
    {index:7,done:ready&&saved}
  ];
  const percent=tasks.filter(task=>task.done).length*20;
  function dismissOffer(){
    setOffer(false);
    if(playerId)try{localStorage.setItem(guideKey,'seen');}catch{}
  }
  function jump(index:number){
    if(index===7&&step===null){
      root.current?.querySelector<HTMLButtonElement>('.registration-save')?.focus();
      return;
    }
    const target=root.current?.querySelector<HTMLElement>('[data-guide="'+index+'"]');
    target?.scrollIntoView({block:'start'});
  }
  useEffect(()=>{
    if(step===null)return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setStep(null);};
    window.addEventListener('keydown',escape);
    const frame=requestAnimationFrame(()=>jump(step));
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('keydown',escape);};
  },[step,newPlayer,customWeapons]);
  useEffect(()=>{if(summary)receipt.current?.showModal();},[summary]);
  const nextDisabled=busy||loadingProfile||!ready||
    (step===1&&!regular&&!hasRounds&&events.some(selectable))||
    (step===3&&!builds.length&&!newBuild)||(step===5&&!hasRole);
  const hint=!builds.length?t('Loadout คือชุดอาวุธและ Role ที่ใช้ลงวอร์ เริ่มจากเพิ่มชุดแรกของคุณ','A loadout is a role and weapon pair. Add your first one below.')
    :!chosen.length?t('ติ๊กชุดอาวุธที่พร้อมเล่นได้มากกว่า 1 ชุด','Tick one or more loadouts you can play.')
    :!hasRole?t('เลือก Role ที่อยากเล่นจากชุดที่ติ๊กไว้','Choose a preferred role from the checked loadouts.'):'';
  const teamLabel=teamNames.find(([id])=>id===team)?.[th?1:2];
  const attending=events.filter(event=>selected.includes(event.id));
  return <section ref={root} className="legacy-register" data-step={step??undefined}><header>
    {step===null&&<button className="quest-help" onClick={()=>{dismissOffer();setStep(0);}}>？ {t('สอนวิธีลงทะเบียน','How to register')}</button>}<a className="registration-back-link" href="/games/where-winds-meet/guild-war/">{t('← กลับหน้ากิลวอร์','← Back to Guild War')}</a><h1>{t('ลงทะเบียนกิลด์วอร์','Guild War registration')}</h1><p>{t('เลือกตัวละคร รอบเวลา และ Role ที่พร้อมเล่น และกดลงทะเบียนข้างล่าง','Choose your character, War rounds, and available roles, then register below')}</p></header>
    {step===null&&<>
      {ready&&offer&&<div className="quest-offer">
        <strong>{t('ลงวอร์ครั้งแรกใช่ไหม?','First Guild War?')}</strong>
        <button onClick={()=>{dismissOffer();setStep(1);}}>{t('เริ่มสอนทีละขั้น','Start walkthrough')}</button>
        <button onClick={dismissOffer}>{t('ข้าม','Skip')}</button>
      </div>}
      <details className="quest-progress" key={percent===100?'complete':'open'} open={percent<100}>
        <summary>{t('ความคืบหน้าการลงทะเบียน','Registration progress')} · {percent}%</summary>
        <progress max="100" value={percent}/>
        <div>{tasks.map(({index,done})=><button key={index} disabled={busy||loadingProfile}
          onClick={()=>jump(ready?index:0)} data-done={done}>
          {done?'✓':'○'} {steps[index][0]}
        </button>)}</div>
      </details>
    </>}
    {step!==null&&<aside className="quest-guide" aria-label={t('สอนวิธีลงทะเบียน','Registration guide')}>
      <div aria-live="polite">
        <strong>{step+1} / {steps.length} · {steps[step][0]}</strong>
        <p>{step===1&&!events.some(selectable)?t('ปิดรับทุกรอบแล้ว กดถัดไปเพื่อดูขั้นตอนอื่น','All rounds are closed. Continue to explore the form.'):steps[step][1]}</p>
      </div>
      <footer>
        <button onClick={()=>{dismissOffer();setStep(null);}}>{t('ข้าม','Skip')}</button>
        {step>0&&<button disabled={busy} onClick={()=>setStep(step===5&&!newBuild?3:step-1)}>{t('ย้อนกลับ','Back')}</button>}
        {step<7&&step!==4&&<button className="quest-next" disabled={nextDisabled} onClick={()=>{
          if(step===2)setEditingRegular(false);
          setStep(step===3&&!newBuild?5:step+1);
        }}>{t('ถัดไป','Next')}</button>}
      </footer>
    </aside>}
    <dialog ref={receipt} className="quest-receipt" aria-labelledby="receipt-title" onClose={()=>setSummary('')}>
      <h2 id="receipt-title">✓ {attending.length?t('ลงทะเบียนสำเร็จ!','Registration saved!'):t('บันทึกข้อมูลแล้ว','Preferences saved')}</h2>
      <strong>{player?.character_name}</strong>
      {regular&&regularSlots.length>0&&<p className="quest-hint">★ {t('ตั้งขาประจำแล้ว','Weekly registration enabled')} · {regularSlots.length} {t('รอบต่อสัปดาห์','rounds per week')}<br/>{weeklyTip}</p>}
      {attending.length===0&&<p>{t('ไม่ได้เลือกรอบสำหรับสัปดาห์นี้','No rounds selected this week.')}</p>}
      {[...new Set(attending.map(event=>event.local_date))].map(day=><div key={day}>
        <h3>{new Date(day+'T12:00:00+07:00').toLocaleDateString(th?'th-TH':'en-GB',{weekday:'long',day:'numeric',month:'short',timeZone:'Asia/Bangkok'})}</h3>
        {attending.filter(event=>event.local_date===day).map(event=><span key={event.id}>✓ {new Date(event.starts_at).toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})} </span>)}
      </div>)}
      {chosen.map(build=><p key={build.id}>{build.role} · {weaponLabel(build.main_weapon_name)} + {weaponLabel(build.sub_weapon_name)}</p>)}
      <p>{steps[5][0]} · {role||'—'}<br/>{steps[6][0]} · {teamLabel}</p>
      <p>{summary}</p>
      <button onClick={()=>receipt.current?.close()}>{t('เข้าใจแล้ว','Got it')}</button>
    </dialog>
    <fieldset disabled={busy} className="registration-body">
      <section data-guide="0" className="registration-panel"><h2>{t('1. ตัวละครของคุณ','1. Your character')}</h2><input aria-label={t('ค้นหาตัวละคร','Search characters')} placeholder={t('ค้นหาชื่อตัวละคร / ชื่อเล่น…','Search character / nickname…')} value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label={t('เลือกตัวละคร','Choose character')} value={playerId} onChange={e=>{setPlayer(e.target.value);if(step!==null)setStep(0);}}><option value="">{t('-- เลือกตัวละคร --','-- Choose character --')}</option>{players.filter(p=>p.id===playerId||(p.character_name+' '+p.nickname).toLowerCase().includes(search.toLowerCase())).map(p=><option key={p.id} value={p.id}>{p.character_name}{p.nickname?' ('+p.nickname+')':''}</option>)}</select><hr/><button type="button" onClick={()=>setNewPlayer(!newPlayer)}>+ {t('สมัคร Player ใหม่','New player')}</button>{newPlayer&&<div className="registration-inline"><label>{t('ชื่อตัวละคร','Character name')}<input value={name} maxLength={64} onChange={e=>setName(e.target.value)}/></label><label>{t('ชื่อเล่น','Nickname')}<input value={nickname} maxLength={64} onChange={e=>setNickname(e.target.value)}/></label><button type="button" disabled={!name.trim()} onClick={()=>void addPlayer()}>{t('เพิ่มตัวละคร','Create character')}</button></div>}</section>
      <fieldset onChangeCapture={event=>{if(!(event.target as HTMLElement).closest('[data-guide="4"]'))setSaved(false);}} disabled={!ready||loadingProfile} className="registration-body">
        <section data-guide="1" className="registration-panel"><h2>{t('2. รอบ War ที่มาได้','2. Available War rounds')}</h2>{ready&&!hasRounds&&!editingRegular&&events.some(available)&&<p className="quest-hint">{steps[1][1]}</p>}{editingRegular&&<p className="registration-editing">★ {t('กำลังแก้ไขรอบขาประจำ: ติ๊กเฉพาะรอบที่ต้องการให้ลงอัตโนมัติทุกสัปดาห์','Editing regular rounds: select the rounds to register automatically every week.')}</p>}{[...new Set(events.map(e=>e.local_date))].map(date=><div key={date} className="registration-day"><h3>{new Date(date+'T12:00:00+07:00').toLocaleDateString(th?'th-TH':'en-GB',{timeZone:'Asia/Bangkok',weekday:'long',day:'numeric',month:'short',year:'numeric'})}</h3>{events.filter(e=>e.local_date===date).map(e=>{const isRegular=regular&&regularSlots.includes(e.id),isTemporaryAway=isRegular&&!selected.includes(e.id);return <label className={'registration-round '+(isRegular?'is-regular':'')} key={e.id}><input type="checkbox" disabled={!selectable(e)} checked={shownRounds.includes(e.id)} onChange={()=>toggleRound(e.id)}/><span>{t('รอบ ','Round ')}{e.round_number} · {new Date(e.starts_at).toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})}{e.ends_at?'–'+e.ends_at:''} <small>{e.war_type==='Matching'?'Rank':e.war_type}</small>{isRegular&&<strong className="regular-badge">★ {isTemporaryAway?t('ขาประจำ · ไม่สะดวกรอบนี้','Regular · unavailable this round'):t('ขาประจำ','Regular')}</strong>}{!available(e)&&!editingRegular&&<em>{t('ปิดรับลงทะเบียน','Closed')}</em>}</span></label>})}</div>)}{!events.length&&<p>{t('ยังไม่มีรอบที่เปิด','No rounds available')}</p>}<div data-guide="2">
          <button type="button" className={'regular-button '+(regular?'selected':'')} aria-pressed={regular} onClick={toggleRegular}>{regular?(editingRegular?t('เสร็จสิ้นการแก้ไขขาประจำ','Done editing regular rounds'):t('แก้ไขรอบขาประจำ','Edit regular rounds')):t('★ ตั้งเป็นขาประจำจากรอบที่เลือก','★ Make selected rounds regular')}</button>{regular&&<button type="button" className="regular-disable" onClick={()=>{setSaved(false);setRegular(false);setEditingRegular(false);setRegularSlots([]);}}>{t('ยกเลิกขาประจำทั้งหมด','Turn off regular attendee')}</button>}{step!==2&&<p className="registration-hint">{regularTip}</p>}
          {editingRegular&&<p className="quest-hint">{t('หากจะเว้นแค่สัปดาห์นี้ ให้ออกจากโหมดแก้ไขก่อนติ๊กออก','To skip this week only, finish editing before unticking rounds.')}</p>}
        </div></section>
        <section className="registration-panel"><h2>{t('3. Role ที่พร้อมเล่น','3. Available roles')}</h2><p className="registration-hint">{t('เลือกได้หลาย Role และเลือก Role ที่อยากเล่นอีกครั้งด้านล่าง','Choose available builds and a preferred role below.')}</p><div data-guide="5">
          {ready&&hint&&!newBuild&&<p className="quest-hint">{hint}</p>}
          {player?.loadouts.map(l=><div className="registration-build-row" key={l.id}><label className="registration-build"><input type="checkbox" checked={loadoutIds.includes(l.id)} onChange={()=>{setLoadouts(ids=>ids.includes(l.id)?ids.filter(id=>id!==l.id):[...ids,l.id]);setRole('');}}/><span><b>{l.role}</b> · {weaponLabel(l.main_weapon_name)} + {weaponLabel(l.sub_weapon_name)}</span></label><button type="button" className="registration-delete-loadout" onClick={()=>void deleteBuild(l.id)}>{t('ลบ','Delete')}</button></div>)}<label>{t('Role ที่อยากเล่น','Preferred role')}<select value={role} onChange={e=>setRole(e.target.value)}><option value="">{t('-- เลือก Role --','-- Choose role --')}</option>{[...new Set(player?.loadouts.filter(l=>loadoutIds.includes(l.id)).map(l=>l.role))].map(r=><option key={r}>{r}</option>)}</select></label></div><hr/>
        <button data-guide="3" type="button" onClick={()=>{if(step!==null)setStep(newBuild?3:4);setNewBuild(!newBuild);setCustomWeapons(false);setWeaponSet('');setMain('');setSub('');}}>+ {newBuild?t('ปิดแบบฟอร์ม','Close form'):builds.length?t('เพิ่ม Loadout ใหม่','New loadout'):t('เพิ่มชุดอาวุธแรกของคุณ','Add your first loadout')}</button>{newBuild&&<div data-guide="4" className="registration-inline"><label>Role<select value={buildRole} onChange={e=>setBuildRole(e.target.value)}>{['DPS','Tank','Heal'].map(r=><option key={r}>{r}</option>)}</select></label><label>{t('Weapon Set พื้นฐาน','Standard Weapon Set')}<select aria-label={t('Weapon Set พื้นฐาน','Standard Weapon Set')} value={weaponSet} onChange={e=>chooseWeaponSet(e.target.value)}><option value="">{t('-- เลือก Weapon Set --','-- Choose a Weapon Set --')}</option>{weaponSets.map((pair,index)=>pair.every(name=>weapons.some(w=>w.name===name))&&<option key={pair.join('/')} value={String(index)}>{weaponLabel(pair[0])} + {weaponLabel(pair[1])}</option>)}</select></label>{weaponSet&&!customWeapons&&<p className="registration-hint">{t('ชุดพื้นฐานจากเกม Where Winds Meet','Standard Where Winds Meet weapon set')}</p>}<button type="button" className={customWeapons?'selected':''} onClick={()=>{setCustomWeapons(true);setWeaponSet('');setMain('');setSub('');}}>{t('Custom / สายผสม','Custom / mixed build')}</button>{customWeapons&&<div className="registration-custom"><p className="registration-hint">{t('เลือกอาวุธเองสำหรับสายผสม','Choose each weapon for a mixed build.')}</p>{(['main','sub'] as const).map(kind=><label key={kind}>{kind==='main'?'Main Weapon':'Sub Weapon'}<select value={kind==='main'?main:sub} onChange={e=>kind==='main'?setMain(e.target.value):setSub(e.target.value)}><option value="">—</option>{weapons.map(w=><option key={w.id} value={w.id}>{weaponLabel(w.name)}</option>)}</select></label>)}</div>}<button disabled={!main||!sub||main===sub} type="button" onClick={()=>void addBuild()}>{t('บันทึก Loadout','Save loadout')}</button></div>}</section>
        <section data-guide="6" className="registration-panel"><h2>{t('4. ทีมที่อยากเล่น','4. Preferred team')}</h2><select aria-label={t('ทีมที่อยากเล่น','Preferred team')} value={team} onChange={e=>setTeam(e.target.value)}>{teamNames.map(([id,thai,en])=><option key={id} value={id}>{th?thai:en}</option>)}</select><label>{t('หมายเหตุถึงคนจัดทีม','Note for the organizer')}<textarea value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder={t('เช่น อาจมาช้า อยากอยู่ทีมเดียวกัน…','For example: may arrive late…')}/></label></section>
        <div data-guide="7" className="registration-actions" role="group" aria-label={t('การลงทะเบียน','Registration actions')}><button className="registration-save" type="button" onClick={()=>void save()}>{t('บันทึกการลงทะเบียน','Save registration')}</button><button className="registration-unavailable" disabled={!selected.length} type="button" onClick={()=>void markUnavailableThisWeek()}>{t('ไม่ว่างสัปดาห์นี้','Unavailable this week')}</button></div><p className="registration-hint">{t('ปุ่ม “ไม่ว่างสัปดาห์นี้” จะถอนทุก War รอบเฉพาะสัปดาห์นี้ โดยไม่ยกเลิกรอบขาประจำ','“Unavailable this week” withdraws every War round only for this week; regular rounds stay active.')}</p>
      </fieldset>
    </fieldset>
    {busy||loadingProfile?<p role="status">{t('กำลังโหลดหรือบันทึก…','Loading or saving…')}</p>:null}
    {failed&&!events.length&&<button type="button" onClick={()=>void initialize()}>{t('ลองใหม่','Retry')}</button>}
  </section>;
}
