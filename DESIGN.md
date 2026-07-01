# 🏀 Court Crew v2 — 完整产品设计文档

> **角色**: 产品经理 + 全栈架构师 + QA 测试
> **日期**: 2026-07-01
> **状态**: 等待用户审核（v2.1 — 新增 Visitor-First / Venue / Admin）

---

## 目录
1. [用户流程图（已更新：Visitor-First）](#1-用户流程图)
2. [Token / 认证机制分析](#2-token--认证机制分析)
3. [页面结构（已更新）](#3-页面结构)
4. [Database Schema（已更新）](#4-database-schema)
5. [权限系统（新增）](#5-权限系统)
6. [Venue 场地系统（新增）](#6-venue-场地系统)
7. [Admin Dashboard（新增）](#7-admin-dashboard)
8. [边缘情况 (Edge Cases)（已更新）](#8-边缘情况)
9. [隐藏漏洞](#9-隐藏漏洞)
10. [技术方案](#10-技术方案)

---

## 1. 用户流程图

### 核心理念：Visitor-First

**用户不需要登录就能浏览网站。** 只有当需要执行"写操作"（报名、创建比赛、修改资料）时才要求登录。

### 1.1 首次访问 — 无需登录
```
访问网站 → Home Page（公开）
    ├── 看到网站介绍 / 最近比赛 / 球员列表
    ├── 浏览 Upcoming Games（只读）
    ├── 浏览 Players 列表（只读）
    ├── 浏览 Stats（只读）
    └── 点击 "Join Game" / "Create Game" / "Profile"
            → 弹出 Login Modal 或跳转 /login
                → 没有账号？→ Register
                    → 注册完自动回到刚才想去的页面
```

### 1.2 注册流程
```
点 Register
    → 输入 Email + Password + Confirm Password + Name
    → Supabase 发送 OTP 验证邮件
    → 用户点击邮件中的验证链接
    → 自动跳回网站 → 已登录状态 → Dashboard
```

### 1.3 日常使用
```
Login（Email + Password）
    → Dashboard 或回到登录前浏览的页面
        ├── 创建比赛 → 选场地 → 填表 → 发布
        ├── 查看比赛详情 → Join / Leave
        ├── 浏览 Players → 点进去看 Profile
        ├── 查看 Stats
        ├── 右上角 → My Profile / Logout
        └── (如果是 Admin) → Admin Panel
```

### 1.4 比赛生命周期
```
Organizer 创建比赛
    → 选 Venue（下拉）→ 自动填 location + booking_url
    → 填 Date / Time / Total Cost / 指定 Payer
    → 系统自动计算 cost_per_player = total ÷ 目前报名人数
    → 其他人看到（不需要登录）→ 点 Join
        → 要求登录（如果还没登录）
        → Join 后系统重算 cost_per_player
    → Payer 去现场付款
        → Game Detail 展示 Payer 的 QR Code
        → 其他人扫码转账
    → 打完球 → 每个人自己标记 "I've Paid"
    → Payer 确认收到钱 → 标记 "Confirmed"
    → 比赛日期过后 → 系统自动标记 Completed
```

### 1.5 Organizer 修改比赛
```
Organizer 在 Game Detail 点 "Edit Game"
    → 可修改：Date / Time / Location（换场地）/ Total Cost / Payer
    → 修改后 cost_per_player 自动重算
    → 通知所有参与者 "Game details updated"
```

### 1.6 Organizer 转让流程
```
Organizer 在 Game Detail 点 "Transfer Ownership"
    → 从已报名的参与者中选一个人
    → 被选中的人收到通知
    → 接受 → organizer_id 更新
    → 旧 organizer 降级为普通参与者（仍在名单中）
```

### 1.7 取消比赛流程
```
Organizer 点 "Cancel Game"
    → 系统弹确认框（警告：不可逆）
    → 确认 → status = 'cancelled'
    → 所有参与者看到红色 Cancelled 标签
    → payment 记录保留但显示为 void
```

---

## 2. Token / 认证机制分析

### 2.1 当前系统是否需要 Token？

**是的，需要。** 原因：

| 场景 | 为什么需要 Token |
|------|-----------------|
| **登录状态保持** | 用户刷新页面后不需要重新登录 — 需要持久化 session |
| **API 请求鉴权** | 后端（Supabase）需要知道"这个请求是谁发的"才能执行 RLS |
| **OTP 验证** | 注册时需要一次性验证码确认 Email 归属 |
| **防止冒充** | 没有 token 的话，任何人可以在浏览器改个 player_id 就冒充别人 |

### 2.2 使用什么 Token？

**采用方案：Supabase Auth 内置 JWT（不需要自己实现）**

```
┌─────────────────────────────────────────────────────┐
│  Supabase Auth 自动管理的两层 Token                   │
│                                                     │
│  Access Token (JWT)                                 │
│  ├─ 有效期: 1 小时                                   │
│  ├─ 存储在: 内存（SDK 自动管理）                       │
│  ├─ 用途: 每次 API 请求自动附带                        │
│  └─ 包含: user_id, email, role, exp                 │
│                                                     │
│  Refresh Token                                      │
│  ├─ 有效期: 7 天                                     │
│  ├─ 存储在: HTTP-only Cookie 或 localStorage          │
│  ├─ 用途: Access Token 过期后自动刷新                  │
│  └─ 用户无感（SDK 自动处理）                          │
│                                                     │
│  OTP Token (一次性)                                  │
│  ├─ 有效期: 10 分钟                                  │
│  ├─ 用途: Email 验证 / 密码重置                       │
│  └─ Supabase 自动生成 + 验证                         │
└─────────────────────────────────────────────────────┘
```

### 2.3 我们需要手动管理 Token 吗？

**不需要。** Supabase JS SDK 自动处理所有 Token 逻辑：

```javascript
// 登录 — SDK 自动存储 token
await sb.auth.signInWithPassword({ email, password });

// 登出 — SDK 自动清除 token
await sb.auth.signOut();

// 获取当前用户 — SDK 从 token 解析
const { data: { user } } = await sb.auth.getUser();

// 监听登录状态变化 — SDK 自动触发
sb.auth.onAuthStateChange((event, session) => {
    // event: 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED'
});

// 所有数据库请求自动附带 Access Token
// 不需要手动加 Authorization header
await sb.from('games').select('*');  // ← Token 已自动附加
```

### 2.4 Visitor（未登录）如何访问公开数据？

**这是关键设计决策。** 有两种方案：

| 方案 | 做法 | 优点 | 缺点 |
|------|------|------|------|
| **A: RLS 允许匿名读** | `FOR SELECT USING (true)` — 任何人可读 | 简单，Visitor 直接看 | 数据完全公开 |
| **B: 使用 Anon Key 只读** | 公开表不启用 RLS SELECT | 简单 | 安全性弱 |

**选择方案 A**：RLS `SELECT USING (true)` — 任何人（包括未登录的 Visitor）都能读 `games`, `profiles`, `registrations`, `scores`。但 **INSERT/UPDATE/DELETE** 必须登录 + 满足条件。

### 2.5 总结

```
┌────────────┬──────────────────┬────────────────────┐
│  操作      │ 需要登录？        │ Token 由谁处理？     │
├────────────┼──────────────────┼────────────────────┤
│ 浏览比赛   │ ❌ 不需要         │ 无（公开读）         │
│ 浏览球员   │ ❌ 不需要         │ 无（公开读）         │
│ 看 Stats   │ ❌ 不需要         │ 无（公开读）         │
│ 报名比赛   │ ✅ 需要           │ Supabase SDK 自动   │
│ 创建比赛   │ ✅ 需要           │ Supabase SDK 自动   │
│ 标记付款   │ ✅ 需要           │ Supabase SDK 自动   │
│ 修改 Profile│ ✅ 需要          │ Supabase SDK 自动   │
│ Admin 操作 │ ✅ 需要 + Admin角色│ Supabase SDK 自动   │
└────────────┴──────────────────┴────────────────────┘
```

---

## 3. 页面结构

### 3.1 页面树（已更新）
```
/                        → Home Page（公开 — 任何人不需登录）
/login                   → 登录页
/register                → 注册页
/dashboard               → 主面板（需登录）
/profile                 → 我的 Profile（需登录）
/profile/edit            → 编辑 Profile（需登录）
/players                 → 球员列表（公开）
/players/:id             → 某人的 Player Profile（公开）
/stats                   → 赛季统计（公开）
/admin                   → Admin Dashboard（需登录 + admin 角色）
```

### 3.2 每个页面的功能（已更新）

| 页面 | 需要登录？ | 功能 |
|------|-----------|------|
| **Home** | ❌ | 网站介绍 / 即将进行的比赛（列表）/ 快速入口：Login / Register / Browse |
| **Login** | ❌ | Email + Password / "No account? Register" / Forgot password |
| **Register** | ❌ | Email + Password + Name / "Already have account? Login" |
| **Dashboard** | ✅ | Games 列表（Upcoming / Past / My Games）/ 创建比赛 / 搜索 |
| **Game Detail** (Modal) | 看:❌ 互动:✅ | 比赛信息 / 参与者+付款状态 / Join/Leave / Payer QR / Edit(Organizer) / Transfer / Cancel |
| **Players** | ❌ | 所有活跃球员网格 / 搜索 / 点击进 Profile |
| **Player Profile** | ❌ | 头像 / 姓名 / 身高 / 球衣号 / QR Code(如果该人是Payer) / 历史统计 |
| **My Profile** | ✅ | 同上 + Edit 按钮 / 上传 Avatar / 上传 Payment QR |
| **Stats** | ❌ | 排名表: #/球员/出场/总得分/场均 |
| **Admin** | ✅ + Admin | 管理所有球员 / 管理所有比赛 / 管理场地 / 修改任何人的角色 |

### 3.3 组件结构（Modal vs 独立页）

**独立页面**（Hash Router 路由）:
- Home (`/`), Login (`/login`), Register (`/register`)
- Dashboard (`/dashboard`)
- Player Profile (`/players/:id`)
- My Profile (`/profile`, `/profile/edit`)
- Stats (`/stats`)
- Admin (`/admin`)

**Modal（弹窗）**:
- Create Game Modal（在 Dashboard 或 Home 上弹出）
- Game Detail Modal（任何页面都能打开）
- Edit Game Modal（Organizer 专用）
- Transfer Ownership 确认 Modal
- Cancel Game 确认 Modal
- Login Modal（可选：在需要登录的操作时弹出，而不是强制跳转）

### 3.4 Auth Guard 设计（关键）

```
用户点击需要登录的操作时：
    → 检查 sb.auth.getUser()
    → 已登录？→ 执行操作
    → 未登录？→ 弹出 Login Modal（或跳转 /login）
        → 登录成功后 → 自动回到刚才的操作
```

---

## 4. Database Schema

### 4.0 设计方案：Supabase Auth + 自定义 Profiles

**为什么用 Supabase Auth？**
- 免费版支持 Email/Password + OTP 验证
- 自动处理 JWT token 签发/刷新/过期（我们一行 token 代码都不用写）
- 内置 Row Level Security (RLS)
- `auth.users` 表由 Supabase 管理，我们只需一个 `profiles` 表存额外信息

### 4.1 Table: `profiles`（已更新 — 新增 role 字段）

```sql
CREATE TABLE profiles (
    id              UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name            TEXT NOT NULL,
    phone           TEXT,
    height_cm       INTEGER,                          -- 身高（厘米），可为 NULL
    jersey_num      INTEGER,
    position        TEXT DEFAULT 'Any',               -- PG/SG/SF/PF/C/Any
    avatar_url      TEXT,                             -- Supabase Storage: avatars/{user_id}.jpg
    payment_qr_url  TEXT,                             -- Supabase Storage: payment-qr/{user_id}.png
    role            TEXT DEFAULT 'player',            -- 'player' | 'admin'
    is_active       BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
```

**`role` 字段说明**:
- `player` — 默认角色，只能管理自己的资料
- `admin` — 管理员，可以管理所有资料 + 访问 Admin Dashboard
- Admin 本身也是 player，可以正常报名/打球

**Trigger: 注册时自动创建 profile**
```sql
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, name, role)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'name', 'player');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

### 4.2 Table: `venues`（新增）

```sql
CREATE TABLE venues (
    id           BIGSERIAL PRIMARY KEY,
    name         TEXT NOT NULL,                       -- e.g. "Sportizza Setapak"
    address      TEXT,                                -- 完整地址
    booking_url  TEXT,                                -- 场地预订链接
    is_active    BOOLEAN DEFAULT TRUE,
    created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- 预置数据
INSERT INTO venues (name, address, booking_url) VALUES
(
    'Sportizza — Home of Sports Setapak',
    'Setapak, Kuala Lumpur',
    'https://www.courtsite.my/centre/Sportizza%20-%20Home%20of%20Sports%20Setapak/cl817j1ol03w108bmpibqyx7k'
),
(
    'Arena Sukan Kuala Lumpur',
    'Kuala Lumpur',
    'https://book.afa-sports.com/scheduler'
);
```

### 4.3 Table: `games`（已更新 — 新增 venue_id）

```sql
CREATE TABLE games (
    id               BIGSERIAL PRIMARY KEY,
    title            TEXT DEFAULT 'Weekly Run',
    venue_id         BIGINT REFERENCES venues(id),     -- 新增：场地 FK
    game_date        DATE NOT NULL,
    game_time        TIME DEFAULT '20:00',             -- 马来西亚时间
    organizer_id     UUID NOT NULL REFERENCES profiles(id),
    payer_id         UUID REFERENCES profiles(id),     -- 实际付款人，可以 ≠ organizer
    total_court_fee  DECIMAL(10,2) DEFAULT 0,
    cost_per_player  DECIMAL(10,2) DEFAULT 0,          -- 自动计算
    status           TEXT DEFAULT 'upcoming',           -- upcoming/ongoing/completed/cancelled
    cancelled_at     TIMESTAMPTZ,
    cancelled_by     UUID REFERENCES profiles(id),
    created_at       TIMESTAMPTZ DEFAULT NOW(),
    updated_at       TIMESTAMPTZ DEFAULT NOW()
);

-- 索引
CREATE INDEX idx_games_status ON games(status);
CREATE INDEX idx_games_date ON games(game_date);
CREATE INDEX idx_games_organizer ON games(organizer_id);
CREATE INDEX idx_games_venue ON games(venue_id);
```

**注意**: `games.location` 字段被移除。地点信息通过 `venue_id → venues` JOIN 获取。这样换场地只需改 `venue_id`。

### 4.4 Table: `registrations`（不变）

```sql
CREATE TABLE registrations (
    id           BIGSERIAL PRIMARY KEY,
    game_id      BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id      UUID REFERENCES profiles(id),        -- NULL for guests
    is_guest     BOOLEAN DEFAULT FALSE,
    guest_name   TEXT,
    status       TEXT DEFAULT 'in',                    -- 'in' / 'out'
    points       INTEGER DEFAULT 0,
    assists      INTEGER DEFAULT 0,
    rebounds     INTEGER DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT NOW(),
    updated_at   TIMESTAMPTZ DEFAULT NOW(),

    CONSTRAINT one_reg_per_user UNIQUE (game_id, user_id)
);
```

### 4.5 Table: `payments`（不变）

```sql
CREATE TABLE payments (
    id              BIGSERIAL PRIMARY KEY,
    game_id         BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES profiles(id),
    amount          DECIMAL(10,2) NOT NULL,
    is_paid         BOOLEAN DEFAULT FALSE,             -- 参与者自己标记
    paid_at         TIMESTAMPTZ,
    confirmed_by    UUID REFERENCES profiles(id),     -- payer 确认收款
    confirmed_at    TIMESTAMPTZ,
    note            TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(game_id, user_id)
);
```

### 4.6 Table: `scores`（不变）

```sql
CREATE TABLE scores (
    id           BIGSERIAL PRIMARY KEY,
    game_id      BIGINT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    user_id      UUID NOT NULL REFERENCES profiles(id),
    points       INTEGER DEFAULT 0,
    assists      INTEGER DEFAULT 0,
    rebounds     INTEGER DEFAULT 0,
    created_at   TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(game_id, user_id)
);
```

### 4.7 完整 ER 关系图

```
┌──────────────┐       ┌──────────────────┐
│  auth.users  │       │     venues       │
│  (Supabase)  │       │  id (PK)         │
│  id (PK)     │       │  name            │
│  email       │       │  address         │
│  password    │       │  booking_url     │
└──────┬───────┘       └────────┬─────────┘
       │ 1:1                    │ 1:N
       ↓                        ↓
┌──────────────┐       ┌──────────────────┐
│   profiles   │       │     games        │
│  id (PK/FK)  │←──┬───│  venue_id (FK)   │
│  name        │   │   │  organizer_id(FK)│──→ profiles
│  payment_qr  │   │   │  payer_id (FK)   │──→ profiles
│  role        │   │   │  total_court_fee │
└──────┬───────┘   │   │  cost_per_player │
       │ 1:N       │   │  status          │
       ↓           │   └────────┬─────────┘
┌──────────────┐   │            │ 1:N
│registrations │   │            ↓
│  user_id(FK) │───┘   ┌──────────────────┐
│  game_id(FK) │──────→│    payments      │
│  status      │       │  user_id (FK)    │──→ profiles
│  points      │       │  game_id (FK)    │──→ games
└──────────────┘       │  is_paid         │
                       │  confirmed_by    │──→ profiles
┌──────────────┐       └──────────────────┘
│    scores    │
│  user_id(FK) │──→ profiles
│  game_id(FK) │──→ games
│  points      │
└──────────────┘
```

### 4.8 字段变更总结

| 变更 | 表 | 说明 |
|------|-----|------|
| ✅ 新增 | `profiles.role` | 'player' / 'admin' |
| ✅ 新增 | `venues` (整表) | 场地管理 |
| ✅ 新增 | `games.venue_id` | FK → venues |
| ❌ 移除 | `games.location` | 改为通过 venue JOIN |
| ❌ 移除 | `games.court_url` | 改为通过 venue JOIN |
| ✅ 保留 | `profiles.payment_qr_url` | QR Code 上传 |

---

## 5. 权限系统

### 5.1 角色定义

| 角色 | 谁赋予 | 能做什么 |
|------|--------|---------|
| **Visitor** | 默认（未登录） | 浏览 Home / Games / Players / Stats（只读） |
| **Player** | 注册后默认 | Visitor 权限 + 报名/退出比赛 + 标记自己付款 + 修改自己的 Profile + 创建比赛 + 上传 QR |
| **Organizer** | 自动（创建比赛的人） | Player 权限 + 编辑自己创建的比赛 + 取消比赛 + 转让 ownership + 修改比分 |
| **Payer** | Organizer 指定 | Player 权限 + 确认他人付款 |
| **Admin** | 数据库手动设置 | **所有权限** + 管理任何人的 Profile + 管理任何比赛 + 管理场地 + 修改他人 role |

### 5.2 权限矩阵

```
┌──────────────────────┬─────────┬────────┬───────────┬───────┬───────┐
│ 操作                  │ Visitor │ Player │ Organizer │ Payer │ Admin │
├──────────────────────┼─────────┼────────┼───────────┼───────┼───────┤
│ 浏览比赛/球员/Stats   │   ✅    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 看 Game Detail       │   ✅    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 报名比赛 (Join)       │   ❌    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 退出比赛 (Leave)      │   ❌    │   ✅*  │    ✅     │  ✅   │  ✅   │
│ 创建比赛              │   ❌    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 编辑自己的比赛         │   ❌    │   ❌   │    ✅     │  ❌   │  ✅   │
│ 取消自己的比赛         │   ❌    │   ❌   │    ✅     │  ❌   │  ✅   │
│ 转让 ownership        │   ❌    │   ❌   │    ✅     │  ❌   │  ✅   │
│ 标记自己已付款         │   ❌    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 确认他人付款           │   ❌    │   ❌   │    ❌     │  ✅   │  ✅   │
│ 修改自己的 Profile    │   ❌    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 修改他人的 Profile    │   ❌    │   ❌   │    ❌     │  ❌   │  ✅   │
│ 上传自己的 QR         │   ❌    │   ✅   │    ✅     │  ✅   │  ✅   │
│ 管理场地              │   ❌    │   ❌   │    ❌     │  ❌   │  ✅   │
│ 访问 Admin Dashboard  │   ❌    │   ❌   │    ❌     │  ❌   │  ✅   │
└──────────────────────┴─────────┴────────┴───────────┴───────┴───────┘
* 只能退出自己
```

### 5.3 权限的实现方式

**三层防护**:
1. **前端 UI 层**: 根据 `sb.auth.getUser()` + `profile.role` 隐藏/显示按钮
2. **Supabase RLS 层**: 数据库级别拒绝越权操作（即使有人绕过前端直接调 API）
3. **Edge Function 层**（可选）: 敏感操作（如修改 role）只允许在 Edge Function 中执行

---

## 6. Venue 场地系统

### 6.1 设计目标
- Organizer 创建比赛时从下拉菜单选场地
- 选择场地后自动填充：场地名称、地址、预订链接
- 未来可以添加更多场地（Admin 在 Admin Panel 中管理）
- 换场地时 Organizer 只需改 venue_id

### 6.2 数据表

见 [4.2 Table: venues](#42-table-venues新增)

### 6.3 创建比赛时的 Venue 流程

```
Organizer 打开 Create Game Modal
    → Venue 下拉框（从 venues 表加载，只显示 is_active=true 的）
        → 选择 "Sportizza — Home of Sports Setapak"
            → 自动填充:
                - 场地名称: "Sportizza — Home of Sports Setapak"
                - Booking URL: "https://www.courtsite.my/centre/..."
        → 选择 "Arena Sukan Kuala Lumpur"
            → 自动填充:
                - 场地名称: "Arena Sukan Kuala Lumpur"
                - Booking URL: "https://book.afa-sports.com/scheduler"
    → 填其他信息（Date, Time, Total Cost, Payer）
    → 提交
```

### 6.4 修改场地

```
Organizer 在 Edit Game Modal 中
    → 换一个 Venue（下拉框）
    → 场地名称和 Booking URL 自动更新
    → 系统通知所有参与者 "Venue changed from Sportizza to Arena Sukan"
```

### 6.5 Game Detail 展示

```
📍 Arena Sukan Kuala Lumpur
🔗 Book Court ↗ (链接到 booking_url)
📅 Wednesday, 2 Jul 2026 · 20:00
```

### 6.6 Admin 管理场地

Admin 在 Admin Panel 可以:
- 查看所有场地
- 添加新场地（name, address, booking_url）
- 编辑场地信息
- 禁用场地（is_active = false，不再出现在下拉框）

---

## 7. Admin Dashboard

### 7.1 设计原则

- Admin **首先是普通 Player**，只是多了管理权限
- Admin Dashboard 是独立的 `/admin` 路由
- 只有 `role = 'admin'` 的用户能看到入口（导航栏多一个 "Admin" 按钮）

### 7.2 Admin Dashboard 页面结构

```
/admin
├── Overview
│   ├── 总球员数 / 总比赛数 / 本月比赛数 / 未付款统计
│   └── 快速操作入口
│
├── Players Management
│   ├── 所有球员列表（搜索 / 筛选）
│   ├── 点击 → 查看/编辑 Profile
│   ├── 修改 role（player ↔ admin）
│   ├── 禁用/启用账号（is_active）
│   └── 删除账号（谨慎操作）
│
├── Games Management
│   ├── 所有比赛列表
│   ├── 点击 → 查看/编辑 Game Detail
│   ├── 取消任何比赛
│   └── 修改 Organizer / Payer
│
├── Venues Management
│   ├── 场地列表
│   ├── 添加新场地
│   ├── 编辑场地信息
│   └── 禁用/启用场地
│
└── QR Management（可选）
    ├── 查看所有用户的 QR Code
    └── 帮助用户上传 QR（如果用户不会）
```

### 7.3 Admin 技术实现

**前端**:
```javascript
// 检查是否是 Admin
async function isAdmin() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return false;
    const { data: profile } = await sb.from('profiles')
        .select('role').eq('id', user.id).single();
    return profile?.role === 'admin';
}

// Router guard
if (route === '/admin' && !(await isAdmin())) {
    router.navigate('/');  // 重定向到首页
}
```

**RLS（Admin 绕过限制）**:
```sql
-- Admin 可以修改任何 profile
CREATE POLICY "Admin can update any profile" ON profiles
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- Admin 可以修改任何 game
CREATE POLICY "Admin can update any game" ON games
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );
```

### 7.4 如何设置第一个 Admin？

**方案**: 第一个 Admin 在 Supabase SQL Editor 中手动设置：

```sql
-- 用户注册后，在 SQL Editor 执行：
UPDATE profiles SET role = 'admin' WHERE id = '<用户的UUID>';
```

后续 Admin 可以在 Admin Panel 中把其他用户提升为 Admin。

---

## 8. 边缘情况 (Edge Cases)

| # | 场景 | 处理方案 |
|---|------|---------|
| **E1** | Organizer 取消比赛 | status → cancelled。不可逆。通知所有参与者。 |
| **E2** | Organizer 转让 | 选参与者 → 通知 → 接受 → organizer_id 更新 |
| **E3** | Payer ≠ Organizer | 创建时分两个下拉框。Detail 显示 "Organizer: A | Payer: B" + B 的 QR Code |
| **E4** | 玩家退出已付款 | 允许退出，弹警告 "已付款，联系 payer 退款"。cost 重算 |
| **E5** | 玩家中途加入 | 随时加入。cost 重算 |
| **E6** | Payer 变更 | 仅 Organizer 可改。显示新 Payer QR |
| **E7** | 并发 Join/Leave | 乐观锁或后端重算 cost |
| **E8** | 用户删号 | FK 用 UUID，profile 删了历史保留，显示 "Deleted User" |
| **E9** | 比赛过期未标 completed | pg_cron / Edge Function 每天自动更新 |
| **E10** | 比赛 Ongoing 判断 | 前端根据 date+time 实时判断 |
| **E11** | 费用除不尽 | DECIMAL(10,2)，四舍五入 |
| **E12** | 有人不付款 | 显示 Pending 红标，不做自动催款 |
| **E13** | Guest 参与者 | 无账号，由 Organizer 手动管理 |
| **E14** | 同人三重身份 | 完全支持：Organizer + Payer + 参与者 |
| **E15** | Organizer 修改比赛 | ✅ 新增：可改 date/time/venue/total cost/payer。通知参与者 |
| **E16** | Organizer 换场地 | 改 venue_id → 自动更新场地信息。通知参与者 "Venue changed" |
| **E17** | Admin 误操作 | Admin 操作需要二次确认（尤其是删除/取消比赛） |
| **E18** | Visitor 点 Join 未登录 | 弹出 Login Modal → 登录成功 → 自动执行 Join |
| **E19** | 场地被禁用 | 历史比赛仍显示旧场地名（JOIN venues）。新建比赛时该场地不出现 |
| **E20** | Admin 删 Organizer | 比赛归属检查：如果 organizer 被删/禁用，Admin 需先转让比赛或取消 |

---

## 9. 隐藏漏洞

（与 v2.0 相同，新增 H10）

| # | 漏洞 | 风险 | 修复方案 |
|---|------|------|---------|
| **H1** | **RLS 缺失** | 🔴 删库 | 每张表加 RLS Policy |
| **H2** | **Anon Key 暴露** | 🔴 恶意调用 | RLS 限制 + Edge Function |
| **H3** | **无 Email 验证** | 🟠 假账号 | Supabase Auth email confirmation |
| **H4** | **付款自标记无防作弊** | 🟠 假付款 | 两步确认：用户标记 → Payer 确认 |
| **H5** | **无后端输入校验** | 🟡 脏数据 | DB CHECK 约束 + Edge Function |
| **H6** | **cost 并发问题** | 🟡 金额不准 | Transaction / 乐观锁 |
| **H7** | **无人数上限** | 🟡 容量溢出 | 加 `max_players` 字段 |
| **H8** | **Organizer 退出不转让** | 🟡 孤儿比赛 | 先转让或取消才能退出 |
| **H9** | **Supabase Free Tier** | 🟡 未来限制 | 注意限额 |
| **H10** | **Admin 权限过大** | 🟡 内部风险 | Admin 操作记日志（audit log 表），可追溯 |

---

## 10. 技术方案

### 10.1 前端

- **Vanilla JS** + 手写 Hash Router
- `@supabase/supabase-js@2` SDK
- 前端模块拆分：`router.js`, `auth.js`, `api.js`, `ui/` (games, players, stats, payments, admin, venues), `utils.js`
- Auth Guard：在每个需要登录的操作前调用 `sb.auth.getUser()`，未登录弹出 Login Modal

### 10.2 后端

- **Supabase Auth**: Email/Password + OTP，自动 JWT 管理
- **Supabase Database**: PostgreSQL + RLS
- **Supabase Storage**: avatars + payment QR 文件
- **Edge Functions** (Phase 2): cost 重算 / 自动 complete 比赛 / 邮件通知

### 10.3 RLS Policies（已更新 — 加入 Admin 和 Venue）

```sql
-- 启用 RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE games ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE venues ENABLE ROW LEVEL SECURITY;

-- ========== profiles ==========
-- 所有人可读（包括 Visitor）
CREATE POLICY "Anyone can view profiles" ON profiles
    FOR SELECT USING (true);

-- 本人可修改自己的 profile
CREATE POLICY "Users can update own profile" ON profiles
    FOR UPDATE USING (auth.uid() = id);

-- Admin 可修改任何 profile
CREATE POLICY "Admin can update any profile" ON profiles
    FOR UPDATE USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- Admin 可删除 profile
CREATE POLICY "Admin can delete profiles" ON profiles
    FOR DELETE USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- ========== games ==========
-- 所有人可读（包括 Visitor）
CREATE POLICY "Anyone can view games" ON games
    FOR SELECT USING (true);

-- 登录用户可创建比赛
CREATE POLICY "Authenticated users can create games" ON games
    FOR INSERT WITH CHECK (auth.uid() = organizer_id);

-- Organizer 可修改自己的比赛
CREATE POLICY "Organizer can update own games" ON games
    FOR UPDATE USING (auth.uid() = organizer_id);

-- Organizer 可删除自己的比赛
CREATE POLICY "Organizer can delete own games" ON games
    FOR DELETE USING (auth.uid() = organizer_id);

-- Admin 可修改/删除任何比赛
CREATE POLICY "Admin can manage any game" ON games
    FOR ALL USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- ========== registrations ==========
-- 所有人可读
CREATE POLICY "Anyone can view registrations" ON registrations
    FOR SELECT USING (true);

-- 登录用户可报名
CREATE POLICY "Users can register themselves" ON registrations
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- 本人可修改自己的报名
CREATE POLICY "Users can update own registration" ON registrations
    FOR UPDATE USING (auth.uid() = user_id);

-- Admin 可管理任何报名
CREATE POLICY "Admin can manage any registration" ON registrations
    FOR ALL USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- ========== payments ==========
-- 所有人可读
CREATE POLICY "Anyone can view payments" ON payments
    FOR SELECT USING (true);

-- 本人可标记付款
CREATE POLICY "Users can mark own payment" ON payments
    FOR UPDATE USING (auth.uid() = user_id);

-- Payer 可确认收款
CREATE POLICY "Payer can confirm payment" ON payments
    FOR UPDATE USING (
        auth.uid() IN (SELECT payer_id FROM games WHERE id = payments.game_id)
    );

-- Admin 可管理任何 payment
CREATE POLICY "Admin can manage any payment" ON payments
    FOR ALL USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- ========== scores ==========
-- 所有人可读
CREATE POLICY "Anyone can view scores" ON scores
    FOR SELECT USING (true);

-- Organizer 可录入/修改比分
CREATE POLICY "Organizer can manage scores" ON scores
    FOR ALL USING (
        auth.uid() IN (SELECT organizer_id FROM games WHERE id = game_id)
    );

-- Admin 可管理任何比分
CREATE POLICY "Admin can manage any score" ON scores
    FOR ALL USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );

-- ========== venues ==========
-- 所有人可读
CREATE POLICY "Anyone can view venues" ON venues
    FOR SELECT USING (true);

-- 只有 Admin 可管理场地
CREATE POLICY "Admin can manage venues" ON venues
    FOR ALL USING (
        EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    );
```

### 10.4 Storage Buckets

```
bucket: avatars/
    └── {user_id}.jpg          — 头像
    Policy: 公开读，本人写

bucket: payment-qr/
    └── {user_id}.png          — 个人收款 QR
    Policy: 公开读（任何人可以扫码付款），本人写
```

---

## 附录：开发优先级建议

| Phase | 内容 | 依赖 |
|-------|------|------|
| **Phase 1** | Supabase Auth（Login/Register/Logout/Session）+ 基础路由 | — |
| **Phase 2** | Profiles 表 + Profile Page（含 QR 上传） | Phase 1 |
| **Phase 3** | Home Page（公开浏览）+ Auth Guard | Phase 1 |
| **Phase 4** | Venues 表 + 创建比赛（选场地）+ Games 列表 | Phase 1, 2 |
| **Phase 5** | Registration（Join/Leave）+ cost 自动计算 | Phase 4 |
| **Phase 6** | Payment 系统（自标记 + Payer 确认）+ QR 展示 | Phase 2, 4 |
| **Phase 7** | Organizer 编辑/转让/取消比赛 | Phase 4, 5 |
| **Phase 8** | Stats 页面 + Scores 录入 | Phase 5 |
| **Phase 9** | Admin Dashboard + RLS 全部上线 | Phase 2, 4 |
| **Phase 10** | Edge Functions（自动 complete / 通知 / cost 重算）| Phase 4-6 |

---

*本文件待用户审核批准后再进入开发阶段。*
