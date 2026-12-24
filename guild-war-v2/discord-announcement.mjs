import {ROUNDS} from './weekend.mjs';
const discordTeams = [["ATTACK_1","🔴 ทีมบุก 1"],["ATTACK_2","🔴 ทีมบุก 2"],["ATTACK_3","🔴 ทีมบุก 3"],["DEFENSE_1","🔵 ทีมกัน 1"],["DEFENSE_2","🔵 ทีมกัน 2"],["FOREST","🟢 ป่า"],["STANDBY","⚪ สำรอง"]];
const thaiWeekdays = ["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"];
const eventIdPattern = /^[A-Za-z0-9-]{1,24}$/;
const literal = value => String(value || "").replace(/@/g, "@\u200b").replace(/[\r\n]/g, " ").slice(0, 180);

function roundInfo(startsAt, roundNumber) {
  const instant = new Date(startsAt);
  if (!Number.isFinite(instant.getTime())) return {round: roundNumber, time: "", date: "", weekday: ""};
  const local = new Date(instant.getTime() + 7 * 60 * 60 * 1000);
  const hour = String(local.getUTCHours()).padStart(2, "0");
  const minute = String(local.getUTCMinutes()).padStart(2, "0");
  return {
    round: roundNumber,
    time: hour + "." + minute,
    date: local.getUTCDate() + "/" + (local.getUTCMonth() + 1) + "/" + String(local.getUTCFullYear() + 543).slice(-2),
    weekday: thaiWeekdays[local.getUTCDay()] || "",
  };
}

export function buildRoundEmbed(snapshot, publicationUrl, roundNumber) {
  const info = roundInfo(snapshot.event?.startsAt, roundNumber);
  const teamFields = discordTeams.map(([team, name]) => {
    const members = (snapshot.members || []).filter(member => member.team === team);
    const value = members.length
      ? members.map(member => "• " + literal(member.name) + (member.role ? " · " + literal(member.role) : "")).join("\n")
      : "—";
    return {name: name + " · " + members.length + (team !== "STANDBY" ? "/5" : ""), value: value.slice(0, 1024), inline: true};
  });
  const detail = info.time
    ? "รอบ " + info.round + " " + literal(snapshot.event?.warType) + " " + info.time + " " + info.date + " (" + info.weekday + ")"
    : "รอบ " + info.round + " " + literal(snapshot.event?.warType);
  return {
    title: "ประกาศรอบวอร์",
    url: publicationUrl,
    description: detail + "\n[เปิดดูรายชื่อทีม](" + publicationUrl + ")",
    color: 0xC8A86B,
    fields: teamFields,
    footer: {text: "Path of Memories · กดปุ่มด้านล่างเพื่อดูรอบอื่น"},
  };
}

export function buildTowerEmbed(snapshot) {
  const towerOrder = ["TOP", "MID", "BOTTOM"];
  const towerFields = towerOrder.map(tower => {
    const names = (snapshot.members || [])
      .filter(member => member.tower === tower)
      .sort((left, right) => (left.towerPosition ?? Number.MAX_SAFE_INTEGER) - (right.towerPosition ?? Number.MAX_SAFE_INTEGER))
      .map(member => "• " + literal(member.name) + (member.towerPosition === 0 ? " กลางป้อม" : ""))
      .join("\n");
    return {
      name: tower,
      value: (names || "—").slice(0, 1024),
      inline: true,
    };
  });
  return {
    title: "🗼 คนขึ้นป้อม",
    color: 0xC8A86B,
    fields: towerFields,
  };
}

export function announcementCustomId(eventIds, selectedIndex) {
  return "pom-war|" + eventIds.join(",") + "|" + selectedIndex;
}

export function parseAnnouncementCustomId(customId) {
  const parts = String(customId || "").split("|");
  if (parts.length !== 3 || parts[0] !== "pom-war" || !/^[0-3]$/.test(parts[2])) return null;
  const eventIds = parts[1].split(",");
  const selectedIndex = Number(parts[2]);
  if (!isValidAnnouncementEventIds(eventIds) || selectedIndex >= eventIds.length) return null;
  return {eventIds, selectedIndex};
}

function displayRoundNumber(round,index) {
  const time=roundInfo(round.snapshot?.event?.startsAt,index+1).time.replace('.',':');
  return ROUNDS.find(slot=>slot.time===time)?.number||index+1;
}

export function announcementComponents(rounds, selectedIndex) {
  const eventIds = rounds.map(round => round.eventId);
  const buttons = eventIds.map((eventId, index) => ({
    type: 2,
    style: index === selectedIndex ? 3 : 1,
    label: "รอบ " + displayRoundNumber(rounds[index],index),
    custom_id: announcementCustomId(eventIds, index),
  }));
  const selected = rounds[selectedIndex];
  buttons.push({
    type: 2,
    style: 5,
    label: "ดูรายละเอียด",
    url: selected.publicationUrl,
  });
  return [{type: 1, components: buttons}];
}

export function buildAnnouncementPayload(rounds, selectedIndex = 0) {
  const selected = rounds[selectedIndex];
  return {
    username: "Path of Memories",
    embeds: [
      buildRoundEmbed(selected.snapshot, selected.publicationUrl, displayRoundNumber(selected,selectedIndex)),
      buildTowerEmbed(selected.snapshot),
    ],
    components: announcementComponents(rounds, selectedIndex),
  };
}

export async function loadPublishedRounds(db, game, eventIds, organizerId = "") {
  const rows = await Promise.all(eventIds.map(eventId =>
    db.prepare("SELECT id,event_id,snapshot_json,published_at FROM team_publications WHERE game_id=? AND event_id=?" + (organizerId ? " AND organizer_id=?" : "") + " ORDER BY published_at DESC LIMIT 1")
      .bind(...(organizerId ? [game, eventId, organizerId] : [game, eventId])).first()
  ));
  const missing = [];
  const rounds = [];
  rows.forEach((row, index) => {
    if (!row) {
      missing.push(eventIds[index]);
      return;
    }
    try {
      rounds.push({
        eventId: eventIds[index],
        publicationId: row.id,
        publishedAt: row.published_at,
        snapshot: JSON.parse(row.snapshot_json),
        publicationUrl: "",
      });
    } catch {
      missing.push(eventIds[index]);
    }
  });
  return {rounds, missing};
}

export function isValidAnnouncementEventIds(eventIds) {
  return Array.isArray(eventIds)
    && eventIds.length >= 1 && eventIds.length <= 4
    && new Set(eventIds).size === eventIds.length
    && eventIds.every(eventId => typeof eventId === "string" && eventIdPattern.test(eventId))
    && announcementCustomId(eventIds, 0).length <= 100;
}

async function sendBotMessage(env, payload) {
  if (!env.DISCORD_BOT_TOKEN || !/^\d{15,25}$/.test(env.DISCORD_CHANNEL_ID || "")) return "failed";
  try {
    const response = await fetch("https://discord.com/api/v10/channels/" + env.DISCORD_CHANNEL_ID + "/messages", {
      method: "POST",
      headers: {"Authorization": "Bot " + env.DISCORD_BOT_TOKEN, "Content-Type": "application/json"},
      body: JSON.stringify(payload),
    });
    if (!response.ok) return "failed";
    const message = await response.json();
    return {status: "sent", messageId: message?.id || ""};
  } catch {
    return "failed";
  }
}

const registrationReminders = [
  {
    text: "💪 **พรี่โตเรียกรวมพล!**\nจอมยุทธ Path of Memories ทุกท่าน กล้ามที่ฟิตมาทั้งสัปดาห์ จะเก็บไว้โชว์หน้ากระจกทำไม เอามาเบ่งในสนาม Guild War กันดีกว่า!\nตัวตึงก็มา ตัวใหม่ก็มี ขาดท่านไปคนเดียว กล้ามกิลด์เราแฟบทันที",
    label: "👉 ลงทะเบียนแล้วไปลุยด้วยกัน",
  },
  {
    text: "📢 **พรี่โตประกาศตามหาจอมยุทธ!**\nไม่จำเป็นต้องเก่ง ไม่จำเป็นต้องเทพ แค่กดลงทะเบียนเป็นก็ผ่านเกณฑ์แล้ว\nตีโดนบ้าง วืดบ้าง ล้มบ้าง ไม่เป็นไร เพราะเราล้มไปด้วยกัน แล้วลุกมาเบ่งกล้ามต่อ! 💪😂",
    label: "👉 จองที่ใน Guild War สัปดาห์นี้",
  },
  {
    text: "⚔️ **กลองศึกดังแล้ว ยุทธภพกำลังจับตามอง!**\nพรี่โตขอเชิญจอมยุทธ Path of Memories จับอาวุธ ผนึกกำลังในศึก Guild War ประจำสัปดาห์\nหนึ่งคนอาจเป็นแค่สายลม แต่เมื่อรวมกัน เราคือพายุ! 🌪️",
    label: "👉 ลงชื่อร่วมศึก",
  },
  {
    text: "⏰ **พรี่โตเช็กชื่อ!**\nใครยังไม่ลงทะเบียน Guild War ยกกล้ามขึ้น! 💪\nกดแป๊บเดียว ได้มันส์กันทั้งกิลด์",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "💪 **พรี่โตเรียกรวมพลชาว Path of Memories!**\nเสาร์อาทิตย์นี้ใครว่างรอบไหน กดลงทะเบียน Guild War ไว้เลย! มาได้รอบเดียวก็มาเถอะ กล้ามพรี่มีสองข้าง แต่จะให้กอดป้อมทั้งสามพร้อมกันก็ไม่ไหว 😂",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "📢 **พรี่โตเปิดรับจอมยุทธหน้าใหม่ลง Guild War!**\nใครยังไม่เคยลงวอร์กับกิลด์เรา สัปดาห์นี้มาลองกันสักรอบไหม? กดลงทะเบียน เลือกรอบที่สะดวก แล้วมาลุยด้วยกัน เดี๋ยวพรี่โตออกหน้าให้เอง! 💪",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "⚔️ **สหายร่วมรบของพรี่โต อยู่ไหนกันบ้าง!**\nอาทิตย์ก่อนใครยืนเคียงบ่าเคียงไหล่กัน อาทิตย์นี้พรี่โตขอแรงอีกสักครั้ง! กดลงทะเบียน Guild War แล้วมาทำให้ยุทธภพจำชื่อ Path of Memories กัน! 🔥",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "⏰ **พรี่โตมาเตือนก่อนลืม!**\nใครอ่านแล้วคิดว่า “เดี๋ยวค่อยลง” พรี่โตขอให้เดี๋ยวนั้นเป็นเดี๋ยวนี้เลย 😂 กดลงทะเบียน Guild War เลือกรอบที่ว่าง แล้วอย่าลืมกดบันทึกนะ!",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "🛡️ **พรี่โตขอเสียงชาว Path of Memories หน่อย!**\nสายบุกยกมือ สายกันยกโล่ สายฮีลยกพัด ส่วนใครยกครบแล้ว วางลงก่อนสักข้าง จะได้มีมือกดลงทะเบียน Guild War! 💪",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "🔥 **พรี่โตชวนจัดตี้ลง Guild War!**\nมีเพื่อนคู่ใจที่ลุยด้วยกันประจำไหม? แท็กชวนกันมากดลงทะเบียนรอบเดียวกันเลย ใครมาคนเดียวก็มาอยู่กับพรี่โตได้ ไหล่พรี่กว้าง ที่ว่างยังเยอะ! 😂",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "🥁 **กลองศึกลั่นแล้ว จอมยุทธ Path of Memories!**\nหนึ่งคนเฝ้าป้อม หนึ่งคนเปิดทาง อีกหนึ่งคนคอยประคองเพื่อน ทุกตำแหน่งมีความหมาย พรี่โตขอเชิญทุกท่านกดลงทะเบียน Guild War แล้วมาร่วมศึกกันสุดสัปดาห์นี้! ⚔️",
    label: "👉 ลงทะเบียน Guild War",
  },
  {
    text: "👀 **พรี่โตขอเห็นชื่อจอมยุทธใน Guild War สัปดาห์นี้หน่อย!**\nใครยังไม่ได้ลงทะเบียน กดเลือกรอบที่มาได้เลยนะ พรี่โตอยากเห็นชื่อท่านในทีมพอ ๆ กับที่อยากเห็นกล้ามตัวเองในกระจก 💪😂",
    label: "👉 ลงทะเบียน Guild War",
  },
];

// Anchor the rotation to the first scheduled Friday so retries keep the same message.
const firstReminder = Date.parse("2026-12-25T11:00:00Z");
const weekMs = 7 * 24 * 60 * 60 * 1000;

async function registrationRoleId(env) {
  if (!env.DISCORD_BOT_TOKEN || !/^\d{15,25}$/.test(env.DISCORD_CHANNEL_ID || "")) return null;
  const headers = {Authorization: "Bot " + env.DISCORD_BOT_TOKEN};
  async function read(path) {
    const response = await fetch("https://discord.com/api/v10" + path, {
      headers, redirect: "manual", signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Discord lookup failed");
    return response.json();
  }
  try {
    const channel = await read("/channels/" + env.DISCORD_CHANNEL_ID);
    if (!/^\d{15,25}$/.test(channel.guild_id)) return null;
    const roles = await read("/guilds/" + channel.guild_id + "/roles");
    const matches = roles.filter(role => role.name === "Where Winds Meet Member");
    if (matches.length === 1 && matches[0].id !== channel.guild_id && /^\d{15,25}$/.test(matches[0].id)) {
      return matches[0].id;
    }
  } catch {
    // Keep the Friday reminder working even if Discord role lookup fails.
  }
  return null;
}

export async function sendRegistrationReminder(env, scheduledTime) {
  const week = Math.max(0, Math.floor((scheduledTime - firstReminder) / weekMs));
  const reminder = registrationReminders[week % registrationReminders.length];
  const registrationUrl = new URL("/games/where-winds-meet/guild-war/register/", env.PUBLIC_ORIGIN);
  const roleId = await registrationRoleId(env);
  if (!roleId) console.warn("Registration reminder proceeding without a role mention: no unique role resolved");
  const result = await sendBotMessage(env, {
    content: [
      ...(roleId ? [`<@&${roleId}>`] : []),
      reminder.text,
      "",
      "⭐ **ขาประจำ** ระบบลงให้แล้ว ถ้าไม่ว่างรอบไหน ให้ติ๊กออกในโหมดปกติแล้วกดบันทึกได้เลย เฉพาะสัปดาห์นี้นะ!",
    ].join("\n"),
    components: [{type: 1, components: [
      {type: 2, style: 5, label: reminder.label, url: registrationUrl.href},
    ]}],
    allowed_mentions: {parse: [], roles: roleId ? [roleId] : []},
    nonce: "war-" + new Date(scheduledTime).toISOString().slice(0, 10),
    enforce_nonce: true,
  });
  if (!result.messageId) throw new Error("Guild War registration reminder delivery failed");
}

export async function sendDiscordRoundBundle(env, rounds, origin) {
  const payload = buildAnnouncementPayload(rounds, 0);
  if (env.DISCORD_BOT_TOKEN || env.DISCORD_CHANNEL_ID) {
    return sendBotMessage(env, payload);
  }
  if (!env.DISCORD_WEBHOOK_URL) return "unconfigured";
  let webhook;
  try { webhook = new URL(env.DISCORD_WEBHOOK_URL); } catch { return "failed"; }
  if (webhook.protocol !== "https:" || !/(^|\.)discord(?:app)?\.com$/i.test(webhook.hostname) || !webhook.pathname.startsWith("/api/webhooks/")) return "failed";
  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload),
    });
    return response.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

export function attachPublicationUrls(rounds, origin) {
  return rounds.map(round => ({
    ...round,
    publicationUrl: origin + "/games/where-winds-meet/guild-war/published/" + round.eventId + "/" + round.publicationId,
  }));
}
