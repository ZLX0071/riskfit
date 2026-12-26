"use client";

import { useState } from "react";
import type { CardData } from "@/lib/share-card";

const source = {
  snapshot: "含内置快照 · 仅作演示",
  cache: "含缓存行情",
  live: "在线行情",
};

function issuedAt(iso?: string) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "未提供";
  return new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export default function ShareCard({ card, qr, example = false }: { card: CardData; qr: string; example?: boolean }) {
  const [showNames, setShowNames] = useState(false);
  return (
    <>
      <div className="w-full break-inside-avoid overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-1 bg-emerald-900 px-4 py-3 text-xs font-bold text-white print:bg-white print:text-black">
          <span>RISKFIT · 组合风险体检台</span>
          {example && <span className="rounded-md bg-emerald-100 px-2 py-1 text-emerald-950">示例组合</span>}
        </div>
        <div className="px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-bold">{card.score}</span>
            <span className="text-sm text-slate-600">/ 10 风险体质分</span>
          </div>
          <p className="mt-1 text-xs text-slate-600">分数越高，风险越高。</p>
          <dl className="my-2 divide-y divide-slate-100 text-sm">
            {card.rows.map(r => (
              <div key={r.label} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                <dt className="text-slate-600">{r.label}</dt>
                <dd className="font-semibold">{r.value}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t border-slate-200 pt-2 text-xs leading-5 text-slate-600">
            <p className="font-semibold text-emerald-900">行情来源 · {source[card.dataMode]}</p>
            <p>样本区间 · {card.sample ? card.sample.start + " 至 " + card.sample.end : "未提供"}</p>
            <p>生成时间 · {issuedAt(card.generatedAt)}</p>
          </div>
          {showNames && <ul aria-label="资产名称" className="mt-2 flex flex-wrap gap-1">
            {card.holdings.map(h => (
              <li key={h.symbol} className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">{h.name}</li>
            ))}
          </ul>}
        </div>
        <div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="扫码测你的组合风险" className="size-20 shrink-0 rounded-lg bg-white" />
          <div className="text-xs leading-5">
            <p className="font-semibold">扫码仅打开空白体检页，不含持仓。</p>
            <p className="mt-1 text-slate-600">风险教育用途 · 不构成投资建议</p>
          </div>
        </div>
      </div>
      <div className="mt-2 w-full text-sm print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-4 accent-emerald-800" checked={showNames}
              onChange={e => setShowNames(e.target.checked)} />
            显示资产名称
          </label>
          <button type="button" onClick={() => window.print()}
            className="min-h-11 rounded-xl bg-emerald-900 px-3 font-semibold text-white hover:bg-emerald-800">
            打印 / 保存 PDF
          </button>
        </div>
        <p role="status" className="mt-1 text-xs leading-5 text-slate-600">
          {showNames ? "截图和打印将包含资产名称，不含金额。" : "截图和打印均隐藏资产名称与金额。"}
        </p>
      </div>
    </>
  );
}
