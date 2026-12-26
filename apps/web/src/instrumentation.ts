let initialized = false;

/**
 * Add things here to be executed during server startup.
 *
 * more details here: https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  if (process.env.NEXT_RUNTIME === "nodejs" && !initialized) {
    // Explicit local-preview escape hatch. It is off by default and must never
    // be enabled for a production process that needs background reconciliation.
    if (process.env.DZ23_DISABLE_STARTUP_JOBS === "true") {
      initialized = true;
      return;
    }

    const { startBackgroundJobs } =
      await import("~/server/startup/background-jobs");
    await startBackgroundJobs();

    initialized = true;
  }
}
