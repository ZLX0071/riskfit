const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const localIp = /^(?:127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/i;

/** Only an explicitly enabled local developer process may request inference.
 * The application must also be bound to loopback. Never trust Host alone.
 */
export function allowLocalInference(req: Request): boolean {
  if (process.env.RISKFIT_LOCAL_AI !== "1" || process.env.RISKFIT_OFFLINE === "1"
      || process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL
      || process.env.VERCEL_BRANCH_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL
      || process.env.VERCEL_TARGET_ENV || process.env.VERCEL_DEPLOYMENT_ID) return false;

  const host = req.headers.get("host");
  if (!host || !loopback.test(host) || !loopback.test(new URL(req.url).host)) return false;
  // Next also populates x-forwarded-* for direct connections. Only accept
  // one local hop and reject ambiguous chains or rewritten public hosts.
  const forwardedHost = req.headers.get("x-forwarded-host");
  if (req.headers.has("forwarded") || (forwardedHost !== null && forwardedHost !== host)) return false;
  for (const name of ["x-forwarded-for", "x-real-ip"]) {
    const ip = req.headers.get(name);
    if (ip !== null && !localIp.test(ip)) return false;
  }
  const origin = req.headers.get("origin");
  return origin === null || origin === "http://" + host || origin === "https://" + host;
}
