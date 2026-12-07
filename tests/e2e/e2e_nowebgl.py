"""V2.0：停用 WebGL 時應自動退回 2D 棋盤並可遊玩。先啟動 python app.py 再執行。"""
import os
os.makedirs("e2e_out", exist_ok=True)
import asyncio, json
from playwright.async_api import async_playwright
async def m():
    async with async_playwright() as p:
        b=await p.chromium.launch(channel="chrome",args=["--disable-3d-apis","--disable-webgl"])
        pg=await b.new_page(viewport={"width":1280,"height":800})
        errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:5000/")
        await pg.wait_for_selector(".player-setup")
        imgs = await pg.eval_on_selector_all(".char-option img", "e=>e.length")
        emojis = await pg.eval_on_selector_all(".char-option .emoji", "e=>e.length")
        await pg.click("#btn-start"); await pg.wait_for_selector("#screen-game.active")
        await pg.wait_for_timeout(800)
        cls = await pg.eval_on_selector("#board-wrap","e=>e.className")
        hidden = await pg.eval_on_selector("#btn-mode","e=>e.hidden")
        tiles = await pg.eval_on_selector_all("#board .tile","e=>e.length")
        await pg.click('#actions button[data-action="roll"]')
        await pg.wait_for_timeout(300)
        await pg.click("#btn-skip")
        await pg.wait_for_timeout(500)
        st = await pg.evaluate("window.__tfm.state.players[0].position")
        await pg.screenshot(path="e2e_out/nowebgl.png")
        print(json.dumps({"portrait_imgs":imgs,"emoji_fallback":emojis,"wrap":cls,"mode_btn_hidden":hidden,"tiles2d":tiles,"pos_after_roll":st,"errors":errs},ensure_ascii=False))
        await b.close()
asyncio.run(m())
