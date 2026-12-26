/**
 * Next evaluates server modules while producing the production bundle and
 * static pages. Queue workers must not connect to infrastructure in that
 * phase; they are runtime processes, not build dependencies.
 */
export const isNextBuild = process.env.NEXT_PHASE === "phase-production-build";
export const isStartupJobsDisabled =
  process.env.DZ23_DISABLE_STARTUP_JOBS === "true";

export function assertQueueRuntime(queueName: string): void {
  if (isNextBuild) {
    throw new Error(
      `Queue ${queueName} is unavailable during the Next production build`,
    );
  }
}
