import { expect, test } from "vitest";
import { chartSeries, describePoint } from "./replay-display";

const flat = {date:"2022-01-01",original:0,trial:0,originalDrawdown:0,trialDrawdown:0};
test("平坦曲线保留有限刻度，回放读数不显示负零", () => {
  const chart = chartSeries([flat,{...flat,date:"2022-01-02"}]);
  expect(chart.y(0)).toBe(50);
  expect(chart.x(1)).toBe(100);
  expect(describePoint({...flat,trial:-0.000001}).trial).toBe("0.00%");
});
test("定位第一次最大回撤，显示差为模拟减原组合", () => {
  const loss = {...flat,date:"2022-01-02",original:-0.27,trial:-0.15,trialDrawdown:0.15};
  const chart = chartSeries([flat,loss,{...loss,date:"2022-01-03",trial:0.03}]);
  expect(chart.peakLoss).toBe(1);
  expect(describePoint(loss)).toMatchObject({difference:"+12.00 个百分点",trialDrawdown:"15.00%"});
  expect(chart.y(loss.original)).toBeGreaterThan(chart.y(loss.trial));
});
