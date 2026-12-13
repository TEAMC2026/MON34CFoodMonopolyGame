"""府城美食大富翁：遊戲規則引擎（伺服器端唯一的狀態來源）。

所有規則判斷都在這裡完成，前端只負責顯示與送出玩家操作。
每次操作都必須帶上目前的 version，版本不符時拒絕，避免重複點擊造成
重複購買、重複扣款或重複結算。
"""

import random
import time

from .board_data import BOARD
from .cards import EVENT_CARDS, EVENT_KIND_LABEL, TASK_CARDS
from .characters import CHARACTER_IDS, get_character

START_CASH = 2000
# V4.9 後手補償：越晚擲骰的順位起始資金越多，抵銷先手先搶店的優勢。
# 每個順位增加的金額依人數調整（以 2,000 局模擬校正，使各順位勝率接近相同）：
# 2 人、4 人局每位 +$150；3 人局每位 +$100
SEAT_BONUS_BY_COUNT = {2: 150, 3: 100, 4: 150}
SEAT_BONUS = 150  # 預設值（相容舊程式）
PASS_START_BONUS = 500
LAPS_TO_FINISH = 3
DEFAULT_TIME_LIMIT = 30 * 60
MIN_PLAYERS, MAX_PLAYERS = 2, 4
LOG_LIMIT = 80

TASK_BY_ID = {c["id"]: c for c in TASK_CARDS}
EVENT_BY_ID = {c["id"]: c for c in EVENT_CARDS}


def seat_bonus(n_players):
    """每個順位增加的起始資金（依人數）"""
    return SEAT_BONUS_BY_COUNT.get(n_players, SEAT_BONUS)


def start_cash_for(seat, n_players=4):
    """n_players 人局中，第 seat 位（從 0 起算）的起始資金"""
    return START_CASH + seat_bonus(n_players) * seat


PHASE_LABELS = {
    "await_roll": "等待擲骰",
    "skip_notice": "暫停一次",
    "buy_decision": "購買店家",
    "answer_question": "回答美食問題",
    "choose_boost": "指定加倍店家",
    "liquidate": "變賣店家籌款",
    "turn_end": "回合結束",
    "game_over": "遊戲結束",
}


class GameError(Exception):
    status = 400


class StaleStateError(GameError):
    status = 409


class Game:
    def __init__(self, players, time_limit=DEFAULT_TIME_LIMIT, seed=None, clock=time.time, game_id=None):
        self._validate_players(players)
        self.id = game_id
        self.clock = clock
        self.seed = seed
        self.rng = random.Random(seed)
        self.time_limit = int(time_limit)
        self.player_config = [{"name": p["name"], "character": p["character"]} for p in players]
        self._reset()

    # ------------------------------------------------------------------ setup
    @staticmethod
    def _validate_players(players):
        if not isinstance(players, list) or not (MIN_PLAYERS <= len(players) <= MAX_PLAYERS):
            raise GameError("玩家人數必須是 2～4 人")
        seen = set()
        for p in players:
            cid = p.get("character")
            if cid not in CHARACTER_IDS:
                raise GameError("角色選擇不正確")
            if cid in seen:
                raise GameError("每位玩家必須選擇不同的角色")
            seen.add(cid)
            raw_name = p.get("name", "")
            if not isinstance(raw_name, str):
                raise GameError("玩家名稱格式不正確")
            name = " ".join(raw_name.split())
            if not name:
                raise GameError("玩家名稱不可空白")
            if len(name) > 12:
                raise GameError("玩家名稱最多 12 個字")
            p["name"] = name

    def _reset(self):
        self.players = []
        for i, cfg in enumerate(self.player_config):
            self.players.append({
                "id": i,
                "name": cfg["name"],
                "character": cfg["character"],
                "cash": start_cash_for(i, len(self.player_config)),
                "position": 0,
                "laps": 0,
                "properties": [],
                "tasks_completed": 0,
                "task_rewards": 0,
                "bankrupt": False,
                "skip_turn": False,
                "double_task": False,
            })
        self.owners = {}          # tile index -> player id
        self.boosts = {}          # tile index -> player id（部落客推薦：過路費加倍）
        self.task_deck = self._shuffled([c["id"] for c in TASK_CARDS])
        self.event_deck = self._shuffled([c["id"] for c in EVENT_CARDS])
        self.current = 0
        self.round = 1
        self.turn_no = 1
        self.phase = None
        self.pending = {}
        self.log = []
        self.events = []
        self.version = 0
        self.started_at = self.clock()
        self.ended_at = None
        self.lap_finisher = None
        self.end_reason = None
        self.results = None
        self.message = ""
        self._begin_turn()

    def restart(self):
        """保留玩家人數與角色，所有資料恢復初始狀態。"""
        self.rng = random.Random(self.seed)
        self._reset()
        self.version += 1
        return self

    def _shuffled(self, items):
        items = list(items)
        self.rng.shuffle(items)
        return items

    # --------------------------------------------------------------- helpers
    @property
    def player(self):
        return self.players[self.current]

    def _active_players(self):
        return [p for p in self.players if not p["bankrupt"]]

    def elapsed(self):
        end = self.ended_at if self.ended_at is not None else self.clock()
        return max(0.0, end - self.started_at)

    def time_up(self):
        return self.elapsed() >= self.time_limit

    def _log(self, text):
        self.log.append({"turn": self.turn_no, "text": text})
        if len(self.log) > LOG_LIMIT:
            self.log = self.log[-LOG_LIMIT:]

    def _emit(self, etype, **data):
        data["type"] = etype
        self.events.append(data)

    def _money(self, player, delta, reason):
        player["cash"] += delta
        self._emit("money", player=player["id"], delta=delta, reason=reason, cash=player["cash"])

    def store_value(self, player):
        return sum(BOARD[t]["price"] for t in player["properties"])

    def total_assets(self, player):
        # 任務獎金已計入現金，結算時不重複計算
        if player["bankrupt"]:
            return 0
        return player["cash"] + self.store_value(player)

    def toll_for(self, tile_index):
        owner_id = self.owners.get(tile_index)
        if owner_id is None:
            return 0
        tile = BOARD[tile_index]
        owner = self.players[owner_id]
        toll = tile["chain_toll"] if len(owner["properties"]) >= 2 else tile["toll"]
        if self.boosts.get(tile_index) == owner_id:
            toll *= 2
        return toll

    def _draw_task(self):
        if not self.task_deck:
            self.task_deck = self._shuffled([c["id"] for c in TASK_CARDS])
            self._log("任務卡用完，重新洗牌")
        return TASK_BY_ID[self.task_deck.pop(0)]

    def _draw_event(self):
        if not self.event_deck:
            self.event_deck = self._shuffled([c["id"] for c in EVENT_CARDS])
            self._log("事件卡用完，重新洗牌")
        return EVENT_BY_ID[self.event_deck.pop(0)]

    # ---------------------------------------------------------- turn control
    def _begin_turn(self):
        p = self.player
        # 部落客推薦的加倍效果持續到店主下一次回合開始
        for t in [t for t, owner in self.boosts.items() if owner == p["id"]]:
            del self.boosts[t]
        self.pending = {}
        if p["skip_turn"]:
            self.phase = "skip_notice"
            self.message = f"{p['name']} 上回合在巷弄迷路，本回合暫停擲骰一次。"
        else:
            self.phase = "await_roll"
            self.message = f"輪到 {p['name']}，請擲骰子。"

    def _finish_action(self, message=None):
        if message:
            self.message = message
        self.pending = {}
        self.phase = "turn_end"

    def _end_turn(self):
        if len(self._active_players()) <= 1:
            return self._settle("only_one_left")
        if self.lap_finisher is not None or self.time_up():
            # V4.9：有人完成第 3 圈或時間到，都等這一輪最後一個順位的玩家完成回合才結算，
            # 讓每位玩家擲骰的次數相同（原本完成第 3 圈會立即在該回合後結算，後面順位少一回合）
            later = [q for q in self.players[self.current + 1:] if not q["bankrupt"]]
            if not later:
                return self._settle("laps" if self.lap_finisher is not None else "time")
        n = len(self.players)
        idx = self.current
        for step in range(1, n + 1):
            cand = (self.current + step) % n
            if not self.players[cand]["bankrupt"]:
                idx = cand
                break
        if idx <= self.current:
            self.round += 1
            self._log(f"── 第 {self.round} 輪開始 ──")
        self.current = idx
        self.turn_no += 1
        self._emit("turn", player=idx)
        self._begin_turn()

    # ----------------------------------------------------------- movement
    def _move(self, steps):
        p = self.player
        path = []
        for _ in range(steps):
            p["position"] = (p["position"] + 1) % len(BOARD)
            path.append(p["position"])
            if p["position"] == 0:
                p["laps"] += 1
                self._emit("move", player=p["id"], path=list(path))
                path = []
                self._money(p, PASS_START_BONUS, "經過起點")
                self._log(f"{p['name']} 經過起點，領取旅行基金 ${PASS_START_BONUS}（完成第 {p['laps']} 圈）")
                if p["laps"] >= LAPS_TO_FINISH and self.lap_finisher is None:
                    self.lap_finisher = p["id"]
                    self._log(f"🏁 {p['name']} 完成第 {LAPS_TO_FINISH} 圈！這一輪所有玩家完成回合後進入結算")
        if path:
            self._emit("move", player=p["id"], path=path)
        self._resolve_tile()

    def _resolve_tile(self):
        p = self.player
        idx = p["position"]
        tile = BOARD[idx]
        ttype = tile["type"]
        self._emit("land", player=p["id"], tile=idx)
        self._log(f"{p['name']} 抵達「{tile['name']}」")

        if ttype == "store":
            owner_id = self.owners.get(idx)
            if owner_id is None:
                if p["cash"] >= tile["price"]:
                    self.phase = "buy_decision"
                    self.pending = {"tile": idx}
                    self.message = f"「{tile['name']}」尚未有人經營，售價 ${tile['price']}，要購買嗎？"
                else:
                    self._finish_action(f"「{tile['name']}」售價 ${tile['price']}，現金不足無法購買。")
                    self._log(f"{p['name']} 現金不足，無法購買 {tile['name']}")
            elif owner_id == p["id"]:
                self._finish_action(f"這是你自己的店「{tile['name']}」，好好休息一下。")
            else:
                owner = self.players[owner_id]
                toll = self.toll_for(idx)
                self._emit("toll_info", tile=idx, owner=owner_id, toll=toll)
                self._charge(toll, owner_id, f"{tile['name']} 過路費", None)
        elif ttype == "task":
            card = self._draw_task()
            self.phase = "answer_question"
            self.pending = {"card": card["id"], "double": p["double_task"]}
            p["double_task"] = False
            self._emit("task_card", card=card["id"])
            self.message = "抽到美食任務卡！請回答問題。"
        elif ttype == "event":
            self._apply_event(self._draw_event())
        elif ttype in ("fund", "scenic"):
            amount = tile["amount"]
            if amount >= 0:
                self._money(p, amount, tile["name"])
                self._log(f"{p['name']} 獲得 ${amount}（{tile['name']}）")
                self._finish_action(f"{tile['desc']}，獲得 ${amount}！")
            else:
                self.message = tile["desc"]
                self._charge(-amount, None, tile["name"], None)
        else:  # start / rest
            self._finish_action(tile.get("desc", ""))

    # ------------------------------------------------------------- payments
    def _charge(self, amount, to_player, reason, then):
        """目前玩家支付 amount 給 to_player（None 代表銀行），成功後執行 then。"""
        p = self.player
        if amount <= 0:
            return self._continue(then)
        if p["cash"] >= amount:
            self._transfer(amount, to_player, reason)
            return self._continue(then)
        if p["properties"]:
            self.phase = "liquidate"
            self.pending = {"amount": amount, "to": to_player, "reason": reason, "then": then}
            self.message = f"現金不足以支付 ${amount}（{reason}），請變賣店家或宣告破產。"
            self._log(f"{p['name']} 現金不足支付 {reason} ${amount}，需要變賣店家")
            return
        self._bankrupt(to_player, reason)

    def _transfer(self, amount, to_player, reason):
        p = self.player
        self._money(p, -amount, reason)
        if to_player is not None:
            receiver = self.players[to_player]
            self._money(receiver, amount, reason)
            self._emit("coins", source=p["id"], target=to_player, amount=amount)
            self._log(f"{p['name']} 支付 {receiver['name']} ${amount}（{reason}）")
            self.message = f"支付 {receiver['name']} ${amount}（{reason}）。"
        else:
            self._log(f"{p['name']} 支付銀行 ${amount}（{reason}）")
            self.message = f"支付 ${amount}（{reason}）。"

    def _continue(self, then):
        if then and then.get("move"):
            self._move(then["move"])
            return
        if then and then.get("double_task"):
            self.player["double_task"] = True
        self._finish_action()

    def _bankrupt(self, to_player, reason):
        p = self.player
        remaining = max(0, p["cash"])
        if remaining and to_player is not None:
            self._money(self.players[to_player], remaining, f"{p['name']} 破產清算")
        p["cash"] = 0
        for t in p["properties"]:
            self.owners.pop(t, None)
            self.boosts.pop(t, None)
        released = list(p["properties"])
        p["properties"] = []
        p["bankrupt"] = True
        p["skip_turn"] = False
        self._emit("bankrupt", player=p["id"], released=released)
        self._log(f"💥 {p['name']} 無法支付 {reason}，宣告破產退出遊戲")
        self._finish_action(f"{p['name']} 宣告破產，店家全數歸還銀行。")

    # --------------------------------------------------------------- events
    def _apply_event(self, card):
        p = self.player
        cid = card["id"]
        self._emit("event_card", card=cid)
        self._log(f"{p['name']} 抽到事件卡「{card['title']}」")
        self.message = card["desc"]
        n = len(p["properties"])
        if cid == 1:
            if n > 0:
                self._money(p, 300, card["title"])
                self._finish_action(f"{card['title']}：持有店家，領取 $300！")
            else:
                self._charge(100, None, card["title"], None)
        elif cid == 2:
            if n == 0:
                self._finish_action(f"{card['title']}：你目前沒有店家，效果無法發動。")
            elif n == 1:
                self._set_boost(p["properties"][0])
                self._finish_action()
            else:
                self.phase = "choose_boost"
                self.pending = {"card": cid}
                self.message = "請指定一間自己的店家，本輪過路費加倍。"
        elif cid == 3:
            bonus = 400 if n >= 2 else 200
            self._money(p, bonus, card["title"])
            self._finish_action(f"{card['title']}：領取 ${bonus}！")
        elif cid == 4:
            self._charge(100, None, card["title"], {"move": 2})
        elif cid == 5:
            self._charge(100, None, card["title"], None)
        elif cid == 6:
            self._money(p, 250, card["title"])
            self._finish_action(f"{card['title']}：領取 $250！")
        elif cid == 7:
            if n == 0:
                self._finish_action(f"{card['title']}：你沒有店家，免付維護費。")
            else:
                self._charge(100 * n, None, f"{card['title']}（{n} 間店）", None)
        elif cid == 8:
            p["skip_turn"] = True
            self._money(p, 150, card["title"])
            self._finish_action(f"{card['title']}：領取 $150，下一回合暫停擲骰一次。")
        elif cid == 9:
            self._move(3)
        elif cid == 10:
            self._charge(150, None, card["title"], {"double_task": True})

    def _set_boost(self, tile_index):
        p = self.player
        self.boosts[tile_index] = p["id"]
        self._emit("boost", tile=tile_index, player=p["id"])
        self._log(f"{p['name']} 指定「{BOARD[tile_index]['name']}」過路費加倍")
        self.message = f"「{BOARD[tile_index]['name']}」本輪過路費加倍！"

    # -------------------------------------------------------------- settle
    def _ranking(self):
        order = sorted(
            self.players,
            key=lambda q: (q["bankrupt"], -self.total_assets(q), -q["tasks_completed"]),
        )
        ranked, prev_key, rank = [], None, 0
        for pos, q in enumerate(order, start=1):
            key = (q["bankrupt"], self.total_assets(q), q["tasks_completed"])
            if key != prev_key:
                rank = pos
                prev_key = key
            ranked.append({
                "player": q["id"],
                "rank": rank,
                "name": q["name"],
                "character": q["character"],
                "cash": q["cash"],
                "store_count": len(q["properties"]),
                "store_value": self.store_value(q),
                "tasks_completed": q["tasks_completed"],
                "task_rewards": q["task_rewards"],
                "total": self.total_assets(q),
                "bankrupt": q["bankrupt"],
            })
        return ranked

    def _settle(self, reason):
        if self.results is not None:  # 防止重複結算
            return
        self.ended_at = self.clock()
        self.end_reason = reason
        ranking = self._ranking()
        winners = [r["player"] for r in ranking if r["rank"] == 1 and not r["bankrupt"]]
        self.results = {"ranking": ranking, "winners": winners, "reason": reason}
        self.phase = "game_over"
        self.pending = {}
        reason_text = {
            "laps": f"{self.players[self.lap_finisher]['name']} 完成第 {LAPS_TO_FINISH} 圈" if self.lap_finisher is not None else "",
            "time": "遊戲時間到",
            "only_one_left": "只剩一位玩家未破產",
        }[reason]
        names = "、".join(self.players[w]["name"] for w in winners) or "無"
        self.message = f"{reason_text}，遊戲結束！府城美食王：{names}"
        self._log(f"🏆 遊戲結束（{reason_text}），府城美食王：{names}")
        self._emit("game_over", winners=winners)

    # -------------------------------------------------------------- actions
    def act(self, action, player_id, version, data=None):
        data = data or {}
        if version is None or int(version) != self.version:
            raise StaleStateError("遊戲狀態已更新，請重新整理後再操作")
        if self.phase == "game_over":
            raise GameError("遊戲已經結束")
        if player_id is None or int(player_id) != self.current:
            raise GameError("現在不是這位玩家的回合")
        handler = getattr(self, f"_act_{action}", None)
        if handler is None:
            raise GameError("未知的操作")
        self.events = []
        handler(data)
        self.version += 1
        return self.events

    def _require(self, *phases):
        if self.phase not in phases:
            raise GameError(f"目前階段（{PHASE_LABELS.get(self.phase, self.phase)}）不能進行這個操作")

    def _act_roll(self, data):
        self._require("await_roll")
        dice = self.rng.randint(1, 6)
        p = self.player
        self._emit("dice", player=p["id"], value=dice)
        self._log(f"🎲 {p['name']} 擲出 {dice} 點")
        self._move(dice)

    def _act_buy(self, data):
        self._require("buy_decision")
        idx = self.pending["tile"]
        tile = BOARD[idx]
        p = self.player
        if self.owners.get(idx) is not None:
            raise GameError("這間店已經有人購買")
        if p["cash"] < tile["price"]:
            raise GameError("現金不足")
        self.owners[idx] = p["id"]
        p["properties"].append(idx)
        self._money(p, -tile["price"], f"購買 {tile['name']}")
        self._emit("buy", player=p["id"], tile=idx, price=tile["price"])
        self._log(f"🏠 {p['name']} 以 ${tile['price']} 買下「{tile['name']}」")
        self._finish_action(f"恭喜買下「{tile['name']}」！其他玩家停留時需支付過路費 ${self.toll_for(idx)}。")

    def _act_skip_buy(self, data):
        self._require("buy_decision")
        tile = BOARD[self.pending["tile"]]
        self._log(f"{self.player['name']} 決定不購買「{tile['name']}」")
        self._finish_action(f"略過購買「{tile['name']}」。")

    def _act_answer(self, data):
        self._require("answer_question")
        try:
            choice = int(data.get("choice"))
        except (TypeError, ValueError):
            raise GameError("請選擇答案")
        card = TASK_BY_ID[self.pending["card"]]
        if not 0 <= choice < len(card["options"]):
            raise GameError("答案選項不正確")
        p = self.player
        correct = choice == card["answer"]
        reward = card["reward"] * (2 if self.pending.get("double") else 1)
        self._emit("answer", player=p["id"], card=card["id"], choice=choice,
                   correct_choice=card["answer"], correct=correct, reward=reward if correct else 0)
        if correct:
            p["tasks_completed"] += 1
            p["task_rewards"] += reward
            self._money(p, reward, f"任務：{card['title']}")
            self._log(f"⭐ {p['name']} 答對「{card['title']}」，獲得 ${reward}")
            extra = "（贊助特權：獎金雙倍）" if self.pending.get("double") else ""
            self._finish_action(f"答對了！獲得任務獎金 ${reward}{extra}。")
        else:
            letter = "ABC"[card["answer"]]
            self._log(f"{p['name']} 答錯「{card['title']}」")
            self._finish_action(f"答錯了，正確答案是 ({letter}) {card['options'][card['answer']]}。")

    def _act_choose_boost(self, data):
        self._require("choose_boost")
        try:
            idx = int(data.get("tile"))
        except (TypeError, ValueError):
            raise GameError("請選擇店家")
        if self.owners.get(idx) != self.current:
            raise GameError("只能指定自己的店家")
        self._set_boost(idx)
        self._finish_action()

    def _act_sell(self, data):
        self._require("liquidate")
        try:
            idx = int(data.get("tile"))
        except (TypeError, ValueError):
            raise GameError("請選擇要變賣的店家")
        p = self.player
        if idx not in p["properties"]:
            raise GameError("只能變賣自己的店家")
        tile = BOARD[idx]
        p["properties"].remove(idx)
        self.owners.pop(idx, None)
        self.boosts.pop(idx, None)
        self._money(p, tile["sell_price"], f"變賣 {tile['name']}")
        self._emit("sell", player=p["id"], tile=idx, price=tile["sell_price"])
        self._log(f"{p['name']} 以 ${tile['sell_price']} 將「{tile['name']}」賣回銀行")
        pend = self.pending
        if p["cash"] >= pend["amount"]:
            self._transfer(pend["amount"], pend["to"], pend["reason"])
            self._continue(pend["then"])
        elif not p["properties"]:
            self._bankrupt(pend["to"], pend["reason"])
        else:
            self.message = f"還差 ${pend['amount'] - p['cash']}，請繼續變賣店家或宣告破產。"

    def _act_declare_bankruptcy(self, data):
        self._require("liquidate")
        self._bankrupt(self.pending["to"], self.pending["reason"])

    def _act_confirm(self, data):
        self._require("skip_notice", "turn_end")
        if self.phase == "skip_notice":
            p = self.player
            p["skip_turn"] = False
            self._log(f"{p['name']} 暫停一次")
        self._end_turn()

    # ---------------------------------------------------------- serialize
    def available_actions(self):
        return {
            "await_roll": ["roll"],
            "skip_notice": ["confirm"],
            "buy_decision": ["buy", "skip_buy"],
            "answer_question": ["answer"],
            "choose_boost": ["choose_boost"],
            "liquidate": ["sell", "declare_bankruptcy"],
            "turn_end": ["confirm"],
            "game_over": [],
        }.get(self.phase, [])

    def _public_pending(self):
        pend = dict(self.pending)
        if self.phase == "answer_question":
            card = TASK_BY_ID[pend["card"]]
            pend["card"] = {k: card[k] for k in ("id", "title", "question", "options", "reward")}
        elif self.phase == "liquidate":
            pend.pop("then", None)
            pend["shortfall"] = max(0, pend["amount"] - self.player["cash"])
        elif self.phase == "buy_decision":
            tile = BOARD[pend["tile"]]
            pend["price"] = tile["price"]
            pend["toll"] = tile["toll"]
            pend["chain_toll"] = tile["chain_toll"]
        return pend

    def to_dict(self):
        ranking = self._ranking()
        rank_of = {r["player"]: r["rank"] for r in ranking}
        players = []
        for p in self.players:
            char = get_character(p["character"])
            players.append({
                **{k: v for k, v in p.items()},
                "character_info": char,
                "store_count": len(p["properties"]),
                "store_value": self.store_value(p),
                "total_assets": self.total_assets(p),
                "rank": rank_of[p["id"]],
            })
        elapsed = self.elapsed()
        return {
            "id": self.id,
            "version": self.version,
            "phase": self.phase,
            "phase_label": PHASE_LABELS.get(self.phase, self.phase),
            "current": self.current,
            "round": self.round,
            "turn_no": self.turn_no,
            "players": players,
            "owners": {str(k): v for k, v in self.owners.items()},
            "boosts": {str(k): v for k, v in self.boosts.items()},
            "tolls": {str(k): self.toll_for(k) for k in self.owners},
            "pending": self._public_pending(),
            "actions": self.available_actions(),
            "message": self.message,
            "log": self.log[-30:],
            "events": self.events,
            "decks": {"task": len(self.task_deck), "event": len(self.event_deck)},
            "elapsed": round(elapsed, 1),
            "time_limit": self.time_limit,
            "time_up": elapsed >= self.time_limit,
            "lap_finisher": self.lap_finisher,
            "results": self.results,
            "end_reason": self.end_reason,
        }


def event_card_public(card):
    return {**card, "kind_label": EVENT_KIND_LABEL[card["kind"]]}
