# Bark API 速查

来源：[官方教程](https://bark.day.app/#/tutorial)（[原文 Markdown](https://bark.day.app/tutorial.md)）、[官方参数](https://bark.day.app/#/params)（[原文 Markdown](https://bark.day.app/params.md)）。以下 `BASE` 是服务器地址加设备 key，属于凭据；示例不含真实设备 key。

## 请求格式

- **推荐 JSON POST 到 `BASE`**：`Content-Type: application/json; charset=utf-8`，例如 `{"title":"备份","subtitle":"Dell","body":"验证完成\n详见日志","group":"运维"}`。表单 POST 到 `BASE` 也支持，字段名相同，须表单编码。
- **GET**：`/:key/:body`、`/:key/:title/:body`、`/:key/:title/:subtitle/:body`。分别编码每段路径；查询参数用标准 URL 编码，尤其是中文、换行、`/`、`&`、`+`、`#` 或嵌套链接。
- **POST `/push`**：JSON 请求体中加 `device_key`；多设备使用 `device_keys` 数组（仅 JSON，bark-server ≥2.1.9；公共服务每次最多 10 个）。不要把设备 key 写进项目样例。
- 官方教程也列出 MCP `/mcp/{key}`；不要因普通推送需求注册 MCP，尤其不要把真实 key 带进命令历史或 MCP 配置。

## 常用字段

- 内容：`title`、`subtitle`、`body`；`markdown` 优先于 `body`，支持基础 Markdown，通知内图片退化为链接。固定 `group` 便于按业务归类；`icon`、`image` 是图片 URL；`badge` 是设定角标，不是累加，`0` 还会清空通知中心里的 Bark 通知，勿作为默认值。
- 提醒：`level` 为 `active`（默认）、`timeSensitive`、`passive` 或 `critical`（需 iOS 授权）；`volume` 只用于 `critical`，范围 0–10。`sound` 指定铃声；`call: "1"` 请求重复响铃；`soundUrl` 要求 CAF、至多 30 秒且不超过 6 MB，下载失败回退到 `sound`/默认声音。默认普通通知，不擅自开启强提醒。
- 交互：`copy` 指定复制内容；`url` 指定点击跳转；`action` 支持 `alert` 或 `none`，`url` 优先。
- 历史：`isArchive: "1"` 保存，省略遵循 App 设置；`ttl` 按秒且只对保存的通知生效；字符串 `id` 可替换同一通知，要求 Bark ≥1.5.2 且 bark-server ≥2.2.5。`delete: "1"` 配合 `id` 删除，要求 App 允许后台刷新；只有明确要求才用。
- 加密：按[官方加密文档](https://bark.day.app/#/encryption)设置 `ciphertext` 和适用的 `iv`，不要把同一明文一起发。不要把 HTTPS 当作 Bark 端到端加密。

## 使用与验收

调用技能目录下脚本，用 stdin 输入请求 JSON，不把推送地址放命令行：

```sh
printf '%s\n' '{"title":"Bark 测试","body":"测试通知，不是告警","group":"运维"}' | python3 scripts/bark_send.py
```

`python3 scripts/bark_send.py --check` 只检查凭据，不发消息。实际推送需得到 HTTP 200 和响应 JSON `code: 200`；服务端接收与手机实际显示是两回事。新集成第一次发测试时标明来源，不伪造故障，不自动重复发送。HTTP 超时可能发生在服务端已接收之后；考虑重复的可能，不盲目重试。已有 GET 集成按其原有格式验证，无需换成 POST。
