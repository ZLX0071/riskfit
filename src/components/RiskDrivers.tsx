"use client";

import { useMemo, useState } from "react";
import { analyzeDrivers, type DriverRow } from "@/lib/engine/drivers";
import type { HistorySnapshot } from "@/lib/engine/history";
import type { Allocation } from "@/lib/portfolio-library";
import type { EngineOutput, SimulationData } from "@/lib/types";

function explanation(row: DriverRow) {
  if (row.weight === "持平" && row.other === "持平") return "按显示精度，两步均无变化。";
  if (row.weight === "持平") return "按本次样本重算，权重差异没有改变这一读数。变化出现在第一步。";
  if (row.other === "持平") return "旧权重重算后读数不变，差异出现在切换权重时。";
  if (row.weight[0] !== row.other[0]) return "两步影响方向相反，部分或全部抵消。";
  return "两步影响方向一致，共同形成了本次变化。";
}

interface Props {
  before: HistorySnapshot;
  oldRows: Allocation;
  engine: EngineOutput;
  simulation?: SimulationData;
}

export default function RiskDrivers({ before, oldRows, engine, simulation }: Props) {
  const [metric, setMetric] = useState("年化波动率");
  const result = useMemo(() => analyzeDrivers(before, oldRows, engine, simulation),
    [before, oldRows, engine, simulation]);
  const row = result.rows.find(r => r.label === metric) ?? result.rows[0];
  return <section aria-label="风险变化原因" className="my-4 rounded-2xl border border-emerald-900/10 bg-emerald-50/60 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-emerald-950">风险变化原因</h3>
      {row && <select aria-label="分析指标" value={row.label} onChange={e => setMetric(e.target.value)}
        className="min-h-11 max-w-full rounded-xl border border-emerald-900/20 bg-white px-2">
        {result.rows.map(r => <option key={r.label}>{r.label}</option>)}
      </select>}
    </div>
    {result.reason && <p className="mt-2 text-slate-700">{result.reason}</p>}
    {row && <div aria-live="polite">
      <p className="my-3 leading-6"><strong className="mr-2 text-emerald-950">总变化 {row.total}</strong>{explanation(row)}</p>
      <ol className="grid gap-2 sm:grid-cols-2">
        {[
          ["样本与其他差异", "保留历史权重，换用本次样本", row.before, row.bridge, row.other],
          ["权重影响", "固定本次样本，换用本次权重", row.bridge, row.after, row.weight],
        ].map(([title, detail, start, end, diff]) => <li key={title} className="rounded-xl border border-emerald-900/10 bg-white p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="font-semibold">{title}</span>
            <strong className="text-emerald-900">{diff}</strong>
          </div>
          <p className="my-1 text-lg font-semibold tabular-nums">{start} <span className="text-slate-400">→</span> {end}</p>
          <p className="text-xs leading-5 text-slate-600">{detail}</p>
        </li>)}
      </ol>
      {result.movements.length > 0 && <details className="mt-2 text-xs leading-5">
        <summary className="cursor-pointer py-2 font-semibold text-emerald-900">查看权重变化</summary>
        <ul className="flex flex-wrap gap-x-4">{result.movements.map(text => <li key={text}>{text}</li>)}</ul>
        <p>按权重差的绝对值排序，仅展示可见变化。权重变化大小不等于风险贡献大小。</p>
      </details>}
      <p className="mt-2 text-xs leading-5 text-slate-600">先换样本，再换权重。第一步可能包含行情、样本窗口或计算口径的差异。拆分结果与顺序有关。</p>
    </div>}
  </section>;
}
