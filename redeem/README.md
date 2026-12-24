# Where Winds Meet discovery

This worker stores observations only. No Discord request is made. The Friday reminder uses its own cron. Keep REDEEM_MODE off until the database and secrets are ready.

Use Node 24 and current Wrangler. The REDEEM_DB binding names a separate D1 database, pathofmemories-redeem-codes. Never point it at GUILD_WAR_DB.

1. Run `npx wrangler d1 migrations apply REDEEM_DB --local` to initialize a local copy. The migration folder is redeem.
2. For remote use, check `npx wrangler d1 list`. If missing, create the dedicated database with `npx wrangler d1 create pathofmemories-redeem-codes`. Pin its returned database_id in the existing REDEEM_DB entry of wrangler.jsonc before enabling the job. Leave the Guild War entry unchanged.
3. Run `npx wrangler d1 migrations apply REDEEM_DB --remote` on the verified database. For YouTube, add YOUTUBE_API_KEY via Worker secrets. With no key only yar.gg runs. Keep the key out of Git and frontend code.
4. Set REDEEM_MODE to shadow in the intended deployment. The cron runs at minutes 7 and 37 UTC. Avoid attaching a duplicate Friday reminder to a test deployment. For local testing invoke only the cron string 7,37 * * * *. Return to off to stop scans.
5. Check the queries below. attempted_at and succeeded_at track scans per source. last_changed records changes to an observation. Unchanged evidence does not trigger an update. Review failures and stale scans before trusting a feed.

The first successful scan per source marks the existing records as baseline. Subsequent observations of the same code, source and reference update one row. A missing record does not imply expiry. A YouTube candidate is not proof of redeemability. The pilot checks ten recent public uploads per channel, uses WWM context and explicit code labels, and ignores all-letter video candidates. No chat, pinned comments or Twitch monitoring. listed_at refers to the source timestamp, not the release date. Store only extracted evidence, not video descriptions. Review provider terms and retention before enabling continuous collection.

~~~sql
select source_id, attempted_at, succeeded_at, failures, last_error, last_count
from pom_sources order by source_id;

select code, min(first_seen) as first_seen, group_concat(distinct source_id) as sources,
  max(state) filter (where source_id='yar') as yar_state
from pom_evidence group by code
order by first_seen desc, code;
~~~

Run node --test guild-war-v2/redeem.test.mjs for the isolated tests.
