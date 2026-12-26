import type { EngineOutput } from "@/lib/types";
import { findAsset } from "@/lib/assets";
import { displayUnits } from "@/lib/engine/weights";

export type Breakdown = NonNullable<EngineOutput["attribution"]>;
export const palette = ["#007665","#d58a30","#5069ba","#bf5979","#51ada3","#8d65ae","#6c7c40","#934935"];
export const pct = (value: number) => (value * 100).toFixed(2) + "%";

export function Allocation({rows}: {rows: Breakdown}) {
  const units = displayUnits(rows.map(row => row.weight));
  return (
    <section className="panel min-w-0">
      <h2>资产配置</h2>
      <div className="my-5 flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {rows.map(({symbol,weight},i) =>
          <div key={symbol} style={{flex:weight,background:palette[i]}} />)}
      </div>
      <ul className="space-y-2.5">
        {rows.map(({symbol},i) => (
          <li key={symbol} className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="h-2.5 w-2.5 rounded-full" style={{background:palette[i]}}/>
            <span className="font-medium">{findAsset(symbol)?.name}</span>
            <span className="font-mono text-xs text-slate-600">{symbol}</span>
            <b className="ml-auto">{(units[i]/100).toFixed(2)}%</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Attribution({rows}: {rows: Breakdown}) {
  const sorted = [...rows].sort((a,b) => (b.contribution ?? 0) - (a.contribution ?? 0));
  const top = sorted[0];
  if (!top || top.contribution === null) return (
    <section className="panel">
      <h2>波动归因</h2>
      <p className="mt-3 text-sm">组合波动接近零，无法可靠拆分各项贡献。</p>
    </section>
  );
  const peak = Math.max(...rows.map(row => Math.max(row.weight, row.contribution ?? 0)));
  const low = Math.min(0,...rows.map(row => row.contribution ?? 0));
  const scale = peak - low;
  const zero = -low / scale;
  const offsets = rows.filter(r => (r.contribution ?? 0) < 0);
  const weights = displayUnits(rows.map(r => r.weight));
  return (
    <section className="panel min-w-0" aria-label="波动归因">
      <h2>哪些资产在影响组合波动？</h2>
      <p className="mt-3 text-sm leading-6 text-slate-700">
        <strong className="text-emerald-900">{top.symbol}</strong> 的波动贡献{sorted[1]?.contribution === top.contribution ? "并列" : ""}最高，
        占组合波动的 <b>{pct(top.contribution)}</b>，持仓占比为 {(weights[rows.indexOf(top)]/100).toFixed(2)}%。
        {offsets.length > 0 && <span className="text-indigo-800"> {offsets.map(r => r.symbol).join("、")} 在这段样本中抵消了部分波动。</span>}
      </p>
      <div className="mt-5 flex flex-wrap gap-4 text-xs font-medium text-slate-700">
        <span><i className="legend bg-slate-400"/>持仓占比</span>
        <span><i className="legend bg-emerald-700"/>波动贡献</span>
        {low < 0 && <span><i className="legend bg-indigo-600"/>负贡献</span>}
      </div>
      <ol className="my-4 divide-y divide-slate-100">
        {sorted.map(row => (
          <li key={row.symbol} className="py-3">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <b>{findAsset(row.symbol)?.name}</b>
              <span className="font-mono text-xs text-slate-600">{row.symbol}</span>
            </div>
            {[row.weight, row.contribution ?? 0].map((value,i) => (
              <div key={i} className="flex items-center gap-3 text-sm">
                <span className="sr-only">{i ? "波动贡献" : "持仓占比"}</span>
                <div className="relative h-5 min-w-0 flex-1" aria-hidden="true">
                  <div className="absolute inset-y-0 w-px bg-slate-400" style={{left:zero*100+"%"}}/>
                  <div className={`absolute top-1.5 h-2 rounded-sm ${i === 0 ? "bg-slate-400" : value < 0 ? "bg-indigo-600" : "bg-emerald-700"}`}
                    style={{left:(zero+Math.min(0,value)/scale)*100+"%",width:Math.abs(value)/scale*100+"%"}} />
                </div>
                <span className={`w-24 text-right break-all ${i ? "font-semibold" : "text-slate-600"}`}>
                  {i ? pct(value) : (weights[rows.indexOf(row)]/100).toFixed(2)+"%"}
                </span>
              </div>
            ))}
          </li>
        ))}
      </ol>
      <details className="text-sm leading-6 text-slate-700">
        <summary className="font-semibold text-emerald-900">为什么持仓占比和波动贡献不同？</summary>
        <p className="mt-2">一项资产本身的波动幅度，以及它和组合是否同涨同跌，都会影响贡献。计算使用同一组日收益，将持仓权重乘以资产和组合的协方差，再除以组合收益方差。</p>
        <p className="mt-2">负贡献表示在该样本中抵消了部分波动，因此其他资产的贡献可能超过 100%。贡献合计按未舍入值计算。这项分析仅解释波动，不能直接解释总评分或实际亏损。</p>
      </details>
    </section>
  );
}
