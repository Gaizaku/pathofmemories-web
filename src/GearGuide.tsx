import {useEffect, useState} from "react";
import {useGuildWarOverlay} from "./GuildWarOverlay";
import "./GearGuide.css";

type Room = {channel:string; name:string};
type Guide = Room & {body:string; revision:number; url:string; title:string; footer:string; links:{label:string; url:string}[]};
const api = "/api/discord/gear-guide";
const errors: Record<string,string> = {
  login:"เข้าสู่ระบบด้วยบัญชีผู้จัดทีมก่อน",
  channel:"ตรวจสอบ ID ห้องข้อความและสิทธิ์พรี่โต ต้องเป็นห้องในเซิร์ฟเวอร์เดียวกันและแยกจากห้องประกาศวอร์",
  stale:"มีคนกำลังแก้ไขหรือบันทึกฉบับใหม่แล้ว คัดลอกข้อความที่แก้ไว้แล้วโหลดหน้าใหม่",
  discord:"Discord ปฏิเสธคำขอ ตรวจสิทธิ์ดูห้อง ส่งข้อความ และ Embed Links",
  missing:"ไม่พบห้องหรือโพสต์เดิม ระบบไม่ได้ส่งข้อความใหม่",
  pending:"ยังยืนยันโพสต์เดิมไม่ได้ รอ 30 วินาทีแล้วลองอีกครั้ง ตรวจสิทธิ์อ่านประวัติแชทด้วย",
};
async function request<T>(suffix = "", options?: RequestInit): Promise<T> {
  const response = await fetch(api + suffix, options);
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}
function explain(e:unknown) {
  return (e instanceof Error && errors[e.message]) || "เชื่อมต่อไม่สำเร็จ ตรวจสอบ Discord และโหลดหน้าใหม่";
}

export function GearGuide() {
  const {toast,confirm} = useGuildWarOverlay();
  const [guide,setGuide] = useState<Guide>();
  const [body,setBody] = useState("");
  const [id,setId] = useState("");
  const [failure,setFailure] = useState("");
  const [busy,setBusy] = useState(false);
  function load(data:Guide) {
    setGuide(data);
    setBody(data.body);
    setId(data.channel);
  }
  useEffect(() => {
    const ctrl = new AbortController();
    request<Guide>("",{signal:ctrl.signal}).then(load).catch(e => {
      if (!ctrl.signal.aborted) setFailure(explain(e));
    });
    return () => ctrl.abort();
  }, []);

  async function save() {
    if (!guide || busy) return;
    setBusy(true);
    try {
      const room = guide.url ? guide : await request<Room>("?channel="+encodeURIComponent(id));
      const action = guide.url ? "แก้ข้อความเดิม" : guide.channel ? "ตรวจหาโพสต์เดิม" : "ส่งคู่มือครั้งแรก";
      if (!await confirm({title:action, message:action+" ใน #"+room.name+" ("+room.channel+")",confirmLabel:action,cancelLabel:"ยกเลิก"})) return;
      const result = await request<Guide>("", {
        method:guide.url ? "PATCH" : "POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({body,revision:guide.revision,channel:room.channel,name:room.name}),
      });
      load(result);
      toast("คู่มือใน Discord พร้อมใช้งานแล้ว","success");
    } catch (e) { toast(explain(e),"error"); }
    finally { setBusy(false); }
  }

  if (!guide) return <section className="gear-guide"><p>{failure || "กำลังโหลดคู่มือ…"}</p>
    {failure && <a href={"/api/auth/discord/login?return="+encodeURIComponent(location.pathname)}>เข้าสู่ระบบ Discord สำหรับผู้จัดทีม</a>}
  </section>;
  const pending = Boolean(guide.channel && !guide.url);
  return <section className="gear-guide">
    <a href="/games/where-winds-meet/guild-war/">← สำหรับผู้จัดทีม</a>
    <h1>คู่มือ Where Gears Meet</h1>
    <div className="gear-columns">
      <div>
        {guide.url ? <a href={guide.url} target="_blank" rel="noreferrer">เปิดโพสต์เดิมใน #{guide.name} ↗</a> :
          <label>Channel ID ห้องบอต
            <input value={id} inputMode="numeric" disabled={busy || pending} onChange={e=>setId(e.target.value.trim())} placeholder="วางเลข ID ห้อง Discord" />
            <small>เปิด Developer Mode ใน Discord แล้วคลิกขวาที่ห้อง → Copy Channel ID</small>
          </label>}
        <label>ข้อความคู่มือ · {body.length}/4096
          <textarea maxLength={4096} value={body} disabled={busy || pending} onChange={e=>setBody(e.target.value)} />
        </label>
        <button disabled={busy || !body.trim() || (guide.url ? body.trim()===guide.body : !/^\d{15,20}$/.test(id))}
          onClick={save}>{busy ? "กำลังตรวจสอบ…" : guide.url ? "อัปเดตโพสต์เดิม" : pending ? "ตรวจหาโพสต์เดิม" : "ตรวจห้องก่อนส่ง"}</button>
      </div>
      <div>
        <p>ตัวอย่างข้อความ · พรี่โต</p>
        <article>
          <strong>{guide.title}</strong>
          {body.split("\n").map((line,i) => <div key={i} className={line.startsWith("### ") ? "gear-section" : ""}>
            {line.replace(/^### /,"").split(/(\*\*.+?\*\*|\*[^*]+\*|`[^`]+`)/g).map((part,j) =>
              part.startsWith("**") ? <b key={j}>{part.slice(2,-2)}</b> : part.startsWith("*") ? <i key={j}>{part.slice(1,-1)}</i> :
              part.startsWith("`") ? <code key={j}>{part.slice(1,-1)}</code> : part)}
          </div>)}
          <small>{guide.footer}</small>
        </article>
        {guide.links.map(link=><a key={link.url} target="_blank" rel="noreferrer" href={link.url}>{link.label} ↗ </a>)}
      </div>
    </div>
  </section>;
}
