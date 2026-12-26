// Called by verify-v2 against its loopback server. Only fictional inputs.
const assert = require("node:assert/strict");

module.exports = async function verifyRecovery(browser, base, width) {
  const page = await browser.newPage({ viewport:{width,height:844}, hasTouch:width===390 });
  const errors = [];
  const requests = [];
  let status = 200;
  page.setDefaultTimeout(8000);
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/*", route=>{
    const url = route.request().url();
    if (!url.startsWith(base+"/")) {errors.push("external request");return route.abort();}
    if (url.includes("/_vercel/")) return route.fulfill({contentType:"application/javascript",body:""});
    if (url.endsWith("/api/check")) {
      requests.push(route.request().postDataJSON());
      if (status!==200) return route.fulfill({status,json:{error:status===429?"请求过于频繁":"行情加载失败"}});
    }
    return route.continue();
  });
  const button = name=>page.getByRole("button",{name,exact:true});
  const click = name=>width===390 ? button(name).tap() : button(name).click();
  const wait = text=>page.getByText(text,{exact:true}).waitFor();
  const amount = code=>page.getByLabel(code+" 美元市值",{exact:true});
  const snap = async label=>{
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if (process.env.QA_SCREENSHOTS) await page.screenshot({path:width+"-recovery-"+label+".png"});
  };
  try {
    await page.goto(base+"/check?example=1");
    await wait("教学示例 · 使用虚构持仓");
    await snap("example");
    await click("新建组合");
    await page.locator(".asset").filter({hasText:"AAPL"}).click();
    if (width<768) {
      await click("去填市值（1）↓");
      assert(await amount("AAPL").evaluate(el=>document.activeElement===el));
      await click("↑ 返回选择资产");
    }
    await amount("AAPL").fill("6500");
    await page.locator(".asset").filter({hasText:"BTC"}).click();
    if (width<768) {
      await click("去填市值（2）↓");
      assert(await amount("BTC").evaluate(el=>document.activeElement===el));
    }
    await amount("BTC").fill("3500");
    // Simulate a fetch implementation ignoring abort. Force its late response
    // to resolve while the user is already editing a newer draft.
    await page.evaluate(()=>{
      const real = window.fetch;
      window.fetch = (url,opts)=>{
        if (url!=="/api/check") return real(url,opts);
        window.fetch = real;
        window.waitSignal = opts.signal;
        return new Promise(resolve=>{
          window.finishLate = ()=>resolve(Response.json({error:"过时响应"},{status:502}));
        });
      };
    });
    await click("开始体检 →");
    await wait("取消等待");
    await click("取消等待");
    assert.equal(await amount("BTC").inputValue(),"3500");
    await amount("BTC").fill("3600");
    assert(await page.evaluate(()=>window.waitSignal.aborted));
    await page.evaluate(()=>window.finishLate());
    status=502;
    await click("开始体检 →");
    await wait("行情加载失败");
    assert.equal(await amount("BTC").inputValue(),"3600");
    assert((await button("重新体检").boundingBox()).y<800);
    await snap("failure");
    status=200;
    await click("重新体检");
    await wait("组合风险报告");
    assert.deepEqual(requests[1],requests[2]);
    assert(!(await page.locator("body").innerText()).includes("使用虚构持仓"));
    await click("新建组合");
    await page.getByRole("button",{name:/单一持仓集中/}).click();
    status=429;
    await click("开始体检 →");
    await wait("请求过于频繁");
    assert.equal(await button("重新体检").count(),0);
    assert.equal(requests.length,4);
    assert.equal(requests[3].view,"weights");
    assert.deepEqual(errors,[]);
    console.log(width,"cancel, stale response, retry and example labels PASS");
  } finally {
    await page.close();
  }
};
