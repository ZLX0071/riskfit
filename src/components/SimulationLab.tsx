"use client";

import { useRef, useState } from "react";
import { simulate } from "@/lib/engine";
import { adjustWeights, displayUnits, maxWeightUnits } from "@/lib/engine/weights";
import type { EngineOutput, SimulationData } from "@/lib/types";
import { findAsset } from "@/lib/assets";
import { Attribution, palette, pct, type Breakdown } from "./RiskBreakdown";
import WeightEntry from "./WeightEntry";
import CustomStress from "./CustomStress";
import CrisisReplay from "./CrisisReplay";
import { SavePortfolio } from "./PortfolioLibrary";

const leader = (rows: Breakdown) => rows.reduce((a,b) => a.weight >= b.weight ? a : b).symbol;

function Comparison({title,rows}: {title:string;rows:[string,string,string][]}) {
  return (
    <section className="panel min-w-0">
      <h2>{title}</h2>
      <table className="mt-3 w-full table-fixed text-right text-sm">
        <thead className="text-slate-600">
          <tr><th scope="col" className="w-2/5 text-left">项目</th><th scope="col" className="text-center">原组合</th><th scope="col" className="rounded-t-lg bg-emerald-50 py-2 text-center text-emerald-900">模拟组合</th></tr>
        </thead>
        <tbody>{rows.map(([name, a, b]) => (
          <tr key={name} className="border-t border-slate-100">
            <th scope="row" className="py-3 text-left font-medium">{name}</th>
            <td className="break-all text-center text-slate-600">{a}</td>
            <td className="bg-emerald-50 text-center font-bold text-emerald-950 break-all">{b}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

export default function SimulationLab({engine, data, ratioOnly, active}: {
  engine: EngineOutput; data: SimulationData; ratioOnly: boolean; active: boolean;
}) {
  const original = engine.attribution!;
  const [trial,setTrial] = useState(engine);
  const [error,setError] = useState("");
  const anchor = useRef<{index:number;weights:number[]} | null>(null);
  const rows = trial.attribution!;
  const weights = rows.map(r => r.weight);
  const units = displayUnits(weights);
  const oldLeader = leader(original);
  const newLeader = leader(rows);
  const adverse = trial.scenarios.filter((s,i) =>
    s.lossPct > engine.scenarios[i].lossPct && pct(s.lossPct) !== pct(engine.scenarios[i].lossPct));
  const old = engine.metrics;
  const next = trial.metrics;

  function change(index:number, target:number) {
    try {
      // Reuse the unrounded proportions across gestures on the same asset.
      // Only a successful change to another asset establishes a new baseline.
      const base = anchor.current?.index === index ? anchor.current : { index, weights };
      const adjusted = target === displayUnits(base.weights)[index]
        ? base.weights
        : adjustWeights(base.weights, index, target);
      setTrial(simulate(engine, data, adjusted));
      anchor.current = base;
      setError("");
    } catch {
      setError("当前样本无法完成试算，已保留上一次结果。可恢复原始配置。");
    }
  }
  function reset() {
    setTrial(engine);
    anchor.current = null;
    setError("");
  }
  return (
    <div className="space-y-5">
      <div className="lab-strip flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#093e38] px-4 py-3 text-white">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <b>模拟组合</b>
          <span>评分 <b>{trial.score.total}</b></span>
          <span>波动率 <b>{pct(next.annualVol)}</b></span>
          <span>回撤 <b>{pct(next.maxDrawdown)}</b></span>
        </div>
        <button onClick={reset} className="py-2 text-sm font-semibold text-[#c1f5bf] underline underline-offset-4">恢复原始配置</button>
      </div>
      <CustomStress original={original} trial={rows} />
      <CrisisReplay original={original} trial={rows} active={active} replay={data.replay} />
      <div className="grid items-start gap-5 md:grid-cols-[0.95fr_1.05fr]">
        <section className="panel min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2>调整持仓权重</h2>
            <span className="text-sm font-semibold text-emerald-800">合计 {(units.reduce((a,b) => a+b,0)/100).toFixed(2)}%</span>
          </div>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            固定标的、{ratioOnly ? "" : "总市值和"}行情样本。拖动滑块或点按百分比输入，其余按比例联动。每项至少保留 0.01%，试算不会修改原报告。
          </p>
          <div className="my-4 divide-y divide-slate-100">
            {rows.map((row,i) => (
              <div key={row.symbol} className="pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{findAsset(row.symbol)?.name}</span>
                  <span className="font-mono text-xs text-slate-600">{row.symbol}</span>
                  <WeightEntry symbol={row.symbol} units={units[i]} count={rows.length}
                    onApply={target => change(i, target)} />
                </div>
                <input id={"weight-"+i} aria-label={row.symbol+" 模拟权重"} type="range" className="weight-slider"
                  aria-valuetext={(units[i]/100).toFixed(2)+"%"} min={1} max={maxWeightUnits(rows.length)}
                  step={1} value={Math.max(1,Math.min(units[i],maxWeightUnits(rows.length)))}
                  style={{color:palette[i], background: `linear-gradient(to right, currentColor ${units[i]/100}%, #e1e9e6 0) center / 100% 6px no-repeat`}}
                  onChange={e=>change(i,e.target.valueAsNumber)} />
              </div>
            ))}
          </div>
          {units.some(v => v === 0) && <p className="mb-3 text-sm text-amber-900">极小权重显示为零。首次调整后按基点分配，保留所有标的。</p>}
          {error && <p role="alert" className="my-3 text-sm text-red-700">{error}</p>}
          <SavePortfolio rows={rows} engine={trial} simulated />
        </section>
        <div className="min-w-0 space-y-5">
          <Comparison title="风险指标对照" rows={[
            ["风险体质分",String(engine.score.total),String(trial.score.total)],
            ["年化波动率",pct(old.annualVol),pct(next.annualVol)],
            ["最大回撤",pct(old.maxDrawdown),pct(next.maxDrawdown)],
            ["单日 VaR",pct(old.var95Pct),pct(next.var95Pct)],
            ["最大持仓占比",pct(old.topWeight),pct(next.topWeight)],
          ]}/>
          <Comparison title="压力情景 · 损失比例" rows={[
            ...engine.scenarios.map((s,i):[string,string,string]=>[s.name,pct(s.lossPct),pct(trial.scenarios[i].lossPct)]),
            ["腰斩对象",oldLeader,newLeader],
          ]}/>
          <p className="px-1 text-sm leading-6 text-slate-700" role="status">
            {oldLeader !== newLeader ? "最大持仓已改变，两组腰斩情景冲击的是不同资产。" : "腰斩情景以最大持仓为冲击对象，并列时取首项。"}
            {adverse.length > 0
              ? <strong className="mt-2 block text-amber-900">相比原组合，{adverse.map(s => s.name).join("、")}的估算损失比例上升。</strong>
              : "请同时观察各项指标，模拟结果不代表未来表现。"}
          </p>
        </div>
      </div>
      <Attribution rows={rows}/>
    </div>
  );
}
