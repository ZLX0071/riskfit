import type { CardData } from "@/lib/share-card";

export default function ShareCard({card, qr}: {card: CardData; qr: string}) {
  return (
    <>
      <div className="w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg">
        <div className="bg-gradient-to-r from-emerald-600 to-emerald-500 px-6 py-4">
          <p className="text-sm font-bold tracking-widest text-white">RISKFIT · 组合风险体检台 {card.dataMode === "snapshot" && " · 快照演示"}</p>
        </div>
        <div className="px-6 py-5">
          <div className="flex items-baseline gap-2">
            <span className="text-6xl font-bold text-slate-900">{card.score}</span>
            <span className="text-slate-400">/ 10 风险体质分</span>
          </div>
          <div className="mt-4 space-y-2">
            {card.rows.map((r) => (
              <div key={r.label} className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm">
                <span className="text-slate-500">{r.label}</span>
                <span className="font-semibold text-slate-900">{r.value}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {card.holdings.map((h) => (
              <span key={h.symbol} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                {h.name}
              </span>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-4 border-t border-slate-100 bg-slate-50 px-6 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="扫码测你的组合风险" className="h-24 w-24 rounded-lg bg-white" />
          <div className="text-sm">
            <p className="font-semibold text-slate-900">扫码测你的组合风险</p>
            <p className="mt-1 text-xs text-slate-500">风险教育用途 · 不构成投资建议</p>
          </div>
        </div>
      </div>
      <p className="mt-5 rounded-full bg-amber-50 px-4 py-2 text-xs text-amber-700">
        截图分享 · 包含资产名称，不含金额
      </p>
    </>
  );
}
