"use client";

import { Analytics } from "@vercel/analytics/react";

export default function PrivateAnalytics() {
  return <Analytics beforeSend={event => ({ ...event, url: event.url.split(/[?#]/)[0] })} />;
}
