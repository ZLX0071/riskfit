"use client";

import { useRef, useState } from "react";
import { exportPlans, MAX_BACKUP_BYTES, planWriteError, previewPlans, restorePlans, type Plan } from "@/lib/portfolio-library";

export default function LibraryBackup({ plans, refresh, composition }: { plans: Plan[]; composition: (rows: Plan["rows"]) => string; refresh: () => void }) {
  const [preview, setPreview] = useState<ReturnType<typeof previewPlans>>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  function reset() {
    revision.current++;
    setPreview(undefined);
    setMessage("");
  }

  function download() {
    reset();
    try {
      const blob = new Blob([exportPlans(localStorage)], { type: "application/json" });
      const link = document.createElement("a");
      link.download = "RiskFit-plans.json";
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (error) {
      setMessage(planWriteError(error, "无法下载，请检查浏览器权限。"));
    }
  }

  async function load(file: File) {
    reset();
    const id = revision.current;
    if (file.size > MAX_BACKUP_BYTES) return setMessage("请选择不超过 2 MB 的备份。");
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (id === revision.current) setPreview(previewPlans(localStorage, text));
    } catch (error) {
      if (id === revision.current) setMessage(planWriteError(error, "无法读取，请选择有效的 RiskFit JSON 备份。"));
    }
  }

  async function confirm() {
    if (!preview || busy) return;
    setBusy(true);
    try {
      await restorePlans(localStorage, preview);
      refresh();
      setMessage("已恢复到本机。");
    } catch (error) {
      setMessage(planWriteError(error, "恢复失败，请检查存储空间和权限。"));
    } finally {
      setPreview(undefined);
      setBusy(false);
    }
  }

  return <details className="mt-3 border-t border-slate-200 text-sm text-slate-700"
    onToggle={e => { if (!e.currentTarget.open && !busy) reset(); }}>
    <summary className="cursor-pointer py-3 font-semibold text-emerald-900">备份与恢复</summary>
    <p>明文文件包含方案名、资产代码、权重和历史基线，不含市值。请妥善保管，仅恢复自己信任的备份。全程在本机处理。</p>
    <fieldset disabled={busy} className="mt-2 flex min-w-0 flex-wrap gap-2">
      <button type="button" disabled={!plans.length} onClick={download}
        className="min-h-11 rounded-lg border px-3 disabled:opacity-50">下载备份</button>
      <label className="relative flex min-h-11 cursor-pointer items-center rounded-lg border px-3 focus-within:ring-2">
        选择方案备份
        <input type="file" accept=".json,application/json" className="absolute inset-0 w-full cursor-pointer opacity-0"
          onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void load(file);
          }} />
      </label>
      {preview && <div className="w-full rounded-xl bg-slate-50 p-3">
        <p className="font-semibold">恢复预览 · {preview.lines.length} 个方案</p>
        <ul className="my-2 max-h-48 divide-y overflow-auto break-words">
          {preview.lines.map(({name, rows, status}, index) => (
            <li key={index} className="py-2">
              <p className="font-medium">{name || "方案 " + (index + 1)} · {status}</p>
              <p className="mt-1 text-xs text-slate-600">{composition(rows)}</p>
            </li>
          ))}
        </ul>
        {preview.changed && <button type="button" className="min-h-11 rounded-lg bg-emerald-900 px-3 text-white" onClick={confirm}>确认恢复</button>}
        <button type="button" className="min-h-11 px-3" onClick={reset}>取消恢复</button>
      </div>}
    </fieldset>
    <p role="status">{message}</p>
  </details>;
}
