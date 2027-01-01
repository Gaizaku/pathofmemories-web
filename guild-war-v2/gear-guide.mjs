import {activeOrganizer} from "./organizer-auth.mjs";

const title = "⚔️ Where Gears Meet";
const footer = "PathOfMemories • Where Winds Meet";
const initial = [
  "**จูนของมาแล้วไม่รู้ว่าดีไหม? พรี่โตมีตัวช่วย!**",
  "เช็กอุปกรณ์ จัด Build และเทียบของใหม่กับของที่ใส่อยู่",
  "",
  "### 📖 เริ่มต้นใช้งานครั้งแรก",
  "พิมพ์ `/graduation`",
  "① เลือก Class และ Build ที่เล่น",
  "② เลือก Inner Ways (จิตวิชา)",
  "③ นำเข้าอุปกรณ์ด้วย UID หรืออัปโหลดภาพ",
  "④ ตรวจข้อมูลแล้วกด **Grade my gear**",
  "⑤ กด 💾 **Save Profile** เพื่อบันทึกข้อมูล",
  "",
  "### 📊 บอทวิเคราะห์อะไรได้บ้าง?",
  "• อุปกรณ์ใกล้เคียง BIS (Best in Slot) กี่ %",
  "• ควรเปลี่ยนชิ้นไหนก่อน และควร Retune (เปลี่ยนจังหวะ) บรรทัดไหน",
  "• ของใหม่ช่วยเพิ่มประสิทธิภาพแค่ไหน",
  "",
  "### 🔨 เมื่อจูนของใหม่ได้แล้ว",
  "**🧪 อยากรู้ว่าของใหม่ดีกว่าเดิมไหม?**",
  "`/profile` → Try New Piece (ลองชิ้นใหม่)",
  "เลือกประเภทอุปกรณ์และแนบภาพเพื่อเปรียบเทียบ ถ้าดีกว่า กด ✅ Equip (สวมใส่)",
  "",
  "**📝 เปลี่ยนของในเกมไปแล้ว?**",
  "`/profile` → Update Piece เพื่ออัปเดตเฉพาะชิ้นที่เปลี่ยน",
  "",
  "**🎒 มีของหลายชิ้น เลือกไม่ถูก?**",
  "`/gearbox` → อัปโหลดของสำรองสูงสุดครั้งละ 8 ภาพ",
  "กด 🏆 Best Set เพื่อหาชุดที่ดีที่สุดจากของที่ใส่อยู่และของสำรอง",
  "",
  "### 💡 คำสั่งเพิ่มเติม",
  "`/gradegear` — วิเคราะห์ของทีละชิ้น",
  "`/lookup` — ตรวจสอบอุปกรณ์ผ่าน UID",
  "`/herorealm` — คู่มือการตีบอส",
  "`/language` — เปลี่ยนภาษา",
  "",
  "🔒 เปิด `/private` ถ้าอยากเห็นผลคนเดียว",
  "",
  "*ของจะเทพไม่เทพไม่รู้* แต่ทำไปก่อน555",
].join("\n");

const links = [
  {label:"📖 คู่มือภาษาไทย", url:"https://wheregearsmeet.com/th/"},
  {label:"🌐 เว็บไซต์ Where Gears Meet", url:"https://wheregearsmeet.com/"},
];
const json = (body, status = 200) => Response.json(body, {status, headers:{"Cache-Control":"no-store"}});
const error = (code, status = 400) => json({error:code}, status);
const snowflake = id => typeof id === "string" && /^\d{15,20}$/.test(id);

function view(row) {
  return {title, footer, links, body:row?.body ?? initial, revision:row?.revision ?? 0,
    channel:row?.channel_id ?? "", name:row?.channel_name ?? "",
    url:row?.message_id ? `https://discord.com/channels/${row.guild_id}/${row.channel_id}/${row.message_id}` : ""};
}

export async function gearGuideApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/discord/gear-guide") return null;
  if (!["GET","POST","PATCH"].includes(request.method)) return error("method",405);
  if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) return error("origin",403);
  const db = env.GUILD_WAR_DB;
  try {
    const actor = await activeOrganizer(env, request);
    if (!actor) return error("login",401);
    const read = () => db.prepare("SELECT * FROM discord_gear_guide WHERE id=?").bind(1).first();
    const row = await read();
    if (request.method === "GET" && !url.search) return json(view(row));
    if (!env.DISCORD_BOT_TOKEN || !snowflake(env.DISCORD_CHANNEL_ID)) return error("config",503);
    const discord = (path, method = "GET", data) => fetch("https://discord.com/api/v10/channels/" + path, {
      method, redirect:"manual", signal:AbortSignal.timeout(8000),
      headers:{Authorization:"Bot " + env.DISCORD_BOT_TOKEN, "Content-Type":"application/json"},
      body:data ? JSON.stringify(data) : undefined,
    });
    async function resolveRoom(channel) {
      if (!snowflake(channel) || channel === env.DISCORD_CHANNEL_ID) return null;
      const [home, target] = await Promise.all([discord(env.DISCORD_CHANNEL_ID), discord(channel)]);
      if (!home.ok || !target.ok) return null;
      const guild = (await home.json()).guild_id;
      const room = await target.json();
      if (!snowflake(guild) || room.guild_id !== guild || room.type !== 0 || room.id !== channel) return null;
      return {channel, name:room.name, guild};
    }
    if (request.method === "GET") {
      const room = await resolveRoom(url.searchParams.get("channel"));
      return room ? json(room) : error("channel");
    }
    const input = await request.json().catch(() => null);
    if (typeof input?.body !== "string" || !input.body.trim() || input.body.length > 4096) return error("body");
    const create = request.method === "POST";
    if (create !== !row?.message_id || input.revision !== (row?.revision ?? 0)) return error("stale",409);
    const body = input.body.trim();
    const now = Date.now();
    const lease = now + 30000;
    if (create) {
      const room = await resolveRoom(input.channel);
      if (!room || room.name !== input.name) return error("channel");
      if (row) {
        // A timeout may hide a successful POST. Recover only the bot's own guide.
        if (row.locked_until > Date.now() || row.channel_id !== room.channel) return error("pending",409);
        const history = await discord(room.channel + "/messages?limit=100");
        if (!history.ok || !snowflake(env.DISCORD_CLIENT_ID)) return error("pending",409);
        const found = (await history.json()).filter(m => m.author?.id === env.DISCORD_CLIENT_ID &&
          m.embeds?.[0]?.title === title && m.embeds[0].description === row.body);
        if (found.length !== 1 || !snowflake(found[0].id)) return error("pending",409);
        await db.prepare("UPDATE discord_gear_guide SET message_id=?,revision=1,locked_until=0 WHERE id=1 AND message_id IS NULL")
          .bind(found[0].id).run();
        return json(view(await read()));
      }
      const insert = await db.prepare("INSERT OR IGNORE INTO discord_gear_guide (id,channel_id,channel_name,guild_id,body,revision,updated_by,locked_until) VALUES (1,?,?,?,?,0,?,?)")
        .bind(room.channel,room.name,room.guild,body,actor.id,lease).run();
      if (!insert.meta.changes) return error("stale",409);
    } else {
      const lock = await db.prepare("UPDATE discord_gear_guide SET locked_until=? WHERE id=1 AND revision=? AND locked_until<?")
        .bind(lease,row.revision,now).run();
      if (!lock.meta.changes) return error("stale",409);
    }
    const channel = create ? input.channel : row.channel_id;
    const payload = {
      embeds:[{title,description:body,color:0xC8A86B,footer:{text:footer}}],
      components:[{type:1,components:links.map(link=>({type:2,style:5,...link}))}],
      allowed_mentions:{parse:[]},
      ...(create ? {nonce:"pom-gear-"+channel.slice(-16),enforce_nonce:true} : {}),
    };
    const response = await discord(channel+"/messages"+(create ? "" : "/"+row.message_id),request.method,payload);
    if (!response.ok) {
      // Never post a replacement when an edit fails or the original is gone.
      if (create && response.status < 500) await db.prepare("DELETE FROM discord_gear_guide WHERE message_id IS NULL AND locked_until=?").bind(lease).run();
      if (!create) await db.prepare("UPDATE discord_gear_guide SET locked_until=0 WHERE locked_until=?").bind(lease).run();
      return error(response.status === 404 ? "missing" : "discord",502);
    }
    const message = await response.json();
    if (!snowflake(message.id) || (!create && message.id !== row.message_id)) return error("discord",502);
    const result = await db.prepare("UPDATE discord_gear_guide SET message_id=?,body=?,revision=revision+1,updated_by=?,locked_until=0 WHERE id=1 AND locked_until=?")
      .bind(message.id,body,actor.id,lease).run();
    if (!result.meta.changes) return error("stale",409);
    return json(view(await read()));
  } catch {
    return error("unavailable",503);
  }
}
