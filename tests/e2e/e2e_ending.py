"""V3.0 結算演出端到端測試（Playwright + Google Chrome）。

先啟動伺服器：python app.py
用法：python tests/e2e/e2e_ending.py [寬] [高]
流程：在瀏覽器開新遊戲 → 由測試程式直接呼叫 JSON API 快速推進到「有人快完成第 3 圈」→
重新整理頁面用「繼續上一場遊戲」接手 → 在瀏覽器中「不跳過動畫」玩到遊戲結束，
檢查頒獎台、王冠 / 獎盃、結算視窗、重新開始後是否恢復。
"""
import asyncio
import json
import os
import sys
import urllib.request

from playwright.async_api import async_playwright

BASE = "http://127.0.0.1:5000"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
os.makedirs("e2e_out", exist_ok=True)


def api(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def fast_forward(gid):
    """用 API 推進遊戲，直到有玩家完成 2 圈且接近起點（下一次擲骰很可能完成第 3 圈）"""
    for _ in range(3000):
        st = api("GET", f"/api/games/{gid}")["state"]
        if st["phase"] == "game_over":
            return st
        if st["phase"] == "await_roll" and any(p["laps"] >= 2 and p["position"] >= 15 for p in st["players"] if not p["bankrupt"]):
            return st
        me = st["players"][st["current"]]
        ph = st["phase"]
        data = {}
        if ph == "await_roll":
            act = "roll"
        elif ph == "buy_decision":
            act = "buy" if me["cash"] >= 900 else "skip_buy"
        elif ph == "answer_question":
            act, data = "answer", {"choice": 0}
        elif ph == "choose_boost":
            act, data = "choose_boost", {"tile": me["properties"][0]}
        elif ph == "liquidate":
            act = "declare_bankruptcy" if not me["properties"] else "sell"
            if me["properties"]:
                data = {"tile": me["properties"][0]}
        else:
            act = "confirm"
        api("POST", f"/api/games/{gid}/action", {"action": act, "player": st["current"], "version": st["version"], "data": data})
    raise RuntimeError("fast forward did not finish")


async def main(w, h):
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", args=ARGS)
        ctx = await b.new_context(viewport={"width": w, "height": h})
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append("PAGEERROR " + str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        for attempt in range(5):
            # 隨機骰子可能在快速推進時就結束遊戲，此時重新開一場再試
            await pg.goto(BASE + "/")
            await pg.wait_for_selector(".player-setup"); await pg.evaluate("(()=>{const g=document.getElementById('title-gate'); if(g && !g.hidden){document.getElementById('btn-enter').click(); return true} return false})()") and await pg.wait_for_timeout(900)
            await pg.click("#btn-start")
            await pg.wait_for_selector("#screen-game.active", timeout=60000)
            gid = await pg.evaluate("window.__tfm.state.id")
            st = fast_forward(gid)
            print("attempt", attempt, "fast-forwarded to round", st["round"], "phase", st["phase"])
            if st["phase"] != "game_over":
                break
        await pg.reload()
        await pg.wait_for_selector("#btn-resume", state="visible", timeout=60000)
        await pg.click("#btn-enter"); await pg.wait_for_timeout(900)  # V4.8 標題畫面
        await pg.click("#btn-resume")
        await pg.wait_for_selector("#screen-game.active", timeout=60000)
        steps = 0
        saw = set()
        while steps < 400:
            steps += 1
            s = await pg.evaluate("window.__tfm.state.phase")
            if s == "game_over" and not await pg.is_visible("#anim-bar"):
                break
            if await pg.is_visible("#anim-bar"):
                saw.add("anim")
                # 不跳過：卡片上若有「知道了 / 繼續」才按
                btn = await pg.query_selector("#card-actions button.btn-primary")
                if btn and await btn.is_visible() and await btn.is_enabled():
                    await btn.dispatch_event("click")
                if await pg.evaluate("window.__tfm.podiumInfo().podium"):
                    saw.add("podium-during-anim")
                    await pg.screenshot(path="e2e_out/ending_podium_anim.png")
                await pg.wait_for_timeout(300)
                continue
            if await pg.is_visible("#modal-card"):
                opt = await pg.query_selector("#card-body .option:not([disabled])")
                buy = await pg.query_selector('#card-actions button[data-action="buy"]:not([disabled])')
                target = opt or buy or await pg.query_selector("#card-actions button:not([disabled])")
                if target:
                    await target.dispatch_event("click")
                    await pg.wait_for_timeout(300)
                    continue
            btns = await pg.query_selector_all("#actions button:not([disabled])")
            if not btns:
                await pg.wait_for_timeout(200)
                continue
            acts = [await x.get_attribute("data-action") for x in btns]
            for pref in ["roll", "buy", "confirm", "choose_boost", "sell", "view"]:
                if pref in acts:
                    await btns[acts.index(pref)].dispatch_event("click")
                    break
            else:
                await btns[0].dispatch_event("click")
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1500)
        info = await pg.evaluate("window.__tfm.podiumInfo()")
        state = await pg.evaluate("window.__tfm.state")
        modal = await pg.is_visible("#modal-result")
        await pg.screenshot(path="e2e_out/ending_result.png")
        if modal:
            await pg.click("#btn-view-board")
            await pg.wait_for_timeout(1500)
            await pg.screenshot(path="e2e_out/ending_podium.png")
        print(json.dumps({"phase": state["phase"], "steps": steps, "winners": state["results"]["winners"] if state.get("results") else None,
                          "podium": info, "result_modal": modal, "saw": sorted(saw), "errors": errs[:10]}, ensure_ascii=False))
        await pg.click("#btn-restart") if await pg.is_visible("#btn-restart") else await pg.click('#actions button[data-action="restart"]')
        await pg.wait_for_timeout(2000)
        # V4.8：再玩一次會播放開場大片，等開場結束再檢查
        for _ in range(80):
            if not await pg.is_visible("#anim-bar"): break
            await pg.wait_for_timeout(500)
        await pg.wait_for_timeout(800)
        print("after restart:", await pg.evaluate("window.__tfm.state.phase"), await pg.evaluate("window.__tfm.podiumInfo()"),
              await pg.evaluate("window.__tfm.tokenTiles()"))
        await b.close()


if __name__ == "__main__":
    a = sys.argv
    asyncio.run(main(int(a[1]) if len(a) > 1 else 900, int(a[2]) if len(a) > 2 else 640))
