"use client";

import { useMemo } from "react";
import { chartSeries, describePoint } from "@/lib/engine/replay-display";

type Chart = ReturnType<typeof chartSeries>;

export default function ReplayChart({ points, index, seek }: {
  points: Parameters<typeof chartSeries>[0]; index: number; seek: (index: number) => void;
}) {
  const chart = useMemo(() => chartSeries(points), [points]);
  const current = points[index];
  const text = describePoint(current);
  const cursor = chart.x(index) + "%";
  const last = points.length - 1;

  return <>
    <div className="my-4 grid grid-cols-2 gap-2 tabular-nums sm:gap-4">
      <Reading title="原组合" value={text.original} drawdown={text.originalDrawdown} />
      <Reading title="模拟组合" value={text.trial} drawdown={text.trialDrawdown} trial />
    </div>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
      <time className="font-semibold" dateTime={current.date}>{current.date}</time>
      <span>模拟减原组合 <b>{text.difference}</b></span>
    </div>
    <div className="relative my-5 ml-12 mr-2 h-44 cursor-crosshair sm:h-56" role="img"
      aria-label={`累计涨跌幅，${current.date} 原组合 ${text.original}，模拟组合 ${text.trial}`}
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        seek(Math.round((event.clientX - rect.left) / rect.width * last));
      }}>
      {chart.ticks.map(tick => <div key={tick.label} className="absolute w-full border-t border-slate-200" style={{top: tick.position+"%"}}>
        <span className="absolute right-full mr-2 -translate-y-1/2 text-xs text-slate-600">{tick.label}</span>
      </div>)}
      <div className="absolute w-full border-t border-slate-400" style={{top:chart.y(0)+"%"}} />
      <svg className="absolute h-full w-full overflow-visible" viewBox="0 0 800 200" preserveAspectRatio="none"
        aria-hidden="true" style={{clipPath: `inset(-4px ${100-chart.x(index)}% -4px -4px)`}}>
        <Line chart={chart} name="original" />
        <Line chart={chart} name="trial" />
      </svg>
      <div className="absolute h-full border-l border-dashed border-slate-500" style={{left:cursor}} />
      {(["original","trial"] as const).map(key => <span key={key}
        className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
        style={{background:key === "trial" ? "#007665" : "#5355aa",left:cursor,top:chart.y(current[key])+"%"}} />)}
    </div>
    <div className="ml-10">
      <input type="range" min={0} max={last} value={index} aria-label="回放日期" aria-valuetext={current.date}
        className="replay-range w-full cursor-pointer accent-emerald-800" onChange={e=>seek(e.target.valueAsNumber)} />
      <div className="flex justify-between text-xs text-slate-600"><span>{points[0].date}</span><span>{points[last].date}</span></div>
    </div>
    {chart.peakLoss > 0 && <button type="button" className="mt-1 min-h-11 text-left text-sm font-semibold text-emerald-800 underline underline-offset-4"
      onClick={()=>seek(chart.peakLoss)}>定位模拟组合全期最大回撤日 · {points[chart.peakLoss].date}</button>}
  </>;
}

function Reading({title,value,drawdown,trial=false}: {title:string;value:string;drawdown:string;trial?:boolean}) {
  return <div className={trial ? "rounded-xl bg-emerald-50 p-3 text-emerald-950" : "rounded-xl bg-indigo-50 p-3 text-indigo-950"}>
    <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold">
      <span className={trial ? "w-5 border-t-[3px] border-[#007665]" : "w-5 border-t-[3px] border-dashed border-[#5355aa]"} />
      {title}
    </p>
    <b className="my-1 block text-lg sm:text-2xl">{value}</b>
    <span className="text-xs">截至当日最大回撤 <strong>{drawdown}</strong></span>
  </div>;
}

function Line({chart,name}: {chart:Chart;name:"original"|"trial"}) {
  return <polyline points={chart[name]} fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
    stroke={name === "trial" ? "#007665" : "#5355aa"} strokeWidth={name === "trial" ? 2.25 : 3}
    strokeDasharray={name === "trial" ? undefined : "5 4"} />;
}
