import random
import time

class FoodMonopolyGame:
    def __init__(self):
        self.players = []
        self.board = []
        self.task_deck = []
        self.event_deck = []
        self.start_time = 0

    def init_game(self):
        """初始化遊戲：設定玩家、地圖、任務卡與事件卡"""
        print("歡迎來到【府城美食大富翁】！")
        
        # 1. 設定玩家
        while True:
            try:
                num_players = int(input("請輸入玩家人數 (2-4人): "))
                if 2 <= num_players <= 4:
                    break
                print("人數請限制在 2 到 4 人之間。")
            except ValueError:
                print("請輸入有效的數字。")

        for i in range(num_players):
            name = input(f"請輸入第 {i+1} 位玩家的名字: ").strip()
            if not name:
                name = f"玩家{i+1}"
            
            player = {
                "name": name,
                "cash": 5000,          # 初始現金
                "position": 0,         # 目前格子索引
                "laps": 0,             # 完成圈數
                "properties": [],      # 擁有的店家列表
                "task_rewards": 0,     # 累積獲得的任務獎勵
                "is_bankrupt": False,  # 是否破產
                "skip_turn": False,    # 是否暫停一次骰子 (事件卡8效果)
                "double_task": False   # 下次任務獎金是否雙倍 (事件卡10效果)
            }
            self.players.append(player)

        # 2. 建立地圖 (依圖片店家及格子配置)
        self.board = self.load_board_data()

        # 3. 建立 10 張任務卡牌堆 (依圖片內容)
        self.task_deck = [
            {"title": "任務卡 01", "question": "臺南著名的牛肉湯主要使用哪一種牛肉，才能達成現沖即熟的鮮嫩口感？\n (A) 冷凍進口澳洲和牛\n (B) 每日清晨直送的溫體黃牛肉/水牛肉\n (C) 熱成熟牛肉切片", "answer": "b", "reward": 300},
            {"title": "任務卡 02", "question": "在臺南傳統水果店點「黑葉番茄」時，店家通常會附上一碗帶有特殊香氣的蘸醬，請問裡面包含了哪種獨特配料？\n (A) 芥末與美乃滋\n (B) 醬油膏、薑泥與糖粉\n (C) 辣椒醬與蒜泥", "answer": "b", "reward": 200},
            {"title": "任務卡 03", "question": "臺南名吃「擔仔麵」的「度小月」名稱，最初是代表什麼意思？\n (A) 意思是指打折優惠的月份\n (B) 漁民在颱風與風浪大的淡季(小月)，靠賣麵度過難關\n (C) 專門在月圓之夜才營業的夜市小吃", "answer": "b", "reward": 250},
            {"title": "任務卡 04", "question": "臺南沿海(如七股、將軍、北門)養殖極為發達，且全魚皆可入菜(魚皮、魚肚、魚丸等)，被稱為臺南「家魚」的是哪種魚？\n (A) 虱目魚\n (B) 石斑魚\n (C) 鮭魚", "answer": "a", "reward": 300},
            {"title": "任務卡 05", "question": "品嘗傳統臺南碗粿時，內行老饕或老店家常用什麼工具沿着碗邊劃劉食用？\n (A) 不鏽鋼湯匙\n (B) 扁平的手工竹箕(竹籤)\n (C) 西式餐刀", "answer": "b", "reward": 200},
            {"title": "任務卡 06", "question": "傳統臺南古早味豆花能夠維持綿密口感與濃郁豆香，關鍵在於使用了哪種傳統凝固劑？\n (A) 吉利丁粉\n (B) 食用石膏(地骨粉)與地瓜粉\n (C) 寒天粉", "answer": "b", "reward": 250},
            {"title": "任務卡 07", "question": "位於臺南市中西區、建立於明鄭時期，被譽為「全臺首學」的著名古跡景點是什麼？\n (A) 赤崁樓\n (B) 臺南孔子廟\n (C) 安平古堡", "answer": "b", "reward": 200},
            {"title": "任務卡 08", "question": "許多人發現臺南的菜餚風味偏甜(如米糕、羹湯)，請問這在歷史上與什麼產業在臺南的發展密切相關？\n (A) 茶葉貿易\n (B) 糖業(蔗糖)發展與過去代表富貴的象徵\n (C) 鹽田曬鹽產業", "answer": "b", "reward": 300},
            {"title": "任務卡 09", "question": "水仙宮市場是臺南極具歷史的傳統市場，請問下列哪一項不是臺南常見的傳統早餐選項？\n (A) 虱目魚牛肉湯與鹹粥\n (B) 羊肉湯與米糕\n (C) 美式美乃滋起司漢堡搭大杯冰美式", "answer": "c", "reward": 200},
            {"title": "任務卡 10", "question": "赤崁樓旁名揚全臺的「義豐冬瓜茶」，遵循傳統工法，長時間熬煮成冬瓜糖磚？\n (A) 鮮冬瓜條與白砂糖/特砂\n (B) 冬瓜濃縮汁與果糖\n (C) 新鮮冬瓜與天然紅糖/黑糖", "answer": "c", "reward": 250},
        ]
        random.shuffle(self.task_deck)

        # 4. 建立 10 張事件卡牌堆 (機會命運格使用)
        self.event_deck = [
            {"id": 1, "desc": "連假美食排隊潮：連假期間國華街與安平湧入大量遊客，知名美食店家一位難求！(有店領$300，無店付$100)"},
            {"id": 2, "desc": "美食品嘗部落客大力推薦：知名美食 YouTuber 發佈臺南美食特輯，讚不絕口！(指定自己一店本回合過路費翻倍)"},
            {"id": 3, "desc": "府城美食節大發利市：臺南市政府舉辦「府城美食節」，推廣在地食材與傳統小吃。(領$200，擁2店以上再多領$200)"},
            {"id": 4, "desc": "錯過營業時間：抵達店家時發現賣完完提早打烊(售罄)，只好改搭計程車前往下一個景點。(付車資$100給銀行，向前移動2格)"},
            {"id": 5, "desc": "忘記帶環保餐具：為了響應減塑與永續環保，在小吃攤購買環保餐具與提袋。(付$100購買環保餐具組)"},
            {"id": 6, "desc": "幸運抽中美食抵用券：參加臺南旅遊局舉辦的線上抽獎活動，幸運抽中無門檻消費抵用券！(領取$250旅遊基金)"},
            {"id": 7, "desc": "颱風天食材漲價：受颱風影響，產地新鮮食材與蔬菜價格短暫上漲，店家經營成本增加。(有店者每店付$100維護費)"},
            {"id": 8, "desc": "巷弄迷路遇驚喜：在穿梭穿梭穿梭神農街與穿梭古巷時迷失方向，卻意外發現隱藏版古早味甜點店！(獲得小確幸體驗，暫停一次骰子，領$150)"},
            {"id": 9, "desc": "計程車司機帶路：熱情的臺南計程車司機大哥為你指引最道地的私房景點與捷徑。(向前移動3格)"},
            {"id": 10, "desc": "贊助在地食魚與文化推廣：看到在地青年推廣食魚教育與永續海洋，小額贊助表達支持！(付$150贊助金，下一次停在任務格獎金雙倍)"}
        ]
        random.shuffle(self.event_deck)

        self.start_time = time.time()

    def load_board_data(self):
        """依據圖片精確建立 16 格地圖資料"""
        board_data = [
            {"type": "start", "name": "起點"},
            {"type": "store", "name": "度小月擔仔麵", "price": 800, "toll": 150, "chain_toll": 200, "sell_price": 400, "owner": None},
            {"type": "task", "name": "任務格"},
            {"type": "store", "name": "文章牛肉湯", "price": 1200, "toll": 250, "chain_toll": 300, "sell_price": 600, "owner": None},
            {"type": "event", "name": "機會命運 (美食事件卡)"},
            {"type": "store", "name": "周氏蝦捲", "price": 1000, "toll": 200, "chain_toll": 250, "sell_price": 500, "owner": None},
            {"type": "task", "name": "任務格"},
            {"type": "store", "name": "富盛號碗粿", "price": 600, "toll": 100, "chain_toll": 150, "sell_price": 300, "owner": None},
            {"type": "corner", "name": "休息站"},
            {"type": "store", "name": "阿堂鹹粥", "price": 1000, "toll": 200, "chain_toll": 250, "sell_price": 500, "owner": None},
            {"type": "task", "name": "任務格"},
            {"type": "store", "name": "同記安平豆花", "price": 500, "toll": 80, "chain_toll": 130, "sell_price": 250, "owner": None},
            {"type": "event", "name": "機會命運 (美食事件卡)"},
            {"type": "store", "name": "莉莉水果店", "price": 700, "toll": 120, "chain_toll": 170, "sell_price": 350, "owner": None},
            {"type": "task", "name": "任務格"},
            {"type": "store", "name": "阿明豬心冬粉", "price": 900, "toll": 180, "chain_toll": 230, "sell_price": 450, "owner": None},
        ]
        return board_data

    def roll_dice(self):
        """模擬擲骰子 (1~6)"""
        return random.randint(1, 6)

    def player_turn(self, player):
        """控制單一玩家的回合流程"""
        if player["skip_turn"]:
            print(f"\n⏳ 【{player['name']}】 因為上次事件影響，本回合『暫停一次骰子』！")
            player["skip_turn"] = False
            return

        input(f"\n輪到 【{player['name']}】 按 Enter 鍵擲骰子...")
        dice = self.roll_dice()
        print(f"🎲 擲出了 {dice} 點！")

        self.move_player(player, dice)

    def move_player(self, player, steps, bypass_start_check=False):
        """讓玩家移動指定的步數"""
        old_position = player["position"]
        player["position"] = (old_position + steps) % len(self.board)

        # 通過或停在起點檢查
        if not bypass_start_check and player["position"] < old_position:
            player["laps"] += 1
            player["cash"] += 1000  # 過起點獎勵金
            print(f"🎉 【{player['name']}】 通過起點，獎勵現金 $1000！目前完成第 {player['laps']} 圈。")

        current_tile = self.board[player["position"]]
        print(f"📍 走到格子 [{player['position']}]: {current_tile['name']} ({current_tile['type']})")

        # 處理格子事件
        if current_tile["type"] == "store":
            self.handle_store_tile(player, current_tile)
        elif current_tile["type"] == "task":
            self.handle_task_tile(player)
        elif current_tile["type"] == "event":
            self.handle_event_tile(player)
        else:
            print("☕ 這是休息站，平安無事。")

        print(f"💰 【{player['name']}】 目前現金: ${player['cash']} | 擁有店家數: {len(player['properties'])}")

    def handle_store_tile(self, player, store):
        """當玩家停在店家格子時的處理邏輯"""
        if store["owner"] is None:
            # 無人擁有，詢問購買
            if player["cash"] >= store["price"]:
                choice = input(f"這間「{store['name']}」售價 ${store['price']}，是否購買？(y/n): ").strip().lower()
                if choice == 'y':
                    self.buy_store(player, store)
            else:
                print("💸 現金不足，無法購買此店家。")
        elif store["owner"] == player["name"]:
            print("🏠 這是你自己的店，好好休息一下。")
        else:
            # 他人所有，支付過路費
            owner_player = next(p for p in self.players if p["name"] == store["owner"])
            toll = self.calculate_toll(owner_player, store)
            print(f"💸 這是 {owner_player['name']} 的店！需要支付過路費 ${toll}")

            if player["cash"] >= toll:
                player["cash"] -= toll
                owner_player["cash"] += toll
                print(f"已支付 ${toll} 給 {owner_player['name']}。")
            else:
                # 現金不足，需變賣店家
                print("⚠️ 現金不足以支付過路費！必須變賣店家籌款。")
                solvent = self.check_and_resolve_funds(player, toll)
                if solvent:
                    player["cash"] -= toll
                    owner_player["cash"] += toll
                    print(f"成功籌款並支付 ${toll}。")
                else:
                    self.handle_bankruptcy(player)

    def buy_store(self, player, store):
        """執行購買店家動作"""
        player["cash"] -= store["price"]
        store["owner"] = player["name"]
        player["properties"].append(store)
        print(f"✨ 恭喜 【{player['name']}】 成功買下 {store['name']}！")

    def calculate_toll(self, owner, store):
        """計算過路費，含連鎖獎勵 (擁有至少兩間店，使用連鎖過路費)"""
        if len(owner["properties"]) >= 2:
            return store["chain_toll"]
        return store["toll"]

    def sell_store_to_bank(self, player, store):
        """玩家以原購買價格的一半將店家賣回銀行"""
        refund = store["sell_price"]
        player["cash"] += refund
        player["properties"].remove(store)
        store["owner"] = None
        print(f"🏦 已將 {store['name']} 賣回銀行，退回現金 ${refund}。")
        return refund

    def handle_task_tile(self, player):
        """任務格抽卡與答題機制"""
        if not self.task_deck:
            print("🎴 任務卡已用完，重新洗牌！")
            # 重新初始化並洗牌
            self.init_task_deck()
            random.shuffle(self.task_deck)

        card = self.task_deck.pop(0)
        print(f"\n📜 【{card['title']} - 任務挑戰】")
        print(card["question"])
        ans = input("請輸入您的答案選項代號 (a/b/c): ").strip().lower()

        multiplier = 2 if player["double_task"] else 1
        if player["double_task"]:
            print("🌟 觸發贊助特權：本題任務獎金雙倍計算！")
            player["double_task"] = False

        actual_reward = card["reward"] * multiplier

        if ans == card["answer"]:
            player["cash"] += actual_reward
            player["task_rewards"] += actual_reward
            print(f"🎉 答對了！獲得任務獎金 ${actual_reward}。")
        else:
            print(f"❌ 答錯了！正確答案是選項 ({card['answer'].upper()})。本次沒有獎金。")

    def init_task_deck(self):
        """重置任務牌堆"""
        self.task_deck = [
            {"title": "任務卡 01", "question": "臺南著名的牛肉湯主要使用哪一種牛肉，才能達成現沖即熟的鮮嫩口感？\n (A) 冷凍進口澳洲和牛\n (B) 每日清晨直送的溫體黃牛肉/水牛肉\n (C) 熱成熟牛肉切片", "answer": "b", "reward": 300},
            {"title": "任務卡 02", "question": "在臺南傳統水果店點「黑葉番茄」時，店家通常會附上一碗帶有特殊香氣的蘸醬，請問裡面包含了哪種獨特配料？\n (A) 芥末與美乃滋\n (B) 醬油膏、薑泥與糖粉\n (C) 辣椒醬與蒜泥", "answer": "b", "reward": 200},
            {"title": "任務卡 03", "question": "臺南名吃「擔仔麵」的「度小月」名稱，最初是代表什麼意思？\n (A) 意思是指打折優惠的月份\n (B) 漁民在颱風與風浪大的淡季(小月), 靠賣麵度過難關\n (C) 專門在月圓之夜才營業的夜市小吃", "answer": "b", "reward": 250},
            {"title": "任務卡 04", "question": "臺南沿海(如七股、將軍、北門)養殖極為發達，且全魚皆可入菜(魚皮、魚肚、魚丸等)，被稱為臺南「家魚」的是哪種魚？\n (A) 虱目魚\n (B) 石斑魚\n (C) 鮭魚", "answer": "a", "reward": 300},
            {"title": "任務卡 05", "question": "品嘗傳統臺南碗粿時，內行老饕或老店家常用什麼工具沿着碗邊劃劉食用？\n (A) 不鏽鋼湯匙\n (B) 扁平的手工竹箕(竹籤)\n (C) 西式餐刀", "answer": "b", "reward": 200},
            {"title": "任務卡 06", "question": "傳統臺南古早味豆花能夠維持綿密口感與濃郁豆香，關鍵在於使用了哪種傳統凝固劑？\n (A) 吉利丁粉\n (B) 食用石膏(地骨粉)與地瓜粉\n (C) 寒天粉", "answer": "b", "reward": 250},
            {"title": "任務卡 07", "question": "位於臺南市中西區、建立於明鄭時期，被譽為「全臺首學」的著名古跡景點是什麼？\n (A) 赤崁樓\n (B) 臺南孔子廟\n (C) 安平古堡", "answer": "b", "reward": 200},
            {"title": "任務卡 08", "question": "許多人發現臺南的菜餚風味偏甜(如米糕、羹湯)，請問這在歷史上與什麼產業在臺南的發展密切相關？\n (A) 茶葉貿易\n (B) 糖業(蔗糖)發展與過去代表富貴的象徵\n (C) 鹽田曬鹽產業", "answer": "b", "reward": 300},
            {"title": "任務卡 09", "question": "水仙宮市場是臺南極具歷史的傳統市場，請問下列哪一項不是臺南常見的傳統早餐選項？\n (A) 虱目魚牛肉湯與鹹粥\n (B) 羊肉湯與米糕\n (C) 美式美乃滋起司漢堡搭大杯冰美式", "answer": "c", "reward": 200},
            {"title": "任務卡 10", "question": "赤崁樓旁名揚全臺的「義豐冬瓜茶」，遵循傳統工法，長時間熬煮成冬瓜糖磚？\n (A) 鮮冬瓜條與白砂糖/特砂\n (B) 冬瓜濃縮汁與果糖\n (C) 新鮮冬瓜與天然紅糖/黑糖", "answer": "c", "reward": 250},
        ]

    def handle_event_tile(self, player):
        """處理機會命運事件卡"""
        if not self.event_deck:
            self.event_deck = [
                {"id": 1, "desc": "連假美食排隊潮"},
                {"id": 2, "desc": "美食部落客大力推薦"},
                {"id": 3, "desc": "府城美食節大發利市"},
                {"id": 4, "desc": "錯過營業時間"},
                {"id": 5, "desc": "忘記帶環保餐具"},
                {"id": 6, "desc": "幸運抽中美食抵用券"},
                {"id": 7, "desc": "颱風天食材漲價"},
                {"id": 8, "desc": "巷弄迷路遇驚喜"},
                {"id": 9, "desc": "計程車司機帶路"},
                {"id": 10, "desc": "贊助在地食魚與文化推廣"}
            ]
            random.shuffle(self.event_deck)

        event = self.event_deck.pop(0)
        print(f"\n🃏 【美食事件卡抽卡】 抽到事件 #{event['id']}：{event['desc']}")

        eid = event["id"]
        if eid == 1:
            if len(player["properties"]) > 0:
                player["cash"] += 300
                print("✨ 擁有至少 1 間店家，獲得美食觀光紅利 $300 元！")
            else:
                player["cash"] -= 100
                print("💸 未持有任何店家，支付旅途消費 $100 元給銀行。")
        elif eid == 2:
            if len(player["properties"]) > 0:
                print("✨ 擁有店家！您可以指定自己擁有的一間店家，在本回合過路費計算加倍（此為示範加成）。")
                player["cash"] += 150 # 額外獎勵或效果呈現
            else:
                print("💧 無法觸發效果：您目前沒有店家。")
        elif eid == 3:
            player["cash"] += 200
            print("✨ 獲得社區觀光推廣補助 $200 元！")
            if len(player["properties"]) >= 2:
                player["cash"] += 200
                print("🎉 您同時擁有 2 間以上的店家，額外再領 $200 元獎勵金！")
        elif eid == 4:
            player["cash"] -= 100
            print("🚕 支付計程車資 $100 元給銀行，並立即向前移動 2 格！")
            self.move_player(player, 2)
        elif eid == 5:
            player["cash"] -= 100
            print("🛍️ 購買環保餐具組，支付 $100 元。")
        elif eid == 6:
            player["cash"] += 250
            print("🎟️ 抽中無門檻消費抵用券，從銀行領取 $250 元旅遊基金！")
        elif eid == 7:
            if len(player["properties"]) > 0:
                cost = 100 * len(player["properties"])
                player["cash"] -= cost
                print(f"🌪️ 擁有 {len(player['properties'])} 間店家，共支付維護費 ${cost} 給銀行。")
            else:
                print("🍃 您沒有店家，本次颱風天維護費免付！")
        elif eid == 8:
            player["cash"] += 150
            player["skip_turn"] = True
            print("☕ 獲得隱藏版古早味甜點店體驗金 $150 元，但下一回合必須暫停一次骰子！")
        elif eid == 9:
            print("🚕 計程車大哥帶路，立即向前移動 3 格！")
            self.move_player(player, 3)
        elif eid == 10:
            player["cash"] -= 150
            player["double_task"] = True
            print("🐟 支付 $150 元贊助金，獲得讚許，下次停在「任務格」時，答對題目獎金雙倍計算！")

    def check_and_resolve_funds(self, player, required_amount):
        """資金不足時引導變賣店家"""
        while player["cash"] < required_amount and len(player["properties"]) > 0:
            print(f"\n目前現金: ${player["cash"]}，尚缺 ${required_amount - player['cash']}。你擁有的店家:")
            for idx, prop in enumerate(player["properties"]):
                print(f"  [{idx}] {prop['name']} (可退回現金: ${prop['sell_price']})")
            
            try:
                choice = int(input("請選擇要出售的店家編號 (-1 代表放棄並宣告破產): "))
                if choice == -1:
                    return False
                if 0 <= choice < len(player["properties"]):
                    prop_to_sell = player["properties"][choice]
                    self.sell_store_to_bank(player, prop_to_sell)
                else:
                    print("無效的編號，請重新選擇。")
            except ValueError:
                print("請輸入有效的數字。")

        return player["cash"] >= required_amount

    def handle_bankruptcy(self, player):
        """破產處理"""
        player["is_bankrupt"] = True
        print(f"\n💥 【{player['name']}】 宣告破產，黯然退出遊戲！")
        for prop in player["properties"]:
            prop["owner"] = None
        player["properties"] = []

    def check_game_over(self):
        """檢查遊戲結束條件"""
        active_players = [p for p in self.players if not p["is_bankrupt"]]
        
        if len(active_players) <= 1:
            return True

        for p in self.players:
            if p["laps"] >= 3:
                print(f"\n🏁 玩家 【{p['name']}】 率先完成第 3 圈！")
                return True

        elapsed_time = time.time() - self.start_time
        if elapsed_time >= 1800:
            print("\n⏰ 遊戲時間已滿 30 分鐘！")
            return True

        return False

    def calculate_final_assets(self, player):
        """計算總資產 = 剩餘現金 + 店家價值(原價購買價加總) + 任務獎勵總額"""
        property_value = sum(prop["price"] for prop in player["properties"])
        total = player["cash"] + property_value + player["task_rewards"]
        return total

    def end_game(self):
        """結算遊戲並公佈贏家"""
        print("\n" + "="*30)
        print("🏆 【遊戲結束 - 最終資產結算】 🏆")
        print("="*30)

        active_players = [p for p in self.players if not p["is_bankrupt"]]
        if not active_players:
            print("所有玩家皆已破產，無人獲勝！")
            return

        scoreboard = []
        for p in active_players:
            total_assets = self.calculate_final_assets(p)
            scoreboard.append((p, total_assets))
            print(f"玩家: {p['name']}")
            print(f"  - 剩餘現金: ${p['cash']}")
            print(f"  - 店家總值: ${sum(prop['price'] for prop in p['properties'])}")
            print(f"  - 任務獎勵: ${p['task_rewards']}")
            print(f"  - 🌟 總資產: ${total_assets}\n")

        scoreboard.sort(key=lambda x: x[1], reverse=True)
        winner = scoreboard[0][0]
        print(f"🎉 恭喜 【{winner['name']}】 以總資產 ${scoreboard[0][1]} 贏得【府城美食大富翁】的勝利！ 🎉")

    def play(self):
        """主遊戲迴圈"""
        self.init_game()
        
        while not self.check_game_over():
            for player in self.players:
                if player["is_bankrupt"]:
                    continue
                
                self.player_turn(player)
                
                if self.check_game_over():
                    break
        
        self.end_game()

# 執行遊戲
if __name__ == "__main__":
    game = FoodMonopolyGame()
    game.play()