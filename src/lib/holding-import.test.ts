import { expect, test } from "vitest";
import { normalizeHoldingRows, normalizePositions } from "./api/positions";
import { parseHoldings } from "./holding-import";

test("导入允许单项，提交体检仍须两项", () => {
  expect(normalizeHoldingRows([])).toEqual({ ok: true, positions: [] });
  const result = parseHoldings("aapl,12.5");
  expect(result).toEqual({ rows: [{ symbol:"AAPL", amountUsd:12.5 }], errors:[], duplicates:[] });
  expect(normalizePositions(result.rows)).toEqual({ok:false,error:"至少需要 2 个持仓才能做组合体检"});
});

test("BOM、引号、千分位、CRLF、大小写重复合并，保留首次顺序", () => {
  const input = '\uFEFF"symbol","amountUsd"\r\n"0700.HK","$1,234.50"\r\n\r\naapl,USD 20\r\n0700.hk,.5\r\nAAPL,10\r\nAAPL,10';
  expect(parseHoldings(input)).toEqual({
    rows:[{symbol:"0700.HK",amountUsd:1235},{symbol:"AAPL",amountUsd:40}],
    duplicates:["0700.HK","AAPL"], errors:[],
  });
});

test("中文表头及粘贴的 TSV 可使用美元千分位", () => {
  expect(parseHoldings("资产代码\t美元市值\nBTC\t2,000.20\nMSFT\t100").rows)
    .toEqual([{symbol:"BTC",amountUsd:2000.2},{symbol:"MSFT",amountUsd:100}]);
});

test("保留物理行号，坏行阻止整组导入，外部单元格不进入错误消息", () => {
  const result = parseHoldings("symbol,amountUsd\r\n\r\nAAPL,100\r\nPRIVATE123,10\r\nBTC,=SECRET\r\nMSFT,0");
  expect(result.errors.map(e => e.line)).toEqual([4,5,6]);
  expect(result.rows).toEqual([]);
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE123|SECRET/);
});

test("拒绝歧义列、货币、公式、非法数字、空文件和不完整引号", () => {
  for (const text of ["","symbol,amountUsd","资产代码,港元市值\nAAPL,100","BTC,1,000","BTC,",
    "BTC",",100","BTC,100,","BTC,100\nETH\t20","BTC,100\nETH,\t20",
    "BTC,0","BTC,-100","BTC,NaN","BTC,1e4","BTC,10%","BTC,HK$100","BTC,￥100",
    '+AAPL,100','BTC,"=1+1"','BTC,"1,00"','BTC,"10""00"','"BTC"X,100','BTC,"100','BTC,100"']) {
    expect(parseHoldings(text).errors.length, text).toBeGreaterThan(0);
    expect(parseHoldings(text).rows, text).toEqual([]);
  }
});

test("文件大小、行数、合计金额和资产数量上限", () => {
  expect(parseHoldings("中".repeat(22000)).errors[0].message).toContain("64 KiB");
  const max = "symbol,amountUsd\n" + "BTC,1\n".repeat(200);
  expect(parseHoldings(max).rows[0].amountUsd).toBe(200);
  expect(parseHoldings(max+"BTC,1").errors[0].line).toBe(202);
  expect(parseHoldings("BTC,9007199254740991\nAAPL,1").errors[0].line).toBe(2);
  const nine = ["BTC","AAPL","MSFT","TSLA","NVDA","ETH","SOL","0700.HK","SPY"];
  expect(parseHoldings(nine.map(s=>s+",1").join("\n")).errors[0].line).toBe(9);
});

test("重复市值按十进制合计，预览与提交不带浮点尾差", () => {
  const data = parseHoldings("AAPL,0.1\nAAPL,0.2\nBTC,10.015\nBTC,.005");
  expect(data.rows).toEqual([{symbol:"AAPL",amountUsd:0.3},{symbol:"BTC",amountUsd:10.02}]);
});
