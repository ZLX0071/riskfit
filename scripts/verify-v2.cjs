// Run after next build with Chrome and Playwright available. All inputs are
// fictional. Start a private loopback server so no live site can be targeted.
const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { chromium } = require("playwright");
process.env.RISKFIT_OFFLINE = "1";
process.env.RISKFIT_LOCAL_AI = "0";
process.env.NEXT_TELEMETRY_DISABLED = "1";
const app = require("next")({ dev: false, hostname: "127.0.0.1" });

async function exercise(browser, base, width) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const p = await context.newPage();
  p.setDefaultTimeout(7000);
  const errors = [];
  let calls = 0;
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !m.text().includes("502")) errors.push(m.text()); });
  await p.route("**/*", r => {
    const url = r.request().url();
    if (url.startsWith(base + "/_vercel/")) return r.fulfill({ contentType: "application/javascript", body: "" });
    if (!url.startsWith(base + "/")) { errors.push("external request"); return r.abort(); }
    if (url.endsWith("/api/check")) calls++;
    return r.continue();
  });
  const click = text => p.getByRole("button", {name:text,exact:true}).click();
  const see = text => p.getByText(text).filter({visible:true}).first().waitFor();
  const snap = async name => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    if (process.env.QA_SCREENSHOTS) await p.screenshot({path:width + "-" + name + ".png",fullPage:true});
  };
  const sliders = p.getByRole("slider");
  const weights = () => sliders.evaluateAll(nodes => nodes.map(node => Number(node.value)));
  const storage = () => p.evaluate(() => localStorage.getItem("riskfit.weights.v1"));
  await p.goto(base, {waitUntil:"networkidle"});
  await click("一键体检示例组合");
  await see("含内置快照");
  await snap("overview");
  await click("波动归因");
  await see("34.03%");
  await see("43.52%");
  await snap("risk");
  await click("模拟实验室");
  assert.deepEqual(await weights(), [4000,3500,2500]);
  const btc = p.getByRole("slider",{name:"BTC 模拟权重"});
  await btc.scrollIntoViewIfNeeded();
  const box = await btc.boundingBox();
  await p.mouse.move(box.x+box.width*0.25,box.y+box.height/2);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width*0.7,box.y+box.height/2,{steps:12});
  await p.mouse.up();
  const dragged = await weights();
  assert(dragged[2]>6000 && dragged.reduce((a,b)=>a+b)===10000);
  await click("恢复原始配置");
  await btc.press("End");
  assert.deepEqual(await weights(), [1,1,9998]);
  await see("最大持仓已改变");
  // A second gesture after losing focus must not rebalance from the rounded
  // [1, 1, 9998] values. Merely focusing another slider should not change it.
  await sliders.first().focus();
  await btc.fill("2500");
  assert.deepEqual(await weights(), [4000,3500,2500]);
  await btc.fill("1000");
  await sliders.first().fill("7400");
  assert.deepEqual(await weights(), [7400,2100,500]);
  await sliders.first().press("End");
  await sliders.first().blur();
  await sliders.first().fill("4800");
  assert.deepEqual(await weights(), [4800,4200,1000]);
  await click("恢复原始配置");
  const precise = p.getByRole("button",{name:/BTC 精确调整/});
  const target = p.getByRole("textbox",{name:"目标权重（%）"});
  await precise.click();
  await target.fill("99.99");
  await click("应用权重");
  await see("当前模拟未改变");
  assert.deepEqual(await weights(), [4000,3500,2500]);
  await snap("invalid-weight");
  await target.fill("29.99");
  await target.press("Escape");
  assert.deepEqual(await weights(), [4000,3500,2500]);
  await precise.click();
  assert.equal(await target.inputValue(),"25.00");
  await target.fill("10.01");
  await snap("precise");
  await target.press("Enter");
  await see("10.01%");
  assert.equal((await weights())[2],1001);
  await precise.click();
  await target.fill("15");
  await click("取消");
  assert.equal((await weights())[2],1001);
  await precise.click();
  await target.fill("１０％");
  await click("应用权重");
  assert.deepEqual(await weights(), [4800,4200,1000]);
  await see("21.11%");
  await see("25.71%");
  await see("估算损失比例上升");
  await snap("lab");
  const panel = p.getByRole("region",{name:"自定义压力测试"});
  const toggle = panel.getByRole("button",{name:/自定义压力测试/});
  const stress = panel.getByRole("status");
  const move = symbol => panel.getByRole("textbox",{name:symbol+" 涨跌幅（%）"});
  const returns = async () => panel.locator("dd").allTextContents();
  const frozen = await storage(), initialCalls = calls;
  await toggle.click();
  assert.deepEqual(await returns(),["0.00%","0.00%","0.00 个百分点"]);
  await click("全部跌 10%");
  assert.deepEqual(await returns(),["-10.00%","-10.00%","0.00 个百分点"]);
  await click("股票跌 10% · 加密资产跌 30%");
  assert.deepEqual(await returns(),["-15.00%","-12.00%","+3.00 个百分点"]);
  await move("AAPL").fill("＋５％");
  assert.deepEqual(await returns(),["-9.75%","-5.70%","+4.05 个百分点"]);
  assert.match(await stress.innerText(),/模拟组合跌幅较小/);
  assert.equal(await move("AAPL").locator("..").locator("span").isVisible(),false);
  await snap("stress");
  await click("AAPL 切换正负");
  assert.deepEqual(await returns(),["-13.25%","-9.90%","+3.35 个百分点"]);
  for (const raw of ["","1e2","-100.01","0.001"]) {
    await move("BTC").fill(raw);
    assert.equal(await move("BTC").getAttribute("aria-invalid"),"true");
    assert.match(await stress.innerText(),/BTC 的涨跌幅无效/);
    assert.deepEqual(await returns(),[]);
  }
  await snap("stress-error");
  await click("清零涨跌幅");
  await move("BTC").fill("−100");
  assert.deepEqual(await returns(),["-25.00%","-10.00%","+15.00 个百分点"]);
  await btc.fill("2000");
  assert.deepEqual(await returns(),["-25.00%","-20.00%","+5.00 个百分点"]);
  await click("恢复原始配置");
  assert.deepEqual(await returns(),["-25.00%","-25.00%","0.00 个百分点"]);
  await btc.fill("1000");
  await click("风险总览");
  await click("模拟实验室");
  assert.equal(await move("BTC").inputValue(),"−100");
  await click("清零涨跌幅");
  assert.deepEqual(await returns(),["0.00%","0.00%","0.00 个百分点"]);
  assert.deepEqual(await weights(), [4800,4200,1000]);
  await move("BTC").fill("-37.89");
  await toggle.click();
  assert.equal(calls,initialCalls);
  assert.equal(await storage(),frozen);
  assert(!p.url().includes("37.89"));
  const replay = p.getByRole("region",{name:"历史危机动态回放"});
  const expand = replay.getByRole("button",{name:/历史危机动态回放/});
  const cursor = replay.getByRole("slider",{name:"回放日期"});
  const date = () => cursor.getAttribute("aria-valuetext");
  await expand.click();
  await cursor.waitFor();
  assert.equal(await date(),"2022-12-30");
  for (const value of ["239 个共同报价日","-35.74%","-30.04%","44.89%","41.31%","+5.70 个百分点"])
    assert((await replay.innerText()).includes(value),value);
  await replay.locator("summary").click();
  assert.match(await replay.innerText(),/内置快照/);
  assert.equal(await p.locator(".lab-strip").evaluate(el=>getComputedStyle(el).position),"static");
  await snap("replay");
  await replay.getByRole("button",{name:/定位模拟组合/}).click();
  assert.equal(await date(),"2022-11-09");
  await click("上一日");
  assert.equal(await date(),"2022-11-08");
  await click("下一日");
  await cursor.press("Home");
  assert.equal(await date(),"2022-01-03");
  assert.equal(await replay.getByText("0.00%",{exact:true}).count(),4);
  await cursor.press("End");
  await replay.getByRole("combobox").selectOption("4");
  await click("从头播放");
  await p.waitForFunction(()=>{const n=document.querySelector(".replay-range");return n.valueAsNumber>1 && n.valueAsNumber<238;});
  await click("暂停");
  const paused = await date();
  await p.waitForTimeout(150);
  assert.equal(await date(),paused);
  await click("播放");
  await click("风险总览");
  await click("模拟实验室");
  await replay.getByRole("button",{name:"播放",exact:true}).waitFor();
  await cursor.fill("120");
  assert.equal(await date(),"2022-07-11");
  assert.match(await replay.innerText(),/31.90%[\s\S]*27.60%/);
  await snap("mid");
  await click("到期末");
  await replay.getByRole("img").click({position:{x:0,y:30}});
  assert.equal(await date(),"2022-01-03");
  await cursor.fill("237");
  await click("播放");
  await replay.getByRole("button",{name:"从头播放"}).waitFor();
  assert.equal(await date(),"2022-12-30");
  await click("2008 金融危机");
  assert.equal(await cursor.count(),0);
  assert.match(await replay.innerText(),/BTC[\s\S]*25.00%[\s\S]*10.00%/);
  await replay.getByRole("checkbox").check();
  assert.equal(await date(),"2009-03-31");
  assert.match(await replay.innerText(),/-4.63%[\s\S]*-5.56%/);
  await snap("partial");
  await replay.getByRole("checkbox").uncheck();
  assert.equal(await cursor.count(),0);
  await click("2022 全年");
  await btc.fill("2500");
  assert.equal(await replay.getByText("-35.74%",{exact:true}).count(),2);
  await btc.fill("1000");
  await expand.click();
  assert.equal(await p.locator(".lab-strip").evaluate(el=>getComputedStyle(el).position),"sticky");
  assert.equal(calls,initialCalls);
  assert.equal(await storage(),frozen);
  await click("保存权重到本机");
  await see("已保存，可在持仓页载入");
  const stored = JSON.parse(await storage());
  assert.deepEqual(stored, [[{symbol:"0700.HK",weight:0.48},{symbol:"AAPL",weight:0.42},{symbol:"BTC",weight:0.1}]]);
  await click("保存权重到本机");
  await see("已保存在本机");
  await click("风险总览");
  await see("21.48%");
  await click("模拟实验室");
  assert.deepEqual(await weights(), [4800,4200,1000]);
  await click("恢复原始配置");
  assert.deepEqual(await weights(), [4000,3500,2500]);
  const table = await p.locator("table:visible tbody tr").evaluateAll(rows => rows.map(row=>[row.cells[1].innerText,row.cells[2].innerText]));
  assert.equal(table.length,9);
  assert(table.every(([a,b])=>a===b));
  assert.equal(calls,1,"sliders should not request market data");
  await p.reload({waitUntil:"networkidle"});
  await see("载入方案 1");
  await snap("plans");
  await p.getByText("载入方案 1").click();
  await click("开始体检 →");
  await see("仅展示比例");
  await see("21.11%");
  assert(!(await p.locator("body").innerText()).includes("$"));
  await click("← 修改持仓");
  await p.getByLabel("组合市值（美元，选填）").fill("12345.67");
  await click("开始体检 →");
  await see("含内置快照");
  assert((await p.locator("body").innerText()).includes("$"));
  assert(!p.url().includes("12345"));
  assert(!(await storage()).includes("12345"));
  // Promote a legacy allocation to a named plan without retaining the USD input.
  const beforeSave = calls;
  await click("保存为历史基线");
  await see("已冻结本次结果");
  await click("保存为历史基线");
  await see("这份基线已保存");
  const [saved] = JSON.parse(await storage());
  assert.deepEqual(saved.rows,stored[0]);
  assert.equal(saved.history.length,1);
  assert.doesNotMatch(await storage(), /12345|amountUsd|var95Usd|lossUsd|positions/i);
  await click("新建组合");
  await click("重命名方案 1");
  const planName = "秋季复查";
  await p.getByRole("textbox",{name:"方案名称"}).fill(planName);
  await click("确认命名");
  await see(planName);
  const plans = JSON.parse(await storage());
  assert.equal(plans[0].name,planName);
  assert.deepEqual(plans[0].history,saved.history);
  assert.equal(calls,beforeSave);

  // Age the report, leaving its frozen market sample and risk metrics untouched.
  const yesterday = new Date(Date.parse(saved.history[0].generatedAt)-86400000).toISOString();
  plans[0].history[0].generatedAt = yesterday;
  await p.evaluate(data=>localStorage.setItem("riskfit.weights.v1",JSON.stringify(data)),plans);
  await p.reload({waitUntil:"networkidle"});
  await snap("named-plan");
  await p.getByRole("button",{name:/载入方案 1/}).click();
  const request = p.waitForRequest(base+"/api/check");
  await click("开始体检 →");
  const payload = (await request).postData();
  assert(payload && !payload.includes(planName) && !payload.includes(yesterday));
  assert.doesNotMatch(payload,/12345|history|generatedAt/);
  await see("仅展示比例");
  const history = p.getByRole("region",{name:"历史对照"});
  await history.waitFor();
  const summary = await history.innerText();
  assert(summary.includes(planName) && summary.includes("百分点"));
  const localDay = await p.evaluate(iso => new Date(iso).toLocaleDateString("sv-SE"), yesterday);
  assert(summary.includes(localDay) && summary.includes("样本区间和数量未变"),summary);
  assert.deepEqual(JSON.parse(await storage()),plans,"rechecking must not alter a baseline");
  const drivers = history.getByRole("region",{name:"风险变化原因"});
  assert.match(await drivers.innerText(),/两步均无变化/);
  await snap("history");
  p.once("dialog",dialog=>dialog.accept());
  await click("删除这条基线");
  await history.waitFor({state:"hidden"});
  const [remaining] = JSON.parse(await storage());
  assert.deepEqual(remaining.history,[]);
  assert.equal(remaining.name,planName);
  // Save a trial separately, compare it with the original, and switch dates.
  await click("模拟实验室");
  await btc.fill("5100");
  await toggle.click();
  assert.equal(await move("BTC").inputValue(),"0");
  await move("BTC").fill("-37.89");
  assert(!(await panel.innerText()).includes("$"));
  await toggle.click();
  await click("保存为历史基线");
  await see("已冻结本次结果");
  const trial = JSON.parse(await storage())[0];
  assert.doesNotMatch(await storage(),/shock|customStress|37\.89/i);
  assert.equal(trial.history[0].simulated,true);
  assert.doesNotMatch(await storage(),/amountUsd|var95Usd|lossUsd/);
  await click("风险总览");
  const picker = history.getByRole("combobox",{name:"选择历史基线"});
  await picker.selectOption({index:1});
  await see("差异不能只归因于行情");
  const analysisCalls = calls, analysisStorage = await storage();
  const metric = drivers.getByRole("combobox",{name:"分析指标"});
  assert.match(await drivers.innerText(),/总变化 -5.90 个百分点/);
  assert.equal(await metric.locator("option").count(),7);
  assert(!(await metric.innerText()).includes("腰斩"));
  await drivers.locator("summary").click();
  assert.match(await drivers.innerText(),/BTC -41.00 个百分点/);
  await snap("mixed");
  await metric.selectOption({label:"风险体质分"});
  assert.match(await drivers.innerText(),/总变化 -1.2 分/);
  await metric.selectOption({label:"最大持仓占比"});
  assert.match(await drivers.innerText(),/总变化 -3.00 个百分点/);
  assert.equal(calls,analysisCalls);
  assert.equal(await storage(),analysisStorage);
  await click("保存为历史基线");
  await see("已冻结本次结果");
  await picker.selectOption({index:1});
  await see("所选基线就是本次报告");
  assert.equal(await metric.inputValue(),"年化波动率");
  await picker.selectOption({index:0});
  await see("差异不能只归因于行情");
  await click("生成分享卡片");
  const dialog = p.getByRole("dialog");
  await dialog.getByRole("button",{name:"关闭"}).waitFor();
  assert(!(await dialog.innerText()).includes(planName));
  await click("关闭");
  await click("新建组合");
  await p.getByRole("button",{name:/单一持仓集中/}).click();
  await click("开始体检 →");
  await picker.selectOption({index:1});
  await see("两次标的不同");
  assert.equal(await metric.count(),0);
  await snap("different");
  await click("新建组合");
  p.once("dialog",d=>d.dismiss());
  await click("删除方案 1");
  assert.equal(JSON.parse(await storage()).length,2);
  for (let i = 0; i < 2; i++) {
    p.once("dialog",d=>d.accept());
    await click("删除方案 1");
    await p.waitForFunction(n => (JSON.parse(localStorage.getItem("riskfit.weights.v1")) || []).length === n,1-i);
  }
  assert.equal(await storage(),null);
  for (const lesson of ["跨市场组合","单一持仓集中","加密资产联动"]) {
    await p.getByRole("button",{name:new RegExp(lesson)}).click();
    await click("开始体检 →");
    await see("仅展示比例");
    await click("模拟实验室");
    await expand.click();
    await click("2008 金融危机");
    if (lesson==="单一持仓集中") {
      assert.equal(await date(),"2009-03-31");
      assert.match(await replay.innerText(),/378 个共同报价日[\s\S]*-33.87%[\s\S]*58.56%/);
      assert.equal(await replay.getByRole("checkbox").count(),0);
      await snap("complete");
    }
    if (lesson==="加密资产联动") {
      await see("所有标的均缺少");
      assert.equal(await cursor.count(),0);
      assert.equal(await replay.getByRole("checkbox").count(),0);
      await snap("unavailable");
      await click("2022 全年");
      assert.equal(await date(),"2022-12-31");
    }
    await click("新建组合");
  }
  await p.evaluate(()=>localStorage.setItem("riskfit.weights.v1","{broken"));
  await p.reload({waitUntil:"networkidle"});
  await see("损坏的本机方案");
  await p.route("**/api/check",r=>r.fulfill({status:502,json:{error:"模拟行情失败"}}),{times:1});
  await p.getByRole("button",{name:/跨市场组合/}).click();
  await click("开始体检 →");
  await see("模拟行情失败");
  await click("开始体检 →");
  await see("仅展示比例");
  // Exercise render-only boundaries with deterministic response fixtures.
  for (const contributions of [[1.5,-0.5,0], [null,null,null]]) {
    await p.route("**/api/check",async route=>{
      const response = await route.fetch();
      const body = await response.json();
      body.engine.attribution.forEach((r,i)=>{r.contribution=contributions[i];});
      await route.fulfill({json:body});
    },{times:1});
    await p.goto(base+"/check?example=1");
    await click("波动归因");
    if (contributions[0]===null) await see("无法可靠拆分");
    else { await see("-50.00%"); await see("150.00%"); }
    await snap(contributions[0]===null?"flat":"negative");
  }
  // A pre-replay API response must still allow weight and custom stress analysis.
  await p.route("**/api/check",async route=>{
    const body = await (await route.fetch()).json();
    delete body.simulation.replay;
    await route.fulfill({json:body});
  },{times:1});
  await p.goto(base+"/check?example=1");
  await click("模拟实验室");
  await expand.click();
  await see("本次报告没有该时段的回放数据");
  assert.equal(await cursor.count(),0);
  await btc.fill("1000");
  assert.equal(await btc.inputValue(),"1000");
  // Fixture: old estimate 25%, old mix on current sample 27.01%, new mix 21.11%.
  const prior = structuredClone(trial);
  prior.history[0].annualVol = 0.25;
  prior.history[0].generatedAt = yesterday;
  prior.history[0].sample.start = "2024-01-02";
  await p.evaluate(data=>localStorage.setItem("riskfit.weights.v1",JSON.stringify(data)),[prior,stored[0]]);
  await p.goto(base+"/check");
  await p.getByText("载入方案 2").click();
  await click("开始体检 →");
  await picker.selectOption({index:1});
  await see("两步影响方向相反");
  const offset = await drivers.innerText();
  for (const value of ["+2.01 个百分点","-5.90 个百分点","-3.89 个百分点"]) assert(offset.includes(value),offset);
  await snap("offset");
  await p.evaluate(()=>localStorage.removeItem("riskfit.weights.v1"));
  // Two real tabs queue a delete followed by a stale save on the same origin.
  if (width === 390) {
    await p.goto(base+"/check?example=1");
    await click("保存权重到本机");
    await see("已保存，可在持仓页载入");
    const other = await p.context().newPage();
    await other.route("**/*",r=>r.request().url().startsWith(base+"/") ? r.continue() : r.abort());
    await other.goto(base+"/check");
    const key = "riskfit.weights.v1";
    const pending = count => p.waitForFunction(async ([key,count]) =>
      (await navigator.locks.query()).pending.filter(l=>l.name===key).length===count,[key,count]);
    await p.evaluate(key=>new Promise(ready=>{
      navigator.locks.request(key,()=>new Promise(release=>{
        window.releasePlanLock=release;
        ready();
      }));
    }),key);
    try {
      await other.getByRole("button",{name:"删除方案 1"}).click();
      await pending(1);
      await click("保存为历史基线");
      await pending(2);
    } finally {
      await p.evaluate(()=>window.releasePlanLock());
    }
    await see("方案已在其他标签页更改或删除");
    assert.equal(await storage(),null);
    await other.close();
    await p.evaluate(()=>Object.defineProperty(navigator,"locks",{value:undefined}));
    await click("保存权重到本机");
    await see("本机方案暂时只读");
    assert.equal(await storage(),null);
    console.log("Web Locks concurrent tabs and read-only fallback PASS");
  }
  assert.deepEqual(errors,[]);
  console.log(width,"PASS");
  await context.close();
}

async function main() {
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try {
    browser = await chromium.launch({channel:"chrome"});
    const base = "http://127.0.0.1:"+server.address().port;
    for (const width of [390,1440,320]) await require("./verify-import.cjs")(browser,base,width);
    if (!process.env.QA_IMPORT_ONLY) {
      for (const width of [390,1440,320]) await require("./verify-recovery.cjs")(browser,base,width);
      for (const width of [390,1440,320]) await require("./verify-cycle.cjs")(browser,base,width);
      for (const width of [390,1440,320]) await exercise(browser,base,width);
    }
  } finally {
    await browser?.close();
    server.close();
    await app.close();
  }
}
main().catch(error => {console.error(error); process.exitCode=1;});
