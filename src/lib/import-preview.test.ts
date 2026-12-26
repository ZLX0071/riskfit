import { expect, test, vi } from "vitest";
import { previewChanges, readHoldingsFile, template } from "./import-preview";
import { parseHoldings } from "./holding-import";

const current = [{symbol:"BTC",amountUsd:""}, {symbol:"AAPL",amountUsd:"70"}];
const incoming = [{symbol:"AAPL",amountUsd:30},{symbol:"MSFT",amountUsd:40}];

test("同代码更新幂等，保留未填项、原顺序及原始草稿", () => {
  const result = previewChanges(current,incoming,false);
  expect(result.next).toEqual([current[0],...incoming]);
  expect(result.error).toBeNull();
  expect(result.changes.map(r=>r.action)).toEqual(["保留","更新","新增"]);
  expect(previewChanges(result.next,incoming,false).next).toEqual(result.next);
  expect(current[1].amountUsd).toBe("70");
});

test("替换可见将移除的资产，合并后总额与数量受限", () => {
  const result = previewChanges(current,incoming,true);
  expect(result.changes.at(-1)).toEqual({symbol:"BTC",before:"",after:undefined,action:"移除"});
  expect(result.next).toEqual(incoming);
  const eight = ["BTC","ETH","SOL","SPY","TSLA","NVDA","AMZN","GOOGL"].map(symbol=>({symbol,amountUsd:""}));
  expect(previewChanges(eight,incoming,false).error).toContain("8");
  expect(previewChanges(eight,incoming,true).error).toBeNull();
  expect(previewChanges([{symbol:"BTC",amountUsd:Number.MAX_SAFE_INTEGER}],incoming,false).error).toContain("过大");
});

test("示例模板可往返，拒绝非 UTF-8、伪装的二进制、错误后缀与过大文件",async()=>{
  const valid = await readHoldingsFile(new File([template],"持仓.CSV"));
  expect(parseHoldings(valid)).toMatchObject({errors:[],rows:[{symbol:"0700.HK"},{symbol:"AAPL"},{symbol:"BTC"}]});
  for (const file of [new File([new Uint8Array([255])],"x.csv"), new File(["x\0y"],"x.tsv"), new File([valid],"x.xlsx")])
    await expect(readHoldingsFile(file)).rejects.toThrow();
  const large = new File(["a".repeat(65537)],"x.csv");
  const read = vi.spyOn(large,"arrayBuffer");
  await expect(readHoldingsFile(large)).rejects.toThrow("64");
  expect(read).not.toHaveBeenCalled();
});
