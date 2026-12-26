"use client";

import { useState } from "react";
import { compareHistory, type HistorySnapshot } from "@/lib/engine/history";
import { withPlanLock, planWriteError, deleteHistory, samePlan, type Allocation, type Plan } from "@/lib/portfolio-library";
import RiskDrivers from "./RiskDrivers";
import type { EngineOutput, SimulationData } from "@/lib/types";
import { modeLabel } from "./scenario-baseline";

function stamp(snapshot: HistorySnapshot) {
  return new Date(snapshot.generatedAt).toLocaleString("sv-SE", { hour12: false });
}

function Change({ value }: { value: string }) {
  const [difference, unit] = value.split(" ");
  return <>{difference}{unit && <span className="block text-[11px] leading-4 sm:inline sm:text-sm"> {unit}</span>}</>;
}

function Source({ title, data }: { title: string; data: HistorySnapshot }) {
  return <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
    <p className="font-semibold text-slate-900">{title} · {data.simulated ? "模拟" : "原报告"} · {stamp(data)}</p>
    <p>{modeLabel[data.dataMode]}</p>
    <p>{data.sample ? `样本 ${data.sample.start} 至 ${data.sample.end} · ${data.sample.returns} 个收益观测` : "无样本区间"}</p>
  </div>;
}

interface Props {
  engine: EngineOutput;
  simulation?: SimulationData;
  plans: Plan[];
  allocation: Allocation;
  current: HistorySnapshot;
  refresh: () => void;
  composition: (rows: Allocation) => string;
}

export default function HistoryComparison({ engine, simulation, plans, allocation, current, refresh, composition }: Props) {
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const choices = plans.flatMap((plan, i) => plan.history.map(data => ({
    plan, data, name: plan.name || "方案 " + (i + 1),
    id: JSON.stringify([plan.rows, data.generatedAt, data.simulated]),
    matches: samePlan(plan.rows, allocation),
  }))).sort((a,b) => b.data.generatedAt.localeCompare(a.data.generatedAt));
  const choice = choices.find(c => c.id === selected)
    ?? choices.find(c => c.matches && c.data.generatedAt < current.generatedAt);
  if (!choices.length) return null;
  const result = choice && compareHistory(choice.data, current, choice.matches);
  async function remove() {
    if (!choice || !confirm("删除所选历史基线？方案名称与权重将保留。")) return;
    try {
      await withPlanLock(localStorage, choice.plan, () => deleteHistory(localStorage, choice.plan.rows, choice.data));
      setSelected("");
      setError("");
      refresh();
    } catch (error) { setError(planWriteError(error, "删除失败，请检查存储权限。")); }
  }

  return <section aria-label="历史对照" className="panel mt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2>历史对照</h2>
      <select aria-label="选择历史基线" value={choice?.id ?? ""} onChange={e => setSelected(e.target.value)}
        className="min-h-11 max-w-full truncate rounded-xl border border-slate-300 bg-white px-2 text-sm">
        {!choice && <option value="">选择已保存的基线</option>}
        {choices.map(c => <option key={c.id} value={c.id}>{c.name} · {stamp(c.data)} · {c.data.simulated ? "模拟" : "原报告"}</option>)}
      </select>
    </div>
    {choice && result && <>
      <p className="my-3 break-words text-sm text-emerald-900"><strong>{choice.name}</strong> · {composition(choice.plan.rows)}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Source title="历史" data={choice.data} />
        <Source title="本次" data={current} />
      </div>
      <div className="my-3 border-l-2 border-amber-500 pl-3 text-xs leading-5 text-amber-950">
        {choice.matches && choice.data.generatedAt === current.generatedAt && !choice.data.simulated &&
          <p>所选基线就是本次报告。下次重新体检后可查看变化。</p>}
        {result.notes.map(note => <p key={note}>{note}</p>)}
      </div>
      <RiskDrivers key={choice.id} before={choice.data} oldRows={choice.plan.rows} engine={engine} simulation={simulation} />
      <table className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
        <thead className="text-slate-600"><tr>
          <th className="w-[29%] py-2 text-left">风险指标</th><th>历史</th><th>本次</th><th className="w-[26%]">变化</th>
        </tr></thead>
        <tbody>{result.rows.map(row => <tr key={row.label} className="border-t border-slate-100">
          <th scope="row" className="py-2 text-balance text-left font-medium">{row.label}</th>
          <td>{row.before}</td><td className="font-semibold">{row.after}</td>
          <td className="py-1 text-slate-600"><Change value={row.change} /></td>
        </tr>)}</tbody>
      </table>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-600">
        <span>变化为本次减历史，评分用分，比例用百分点。按本机时区显示原报告生成时间。</span>
        <button type="button" className="min-h-11 hover:text-red-700" onClick={remove}>删除这条基线</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
