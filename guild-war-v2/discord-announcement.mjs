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

export async function sendRegistrationReminder(env, scheduledTime) {
  const registrationUrl = new URL("/games/where-winds-meet/guild-war/register/", env.PUBLIC_ORIGIN);
  const result = await sendBotMessage(env, {
    content: [
      "⚔️ **PathOfMemories • ลงทะเบียน Guild War เสาร์–อาทิตย์นี้**",
      "ใครพร้อมลงวอร์ เลือกรอบที่มาได้ เลือกชุดอาวุธและ Role แล้วกด **บันทึกการลงทะเบียน** ได้เลย!",
      "",
      "⭐ **ขาประจำ** ถ้ามาครบทุกรอบตามที่ตั้งไว้ ระบบลงให้แล้ว",
      "ถ้ารอบไหนไม่ว่าง ให้ติ๊กออกในโหมดปกติแล้วกดบันทึก สัปดาห์หน้ารอบเดิมจะกลับมาเอง",
    ].join("\n"),
    components: [{type: 1, components: [
      {type: 2, style: 5, label: "ลงทะเบียน Guild War", url: registrationUrl.href},
    ]}],
    allowed_mentions: {parse: []},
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
