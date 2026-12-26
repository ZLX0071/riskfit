"use client";

import { useEffect, useRef, useState } from "react";
import { decodePositions } from "@/lib/share-url";
import type { CardData } from "@/lib/share-card";
import ShareCard from "./ShareCard";

export default function LegacyShareCard() {
  const started = useRef(false);
  const [result, setResult] = useState<{ card: CardData; qr: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const queries = new URLSearchParams(window.location.search).getAll("p");
    window.history.replaceState(null, "", "/share");
    const positions = decodePositions(queries.length === 1 ? queries[0] : null);
    if (!positions) {
      setError("分享链接无效或已过期");
      return;
    }

    async function load() {
      try {
        const res = await fetch("/api/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ view: "card", positions }),
          signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) {
          setError(res.status === 429 ? "操作频繁，请稍后重新打开原链接" : "数据暂时不可用，请稍后重新打开原链接");
          return;
        }
        const card: CardData = await res.json();
        const QRCode = (await import("qrcode")).default;
        setResult({ card, qr: await QRCode.toDataURL(card.shareUrl, { margin: 1, width: 240 }) });
      } catch {
        setError("卡片生成失败，请稍后重新打开原链接");
      }
    }
    void load();
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!result) return <p role="status">正在生成分享卡片…</p>;
  return <>
    <p className="mb-3 text-xs leading-5 text-slate-600 print:hidden">旧链接按本次可用行情重新计算，可能与原报告不同。</p>
    <ShareCard {...result} />
  </>;
}
