"use client";

import { useEffect, useRef, useState } from "react";
import { parseHoldings } from "@/lib/holding-import";
import { previewChanges, readHoldingsFile, template } from "@/lib/import-preview";
import type { Holding } from "./PositionEditor";

interface Props {
  holdings: Holding[];
  onApply: (rows: Holding[]) => void;
  onClose: () => void;
}

function amount(value: string | number | undefined) {
  return value === undefined ? "—" : value === "" ? "未填" : String(value);
}

export default function HoldingImport({holdings,onApply,onClose}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const chooser = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const [review,setReview] = useState(false);
  const [raw,setRaw] = useState("");
  const [failure,setFailure] = useState("");
  const [busy,setBusy] = useState(false);
  const [replace,setReplace] = useState(false);
  const parsed = raw ? parseHoldings(raw) : null;
  const preview = parsed?.rows.length ? previewChanges(holdings,parsed.rows,replace) : null;
  const ready = preview && (!review || !preview.error) && !busy && !failure;

  useEffect(()=>{
    const dialog = modal.current!;
    dialog.showModal();
    return ()=>{ revision.current++; dialog.close(); };
  },[]);

  function edit(value:string) {
    revision.current++;
    setBusy(false);
    setFailure("");
    setRaw(value);
  }

  async function read(file:File) {
    const id = ++revision.current;
    setBusy(true);
    setFailure("");
    setRaw("");
    setReplace(false);
    try {
      const text = await readHoldingsFile(file);
      if (id !== revision.current) return;
      if (text) setRaw(text);
      else setFailure("文件为空，请另选文件。");
    } catch (error) {
      if (id === revision.current) setFailure(error instanceof Error ? error.message : "读取失败。");
    } finally {
      if (id === revision.current) setBusy(false);
    }
  }

  return <dialog ref={modal} onCancel={onClose} aria-labelledby="import-title"
    className="m-auto w-[44rem] max-w-[96vw] overflow-hidden rounded-2xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-950/55 print:hidden">
    <div className="flex max-h-[90dvh] flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-2 sm:px-6">
        <h2 id="import-title" className="text-lg font-semibold">导入持仓</h2>
        <a className="py-3 text-sm font-semibold text-emerald-800 underline underline-offset-4"
          href={"data:text/csv;charset=utf-8,"+encodeURIComponent(template)} download="RiskFit-template.csv">下载示例模板</a>
      </header>
      <div key={String(review)} className="space-y-2 overflow-y-auto px-4 py-3 text-sm sm:space-y-4 sm:px-6 sm:py-4">
        {!review && <>
        <div className="rounded-xl border border-dashed border-emerald-800/30 bg-emerald-50/60 p-3">
          <div className="flex flex-wrap items-center gap-3">
            <input hidden ref={chooser} type="file" aria-label="持仓文件" accept=".csv,.tsv" onChange={event=>{
              const file=event.target.files?.[0];
              event.target.value="";
              if (file) void read(file);
            }}/>
            <button type="button" onClick={()=>chooser.current?.click()}
              className="min-h-11 rounded-xl bg-emerald-900 px-4 font-semibold text-white">选择文件</button>
            <span className="text-xs leading-5 text-slate-700">UTF-8 CSV / TSV · 64 KiB 以内 · 最多 200 行</span>
          </div>
          <p className="mt-2 text-xs leading-5 text-emerald-950">文件不上传。点「开始体检」才提交代码和市值。</p>
        </div>
        <div>
          <label htmlFor="holdings-text" className="font-semibold">粘贴或修改表格</label>
          <p className="mt-1 text-xs leading-5 text-slate-600" id="import-guide">资产代码、美元市值两列，用逗号或制表符分隔。表头可省略。请勿填股数或其他币种。</p>
          <textarea id="holdings-text" value={raw} onChange={event=>edit(event.target.value)} spellCheck={false}
            autoComplete="off" autoCapitalize="off" aria-describedby="import-guide"
            className="mt-2 block min-h-24 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-base leading-6"
            rows={3} placeholder={"资产代码,美元市值\n0700.HK,4000\nAAPL,3500"} />
        </div>
        </>}
        {review && holdings.length>0 && <fieldset>
          <legend className="font-semibold">与当前持仓合并方式</legend>
          <div className="my-2 grid grid-cols-2 gap-2">
            {[false,true].map(value=><button type="button" key={String(value)} aria-pressed={replace===value}
              onClick={()=>setReplace(value)} className="min-h-11 rounded-xl border border-slate-200 font-medium aria-pressed:border-emerald-800 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900">
              {value ? "替换整组" : "更新并保留"}
            </button>)}
          </div>
          <p className={replace ? "text-amber-900" : "text-slate-600"}>{replace ? "仅保留导入的持仓，其他资产将被移除。" : "同代码市值改为导入值，其他资产保持原样。"}</p>
        </fieldset>}
        {busy && <p role="status">正在本机读取…</p>}
        {failure && <p role="alert" className="text-red-800">{failure}</p>}
        {!!parsed?.errors.length && <div role="alert" className="rounded-xl bg-red-50 p-3 leading-6 text-red-900">
          <b>请修正后再导入。</b>
          <ul>{parsed.errors.slice(0,5).map(error=><li key={error.line}>第 {error.line} 行 · {error.message}</li>)}</ul>
          {parsed.errors.length>5 && <p>仅显示前 5 条问题。</p>}
        </div>}
        {review && preview && <section aria-label="导入预览">
          <h3 className="font-semibold">导入预览 · 应用后 {preview.next.length} 项</h3>
          {!!parsed?.duplicates.length && <p className="mt-1 text-amber-900">重复代码已合计 · {parsed.duplicates.join("、")}</p>}
          <table className="mt-2 w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
            <thead className="text-slate-600"><tr><th className="w-[27%] py-2 text-left">代码</th><th>当前 $</th><th>应用后 $</th><th className="w-[18%]">操作</th></tr></thead>
            <tbody>{preview.changes.map(row=><tr key={row.symbol} className="border-t border-slate-100">
              <th scope="row" className="py-2 text-left font-medium">{row.symbol}</th>
              <td className="break-all text-slate-600">{amount(row.before)}</td>
              <td className="break-all font-semibold">{amount(row.after)}</td>
              <td className={row.action==="移除" ? "text-red-800" : "text-emerald-800"}>{row.action}</td>
            </tr>)}</tbody>
          </table>
          <p className="mt-2 text-xs leading-5 text-slate-600">应用后仍可编辑或撤销。只有点击「开始体检」才提交代码与市值。</p>
          {preview.error && <p role="alert" className="mt-2 text-red-800">{preview.error}</p>}
          {preview.next.length===1 && <p className="mt-2 text-amber-900">可先导入单项，补齐至少两项后才能体检。</p>}
        </section>}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-3 py-3 sm:gap-4">
        <button type="button" onClick={onClose} className="min-h-11 px-1">取消</button>
        {review && <button type="button" onClick={()=>setReview(false)} className="min-h-11 text-sm font-semibold text-emerald-900">返回修改</button>}
        <button type="button" className="primary px-3 text-sm" disabled={!ready}
          onClick={()=>{if (!review) setReview(true); else if (ready && preview) onApply(preview.next);}}>
          {!review ? "查看预览" : replace && holdings.length ? "确认替换" : "应用到持仓"}
        </button>
      </footer>
    </div>
  </dialog>;
}
