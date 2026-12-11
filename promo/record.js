// 錄 LifeGo 的宣傳影片素材：實際操作上線的 demo、用 CDP screencast 收畫面。
// 版面用 1440×810（內容在畫面裡夠大）、兩倍像素，收成 1920×1080 的畫面。
// 每一張畫面跟每一個動作的時間都記下來（frames.json），剪接的時候照這個對旁白。
// 上一次錄的分頁還開著的話先關掉，版面大小才會重新套用
await browser.close({ name: "lifego-promo" }).catch(() => {});
const tab = await browser.open({ name: "lifego-promo", url: "https://lifego.calpa.workers.dev/", app: "chromium", headed: false, viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2, timeout: 90 });
const result = await tab.run(async ({ page }) => {
  const fs = require("fs");
  const dir = "/tmp/lifego-promo/frames";
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const client = await page.createCDPSession();
  const t0 = Date.now();
  const at = () => (Date.now() - t0) / 1000;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const frames = [];
  const marks = [];
  const mark = (name) => marks.push({ name, ts: +at().toFixed(3) });
  let n = 0;
  let pending = Promise.resolve();
  client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = `${dir}/${String(n++).padStart(5, "0")}.jpg`;
    fs.writeFileSync(file, Buffer.from(data, "base64"));
    frames.push({ file, ts: +at().toFixed(3), paint: metadata.timestamp });
    pending = pending.then(() => client.send("Page.screencastFrameAck", { sessionId })).catch(() => {});
  });
  await client.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });

  // 欄位裡有範例文字：先清空（讓 Vue 也知道空了），再一個字一個字打
  const type = async (selector, text) => {
    await page.click(selector);
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, selector);
    await page.keyboard.type(text, { delay: 75 });
  };
  const press = async (x, y) => {
    await page.mouse.move(x, y, { steps: 22 });
    await sleep(800);
    await page.mouse.down();
    await sleep(90);
    await page.mouse.up();
  };
  const center = async (selector) => {
    const el = await page.$(selector);
    await el.evaluate((node) => node.scrollIntoView({ block: "center", behavior: "smooth" }));
    await sleep(900);
    const box = await el.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };

  await page.waitForSelector('[data-testid="decision-career"]', { timeout: 30000 });
  await sleep(1500);
  mark("home");
  await page.click('[data-testid="decision-career"]');
  await sleep(900);
  await type('[data-testid="profile-age"]', "34");
  await sleep(250);
  await type('[data-testid="profile-occupation"]', "デザイナー");
  await sleep(250);
  await type('[data-testid="profile-values"]', "家族と、自分の表現");
  mark("home-filled");
  await sleep(1500);

  const open = await center('[data-testid="open-worldlines"]');
  mark("open-hover");
  await press(open.x, open.y);
  mark("open-click");
  await page.waitForSelector('[data-testid="worldline-canvas"] canvas', { timeout: 90000 });
  mark("opened");
  await sleep(3400);

  // 鏡頭微微跟著滑鼠：從左下掃到右上
  for (let step = 0; step <= 50; step += 1) {
    await page.mouse.move(520 + step * 11, 660 - step * 7, { steps: 1 });
    await sleep(45);
  }
  mark("sweep-done");

  // 中間那條線的「10年後」：字的光點在字的左上角往右 12、往上 28 的位置
  const target = await page.evaluate(() => {
    const labels = [...document.querySelectorAll(".worldline-label")].filter((el) => el.textContent === "10年後");
    const rects = labels.map((el) => el.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    const middle = rects[1];
    return middle ? { x: middle.left - 12, y: middle.top + 28 } : null;
  });
  if (!target) throw new Error("no 10年後 label found");
  await page.mouse.move(target.x, target.y, { steps: 34 });
  await sleep(400);
  mark("hover-node");
  await sleep(1100);
  await page.mouse.down();
  await sleep(90);
  await page.mouse.up();
  await page.waitForSelector('[data-testid="scene-dialog"]', { timeout: 10000 });
  mark("scene-open");
  await sleep(4800);
  await page.click('[data-testid="scene-close"]');
  await sleep(700);

  const talk = await center('[data-testid="talk-b"]');
  await press(talk.x, talk.y);
  await page.waitForSelector('[data-testid="future-form"]', { timeout: 15000 });
  mark("chat-open");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="bubble-future"]').length >= 1 && !document.querySelector('[data-testid="bubble-typing"]'), { timeout: 60000 });
  mark("reply1-done");
  await sleep(1400);
  await page.click('[data-testid="suggestions"] button:nth-child(3)');
  mark("ask");
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="bubble-future"]').length >= 2 && !document.querySelector('[data-testid="bubble-typing"]'), { timeout: 60000 });
  mark("reply2-done");
  // 畫面不動的時候不會產生新的畫面：動一下滑鼠，讓最後一句打完的那一幀也被收進來
  await page.mouse.move(talk.x + 30, talk.y - 160, { steps: 12 });
  await sleep(300);
  await page.mouse.move(talk.x + 60, talk.y - 140, { steps: 12 });
  await sleep(2800);
  mark("end");

  await client.send("Page.stopScreencast");
  await pending;
  fs.writeFileSync("/tmp/lifego-promo/frames.json", JSON.stringify({ frames, marks }, null, 1));
  const text = await page.evaluate(() => document.querySelector('[data-testid="future-log"]')?.innerText);
  return { frames: frames.length, seconds: +at().toFixed(1), marks, first: frames[0]?.ts, last: frames.at(-1)?.ts, text };
}, { timeout: 200 });
log(JSON.stringify({ frames: result.frames, seconds: result.seconds, first: result.first, last: result.last }));
log(result.marks.map((m) => `${m.name} @ ${m.ts}`).join("\n"));
log(result.text);
