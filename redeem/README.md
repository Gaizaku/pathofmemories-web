# Where Winds Meet discovery

The dedicated pathofmemories-redeem-shadow Worker scans https://codes.yar.gg/api/codes at minutes 07 and 37 each hour. It has no public route, Guild War binding, Discord integration or YouTube key. Only REDEEM_MODE and REDEEM_DB reach the monitor. The web Worker remains independent.

## Deploy or update

Use Node 24 and run from the repository root. Check the database ID in wrangler.redeem.toml against pathofmemories-redeem-codes in the target account before migrating. Use the explicit configuration for every command.

~~~sh
npm ci
node --test guild-war-v2/redeem.test.mjs
npx wrangler d1 migrations apply REDEEM_DB --remote --config wrangler.redeem.toml
npx wrangler deploy --config wrangler.redeem.toml
npx wrangler d1 execute REDEEM_DB --remote --config wrangler.redeem.toml --command "SELECT * FROM pom_sources"
~~~

For local migration, replace --remote with --local. To pause scans, set REDEEM_MODE to "off" in wrangler.redeem.toml and redeploy only this Worker.

## Verify

Compare succeeded_at after consecutive scheduled runs. It should advance by about 30 minutes with failures at zero. On failure, attempted_at advances and last_error records the cause. The first successful scan marks baseline rows. Matching code, source and reference update one record only if its data changed. Absence from the feed does not imply expiry. listed_at comes from the feed.

~~~sql
select source_id, attempted_at, succeeded_at, failures, last_error, last_count
from pom_sources order by source_id;

select code, min(first_seen) as first_seen, group_concat(distinct source_id) as sources,
  max(state) filter (where source_id='yar') as yar_state
from pom_evidence group by code
order by first_seen desc, code;
~~~
