"""Fictional seed data for the local EC Concurrency Lab simulation.

Every shop, product, SKU, user, review count, order, and event below is invented
for this offline training environment. No data comes from the any real marketplace.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select

from .database import AsyncSessionLocal
from .models import (
    Category,
    InventoryHistory,
    MonitorTask,
    Order,
    OrderItem,
    Product,
    Sku,
    SystemEvent,
    User,
)
from .utils import utcnow


CATEGORY_DATA = [
    ("food", "食品・飲料", "食品饮料", "🍚", 10),
    ("electronics", "家電・デジタル", "家电数码", "🎧", 20),
    ("fashion", "ファッション", "服饰箱包", "👜", 30),
    ("beauty", "コスメ・美容", "美妆个护", "🧴", 40),
    ("hobby", "ホビー・ゲーム", "潮玩游戏", "🎮", 50),
    ("home", "生活・インテリア", "家居生活", "🏡", 60),
    ("sports", "スポーツ", "运动户外", "👟", 70),
    ("books", "本・コミック", "图书漫画", "📚", 80),
]

USER_DATA = [
    ("taro@example.local", "山田 太郎", "#c62828", True),
    ("hanako@example.local", "佐藤 花子", "#e5007f", False),
    ("ichiro@example.local", "鈴木 一郎", "#2b6cb0", False),
    ("misaki@example.local", "高橋 美咲", "#2f855a", False),
    ("ken@example.local", "田中 健", "#d97706", False),
]

# code, name_ja, name_zh, category, shop, image, list_price,
# rating, reviews, points, featured, flash, description_ja, description_zh,
# [sku_code, spec_ja, spec_zh, price, stock, threshold]
PRODUCT_DATA = [
    (
        "FOOD-HOTATE-1K",
        "北海道産 生冷凍ほたて貝柱 たっぷりセット",
        "北海道产 生冷冻扇贝柱 超值套装",
        "food",
        "北の恵み市場",
        "hotate",
        4980,
        4.8,
        1240,
        4,
        True,
        False,
        "オホーツク海で育った甘みの強いほたて貝柱。急速冷凍だから、解凍するだけで刺身でもバター焼きでも桜しめます。",
        "产自鄂霍次克海的鲜甜扇贝柱，船冻锁鲜。解冻后可做刺身、黄油煎或火锅，模拟商品数据仅供实验。",
        [
            ("HOTATE-500", "500g（約25粒）", "500g（约25粒）", 3980, 22, 6),
            ("HOTATE-1K", "1kg（約50粒）", "1kg（约50粒）", 6980, 11, 4),
        ],
    ),
    (
        "FOOD-MATCHA-TERRINE",
        "京都宇治 濃厚抹茶テリーヌ 6個入",
        "京都宇治 浓郁抹茶生巧 6个装",
        "food",
        "宇治茶菓子工房 あおい",
        "matcha",
        2980,
        4.7,
        863,
        5,
        True,
        True,
        "石臼挽き宇治抹茶を贅沢に使用した、ねっとり濃厚なテリーヌ。冷凍で届くので、お好みの半解凍でどうぞ。",
        "使用石臼研磨宇治抹茶制作的浓郁生巧，冷冻配送，可依喜好半解冻享用。",
        [
            ("MATCHA-6", "6個入", "6个装", 2980, 3, 5),
            ("MATCHA-12", "12個入 化粧箱", "12个装 礼盒", 5480, 0, 3),
        ],
    ),
    (
        "ELEC-SORAPOD-PRO",
        "SORA Pod Pro 完全ワイヤレスイヤホン",
        "SORA Pod Pro 真无线蓝牙耳机",
        "electronics",
        "SORA Audio 公式ショップ",
        "earbuds",
        12980,
        4.6,
        2103,
        3,
        True,
        True,
        "空間オーディオと最大36時間再生に対応した完全ワイヤレス。ノイズキャンセリングと外音取り込みをワンタッチで切り替え。",
        "支持空间音频与最长36小时续航，可一键切换主动降噪和通透模式。虚构音频品牌产品。",
        [
            ("SORAPOD-BK", "ブラック", "黑色", 12980, 18, 5),
            ("SORAPOD-WH", "ホワイト", "白色", 12980, 7, 5),
        ],
    ),
    (
        "GAME-NEBULA-X",
        "NEBULA X ゲーム機 1TB セット",
        "NEBULA X 游戏机 1TB 套装",
        "hobby",
        "NEBULA Store サクラマート店",
        "console",
        54980,
        4.9,
        5000,
        5,
        True,
        True,
        "4K/120fpsに対応した次世代ゲーム機。高速SSDと新しいコントローラーを同梱した架空のフラッグシップモデルです。",
        "支持 4K/120fps 的虚构次世代游戏机，搭载高速 SSD 与新版手柄。适合抢购实验演示。",
        [
            ("NEBULA-BK", "本体 ブラック 1TB", "主机 黑色 1TB", 54980, 2, 3),
            ("NEBULA-WH", "本体 ホワイト 1TB", "主机 白色 1TB", 54980, 0, 3),
        ],
    ),
    (
        "HOBBY-LILY-17",
        "限定フィギュア 星海のリリィ 1/7スケール",
        "限定手办 星海之莉莉 1/7比例",
        "hobby",
        "Starlight Figures",
        "figure",
        19800,
        4.9,
        420,
        2,
        True,
        False,
        "オリジナル作品「星海のリリィ」より、夕焼けの海をイメージした限定カラーの1/7スケールフィギュア。",
        "原创作品《星海之莉莉》1/7 比例限定手办，以落日海面为灵感。适合作为并发抢购目标。",
        [
            ("LILY-NORMAL", "通常版", "通常版", 19800, 5, 5),
            ("LILY-BONUS", "特典版（限定）", "特典版（限定）", 23800, 2, 3),
        ],
    ),
    (
        "FASHION-NISHIJIN-WALLET",
        "西陣織 本革 長財布 匠仕立て",
        "西阵织 真皮长款钱包 匠人制作",
        "fashion",
        "京都 織匠 みやび",
        "wallet",
        24800,
        4.8,
        388,
        2,
        False,
        False,
        "京都西陣織の生地と国産本革を組み合わせた長財布。カード収納が多く、使うほどに馴染む仕上げです。",
        "融合京都西阵织与传统皮革工艺的长款钱包，多卡位设计，手感会随使用逐渐柔和。",
        [
            ("WALLET-KUR", "黒×朱", "黑×朱红", 24800, 7, 3),
            ("WALLET-NAVY", "紺×金", "深蓝×金", 26800, 4, 3),
        ],
    ),
    (
        "SPORT-KAZE-RUN",
        "軽量ランニングシューズ KAZE 3",
        "轻量跑鞋 KAZE 3",
        "sports",
        "KAZE Sports",
        "sneakers",
        9980,
        4.5,
        1672,
        2,
        False,
        True,
        "片足約185gの軽量設計。通気性メッシュと反発性ソールで、日常ランからロング走まで対応する架空のランニングシューズ。",
        "单只约185克的轻量跑鞋，透气网面与回弹中底兼顾日常慢跑和长距离训练。",
        [
            ("KAZE-250", "25.0cm ホワイト", "25.0cm 白色", 9980, 5, 4),
            ("KAZE-255", "25.5cm ホワイト", "25.5cm 白色", 9980, 4, 4),
            ("KAZE-260", "26.0cm ブラック", "26.0cm 黑色", 9980, 6, 4),
        ],
    ),
    (
        "BEAUTY-KOMENUKA-SET",
        "米ぬか発酵 スキンケア スターターセット",
        "米糠发酵 护肤入门套装",
        "beauty",
        "KOMEKO Beauty",
        "skincare",
        4680,
        4.7,
        962,
        6,
        False,
        False,
        "米ぬか発酵エキスを配合した化粧水と乳液のセット。やさしい香りで毎日のスキンケアに寄り添います。",
        "含有米糠发酵精华的化妆水与乳液套装，温和配方，适合日常护肤。",
        [
            ("KOMEKO-STD", "化粧水120mL＋乳液80mL", "化妆水120mL＋乳液80mL", 4680, 40, 8),
            ("KOMEKO-REFILL", "詰め替えセット", "替换装套装", 3680, 25, 8),
        ],
    ),
    (
        "FOOD-KOMEKO-GENMAI-5K",
        "有機JAS 玄米 山形県産 5kg",
        "有机JAS 玄米 山形县产 5kg",
        "food",
        "山の米屋 こめこ",
        "rice",
        3280,
        4.6,
        731,
        2,
        False,
        False,
        "山形県の契約農家で育てた有機JAS認証の玄米。白米より食物繊維が豊富で、ぷちぷちとした食感が特徴です。",
        "山形县签约农户种植的有机JAS认证糙米，膳食纤维丰富，口感弹润。",
        [
            ("RICE-5K", "5kg", "5kg", 3280, 30, 8),
            ("RICE-10K", "10kg", "10kg", 6180, 12, 4),
        ],
    ),
    (
        "FASHION-CANVAS-BACKPACK",
        "職人仕立て 帆布リュック ユニセックス",
        "匠人帆布双肩包 男女通用",
        "fashion",
        "帆布工房 つむぎ",
        "backpack",
        15800,
        4.7,
        516,
        3,
        False,
        False,
        "厚手の国産帆布を職人が一針ずつ縫い上げたリュック。15インチPC収納とレザー引き手を備えています。",
        "由匠人使用加厚日本帆布缝制的双肩包，可容纳15寸电脑，搭配皮革拉手。",
        [
            ("BACKPACK-KHA", "カーキ", "卡其色", 15800, 9, 4),
            ("BACKPACK-BLK", "ブラック", "黑色", 15800, 6, 4),
        ],
    ),
    (
        "ELEC-LUMEN-S2",
        "スマートウォッチ LUMEN S2 健康管理モデル",
        "智能手表 LUMEN S2 健康管理款",
        "electronics",
        "LUMEN Wearables",
        "watch",
        21800,
        4.5,
        688,
        3,
        False,
        False,
        "睡眠・心拍・運動をまとめて記録する架空のスマートウォッチ。最大10日間のバッテリーと有機ELディスプレイ搭載。",
        "记录睡眠、心率与运动的虚构智能手表，最长10天续航，配备OLED显示屏。",
        [
            ("LUMEN-42", "42mm ミッドナイト", "42mm 午夜黑", 21800, 15, 4),
            ("LUMEN-46", "46mm シルバー", "46mm 银色", 23800, 6, 4),
        ],
    ),
    (
        "HOME-HINOKI-DIFFUSER",
        "ひのき香る 超音波アロマディフューザー",
        "桧木香 超声波香薰机",
        "home",
        "暮らしの森",
        "diffuser",
        6800,
        4.4,
        240,
        2,
        False,
        False,
        "天然ひのきの香りオイル付き。静音設計で寝室にも置きやすい、やわらかな灯り付きアロマディフューザー。",
        "附带天然桧木精油，静音设计适合卧室，带柔和氛围灯。",
        [
            ("DIFFUSER-WD", "ウッド調 300mL", "木纹款 300mL", 6800, 18, 5),
        ],
    ),
    (
        "FOOD-SATO-NISHIKI-1K",
        "山形産 さくらんぼ 佐藤錦 1kg",
        "山形产 佐藤锦樱桃 1kg",
        "food",
        "果樹園 さくら",
        "cherry",
        8800,
        4.9,
        305,
        3,
        True,
        False,
        "山形県で丁寧に育てられた佐藤錦の贈答用パック。旬の時期にだけお届けする架空の限定果物です。",
        "山形县精心栽培的佐藤锦樱桃礼盒，仅模拟当季供应，可用于补货监控实验。",
        [
            ("CHERRY-1K", "1kg 化粧箱", "1kg 礼盒", 6800, 0, 5),
        ],
    ),
    (
        "BOOK-HOSHIZORA-COMPLETE",
        "星降る街の魔法使い 全20巻セット",
        "《星降之城的魔法师》全20卷套装",
        "books",
        "月森書店",
        "books",
        13200,
        4.8,
        1502,
        2,
        False,
        False,
        "架空のファンタジー漫画「星降る街の魔法使い」1〜20巻セット。書下ろし短編と特製しおり付き。",
        "虚构奇幻漫画《星降之城的魔法师》1-20卷套装，附新绘短篇与特制书签。",
        [
            ("MANGA-20", "全20巻セット", "全20卷套装", 13200, 25, 5),
        ],
    ),
]


async def _create_sample_orders(session, users_by_name, products_by_code) -> None:
    now = utcnow()
    samples = [
        {
            "order_no": "RKSEED20261122005",
            "user": "山田 太郎",
            "status": "success",
            "source": "storefront",
            "strategy": "atomic",
            "created_at": now - timedelta(hours=7, minutes=20),
            "failure_reason": None,
            "items": [
                {
                    "sku_code": "MANGA-20",
                    "product_code": "BOOK-HOSHIZORA-COMPLETE",
                    "quantity": 1,
                }
            ],
        },
        {
            "order_no": "RKSEED20261122001",
            "user": "佐藤 花子",
            "status": "success",
            "source": "storefront",
            "strategy": "atomic",
            "created_at": now - timedelta(hours=5, minutes=12),
            "failure_reason": None,
            "items": [
                {
                    "sku_code": "MATCHA-6",
                    "product_code": "FOOD-MATCHA-TERRINE",
                    "quantity": 1,
                }
            ],
        },
        {
            "order_no": "RKSEED20261122002",
            "user": "鈴木 一郎",
            "status": "success",
            "source": "storefront",
            "strategy": "atomic",
            "created_at": now - timedelta(hours=2, minutes=43),
            "failure_reason": None,
            "items": [
                {
                    "sku_code": "SORAPOD-BK",
                    "product_code": "ELEC-SORAPOD-PRO",
                    "quantity": 1,
                }
            ],
        },
        {
            "order_no": "RKSEED20261122003",
            "user": "高橋 美咲",
            "status": "success",
            "source": "cart",
            "strategy": "atomic",
            "created_at": now - timedelta(hours=1, minutes=9),
            "failure_reason": None,
            "items": [
                {
                    "sku_code": "RICE-5K",
                    "product_code": "FOOD-KOMEKO-GENMAI-5K",
                    "quantity": 2,
                }
            ],
        },
        {
            "order_no": "RFSEED20261122004",
            "user": "田中 健",
            "status": "failed",
            "source": "storefront",
            "strategy": "atomic",
            "created_at": now - timedelta(minutes=38),
            "failure_reason": "库存不足：白色主机在结算瞬间被其他请求买走",
            "items": [
                {
                    "sku_code": "NEBULA-WH",
                    "product_code": "GAME-NEBULA-X",
                    "quantity": 1,
                }
            ],
        },
    ]
    for sample in samples:
        user = users_by_name[sample["user"]]
        order_items = []
        subtotal = 0
        quantity = 0
        for raw in sample["items"]:
            product = products_by_code[raw["product_code"]]
            sku = next(s for s in product.skus if s.sku_code == raw["sku_code"])
            line = sku.price * raw["quantity"]
            subtotal += line
            quantity += raw["quantity"]
            order_items.append(
                OrderItem(
                    sku_id=sku.id,
                    product_name=product.name_ja,
                    sku_label=sku.spec_ja,
                    image_key=product.image_key,
                    quantity=raw["quantity"],
                    unit_price=sku.price,
                    subtotal=line,
                )
            )
        shipping = 0 if subtotal >= 3980 else 490
        if sample["status"] != "success":
            shipping = 0
        order = Order(
            order_no=sample["order_no"],
            user_id=user.id,
            status=sample["status"],
            subtotal=subtotal,
            shipping_fee=shipping,
            total=subtotal + shipping if sample["status"] == "success" else 0,
            quantity=quantity,
            idempotency_key=f"seed-{sample['order_no']}",
            failure_reason=sample["failure_reason"],
            source=sample["source"],
            strategy=sample["strategy"],
            created_at=sample["created_at"],
            items=order_items,
        )
        session.add(order)


async def seed_all() -> bool:
    """Seed the database once. Returns False when products already exist."""
    async with AsyncSessionLocal() as session:
        existing = await session.scalar(select(func.count(Product.id)))
        if existing:
            return False

        categories: dict[str, Category] = {}
        for slug, name_ja, name_zh, icon, sort_order in CATEGORY_DATA:
            category = Category(
                slug=slug,
                name_ja=name_ja,
                name_zh=name_zh,
                icon=icon,
                sort_order=sort_order,
            )
            categories[slug] = category
            session.add(category)

        users_by_name: dict[str, User] = {}
        for email, name, color, is_admin in USER_DATA:
            user = User(
                email=email,
                display_name=name,
                avatar_color=color,
                is_admin=is_admin,
            )
            users_by_name[name] = user
            session.add(user)
        await session.flush()

        flash_end = utcnow() + timedelta(hours=8)
        products_by_code: dict[str, Product] = {}
        all_skus_by_code: dict[str, Sku] = {}
        initial_stock_by_sku: dict[int, int] = {}

        for (
            code,
            name_ja,
            name_zh,
            category_slug,
            shop_name,
            image_key,
            list_price,
            rating,
            review_count,
            points_rate,
            is_featured,
            is_flash,
            description_ja,
            description_zh,
            sku_rows,
        ) in PRODUCT_DATA:
            product = Product(
                code=code,
                name_ja=name_ja,
                name_zh=name_zh,
                description_ja=description_ja,
                description_zh=description_zh,
                category_id=categories[category_slug].id,
                shop_name=shop_name,
                image_key=image_key,
                list_price=list_price,
                rating=rating,
                review_count=review_count,
                points_rate=points_rate,
                is_featured=is_featured,
                is_flash_sale=is_flash,
                flash_sale_ends_at=flash_end if is_flash else None,
                created_at=utcnow() - timedelta(days=14),
            )
            for sku_code, spec_ja, spec_zh, price, stock, threshold in sku_rows:
                sku = Sku(
                    sku_code=sku_code,
                    spec_ja=spec_ja,
                    spec_zh=spec_zh,
                    price=price,
                    stock=stock,
                    low_stock_threshold=threshold,
                    version=1,
                )
                product.skus.append(sku)
                all_skus_by_code[sku_code] = sku
            products_by_code[code] = product
            session.add(product)
        await session.flush()

        for sku_code, sku in all_skus_by_code.items():
            initial_stock_by_sku[sku.id] = sku.stock
            session.add(
                InventoryHistory(
                    sku_id=sku.id,
                    change=sku.stock,
                    before_stock=0,
                    after_stock=sku.stock,
                    reason="seed_initial_stock",
                    strategy="seed",
                    reference="data-seed",
                    created_at=utcnow() - timedelta(days=7),
                )
            )

        await _create_sample_orders(session, users_by_name, products_by_code)

        # An idle automation task gives the lab console a concrete starting point.
        lily = products_by_code["HOBBY-LILY-17"]
        lily_sku = next(s for s in lily.skus if s.sku_code == "LILY-NORMAL")
        session.add(
            MonitorTask(
                name="リリィ通常版 补货监控（待启动）",
                user_id=users_by_name["山田 太郎"].id,
                product_id=lily.id,
                sku_id=lily_sku.id,
                target_quantity=1,
                stock_threshold=5,
                max_purchase_quantity=1,
                interval_seconds=2.0,
                max_checks=30,
                max_runtime_seconds=120,
                strategy="atomic",
                status="idle",
            )
        )

        events = [
            SystemEvent(
                event_type="system.started",
                category="system",
                level="success",
                message="EC Concurrency Lab 本地模拟环境已初始化",
                source="system",
                payload={"mode": "local-simulation", "real_data": False},
                created_at=utcnow() - timedelta(days=7),
            ),
            SystemEvent(
                event_type="inventory.seeded",
                category="inventory",
                level="info",
                message="虚构商品、SKU 与库存数据已导入",
                source="seed",
                payload={
                    "products": len(products_by_code),
                    "skus": len(all_skus_by_code),
                },
                created_at=utcnow() - timedelta(days=7, minutes=-1),
            ),
            SystemEvent(
                event_type="flash_sale.started",
                category="campaign",
                level="info",
                message="限时特卖开始：4 个虚构商品参加",
                source="seed",
                payload={"ends_at": flash_end.isoformat()},
                created_at=utcnow() - timedelta(minutes=55),
            ),
            SystemEvent(
                event_type="inventory.adjusted",
                category="inventory",
                level="warning",
                message="山形産さくらんぼ 已售罄，等待补货",
                source="seed",
                payload={
                    "sku_id": all_skus_by_code["CHERRY-1K"].id,
                    "before_stock": 6,
                    "after_stock": 0,
                    "change": -6,
                    "reason": "seed_sold_out",
                },
                created_at=utcnow() - timedelta(minutes=21),
            ),
            SystemEvent(
                event_type="race.finished",
                category="race",
                level="info",
                message="历史演示：5 个机器人成功抢到 5 件限量手办",
                source="seed",
                payload={
                    "strategy": "atomic",
                    "success_count": 5,
                    "oversold": False,
                },
                created_at=utcnow() - timedelta(minutes=15),
            ),
        ]
        session.add_all(events)
        await session.commit()
        return True


async def main() -> None:
    from .database import init_models

    await init_models()
    inserted = await seed_all()
    print("Seed complete." if inserted else "Database already contains products; skipped.")
