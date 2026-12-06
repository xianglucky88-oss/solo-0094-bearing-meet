# 听波赛

无线电定向竞赛。玩家和电脑在同一时钟下各自行走，在发射窗口获取有误差的方向，依据观测扇区估计信标，再到现场确认。关窗听空和错站都会消耗比赛时间。场地公开，信标位置在验证前隐藏。

## 运行

使用 Node.js 20 或以上版本及现代浏览器。项目使用原生 JavaScript ES Modules，构建和静态服务只调用 Node.js 自带模块。可在 Linux 上离线运行。

```sh
npm run build
npm run check
npm start
```

打开 `http://127.0.0.1:4173`。端口可用 `PORT=4180 npm start` 调整。首页会自动载入完整示例，素材 JSON 可直接编辑，或者从本地导入。

操作区可选择台号、听测、移动、等待和现场确认。先看发射排班，在可听时刻取多处方位，再到候选格确认。逐轮回看列出实际生效的行动，赛况 JSON 可回导。

- 输入为 `version: 1` 的 JSON，包含场地种子、网格边长、比赛刻数、慢行及封闭坐标；赛况可附玩家指令序列。
- 输出包括竞赛地图、方位读数、首证计分及可回导赛况 JSON。
- `domain/` 负责领域运算和领域结果，`ui/` 负责页面交互及展示，`tools/` 用于构建、本地静态服务和生产工作流检查。

`npm run check` 使用仓库自带素材运行全部工作流。独立测试套件留待后续维护。单项检查命令和输入边界见 [PROJECT_SPEC.md](PROJECT_SPEC.md)。

## 室内共用发射机排班

`domain/broadcast.js` 单独实现题面中的共用发射机排班、临时静默公告、打断重播和原地连续守听：

- 报文固定连播两刻，区间按半开区间处理，完成刻可为有效期末或赛限；
- 排班按“完整报文数最多 → 申报次序优先保留 → 同次序完成更早”选择；
- 临时静默在 `announceAt` 刻才进入公开排班，已开始的报文遇到静默即作废，原申报有效期内可从头重播；
- 守听会话只在完整连续收到一份后记录一条方位，支持 `snapshot()` / `fromSnapshot()` 与 JSON 存档恢复；
- 题面两局及“第 1、3 刻存档后恢复”“守听三刻无方位”由 `tools/check-broadcast.js` 断言。

```sh
node tools/check-broadcast.js   # 运行两局题面和存档一致性断言
npm run test                    # node:test 入口
node tools/broadcast.js first   # 输出第一局排班与事件
node tools/broadcast.js second  # 输出第二局、动态静默与守听读数
```

`npm run check` 会在原有十个工作流检查后一并运行上述室内排班断言。
