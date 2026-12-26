/** Paid inference is opt-in on the loopback-only developer server.
 * Hosted builds stay on the rules path even with a local .env copied in.
 * Host is an extra browser check, never the deployment trust boundary.
 */
export function allowLocalInference(req: Request): boolean {
  if (process.env.RISKFIT_LOCAL_AI !== "1" || process.env.RISKFIT_OFFLINE === "1"
      || process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_URL) return false;
  const host = req.headers.get("host");
  if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) return false;
  const origin = req.headers.get("origin");
  return !origin || origin === "http://" + host || origin === "https://" + host;
}
