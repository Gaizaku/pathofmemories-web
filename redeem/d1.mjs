// Each source commits independently. The final statement advances the watermark
// only after every chunk succeeded, including the first baseline import.
export async function saveScan(db, source, started, rows, failure = null) {
  const batch = [db.prepare(
    "INSERT INTO pom_sources(source_id) VALUES (?) ON CONFLICT DO NOTHING"
  ).bind(source)];

  if (!failure && rows.length) {
    // One JSON parameter per chunk keeps the number of bound parameters small.
    const upsert = db.prepare(`
      INSERT INTO pom_evidence
        (code, source_id, ref, state, listed_at, expires_at, first_seen, last_changed, baseline)
      SELECT json_extract(j.value,'$.code'), s.source_id, json_extract(j.value,'$.ref'),
             json_extract(j.value,'$.state'), json_extract(j.value,'$.listed_at'),
             json_extract(j.value,'$.expires_at'), ?1, ?1, s.succeeded_at IS NULL
      FROM pom_sources s, json_each(?2) j
      WHERE s.source_id = ?3 AND (s.attempted_at IS NULL OR s.attempted_at < ?1)
      ON CONFLICT(code,source_id,ref) DO UPDATE SET
        state=excluded.state, listed_at=excluded.listed_at,
        expires_at=excluded.expires_at, last_changed=excluded.last_changed
      WHERE state IS NOT excluded.state OR listed_at IS NOT excluded.listed_at
         OR expires_at IS NOT excluded.expires_at
    `);
    for (let i = 0; i < rows.length; i += 200) {
      batch.push(upsert.bind(started, JSON.stringify(rows.slice(i, i + 200)), source));
    }
  }
  batch.push(db.prepare(`
    UPDATE pom_sources SET attempted_at=?1, last_error=?2,
      failures=CASE WHEN ?2 IS NULL THEN 0 ELSE failures+1 END,
      succeeded_at=CASE WHEN ?2 IS NULL THEN ?1 ELSE succeeded_at END,
      last_count=CASE WHEN ?2 IS NULL THEN ?3 ELSE last_count END
    WHERE source_id=?4 AND (attempted_at IS NULL OR attempted_at < ?1)
  `).bind(started, failure, rows.length, source));
  await db.batch(batch);
}
