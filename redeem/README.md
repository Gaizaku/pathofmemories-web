# Where Winds Meet discovery

This worker stores observations only. No Discord request is made. The Friday reminder uses its own cron. Keep REDEEM_MODE off until the database and secrets are ready.

1. Apply 001_shadow.sql to the intended Supabase project using a migration role. Only the server role should call pom_scan. Use a dedicated project for the pilot when possible.
2. Configure SUPABASE_URL (https://PROJECT.supabase.co), SUPABASE_SECRET_KEY (server secret, never a publishable key) and YOUTUBE_API_KEY (YouTube Data API v3) as Worker secrets. Never put them in frontend variables or Git.
3. Set REDEEM_MODE to shadow in the test Worker configuration. Run the cron at minutes 7 and 37 UTC. Do not attach a second Friday reminder trigger to a test deployment. For local scheduled testing use the cron string 7,37 * * * * only.
4. Check the queries below. Set REDEEM_MODE back to off to stop collection.

The first successful scan per source marks the existing records as baseline. Subsequent observations of the same code, source and reference update one row. A missing record does not imply expiry. A YouTube candidate is not proof of redeemability. The pilot checks ten recent public uploads per channel, uses WWM context and explicit code labels, and ignores all-letter video candidates. No chat, pinned comments or Twitch monitoring. listed_at refers to the source timestamp, not the release date. Store only extracted evidence, not video descriptions. Review provider terms and retention before enabling continuous collection.

~~~sql
select source_id, attempted_at, succeeded_at, failures, last_error, last_count
from public.pom_sources order by source_id;

select code, min(first_seen) as first_seen, array_agg(distinct source_id) as sources,
  max(state) filter (where source_id='yar') as yar_state
from public.pom_evidence group by code
order by first_seen desc, code;
~~~

Run node --test guild-war-v2/redeem.test.mjs for the isolated tests.
