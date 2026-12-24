import { runMonitor } from "./monitor.mjs";

export default {
  async scheduled(controller, env) {
    if (controller.cron !== "7,37 * * * *") return;
    // Pass only the dedicated database and mode. This worker polls yar.gg only.
    await runMonitor({ REDEEM_DB: env.REDEEM_DB, REDEEM_MODE: env.REDEEM_MODE });
  },
};
