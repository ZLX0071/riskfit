"use client";

import { useRef, useState } from "react";
import HoldingImport from "./HoldingImport";
import { ASSET_CATALOG } from "@/lib/assets";
import { normalizePositions } from "@/lib/api/positions";

export interface Holding {
  symbol: string;
  amountUsd: number | string;
}

interface Props {
  holdings: Holding[];
  onToggle: (symbol: string) => void;
  onAmount: (symbol: string, amount: string) => void;
  onManualAdd: (symbol: string) => string | null;
  onBatch: (rows: Holding[]) => void;
  onSubmit: () => void;
}

const markets = { HK: "港股", US: "美股", CRYPTO: "加密资产" };

export default function PositionEditor({ holdings, onToggle, onAmount, onManualAdd, onBatch, onSubmit }: Props) {
  const selected = new Set(holdings.map(h => h.symbol));
  const result = normalizePositions(holdings);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const full = selected.size >= 8;

  const [importing,setImporting] = useState(false);
  const [marked,setMarked] = useState<string[] | null>(null);
  const [undo,setUndo] = useState<{before:Holding[]; after:Holding[]; note:string} | null>(null);
  const catalog = useRef<HTMLElement>(null);
  const editor = useRef<HTMLElement>(null);

  function apply(rows: Holding[], note:string) {
    setUndo({before:holdings,after:rows,note});
    setImporting(false);
    setMarked(null);
    setMessage(null);
    onBatch(rows);
    requestAnimationFrame(()=>editor.current?.scrollIntoView({block:"nearest"}));
  }

  return <>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/15 bg-emerald-50/60 px-4 py-3">
      <div>
        <h2 className="font-semibold text-emerald-950">从表格导入</h2>
        <p className="mt-1 text-sm text-slate-700">选择 CSV、TSV 或粘贴两列数据，先在本机预览。</p>
      </div>
      <button type="button" aria-haspopup="dialog" className="min-h-11 rounded-xl bg-emerald-900 px-4 text-sm font-semibold text-white"
        onClick={()=>setImporting(true)}>导入持仓</button>
    </section>
    {importing && <HoldingImport holdings={holdings} onClose={()=>setImporting(false)}
      onApply={rows=>apply(rows,"已导入，尚未提交体检。")} />}
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
      <section ref={catalog} tabIndex={-1} className="panel">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-white md:static">
          <h2>选择资产</h2>
          <button type="button" className="min-h-11 text-sm font-semibold text-emerald-800 disabled:text-slate-500 md:hidden"
            disabled={!holdings.length} onClick={()=>{
              const target = holdings.find(item => !Number(item.amountUsd) || Number(item.amountUsd) < 0) ?? holdings[0];
              const input = document.getElementById(target.symbol);
              input?.focus({preventScroll:true});
              input?.scrollIntoView({block:"center"});
            }}>去填市值（{selected.size}）↓</button>
        </div>
        {Object.entries(markets).map(([type, name]) => (
          <fieldset key={type} className="mt-5">
            <legend className="mb-2 text-xs font-medium text-slate-600">{name}</legend>
            <div className="grid grid-cols-3 gap-2">
              {ASSET_CATALOG.filter(a => a.type === type).map(a => (
                <button key={a.symbol} aria-pressed={selected.has(a.symbol)}
                  disabled={full && !selected.has(a.symbol)}
                  onClick={() => { onToggle(a.symbol); setMarked(null); setMessage(null); }}
                  className="asset">
                  {a.name}<small className="block font-mono">{a.symbol}</small>
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <form className="mt-6 flex gap-2" onSubmit={e => {
          e.preventDefault();
          const msg = onManualAdd(code.trim().toUpperCase());
          setMessage(msg);
          if (!msg) { setCode(""); setMarked(null); }
        }}>
          <input aria-label="目录内资产代码" value={code} onChange={e => {setCode(e.target.value); setMessage(null);}}
            placeholder="输入目录内代码，如 AAPL" className="min-w-0 flex-1" />
          <button className="rounded-lg bg-slate-100 px-4 text-sm font-semibold">添加</button>
        </form>
        {message && <p role="alert" className="mt-2 text-sm text-red-700 break-all">{message}</p>}
      </section>
      <section ref={editor} className="panel md:sticky md:top-6" aria-label="持仓市值">
        <div className="flex items-center justify-between">
          <h2>持仓市值</h2><span aria-live="polite" className="text-sm text-emerald-800">已选 {selected.size} / 8</span>
        </div>
        <p className="mt-2 text-sm text-slate-600">按当前市价折算成美元（USD），可输入小数。</p>
        <button type="button" className="min-h-11 text-sm font-semibold text-emerald-800 md:hidden"
          onClick={()=>{catalog.current?.focus({preventScroll:true});catalog.current?.scrollIntoView({block:"start"});}}>↑ 返回选择资产</button>
        {undo && undo.after===holdings && <div role="status" className="mt-3 flex flex-wrap items-center justify-between rounded-xl bg-emerald-50 px-3 text-sm text-emerald-950">
          <span>{undo.note}</span>
          <button type="button" className="min-h-11 font-semibold underline" onClick={()=>{
            onBatch(undo.before); setUndo(null); setMarked(null);
          }}>撤销</button>
        </div>}
        {!!holdings.length && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          {marked && <>
            <button type="button" className="min-h-11 font-semibold text-emerald-800"
              onClick={()=>setMarked(marked.length===holdings.length ? [] : holdings.map(h=>h.symbol))}>
              {marked.length===holdings.length ? "取消全选" : "全选"}
            </button>
            <button type="button" disabled={!marked.length} className="min-h-11 text-red-800 disabled:text-slate-500"
              onClick={()=>apply(holdings.filter(h=>!marked.includes(h.symbol)),"已移除选中持仓。")}>
              移除选中（{marked.length}）
            </button>
          </>}
          <button type="button" className="ml-auto min-h-11 font-semibold text-emerald-800" onClick={()=>setMarked(marked ? null : [])}>
            {marked ? "取消选择" : "批量管理"}
          </button>
        </div>}
        <div className="my-3 space-y-2">
          {!selected.size && <p className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-600">选中资产后，在这里填写金额</p>}
          {holdings.map(h => (
            <div key={h.symbol} className="flex items-center gap-2">
              {marked && <input type="checkbox" aria-label={"选择 "+h.symbol} className="size-5 shrink-0 accent-emerald-800"
                checked={marked.includes(h.symbol)} onChange={e=>setMarked(e.target.checked ?
                  [...marked,h.symbol] : marked.filter(s=>s!==h.symbol))} />}
              <label htmlFor={h.symbol} className="w-20 shrink-0 font-mono text-sm font-semibold">{h.symbol}</label>
              <span>$</span>
              <input id={h.symbol} aria-label={h.symbol + " 美元市值"} type="number" step="any" min="0" inputMode="decimal"
                className="min-w-0 flex-1 text-right" placeholder="0.00" value={h.amountUsd}
                onChange={e => onAmount(h.symbol, e.target.value)} />
              {!marked && <button aria-label={"移除 " + h.symbol} onClick={() => {onToggle(h.symbol); setMessage(null);}}
                className="py-3 pl-1 text-sm text-slate-600 hover:text-red-700">移除</button>}
            </div>
          ))}
        </div>
        {full && <p className="mb-3 text-sm">已达上限，移除后可更换资产。</p>}
        <button className="primary w-full" onClick={onSubmit} disabled={!result.ok}>开始体检 →</button>
        <p className="mt-3 text-center text-sm text-slate-600" aria-live="polite">
          {result.ok ? "本报告为风险教育内容，不构成投资建议" : result.error}
        </p>
      </section>
    </div>
  </>;
}
