"""棋盤資料：依期中報告「府城美食探索圖」建立，順時針共 24 格。

格子類型 (type)：
- start   起點（經過或停留領 500 元）
- store   美食店（可購買、收過路費）
- task    美食任務（抽任務卡並回答問題）
- event   美食事件（抽事件卡）
- fund    美食基金（領取獎金或支付旅費，amount 正數為領取、負數為支付）
- scenic  景點格（amount 正數為探索獎勵、負數為門票）
- rest    休息站（無事件）

店家欄位沿用原始 main.py：price 購買價、toll 過路費、
chain_toll 連鎖過路費（店主擁有 2 間以上店家時使用）、sell_price 變賣價（購買價一半）。
"""

# 棋盤佈局：上排 9 格（0-8）、右側 3 格（9-11）、下排 9 格（12-20，由右往左）、左側 3 格（21-23，由下往上）
BOARD_COLS = 9
BOARD_ROWS = 5

BOARD = [
    {"type": "start", "name": "臺南火車站", "short": "火車站", "desc": "起點：經過或停留可領取旅行基金 $500"},
    {"type": "store", "name": "文章牛肉湯", "short": "文章牛肉湯", "food": "溫體牛肉湯", "price": 1200, "toll": 250, "chain_toll": 300},
    {"type": "task", "name": "府城美食任務區", "short": "美食任務", "desc": "抽一張美食任務卡"},
    {"type": "store", "name": "度小月擔仔麵", "short": "度小月", "food": "擔仔麵", "price": 800, "toll": 150, "chain_toll": 200},
    {"type": "scenic", "name": "赤崁樓快閃特輯", "short": "赤崁樓", "desc": "參觀赤崁樓，繳交門票 $300", "amount": -300},
    {"type": "store", "name": "周氏蝦捲", "short": "周氏蝦捲", "food": "蝦捲", "price": 1000, "toll": 200, "chain_toll": 250},
    {"type": "fund", "name": "國華街美食熱點", "short": "國華街", "desc": "領取美食基金 $300", "amount": 300},
    {"type": "store", "name": "富盛號碗粿", "short": "富盛號碗粿", "food": "碗粿", "price": 600, "toll": 100, "chain_toll": 150},
    {"type": "event", "name": "孔廟文創漫步", "short": "孔廟", "desc": "抽一張美食事件卡"},
    {"type": "store", "name": "阿堂鹹粥", "short": "阿堂鹹粥", "food": "虱目魚鹹粥", "price": 1000, "toll": 200, "chain_toll": 250},
    {"type": "task", "name": "安平古堡歷史巡禮", "short": "安平古堡", "desc": "抽一張美食任務卡"},
    {"type": "store", "name": "同記安平豆花", "short": "同記豆花", "food": "豆花", "price": 500, "toll": 80, "chain_toll": 130},
    {"type": "rest", "name": "休息站", "short": "休息站", "desc": "在街角歇歇腳，平安無事"},
    {"type": "task", "name": "府城美食任務區", "short": "美食任務", "desc": "抽一張美食任務卡"},
    {"type": "store", "name": "莉莉水果店", "short": "莉莉水果", "food": "水果冰", "price": 700, "toll": 120, "chain_toll": 170},
    {"type": "event", "name": "水仙宮市場", "short": "水仙宮", "desc": "抽一張美食事件卡"},
    {"type": "task", "name": "府城美食任務區", "short": "美食任務", "desc": "抽一張美食任務卡"},
    {"type": "store", "name": "連得堂餅家", "short": "連得堂", "food": "煎餅", "price": 600, "toll": 100, "chain_toll": 150},
    {"type": "scenic", "name": "神農街夜間探索", "short": "神農街", "desc": "完成夜間景點探索，獲得探索獎勵 $200", "amount": 200},
    {"type": "fund", "name": "購買伴手禮", "short": "伴手禮", "desc": "購買伴手禮，支付 $500", "amount": -500},
    {"type": "event", "name": "藍晒圖文創園區", "short": "藍晒圖", "desc": "抽一張美食事件卡"},
    {"type": "store", "name": "義豐阿川冬瓜茶", "short": "義豐冬瓜茶", "food": "冬瓜茶", "price": 500, "toll": 80, "chain_toll": 130},
    {"type": "task", "name": "府城美食任務區", "short": "美食任務", "desc": "抽一張美食任務卡"},
    {"type": "store", "name": "阿明豬心冬粉", "short": "阿明豬心", "food": "豬心冬粉", "price": 900, "toll": 180, "chain_toll": 230},
]

for _i, _t in enumerate(BOARD):
    _t["index"] = _i
    _t.setdefault("short", _t["name"] if len(_t["name"]) <= 5 else _t["name"][:4])
    if _t["type"] == "store":
        _t["sell_price"] = _t["price"] // 2


def tile_grid_position(index):
    """回傳格子在 9x5 外圈網格中的 (row, col)，從 0 起算。"""
    if index <= 8:
        return 0, index
    if index <= 11:
        return index - 8, 8
    if index <= 20:
        return 4, 8 - (index - 12)
    return 4 - (index - 20), 0


assert len(BOARD) == 2 * BOARD_COLS + 2 * (BOARD_ROWS - 2)
