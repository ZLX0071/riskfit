import { useRef, useState } from "react";
import { maxWeightUnits, parsePercent } from "@/lib/engine/weights";

interface Props {
  symbol: string;
  units: number;
  count: number;
  onApply: (units: number) => void;
}

export default function WeightEntry({ symbol, units, count, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const percent = (units / 100).toFixed(2);
  const maximum = (maxWeightUnits(count) / 100).toFixed(2);
  const hint = "weight-hint-" + symbol;

  function open() {
    if (!input.current) return;
    setInvalid(false);
    input.current.value = percent;
    dialog.current?.showModal();
    input.current.focus();
    input.current.select();
  }

  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={symbol + " 精确调整 " + percent + "%"}
        onClick={open} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-50 px-3 font-semibold text-emerald-900 hover:bg-emerald-100">
        {percent}%
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>
        </svg>
      </button>
      <dialog ref={dialog} aria-label={symbol + " 精确调整"} className="m-auto w-96 max-w-[92vw] rounded-2xl p-5 text-slate-900 backdrop:bg-slate-950/55">
        <form onSubmit={event => {
          event.preventDefault();
          const next = parsePercent(input.current?.value ?? "", count);
          if (next === null) {
            setInvalid(true);
            input.current?.focus();
            return;
          }
          if (next !== units) onApply(next);
          dialog.current?.close();
        }}>
          <h3 className="text-lg font-semibold">{symbol} · 调整权重</h3>
          <label className="mt-4 block text-sm font-medium">
            目标权重（%）
            <input ref={input} type="text" inputMode="decimal" autoComplete="off"
              aria-describedby={hint} aria-invalid={invalid} onChange={() => setInvalid(false)}
              className="mt-2 block w-full text-lg" />
          </label>
          <p id={hint} className="mt-3 text-sm leading-6 text-slate-600">可输入 0.01% 至 {maximum}%，最多两位小数。其余资产按比例调整。</p>
          {invalid && <p role="alert" className="mt-2 text-sm text-red-700">请检查权重范围和小数位数，当前模拟未改变。</p>}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" className="rounded-xl border border-slate-300" onClick={() => dialog.current?.close()}>取消</button>
            <button type="submit" className="primary">应用权重</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
