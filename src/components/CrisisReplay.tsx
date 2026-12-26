"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReplayWindow, SimulationData } from "@/lib/types";
import { buildReplay } from "@/lib/engine/replay";
import { pct, type Breakdown } from "./RiskBreakdown";
import ReplayChart from "./ReplayChart";

const periods = { y2022: "2022 全年", y2008: "2008 金融危机" };
const sources = {snapshot:"内置快照",live:"在线行情",cache:"缓存行情"};
const control = "min-h-11 rounded-xl border border-emerald-900/20 px-3 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-40";

interface Props {
  original: Breakdown;
  trial: Breakdown;
  active: boolean;
}

export default function CrisisReplay({replay, ...props}: Props & { replay: SimulationData["replay"] }) {
  const [open,setOpen] = useState(false);
  const [period,setPeriod] = useState<keyof typeof periods>("y2022");
  return <section className="panel print:hidden" aria-label="历史危机动态回放">
    <button type="button" className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 text-left"
      aria-expanded={open} aria-controls="crisis-window" onClick={()=>setOpen(!open)}>
      <span className="text-lg font-semibold">历史危机动态回放</span>
      <span className="rounded-full bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">{open ? "收起 ↑" : "查看走势 ↓"}</span>
    </button>
    {!open && <p className="mt-1 text-sm leading-6 text-slate-600">把两组配置放回历史，逐日对照累计涨跌与最大回撤。</p>}
    <div id="crisis-window" hidden={!open}>
      <div className="my-3 flex flex-wrap gap-2">
        {(["y2022","y2008"] as const).map(id=><button type="button" key={id} aria-pressed={id===period}
          className={id===period ? "min-h-11 rounded-xl bg-emerald-900 px-3 text-sm font-semibold text-white" : control}
          onClick={()=>setPeriod(id)}>{periods[id]}</button>)}
      </div>
      {open && (replay?.[period] ?
        <WindowPlayer key={period} data={replay[period]} {...props} /> :
        <p role="status">本次报告没有该时段的回放数据，其他试算仍可使用。</p>)}
    </div>
  </section>;
}

function WindowPlayer({data,original,trial,active}: Props & {data:ReplayWindow}) {
  const [hold,setHold] = useState(false);
  const [cursor,setCursor] = useState<number | null>(null);
  const [playing,setPlaying] = useState(false);
  const [speed,setSpeed] = useState(1);
  const result = useMemo(()=>buildReplay(data,original,trial,hold),[data,original,trial,hold]);
  const {points,reason} = result;
  const last = points.length-1;
  const index = cursor ?? last;
  const missing = Array.isArray(data.missing) ? data.missing : [];
  const canHold = missing.length > 0 && missing.length < original.length && data.dates?.length > 1;

  function seek(i:number) {
    setPlaying(false);
    setCursor(Math.max(0,Math.min(last,i)));
  }
  useEffect(()=>{
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener("visibilitychange",pause);
    return ()=>document.removeEventListener("visibilitychange",pause);
  },[]);
  useEffect(()=>{ setPlaying(false); },[active,trial]);
  useEffect(()=>{
    if (!playing || !active || reason) return;
    if (index >= last) { setPlaying(false); return; }
    const timer = setTimeout(()=>setCursor(index+1),100/speed);
    return ()=>clearTimeout(timer);
  },[playing,active,reason,index,last,speed]);

  return <div className="text-sm">
    {!!missing.length && <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 leading-6 text-amber-950">
      <p><b>缺少完整报价</b> · {missing.join("、")}</p>
      <p>缺失部分占原组合 {pct(result.originalMissing)}，模拟组合 {pct(result.trialMissing)}。</p>
      {canHold && <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <input type="checkbox" className="size-5 shrink-0 accent-emerald-800" checked={hold}
          onChange={e=>{setHold(e.target.checked);setPlaying(false);setCursor(null);}} />
        假设缺失部分全期不涨不跌
      </label>}
      {hold && <p>此为部分行情模拟，缺失部分按期初价值保留，不代表这些资产的历史表现。</p>}
    </div>}
    {reason ? <p role="status" className="text-slate-700">{reason}</p> : <>
      <p className="leading-6 text-slate-700">累计涨跌幅 · {points.length} 个共同报价日
        {original.every((r,i)=>r.weight===trial[i].weight) && <span> · 两组权重相同，曲线重合</span>}
      </p>
      <ReplayChart points={points} index={index} seek={seek}/>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
        <button type="button" className="min-h-11 rounded-xl bg-emerald-900 px-4 font-semibold text-white" onClick={()=>{
          if (!playing && index === last) setCursor(0);
          setPlaying(!playing);
        }}>{playing ? "暂停" : index===last ? "从头播放" : "播放"}</button>
        <button type="button" className={control} disabled={index===0} onClick={()=>seek(index-1)}>上一日</button>
        <button type="button" className={control} disabled={index===last} onClick={()=>seek(index+1)}>下一日</button>
        <button type="button" className={control} disabled={index===last} onClick={()=>seek(last)}>到期末</button>
        <select className="min-h-11 rounded-xl border border-slate-300 bg-white px-2 sm:ml-auto" aria-label="播放速度"
          value={speed} onChange={e=>setSpeed(Number(e.target.value))}>
          {[1,2,4].map(v=><option key={v} value={v}>{v} 倍速</option>)}
        </select>
      </div>
      <p className="mt-3 text-xs leading-5 text-slate-600">按期初权重持有，不做每日再平衡。只取共同报价日，未计交易成本。历史模拟不代表未来表现。</p>
      <details className="mt-2 text-xs leading-5 text-slate-600">
        <summary className="cursor-pointer py-2 font-semibold text-emerald-900">行情来源与计算口径</summary>
        {Object.entries(sources).map(([id,label])=>{
          const symbols = Object.keys(data.factors).filter(s=>data.modes?.[s]===id);
          return symbols.length ? <p key={id}>{label} · {symbols.join("、")}</p> : null;
        })}
        <p>以首个共同报价日为起点，按各资产累计涨跌幅和期初权重加总。横轴按共同报价日等距排列，最大回撤指从此前高点到随后低点的最大跌幅。</p>
        <p>标准压力情景使用各资产自己的起止日，部分缺失行情会使用其他年份代理。回放不跨年替代，结果可能不同。自定义涨跌假设不参与历史回放。</p>
      </details>
    </>}
  </div>;
}
