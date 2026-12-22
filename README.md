# Popacraft

> **Popacraft（泡吧）** — 给 Minecraft 一个跨服务器的统一服务中心。
>
> 口号：**目前最好的 Minecraft，没有夸张。**

首期面向 Fabric，目标是把账号、社交、服务器发现与服主外链资源指引做成一个跨服务器的统一生态。

## 首期目标
- Minecraft **1.21.11 / Fabric**。
- Popa：统一账号、玩家资料、会话安全与服务器身份。Popas 奖励账本后续迭代。
- Tapa：好友、私聊与社交动态。
- Sipa：Web 门户。
- Pepa：服务器发现与服主外链资源指引。
- 未安装/未启用服务端组件时，客户端进入明确标注的受限模式。

## 仓库状态
当前 **Step 3：Popa 核心 API** 已完成主要代码与 D1 schema，CI 通过。Worker/D1 Free 环境已创建并用于后续 Step 4 集成部署；PR #2 仍为 Draft、未合并。

## 计划
见 [五步路线图](docs/ROADMAP.md)、[产品规格](docs/PRODUCT_SPEC.md) 与 [架构决策](docs/ARCHITECTURE.md)。

## 设计原则
1. 免费优先，但不把免费额度当作无限容量或 SLA。
2. 服务端明确授权：跨服资源、奖励、公告等功能必须由服主显式启用。
3. Popas 是不可提现、不可兑换现实价值的站内虚拟积分；账本可审计，不允许客户端自行改余额。
4. 最小化个人数据收集；不收集或保存 Microsoft 密码。
5. 所有跨服操作都要有权限、来源、限额、审计和防重放设计。
6. 先做可运行的最小闭环，再扩展市场、社交和美术体验。

## 技术方向
- Minecraft：Fabric 模组（客户端 + 可选服务端组件）。
- 后端：Cloudflare Workers。
- 结构化数据：Cloudflare D1。
- 文件托管：不使用 R2 或其他对象存储；头像由皮肤生成，服务器封面/资源包均为服主外链。
- 实时会话：评估 Durable Objects / WebSocket；不能把 D1 当实时消息总线。
- Web：Workers Static Assets 或独立前端，最终按首期部署验证决定。

## License
尚未决定。发布前需明确代码许可证、商标/品牌使用规则与第三方依赖许可。


## 当前外部配置门槛
- 邮件 outbox 已实现 AES-GCM 加密和 Resend 定时投递适配器；真实送达需 Resend API key 与已验证发件地址。
- Microsoft / Xbox / Minecraft Java PKCE 账号关联代码已实现；启用需注册 Microsoft 公共客户端并配置 Client ID。
- 不收集 Microsoft 密码，不存储第三方访问令牌。
- 不使用 R2，不自动升级付费计划，不自动合并 PR。
