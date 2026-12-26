import { expect, test } from "vitest";
import { adjustWeights, displayUnits, parsePercent, positionsFromWeights } from "./weights";

test("按比例联动、精确到基点、原始数组不变", () => {
  const original = [0.4, 0.35, 0.25];
  expect(adjustWeights(original, 2, 1000)).toEqual([0.48, 0.42, 0.1]);
  expect(original[2]).toBe(0.25);
  expect(displayUnits([1/3,1/3,1/3])).toEqual([3334,3333,3333]);
  expect(positionsFromWeights([{symbol:"BTC",weight:0.25}], 40)[0].amountUsd).toBe(10);
});
test("极端权重和连续操作仍保留所有标的，显示值合计100%", () => {
  for (let n=2; n<=8; n++) {
    let w: number[] = Array.from({length:n}, (_, i) => i === 0 ? 1 : 1e-15);
    for (let i=0; i<100; i++) {
      w = adjustWeights(w, i%n, i%3 === 0 ? 10000 : i*65);
      expect(w.every(x => x >= 0.0001)).toBe(true);
      expect(displayUnits(w).reduce((a,b) => a+b)).toBe(10000);
      expect(w.reduce((a,b) => a+b)).toBeCloseTo(1,12);
    }
  }
});

test("精确输入按十进制转为基点，支持中文全角字符及粘贴的百分号", () => {
  for (const [input, units] of [["10",1000],[" １０．０１％ ",1001],["0.01",1],[".5",50],["29.99 %",2999]] as const) {
    expect(parsePercent(input,3)).toBe(units);
  }
  expect(parsePercent("99.93",8)).toBe(9993);
  expect(parsePercent("99.94",8)).toBeNull();
  expect(parsePercent("99.99",2)).toBe(9999);
});

test("不接受截断、科学计数法、空白、非正数或超限比例", () => {
  for (const value of ["", " ", "0", "-2", "1e1", "1.234", "5%%", "10.", "99.99", "100", "NaN", "0x10"]) {
    expect(parsePercent(value,3)).toBeNull();
  }
});
