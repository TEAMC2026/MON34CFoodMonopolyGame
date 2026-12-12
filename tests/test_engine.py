"""遊戲規則引擎測試：python -m pytest -q"""
import random

import pytest

from game.board_data import BOARD
from game.engine import Game, GameError, StaleStateError, START_CASH, PASS_START_BONUS, SEAT_BONUS, start_cash_for


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def make(n=2, **kw):
    chars = ["rabbit", "squirrel", "bear", "fox"]
    players = [{"name": f"P{i}", "character": chars[i]} for i in range(n)]
    return Game(players, seed=1, **kw)


def force_dice(g, *values):
    seq = list(values)
    g.rng.randint = lambda a, b: seq.pop(0)


def act(g, action, **data):
    return g.act(action, g.current, g.version, data)


def idx(name):
    return next(t["index"] for t in BOARD if t["name"] == name)


def roll_to(g, steps):
    force_dice(g, steps)
    act(g, "roll")


# ------------------------------------------------------------------ setup
def test_initial_state():
    g = make(4)
    assert len(g.players) == 4
    # V4.9 後手補償：每個順位多 $150
    assert [p["cash"] for p in g.players] == [2000, 2150, 2300, 2450]
    for p in g.players:
        assert p["cash"] == start_cash_for(p["id"]) == START_CASH + SEAT_BONUS * p["id"]
        assert p["position"] == 0 and p["laps"] == 0 and p["properties"] == []
    assert g.phase == "await_roll" and g.current == 0


@pytest.mark.parametrize("n", [1, 5])
def test_player_count_validation(n):
    chars = ["rabbit", "squirrel", "bear", "fox", "cat"]
    with pytest.raises(GameError):
        Game([{"name": f"P{i}", "character": chars[i % 5]} for i in range(n)])


def test_duplicate_character_rejected():
    with pytest.raises(GameError):
        Game([{"name": "A", "character": "fox"}, {"name": "B", "character": "fox"}])


def test_board_has_24_tiles_with_types():
    assert len(BOARD) == 24
    assert BOARD[0]["type"] == "start"
    assert sum(t["type"] == "store" for t in BOARD) == 10
    names = [t["name"] for t in BOARD if t["type"] == "store"]
    assert len(set(names)) == len(names)


# ------------------------------------------------------------------ movement
def test_roll_moves_exact_steps():
    g = make()
    roll_to(g, 3)  # 度小月擔仔麵
    assert g.players[0]["position"] == 3
    assert g.phase == "buy_decision"


def test_pass_start_gives_bonus_and_counts_lap():
    g = make()
    g.players[0]["position"] = 22
    roll_to(g, 4)  # 22 -> 2 經過起點，停在任務格
    p = g.players[0]
    assert p["position"] == 2
    assert p["laps"] == 1
    assert p["cash"] == START_CASH + PASS_START_BONUS


def test_landing_on_start_gives_bonus():
    g = make()
    g.players[0]["position"] = 20
    g.event_deck = [6]
    roll_to(g, 4)  # 20 -> 0
    assert g.players[0]["position"] == 0
    assert g.players[0]["cash"] == START_CASH + 500
    assert g.phase == "turn_end"


# ------------------------------------------------------------------ stores
def test_buy_store_and_skip():
    g = make()
    roll_to(g, 3)
    act(g, "buy")
    t = idx("度小月擔仔麵")
    assert g.owners[t] == 0
    assert g.players[0]["cash"] == START_CASH - 800
    assert g.players[0]["properties"] == [t]
    with pytest.raises(GameError):  # 不能重複購買
        act(g, "buy")
    act(g, "confirm")
    assert g.current == 1
    roll_to(g, 1)  # 文章牛肉湯
    act(g, "skip_buy")
    assert idx("文章牛肉湯") not in g.owners
    assert g.players[1]["cash"] == start_cash_for(1)


def test_cannot_buy_when_cash_short():
    g = make()
    g.players[0]["cash"] = 100
    roll_to(g, 1)
    assert g.phase == "turn_end"
    assert not g.owners


def test_toll_paid_to_owner_and_chain_toll():
    g = make()
    t = idx("度小月擔仔麵")
    g.owners[t] = 1
    g.players[1]["properties"] = [t]
    roll_to(g, 3)
    assert g.players[0]["cash"] == START_CASH - 150
    assert g.players[1]["cash"] == start_cash_for(1) + 150
    # 店主擁有 2 間店後使用連鎖過路費
    t2 = idx("文章牛肉湯")
    g.owners[t2] = 1
    g.players[1]["properties"].append(t2)
    assert g.toll_for(t) == 200
    assert g.toll_for(t2) == 300


def test_own_store_no_toll():
    g = make()
    t = idx("度小月擔仔麵")
    g.owners[t] = 0
    g.players[0]["properties"] = [t]
    roll_to(g, 3)
    assert g.players[0]["cash"] == START_CASH
    assert g.phase == "turn_end"


# ------------------------------------------------------------------ tasks
def test_task_correct_answer_reward():
    g = make()
    g.task_deck = [4]  # 答案 A（index 0），獎勵 300
    roll_to(g, 2)
    assert g.phase == "answer_question"
    assert "answer" not in g.to_dict()["pending"]["card"]  # 不洩漏答案
    act(g, "answer", choice=0)
    p = g.players[0]
    assert p["cash"] == START_CASH + 300
    assert p["tasks_completed"] == 1 and p["task_rewards"] == 300


def test_task_wrong_answer_no_reward():
    g = make()
    g.task_deck = [4]
    roll_to(g, 2)
    act(g, "answer", choice=2)
    assert g.players[0]["cash"] == START_CASH
    assert g.players[0]["tasks_completed"] == 0


def test_invalid_answer_rejected():
    g = make()
    g.task_deck = [4]
    roll_to(g, 2)
    with pytest.raises(GameError):
        act(g, "answer", choice=5)
    assert g.phase == "answer_question"


def test_double_task_from_event_10():
    g = make()
    g.players[0]["position"] = 1
    g.event_deck = [10]
    roll_to(g, 7)  # 1 -> 8 孔廟（事件格）
    assert g.players[0]["cash"] == START_CASH - 150
    assert g.players[0]["double_task"] is True
    act(g, "confirm"); act(g, "confirm") if g.phase == "turn_end" else None
    # 第二位玩家回合結束後回到第一位
    while g.current != 0:
        roll_to(g, 6) if g.phase == "await_roll" else None
        if g.phase == "buy_decision":
            act(g, "skip_buy")
        if g.phase == "answer_question":
            act(g, "answer", choice=0)
        if g.phase == "turn_end":
            act(g, "confirm")
    g.task_deck = [1]  # 答案 B，獎勵 300
    roll_to(g, 2)  # 8 -> 10 安平古堡（任務格）
    act(g, "answer", choice=1)
    assert g.players[0]["task_rewards"] == 600
    assert g.players[0]["double_task"] is False


# ------------------------------------------------------------------ events
def event_game(card, position=1, steps=7, props=None):
    g = make()
    g.players[0]["position"] = position
    for t in props or []:
        g.owners[t] = 0
        g.players[0]["properties"].append(t)
    g.event_deck = [card]
    roll_to(g, steps)  # 預設 1 -> 8 孔廟
    return g


def test_event_1_with_and_without_store():
    g = event_game(1)
    assert g.players[0]["cash"] == START_CASH - 100
    g = event_game(1, props=[idx("周氏蝦捲")])
    assert g.players[0]["cash"] == START_CASH + 300


def test_event_2_boost_single_and_choose():
    t1, t2 = idx("周氏蝦捲"), idx("富盛號碗粿")
    g = event_game(2, props=[t1])
    assert g.boosts == {t1: 0}
    assert g.toll_for(t1) == 400  # 一間店 200 × 2
    g = event_game(2, props=[t1, t2])
    assert g.phase == "choose_boost"
    with pytest.raises(GameError):
        act(g, "choose_boost", tile=idx("阿堂鹹粥"))
    act(g, "choose_boost", tile=t2)
    assert g.toll_for(t2) == 300  # 連鎖 150 × 2
    act(g, "confirm")
    assert g.boosts  # 對手回合仍有效
    roll_to(g, 1)
    if g.phase == "buy_decision":
        act(g, "skip_buy")
    act(g, "confirm")
    assert g.current == 0 and g.boosts == {}  # 店主下一回合開始時失效


def test_event_2_without_store():
    g = event_game(2)
    assert g.phase == "turn_end" and not g.boosts


def test_event_3():
    g = event_game(3)
    assert g.players[0]["cash"] == START_CASH + 200
    g = event_game(3, props=[idx("周氏蝦捲"), idx("富盛號碗粿")])
    assert g.players[0]["cash"] == START_CASH + 400


def test_event_4_pay_and_move_two():
    g = event_game(4)
    p = g.players[0]
    assert p["position"] == 10  # 8 + 2 安平古堡 任務格
    assert p["cash"] == START_CASH - 100
    assert g.phase == "answer_question"


def test_event_5_6():
    assert event_game(5).players[0]["cash"] == START_CASH - 100
    assert event_game(6).players[0]["cash"] == START_CASH + 250


def test_event_7_maintenance():
    assert event_game(7).players[0]["cash"] == START_CASH
    g = event_game(7, props=[idx("周氏蝦捲"), idx("富盛號碗粿")])
    assert g.players[0]["cash"] == START_CASH - 200


def test_event_8_skip_turn():
    g = event_game(8)
    assert g.players[0]["cash"] == START_CASH + 150
    assert g.players[0]["skip_turn"]
    act(g, "confirm")
    roll_to(g, 1)
    if g.phase == "buy_decision":
        act(g, "skip_buy")
    act(g, "confirm")
    assert g.current == 0 and g.phase == "skip_notice"
    with pytest.raises(GameError):
        act(g, "roll")
    pos = g.players[0]["position"]
    act(g, "confirm")
    assert g.current == 1 and g.players[0]["position"] == pos
    assert not g.players[0]["skip_turn"]


def test_event_9_move_three():
    g = event_game(9)
    assert g.players[0]["position"] == 11  # 同記安平豆花
    assert g.phase == "buy_decision"


def test_event_move_passes_start():
    g = make()
    g.players[0]["position"] = 14
    g.event_deck = [9]
    roll_to(g, 6)  # 14 -> 20 藍晒圖（事件）-> +3 -> 23
    assert g.players[0]["position"] == 23
    g = make()
    g.players[0]["position"] = 17
    g.event_deck = [4]
    roll_to(g, 3)  # 17 -> 20 -> +2 -> 22
    assert g.players[0]["position"] == 22
    assert g.players[0]["laps"] == 0


# ------------------------------------------------------------------ fund / scenic
def test_fund_and_scenic_tiles():
    g = make()
    roll_to(g, 4)  # 赤崁樓 -300
    assert g.players[0]["cash"] == START_CASH - 300
    g = make()
    roll_to(g, 6)  # 國華街 +300
    assert g.players[0]["cash"] == START_CASH + 300
    g = make()
    g.players[0]["position"] = 13
    roll_to(g, 5)  # 18 神農街 +200
    assert g.players[0]["cash"] == START_CASH + 200
    g = make()
    g.players[0]["position"] = 13
    roll_to(g, 6)  # 19 伴手禮 -500
    assert g.players[0]["cash"] == START_CASH - 500


# ------------------------------------------------------------------ liquidation
def test_liquidation_then_pay():
    g = make()
    t_owner = idx("文章牛肉湯")
    g.owners[t_owner] = 1
    g.players[1]["properties"] = [t_owner]
    mine = idx("阿明豬心冬粉")
    g.owners[mine] = 0
    g.players[0]["properties"] = [mine]
    g.players[0]["cash"] = 100
    roll_to(g, 1)
    assert g.phase == "liquidate"
    act(g, "sell", tile=mine)  # +450
    assert g.players[0]["cash"] == 100 + 450 - 250
    assert g.players[1]["cash"] == start_cash_for(1) + 250
    assert mine not in g.owners and g.phase == "turn_end"


def test_bankruptcy_without_stores_ends_two_player_game():
    g = make()
    t_owner = idx("文章牛肉湯")
    g.owners[t_owner] = 1
    g.players[1]["properties"] = [t_owner]
    g.players[0]["cash"] = 100
    roll_to(g, 1)
    assert g.players[0]["bankrupt"]
    assert g.players[1]["cash"] == start_cash_for(1) + 100  # 剩餘現金交給債主
    act(g, "confirm")
    assert g.phase == "game_over"
    assert g.results["winners"] == [1]
    assert g.results["reason"] == "only_one_left"


def test_declare_bankruptcy_releases_stores():
    g = make(3)
    mine = idx("阿明豬心冬粉")
    g.owners[mine] = 0
    g.players[0]["properties"] = [mine]
    g.players[0]["cash"] = 100
    roll_to(g, 4)  # 赤崁樓門票 300
    assert g.phase == "liquidate"
    act(g, "declare_bankruptcy")
    assert g.players[0]["bankrupt"] and mine not in g.owners
    act(g, "confirm")
    assert g.phase == "await_roll" and g.current == 1


def test_bankrupt_players_are_skipped():
    g = make(3)
    g.players[1]["bankrupt"] = True
    roll_to(g, 3)
    act(g, "skip_buy")
    act(g, "confirm")
    assert g.current == 2


# ------------------------------------------------------------------ ending
def test_third_lap_ends_after_turn():
    g = make(3)
    g.players[1]["laps"] = 2
    g.players[1]["position"] = 22
    roll_to(g, 3); act(g, "skip_buy"); act(g, "confirm")
    g.task_deck = [4]
    roll_to(g, 4)  # 玩家 1：22 -> 2 完成第 3 圈
    assert g.players[1]["laps"] == 3 and g.lap_finisher == 1
    assert g.phase == "answer_question"  # 先完成本回合
    act(g, "answer", choice=0)
    act(g, "confirm")
    # V4.9：這一輪還沒打完，第 3 位玩家仍要完成回合，擲骰次數才相同
    assert g.phase == "await_roll" and g.current == 2 and g.results is None
    roll_to(g, 6); act(g, "confirm")
    assert g.phase == "game_over" and g.end_reason == "laps"
    with pytest.raises(GameError):
        act(g, "confirm")


def test_third_lap_by_last_seat_ends_immediately():
    g = make(3)
    g.players[2]["laps"] = 2
    g.players[2]["position"] = 22
    roll_to(g, 3); act(g, "skip_buy"); act(g, "confirm")
    roll_to(g, 6); act(g, "confirm")
    g.task_deck = [4]
    roll_to(g, 4)  # 最後順位完成第 3 圈
    act(g, "answer", choice=0)
    act(g, "confirm")
    assert g.phase == "game_over" and g.end_reason == "laps"


def test_third_lap_round_completion_skips_bankrupt_last_seat():
    g = make(3)
    g.players[2]["bankrupt"] = True
    g.players[0]["laps"] = 2
    g.players[0]["position"] = 22
    g.task_deck = [4]
    roll_to(g, 4)  # 第 1 位完成第 3 圈
    act(g, "answer", choice=0); act(g, "confirm")
    assert g.phase == "await_roll" and g.current == 1
    roll_to(g, 6); act(g, "confirm")  # 第 2 位打完（第 3 位已破產）即結算
    assert g.phase == "game_over" and g.end_reason == "laps"


def test_every_player_gets_same_number_of_turns_when_laps_end():
    """完成第 3 圈結算時，所有未破產玩家擲骰（含暫停）次數相同"""
    for seed in range(40):
        rr = random.Random(seed)
        g = Game([{"name": f"P{i}", "character": c} for i, c in enumerate(["rabbit", "squirrel", "bear", "fox"])], seed=seed)
        turns = [0, 0, 0, 0]
        while g.phase != "game_over":
            if g.phase in ("await_roll", "skip_notice"):
                turns[g.current] += 1
            a = "buy" if "buy" in g.available_actions() else g.available_actions()[0]
            d = {}
            if a == "answer":
                d = {"choice": rr.randrange(3)}
            elif a in ("choose_boost", "sell"):
                d = {"tile": g.player["properties"][0]}
            g.act(a, g.current, g.version, d)
        if g.end_reason == "laps":
            alive = [turns[p["id"]] for p in g.players if not p["bankrupt"]]
            assert max(alive) == min(alive), (seed, turns)


def test_time_up_waits_for_last_seat():
    clock = FakeClock()
    g = make(3, clock=clock)
    clock.t += 31 * 60
    assert g.time_up()
    roll_to(g, 3); act(g, "skip_buy"); act(g, "confirm")
    assert g.phase == "await_roll" and g.current == 1
    roll_to(g, 6); act(g, "confirm")
    assert g.current == 2
    roll_to(g, 4); act(g, "confirm")
    assert g.phase == "game_over" and g.end_reason == "time"


def test_time_up_last_seat_bankrupt_ends_at_previous():
    clock = FakeClock()
    g = make(3, clock=clock)
    g.players[2]["bankrupt"] = True
    roll_to(g, 3); act(g, "skip_buy"); act(g, "confirm")
    clock.t += 31 * 60
    roll_to(g, 6); act(g, "confirm")
    assert g.phase == "game_over" and g.end_reason == "time"


def test_final_ranking_no_double_count_and_tiebreak():
    clock = FakeClock()
    g = make(2, clock=clock)
    a, b = g.players
    a["cash"], b["cash"] = 1500, 1000
    t = idx("度小月擔仔麵")  # 價值 800
    g.owners[t] = 1
    b["properties"] = [t]
    b["task_rewards"] = 500  # 已含在現金中，不得重複計算
    b["tasks_completed"] = 2
    a["tasks_completed"] = 1
    a["cash"] = 1800  # A 1800 vs B 1000 + 800 = 1800 → 平手比任務數
    a["position"] = 5
    clock.t += 3600
    force_dice(g, 1)  # 5 -> 6 國華街 +300 → A 2100
    act(g, "roll")
    act(g, "confirm")
    roll_to(g, 4)  # B 0->4 赤崁樓 -300 → B 700 + 800 = 1500
    act(g, "confirm")
    assert g.phase == "game_over"
    r = {x["player"]: x for x in g.results["ranking"]}
    assert r[0]["total"] == 2100 and r[1]["total"] == 1500
    assert g.results["winners"] == [0]


def test_tie_broken_by_tasks():
    g = make(2)
    a, b = g.players
    a["cash"], b["cash"] = 2000, 2000
    a["tasks_completed"], b["tasks_completed"] = 1, 3
    g._settle("time")
    assert g.results["winners"] == [1]
    first = g.results["ranking"][0]
    assert first["player"] == 1 and first["rank"] == 1
    # 重複結算不會改變結果
    saved = g.results
    g._settle("laps")
    assert g.results is saved


def test_full_tie_shares_title():
    g = make(2)
    g.players[1]["cash"] = g.players[0]["cash"]  # V4.9 起各順位起始資金不同，先調成完全平手
    g._settle("time")
    assert g.results["winners"] == [0, 1]


# ------------------------------------------------------------------ safety
def test_stale_version_and_wrong_player_rejected():
    g = make()
    v = g.version
    g.act("roll", 0, v)
    with pytest.raises(StaleStateError):
        g.act("confirm", 0, v)  # 重複送出舊版本
    with pytest.raises(GameError):
        g.act("roll", 1, g.version)
    with pytest.raises(GameError):
        g.act("roll", 0, g.version)  # 階段不符


def test_restart_resets_everything():
    g = make(3)
    roll_to(g, 3); act(g, "buy"); act(g, "confirm")
    g.restart()
    assert g.phase == "await_roll" and g.current == 0 and g.round == 1
    assert not g.owners and not g.boosts and g.results is None
    for p in g.players:
        assert p["cash"] == start_cash_for(p["id"], 3) and p["position"] == 0 and p["properties"] == []
        assert p["tasks_completed"] == 0 and not p["bankrupt"]
    assert [p["character"] for p in g.players] == ["rabbit", "squirrel", "bear"]


def test_round_counter():
    g = make(2)
    for _ in range(2):
        roll_to(g, 6)
        act(g, "confirm") if g.phase == "turn_end" else (act(g, "skip_buy"), act(g, "confirm"))
    assert g.round == 2 and g.current == 0


# ------------------------------------------------------------------ fuzz
@pytest.mark.parametrize("seed", range(150))
def test_random_games_keep_invariants(seed):
    r = random.Random(seed)
    n = 2 + seed % 3
    chars = ["rabbit", "squirrel", "bear", "fox", "cat"]
    g = Game([{"name": f"P{i}", "character": chars[i]} for i in range(n)], seed=seed)
    steps = 0
    while g.phase != "game_over":
        steps += 1
        assert steps < 6000
        a = r.choice(g.available_actions())
        d = {}
        if a == "answer":
            d = {"choice": r.randrange(3)}
        elif a in ("choose_boost", "sell"):
            d = {"tile": r.choice(g.player["properties"])}
        elif a == "declare_bankruptcy" and r.random() < 0.8:
            a, d = "sell", {"tile": r.choice(g.player["properties"])}
        g.act(a, g.current, g.version, d)
        for p in g.players:
            assert p["cash"] >= 0
            for t in p["properties"]:
                assert g.owners[t] == p["id"] and BOARD[t]["type"] == "store"
            if p["bankrupt"]:
                assert p["properties"] == []
        assert len(g.owners) == sum(len(p["properties"]) for p in g.players)
        assert not g.players[g.current]["bankrupt"] or g.phase in ("turn_end", "game_over")
    res = g.results
    assert res["reason"] in ("laps", "only_one_left", "time")
    for row in res["ranking"]:
        p = g.players[row["player"]]
        if not p["bankrupt"]:
            assert row["total"] == p["cash"] + sum(BOARD[t]["price"] for t in p["properties"])


def test_seat_bonus_by_player_count():
    """V4.9 後手補償依人數：2、4 人 +$150、3 人 +$100"""
    assert [p["cash"] for p in make(2).players] == [2000, 2150]
    assert [p["cash"] for p in make(3).players] == [2000, 2100, 2200]
    assert [p["cash"] for p in make(4).players] == [2000, 2150, 2300, 2450]
