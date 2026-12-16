# 星迹公开同行安装指南

[Codex](#codex) · [Claude Code](#claude-code) · [Cursor](#cursor) · [OpenCode](#opencode) · [CodeBuddy](#codebuddy) · [WorkBuddy](#workbuddy) · [Qoder](#qoder) · [Kimi Code](#kimi-code) · [Qwen Code](#qwen-code) · [TRAE](#trae) · [Cherry Studio](#cherry-studio) · [Skill](#skill)

**选择一个客户端，使用其中一种安装方式。** 已经安装星迹插件时，请跳过独立 MCP 配置，避免重复工具。客户端自身的订阅、登录、组织限制和信任提示仍然适用。

> 帮我看星迹上还在招人的队伍，优先找能容纳两个人的。列出路线、可同行日期、预算和余位。没填的项目就写待确认。

公开版只提供地点搜索 `destinations`、公开招募 `search_trips` 和详情 `trip_detail`。无需星迹账号。查询将通过 HTTPS 发往星迹，避免在关键词里包含手机号、证件或联系方式。[隐私说明](https://github.com/hoverhua/trackyourworld-tools/blob/main/PRIVACY.md)

**For other clients** choose Streamable HTTP, name the server `trackyourworld`, enter `https://api.trackyourworld.cn/mcp` and leave authentication empty. Ask “Find open trips on TrackYourWorld with room for two and check the dates of each stop.” The public server has three read-only tools. Choose one integration per client.

在[官方 MCP Registry](https://registry.modelcontextprotocol.io/?q=trackyourworld) 可核对服务名 `io.github.hoverhua/trackyourworld`、[服务版本及地址](https://registry.modelcontextprotocol.io/v0.1/servers/io.github.hoverhua%2Ftrackyourworld/versions/latest)。登记公开 MCP 与各客户端的官方插件市场审核相互独立。

## Codex

在终端添加星迹维护的[自定义市场](https://developers.openai.com/plugins/build/plugins#add-a-marketplace-from-the-cli)，然后安装公开版。

```sh
codex plugin marketplace add hoverhua/trackyourworld-tools
codex plugin add trackyourworld-public@trackyourworld
```

已有该来源时先运行 `codex plugin marketplace upgrade trackyourworld` 刷新。打开新会话试用。需要个人匹配或本地 CLI 时，参阅[完整版说明](https://github.com/hoverhua/trackyourworld-tools#在-codex-中使用)。

## Claude Code

在 Claude Code 2.1.275 及以上版本的对话里运行一条指令。

```text
/plugin install trackyourworld-public --marketplace hoverhua/trackyourworld-tools
```

也可以在终端使用以下两条命令。安装后在会话里使用 `/reload-plugins` 或重开会话，用 `/mcp` 检查连接。

```sh
claude plugin marketplace add hoverhua/trackyourworld-tools
claude plugin install trackyourworld-public@trackyourworld
```

## Cursor

[打开 Cursor 的 MCP 安装页](https://cursor.com/install-mcp?name=trackyourworld&config=eyJ1cmwiOiJodHRwczovL2FwaS50cmFja3lvdXJ3b3JsZC5jbi9tY3AifQ%3D%3D)。如果链接不可用，请将 [mcp.json](cursor/mcp.json) 中的 `trackyourworld` 合并到项目的 `.cursor/mcp.json` 下的 `mcpServers`，在 MCP 设置中确认启用。已有其他服务时保留原有条目。

```json
{
  "mcpServers": {
    "trackyourworld": { "url": "https://api.trackyourworld.cn/mcp" }
  }
}
```

用 Cursor CLI 时可运行 `agent mcp list-tools trackyourworld` 检查工具。支持插件市场的已登录客户端还可通过 `agent plugin marketplace add https://github.com/hoverhua/trackyourworld-tools.git` 添加插件来源，在客户端选择 `trackyourworld-public`。只配置了 MCP 的用户可另装 [Skill](#skill)。

## OpenCode

先运行 `opencode --version`。两个大版本的配置嵌套不同。

- **2.x** 在项目目录运行下列命令，或把 [v2 配置](opencode-v2/opencode.json) 合并至 `opencode.json` 的 `mcp.servers`。
- **1.x** 把 [v1 配置](opencode-v1/opencode.json) 合并至项目的 `opencode.json`，条目位于 `mcp.trackyourworld`。

```sh
opencode mcp add trackyourworld --url https://api.trackyourworld.cn/mcp
```

运行 `opencode mcp list` 确认连接。2.x 首次启动后台服务可能需要几秒。Skill 可放在项目的 `.opencode/skills/find-travel-companions/SKILL.md`。[2.x 说明](https://opencode.ai/docs/mcp-servers/) · [1.x 说明](https://opencode.ai/v1/docs/mcp-servers/)

## CodeBuddy

在腾讯 CodeBuddy CLI 中添加[第三方市场](https://www.codebuddy.cn/docs/cli/plugin-marketplaces)。

```sh
codebuddy plugin marketplace add hoverhua/trackyourworld-tools
codebuddy plugin install trackyourworld-public@trackyourworld
```

运行 `codebuddy plugin list` 查看启用状态。在只需要工具的环境里，可以改用 `codebuddy mcp add --transport http trackyourworld https://api.trackyourworld.cn/mcp`，再运行 `codebuddy mcp list`。

## WorkBuddy

支持[第三方市场](https://www.codebuddy.cn/docs/workbuddy/Plugins)的版本可在插件页面点加号，填入 `https://github.com/hoverhua/trackyourworld-tools`。如能看到 `trackyourworld-public`，核对来源后安装。若所在环境无法识别该来源，可在支持远程 MCP 的客户端使用本页开头的地址。

## Qoder

在 Qoder CLI 中添加市场并安装，或下载 [Qoder 专用 ZIP](https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-qoder-0.4.0.zip)，在支持导入的版本中选择「扩展 → 插件 → 添加插件 → 导入插件」。保留 ZIP 内的隐藏目录。

```sh
qodercli plugin marketplace add hoverhua/trackyourworld-tools
qodercli plugin install trackyourworld-public@trackyourworld
```

若只需要固定版本，也可以在终端直接从 ZIP 安装。

```sh
qodercli plugin install https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-qoder-0.4.0.zip
```

运行 `qodercli plugin list` 核对启用状态。需要单独配置 MCP 时，可改用 `qodercli mcp add --transport http trackyourworld https://api.trackyourworld.cn/mcp`。

## Kimi Code

在支持[插件](https://www.kimi.com/code/docs/kimi-code-cli/customization/plugins.html)的 Kimi Code CLI 对话里，打开星迹的自定义市场并选择「星迹公开同行」。

```text
/plugins marketplace https://raw.githubusercontent.com/hoverhua/trackyourworld-tools/main/clients/kimi/marketplace.json
```

也可以直接安装固定版本。

```text
/plugins install https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-kimi-0.4.0.zip
```

## Qwen Code

在终端安装[通义扩展](https://qwenlm.github.io/qwen-code-docs/en/users/extension/extension-releasing/)，按提示核对来源与权限。

```sh
qwen extensions install https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-qwen-0.4.0.zip
qwen mcp list
```

## TRAE

国内版可将下方[安装链接](https://docs.trae.cn/ide_mcp-server-install-links)完整复制到浏览器地址栏，允许启动 TRAE 后核对服务器地址。若浏览器拦截，请通过「MCP → 手动添加」合并 [mcp.json](trae/mcp.json)，或选择 HTTP 并输入本页开头的地址。

```text
trae-cn://trae.ai-ide/mcp-import?type=http&name=trackyourworld&config=eyJ1cmwiOiJodHRwczovL2FwaS50cmFja3lvdXJ3b3JsZC5jbi9tY3AifQ%3D%3D
```

## Cherry Studio

在 MCP 服务设置里新增服务器，名称填 `trackyourworld`，类型选 `Streamable HTTP`，URL 填 `https://api.trackyourworld.cn/mcp`，认证留空。保存、启用并为当前助手勾选。[字段对照](cherry-studio.json)供手工填写。

## Skill

仅在没有随插件安装 Skill 时使用。Skill 会提醒助手按站点日期、预算和余位核对候选，实际查询需要先连接星迹 MCP。

```sh
npx skills add hoverhua/trackyourworld-tools --skill find-travel-companions
```

也可下载 [Skill ZIP](https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/find-travel-companions-0.4.0.zip)，将解压出的 `find-travel-companions` 目录放进客户端支持的 `skills/` 目录。

## 手动安装与检查

[多客户端 ZIP](https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-clients-0.4.0.zip) 提供可单独拷贝的插件和配置。只合并所用客户端的文件。OpenCode、Cursor 和 TRAE 的模板包含点号开头的目录，可在文件管理器中开启显示隐藏文件。Codex 使用[专用 ZIP](https://github.com/hoverhua/trackyourworld-tools/releases/download/v0.4.0/trackyourworld-codex-plugin-0.4.0.zip)。手动安装后，公开查询仍需联网。

- 出现浏览器 HTTP 405 时，请改用 MCP 客户端连接。此服务使用 Streamable HTTP，客户端会发起协议握手。
- 搜不到队伍时，先让助手查询「皇后镇，国家 NZ」确认服务连通。再尝试扩大日期范围。有结果时核对详情里的逐站时间。
- 需要申请时，在星迹或小程序按标题和日期找到行程，由你本人核对分享内容并提交。插件无法申请、占位或代发联系方式。
- 如遇问题，请在 [Issues](https://github.com/hoverhua/trackyourworld-tools/issues) 提供客户端版本、安装方式和脱敏报错，省略个人行程和账号信息。
