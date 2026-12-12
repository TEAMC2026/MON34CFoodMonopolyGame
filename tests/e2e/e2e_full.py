import asyncio, sys, json, time
from playwright.async_api import async_playwright
ARGS=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]

async def run(w, h, players, skip=True, max_steps=900, out="/home/claude/full", mode=None):
    async with async_playwright() as p:
        b = await p.chromium.launch(channel="chrome", args=ARGS)
        import os
        ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=(w<600), has_touch=(w<600),
                                  reduced_motion=("reduce" if os.environ.get("REDUCED") == "1" else "no-preference"))
        pg = await ctx.new_page()
        errs=[]
        pg.on("console", lambda m: errs.append(m.type+": "+m.text) if m.type=="error" else None)
        pg.on("pageerror", lambda e: errs.append("PAGEERROR "+str(e)))
        await pg.goto("http://127.0.0.1:5000/")
        await pg.wait_for_selector(".player-setup"); await pg.evaluate("(()=>{const g=document.getElementById('title-gate'); if(g && !g.hidden){document.getElementById('btn-enter').click(); return true} return false})()") and await pg.wait_for_timeout(900)
        await pg.click(f'#player-count button[data-count="{players}"]')
        await pg.click("#btn-start")
        await pg.wait_for_selector("#screen-game.active", timeout=60000)
        if mode == "2d":
            await pg.click("#btn-mode")
        for _ in range(int(os.environ.get("VIEWCLICKS", "0"))):  # 1=跟隨 2=前方 3=環繞 4=頂視角
            await pg.dispatch_event("#btn-view", "click")
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=out+"_start.png")
        steps=0; mismatches=[]; t0=time.time(); shots=0
        while steps < max_steps:
            steps+=1
            st = await pg.evaluate("window.__tfm.state && {phase: window.__tfm.state.phase, round: window.__tfm.state.round}")
            if st and st["phase"]=="game_over":
                break
            if await pg.is_visible("#anim-bar"):
                if skip:
                    try: await pg.click("#btn-skip", timeout=500)
                    except Exception:
                        # 軟體繪圖很慢時改用 DOM click（同一個按鈕處理函式）
                        try: await pg.dispatch_event("#btn-skip", "click", timeout=1500)
                        except Exception: pass
                else:
                    # 不跳過：卡片上若有「知道了 / 繼續」就按
                    btn = await pg.query_selector("#card-actions button.btn-primary")
                    if btn and await btn.is_visible() and await btn.is_enabled():
                        try: await btn.click(timeout=1500)
                        except Exception: pass
                    else:
                        await pg.wait_for_timeout(150)
                continue
            # 卡牌視窗：任務作答 / 購買
            if await pg.is_visible("#modal-card"):
                opt = await pg.query_selector("#card-body .option:not([disabled])")
                if opt:
                    
                    try: await opt.click(timeout=1500)
                    except Exception:
                        try: await opt.dispatch_event("click")
                        except Exception: pass
                    continue
                buy = await pg.query_selector('#card-actions button[data-action="buy"]:not([disabled])')
                if buy:
                    
                    try: await buy.click(timeout=1500)
                    except Exception:
                        try: await buy.dispatch_event("click")
                        except Exception: pass
                    continue
                anyb = await pg.query_selector("#card-actions button:not([disabled])")
                if anyb:
                    
                    try: await anyb.click(timeout=1500)
                    except Exception:
                        try: await anyb.dispatch_event("click")
                        except Exception: pass
                    continue
            btns = await pg.query_selector_all("#actions button:not([disabled])")
            if not btns:
                await pg.wait_for_timeout(100); continue
            labels = [await x.get_attribute("data-action") for x in btns]
            pick = None
            for pref in ["roll","buy","confirm","choose_boost","sell","answer","view"]:
                if pref in labels: pick = btns[labels.index(pref)]; break
            if pick is None: pick = btns[0]
            try: await pick.click(timeout=1500)
            except Exception:
                try: await pick.dispatch_event("click")
                except Exception: continue
            # 每回合結束後檢查 3D 棋子與伺服器狀態一致
            if not await pg.is_visible("#anim-bar") and mode != "2d":
                await pg.wait_for_timeout(350)
                chk = await pg.evaluate("""() => { const s=window.__tfm.state; const t=window.__tfm.tokenTiles(); const f=window.__tfm.ownerFlags();
                   if(!t) return 'no3d'; const bad=[];
                   for(const p of s.players){ if(p.bankrupt) continue; if(t[p.id].tile!==p.position) bad.push('pos '+p.id+' '+t[p.id].tile+'!='+p.position); }
                   for(const k in f){ const owned = s.owners[k]!==undefined; if(f[k]!==owned) bad.push('flag '+k); }
                   const c=window.__tfm.camInfo && window.__tfm.camInfo(); const okShot={buy_decision:'arrive',answer_question:'card',game_over:'podium'}[s.phase];
                   if(c && c.shot && c.shot!==okShot) bad.push('cam '+c.shot+' @'+s.phase);
                   if(c && c.follow!==null) bad.push('follow');
                   return bad.join(';'); }""")
                if chk and chk!='no3d' and not await pg.is_visible("#anim-bar"):
                    mismatches.append((steps, chk))
            # V4.5：2D 平面棋盤的棋子位置也要和伺服器一致
            if not await pg.is_visible("#anim-bar") and mode == "2d":
                await pg.wait_for_timeout(200)
                chk2 = await pg.evaluate("""() => { const s=window.__tfm.state; const bad=[];
                   for(const p of s.players){ if(p.bankrupt) continue; const t=document.querySelector('#board .token[data-player="'+p.id+'"]');
                     const tile=t && t.closest('.tile'); if(!tile || Number(tile.dataset.index)!==p.position) bad.push('2dpos '+p.id); }
                   for(const k in s.owners){ const tile=document.querySelector('#board .tile[data-index="'+k+'"]'); if(!tile.classList.contains('owned')) bad.push('2downer '+k); }
                   return bad.join(';'); }""")
                if chk2 and not await pg.is_visible("#anim-bar"):
                    mismatches.append((steps, chk2))
            if shots < 3 and steps in (40, 120, 260):
                shots+=1; await pg.screenshot(path=f"{out}_mid{shots}.png")
        st = await pg.evaluate("window.__tfm.state")
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=out+"_end.png")
        # 結算畫面數值與伺服器一致
        res_rows = await pg.eval_on_selector_all("#result-table tbody tr", "rs=>rs.map(r=>r.innerText)")
        podium = await pg.evaluate("window.__tfm.podiumInfo && window.__tfm.podiumInfo()")
        winners = len(st.get("results", {}).get("winners", [])) if st.get("results") else None
        cash_ui = await pg.eval_on_selector_all(".pcard .pcard-cash", "e=>e.map(x=>x.innerText)")
        hscroll = await pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        print(json.dumps({"w":w,"players":players,"skip":skip,"steps":steps,"phase":st["phase"],"round":st["round"],"secs":round(time.time()-t0),
          "cash_server":[pl["cash"] for pl in st["players"]],"cash_ui":cash_ui,"mismatches":mismatches[:10],"hscroll":hscroll,
          "result_rows":len(res_rows),"podium":podium,"winners":winners,"errors":errs[:10]}, ensure_ascii=False))
        # 重新開始
        if st["phase"]=="game_over":
            await pg.click("#btn-restart")
            await pg.wait_for_timeout(1500)
            st2 = await pg.evaluate("window.__tfm.state")
            tt = await pg.evaluate("window.__tfm.tokenTiles()")
            fl = await pg.evaluate("window.__tfm.ownerFlags()")
            print("podium after restart:", await pg.evaluate("window.__tfm.podiumInfo && window.__tfm.podiumInfo()"))
            print("restart:", st2["phase"], [pl["cash"] for pl in st2["players"]], [pl["position"] for pl in st2["players"]], "tokens", tt and [v["tile"] for v in tt.values()], "flags_any", fl and any(fl.values()))
            await pg.screenshot(path=out+"_restart.png")
        await b.close()

a=sys.argv
asyncio.run(run(int(a[1]), int(a[2]), int(a[3]), a[4]=="skip", int(a[5]) if len(a)>5 else 900, a[6] if len(a)>6 else "/home/claude/full", a[7] if len(a)>7 else None))
