import { useEffect, useState } from "react";
import "./WeeklyActivities.css";

const dayMs = 86400000;
const bangkokOffset = 7 * 3600000;
const bangkokDay = () => Math.floor((Date.now() + bangkokOffset) / dayMs);

// Day indices start on Monday. Equal start times keep their display order.
const activities = [
  { name: "Guild War", kind: "war", time: "19:30–21:30", days: [5, 6] },
  { name: "Guild Party", kind: "party", time: "21:00", days: [0, 1, 2, 3, 4, 5, 6] },
  { name: "Breaking Army", kind: "army", time: "21:00–23:00", days: [2, 4] },
  { name: "Showdown", kind: "duel", time: "21:00–23:00", days: [1, 3], mode: "PVP" },
  { name: "Skyward Bond", kind: "bond", time: "21:00–00:00", days: [4], mode: "GVE" },
];

export function WeeklyActivities({ language, title }: { language: "th" | "en"; title: string }) {
  const th = language === "th";
  const [today, setToday] = useState(bangkokDay);
  useEffect(() => {
    const update = () => setToday(bangkokDay());
    const timer = window.setTimeout(update, (today + 1) * dayMs - bangkokOffset - Date.now() + 50);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [today]);

  const monday = today - (new Date(today * dayMs).getUTCDay() + 6) % 7;
  const locale = th ? "th-TH" : "en-GB";
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const dateLabel = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });

  return (
    <section className="weekly" aria-labelledby="weekly-title">
      <header className="weekly-heading">
        <div>
          <p className="eyebrow">WHERE WINDS MEET · PATH OF MEMORIES</p>
          <h1 id="weekly-title">{title}</h1>
          <p>{th ? "ทุกสัปดาห์ · เวลาไทย (UTC+7)" : "Every week · Bangkok time (UTC+7)"}</p>
        </div>
        <a href="/games/where-winds-meet/guild-war/register/">
          {th ? "ลงทะเบียน Guild War" : "Register for Guild War"} <span aria-hidden="true">↗</span>
        </a>
      </header>
      <ol className="weekly-grid">
        {Array.from({ length: 7 }, (_, index) => {
          const day = monday + index;
          const date = new Date(day * dayMs);
          return (
            <li key={day} aria-current={day === today ? "date" : undefined}>
              <h2>
                {day === today && <small>{th ? "วันนี้" : "Today"}</small>}
                {weekday.format(date)}
                <time dateTime={date.toISOString().slice(0, 10)}>{dateLabel.format(date)}</time>
              </h2>
              <ul>
                {activities.filter(event => event.days.includes(index)).map(event => (
                  <li className={"weekly-event weekly-" + event.kind} key={event.kind}>
                    <span>{event.time}</span>
                    <strong>{event.name}</strong>
                    {event.mode && <small>{event.mode}</small>}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <aside className="weekly-realm">
        <span aria-hidden="true">✦</span>
        <div>
          <h2>Hero’s Realm · {th ? "ดัน 10 ทุกวันหลัง Guild Party" : "10-player runs daily after Guild Party"}</h2>
          <p>{th ? "อยากลงดัน 10 ทั้งแบบกิลด์และแบบธรรมดา หรือดัน 5 ก็ชวนเพื่อน ๆ ได้เลย ไม่ต้องเกรงใจ มีคนพร้อมช่วยเสมอ!" :
            "Ask your guildmates to join a guild or regular 10-player run, or a 5-player dungeon. We’re happy to help!"}</p>
        </div>
      </aside>
    </section>
  );
}
