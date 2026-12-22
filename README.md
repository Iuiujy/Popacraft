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
- Pepa：服务器发现、收藏、最近游玩与服主提供的外链资源指引。
- 未安装/未启用服务端组件时，客户端进入明确标注的受限模式。

## 仓库状态
当前处于 **Step 3 / Step 4 集成验收阶段**。Popa API、Tapa 社交 API、Sipa 门户、Pepa 目录和 Fabric 客户端入口已进入实现与 CI 验证。Cloudflare D1 与 Workers 已在 Free 资源范围内建立/部署；PR #2、PR #3 均保持 Draft，未自动合并。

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
- 文件托管：彻底不使用 R2 或其他对象存储；玩家头像由 Minecraft 皮肤生成，禁止自定义头像上传；服务器封面、资源和资源包只保存服主外链。
- 实时会话：评估 Durable Objects / WebSocket；不能把 D1 当实时消息总线。
- Web：Sipa 门户由同一 Worker 提供，API 与门户共用权限规则。

## 当前部署与外部配置
- Worker：`https://popacraft-api.2196525070.workers.dev`
- D1：Popacraft 主数据库；迁移 0001–0009 已应用，当前数据库约 428 KiB。
- Workers Free + D1 Free；没有升级付费计划，没有启用 R2。
- 邮件验证 outbox 已 AES-GCM 加密并有定时投递适配器；真实邮件送达仍需 Resend API key 与已验证发件地址。
- Microsoft / Xbox / Minecraft Java 授权流程已实现 PKCE 与账号绑定；正式启用仍需注册 Microsoft 公共客户端并配置 Client ID。

## License
尚未决定。发布前需明确代码许可证、商标/品牌使用规则与第三方依赖许可。
