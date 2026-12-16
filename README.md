# 星迹 TrackYourWorld

**找日期和路线都合适的旅行搭子。** 在 AI 客户端里查公开队伍，逐站核对时间、预算和余位。看公开招募免登录。个人匹配和计划管理使用你自己的星迹账号。

Find travel companions on TrackYourWorld. Check public trips, stop dates, budgets and availability with your AI assistant, MCP or the CLI. Public search needs no TrackYourWorld account.

[下载安装包](https://github.com/hoverhua/trackyourworld-tools/releases/latest) · [数据如何使用](https://github.com/hoverhua/trackyourworld-tools/blob/main/PRIVACY.md) · [帮助与支持](https://api.trackyourworld.cn/support) · [MIT](https://github.com/hoverhua/trackyourworld-tools/blob/main/LICENSE)

## 选择客户端

[多客户端安装指南 / Installation guide](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md) 提供可复制的命令、分版本配置和离线包。这里的插件市场由星迹在 GitHub 维护，添加来源后即可使用。

| 客户端 | 安装方式 |
| --- | --- |
| [Codex](#在-codex-中使用) | 自定义插件市场，可选公开版和完整版 |
| [Claude Code](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#claude-code) · [腾讯 CodeBuddy](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#codebuddy) · [Qoder](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#qoder) | 添加 GitHub 市场，安装星迹公开同行 |
| [Cursor](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#cursor) · [OpenCode](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#opencode) | 通过远程 MCP 查询，可加装找搭子 Skill |
| [Kimi Code](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#kimi-code) · [Qwen Code](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#qwen-code) | Kimi 自定义市场、插件 ZIP 或通义扩展 |
| [TRAE 国内版](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#trae) · [Cherry Studio](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#cherry-studio) · [WorkBuddy](https://github.com/hoverhua/trackyourworld-tools/blob/main/clients/README.md#workbuddy) | 连接公开 MCP 或添加第三方市场 |

只需工具时，可直接用 Streamable HTTP 连接 `https://api.trackyourworld.cn/mcp`。在 [官方 MCP Registry](https://registry.modelcontextprotocol.io/?q=trackyourworld) 搜索 `trackyourworld`，核对发布名 `io.github.hoverhua/trackyourworld`。客户端包与托管服务分别管理版本。同一客户端选一种方式即可。

## 在 Codex 中使用

**推荐先装星迹公开同行。** 如果有 Git 和支持 `codex plugin` 的 Codex CLI，运行以下两条命令。公开版包含找搭子 Skill，直接访问只读 MCP，不需要 Node.js 或星迹账号。

```sh
codex plugin marketplace add hoverhua/trackyourworld-tools
codex plugin add trackyourworld-public@trackyourworld
```

**需要个人匹配时选完整版。** 它也包含公开搜索，两个版本任选其一。完整版适用于 macOS 和 Linux，需要 Node.js 22.12+。插件已打包运行文件，无需另装 npm 依赖。已添加市场源时只运行第二条。

```sh
codex plugin marketplace add hoverhua/trackyourworld-tools
codex plugin add trackyourworld@trackyourworld
```

打开新对话，选择「星迹公开同行」或「星迹 TrackYourWorld」试试。最后一条示例需要完整版和登录。

> 星迹广场上有哪些队伍还在找搭子？按剩余名额列出路线和时间。

> 我下个月有两个人去南宁，找还有两个空位的队伍。帮我核对具体哪天到南宁，预算没填就标出来。

> 查我在星迹已发布的同行计划，只看同公司的旅伴匹配，先不要修改。

| 场景 | Skill | 能做什么 |
| --- | --- | --- |
| 没有账号，想先了解公开队伍 | `find-travel-companions` | 搜地点、查公开招募、核实每一站的日期 |
| 已登录，想找旅伴或管理计划 | `match-my-trip` | 查圈子和个人匹配，按明确要求发布、修改、暂停匹配计划 |

**找到队伍后**，按标题和日期在星迹「同行」或小程序广场打开行程，由本人确认要分享的名片内容并申请。收到邀请后按页面提示确认。插件不会替你递名片、分享社交账号、申请入队或占用名额。

<details>
<summary>从 ZIP 安装、检查状态和升级</summary>

下载发行版的 `trackyourworld-codex-plugin-0.4.0.zip`，在文件所在目录运行以下命令。保留解压后的目录作为本地插件源。

```sh
unzip trackyourworld-codex-plugin-0.4.0.zip -d trackyourworld-marketplace
codex plugin marketplace add "$PWD/trackyourworld-marketplace"
codex plugin add trackyourworld-public@trackyourworld
codex plugin list --marketplace trackyourworld
```

使用 GitHub 源时，可以运行 `codex plugin marketplace upgrade trackyourworld` 刷新，然后检查已安装的版本。如终端找不到子命令，请先检查 `codex plugin --help`。桌面版若找不到 Node.js，确保启动时的 PATH 包含 Node.js，或使用下文的通用 MCP 方式。

</details>

## 直接连接公开 MCP

只需要工具时，在 Codex CLI 运行一条命令即可。装过上面的插件无需重复添加。

```sh
codex mcp add trackyourworld --url https://api.trackyourworld.cn/mcp
```

其他支持 Streamable HTTP 的客户端也可以使用 `https://api.trackyourworld.cn/mcp`，无需提供密钥。它只提供 `destinations`、`search_trips` 和 `trip_detail`。在浏览器地址栏直接打开会返回 HTTP 405，请使用 MCP 客户端连接。

## CLI 和通用 MCP

只需要 Codex 插件的用户可以跳过这一节。需要命令行或其他 MCP 客户端时，在下载的工具包所在目录运行以下命令。

```sh
npm install --global --prefix "$HOME/.local" ./trackyourworld-tools-0.4.0.tgz
export PATH="$HOME/.local/bin:$PATH"
trackyourworld help
trackyourworld search-trips
trackyourworld destinations --q 皇后镇 --country NZ
trackyourworld search-trips --destination nz-queenstown --scope within --start 2027-04-01 --end 2027-04-05
```

用自己的日期替换示例。运行 `trackyourworld trip-detail --id 7` 时，把 7 换成上一步返回的 `groupId`。

- `destinations` 用 `--q` 查全球地名、别名或 ID，也可以只给 `--country` 两位国家代码。无参数调用保留旧版新西兰目录。
- `--scope within` 包含选定地点及下级地点，`exact` 只匹配行程中明确选定的一站。起止日期含当天，单日查询传两次相同日期。整团日期交集与逐站日期分开看。
- `search-trips --keyword 徒步` 在本页标题、地点名和路线说明内筛选。遇到 `hasMore: true` 时带上相同参数和 `--cursor` 后接 `nextCursor` 继续。关键词未命中当前页时，后面仍可能有结果。
- `hotspots --limit 5` 与 `events` 查询热点和活动。热点分数用于旅行灵感。

### 连接其他 MCP 客户端

运行 `command -v trackyourworld-mcp`，把下面的路径换成输出的绝对路径。使用标准输入输出的客户端可按以下格式配置。

```json
{
  "mcpServers": {
    "trackyourworld": {
      "command": "/absolute/path/to/trackyourworld-mcp"
    }
  }
}
```

本地 MCP 提供 13 个工具。游客找搭子使用 `destinations`、`search_trips`、`trip_detail`。另有 `hotspots`、`events`、`footprint_summary`。登录后可用 `account_status`、`verification_status`、`groups`、`plans`、`matches`。只有 `publish_plan` 和 `update_plan` 会写入匹配计划。

## 登录与个人匹配

在自己的终端运行 `trackyourworld login`，按提示输入邮箱和密码。只装了 Codex 插件时，可在对话中询问「检查星迹登录状态」，复制 `account_status` 给出的命令到自己的终端。**请勿把密码、验证码、令牌或身份材料发进对话。**

```sh
trackyourworld account-status
trackyourworld verification-status
trackyourworld groups --circle work
trackyourworld groups --circle school
trackyourworld plans
trackyourworld matches --scope company
trackyourworld matches --scope school
```

圈子招募按工作邮箱或校园邮箱及加入状态筛选。一对一匹配会核对双方的日期、地点、可见范围和有效认证。同校匹配还需要具备相应的学生认证资格，可通过 `verification-status` 确认。工作邮箱和学生认证的交互命令是 `verify-work-email` 与 `verify-school`。不指定匹配范围或传 `--scope public` 时，返回账号有权查看的全部匹配。

### 写入前核对

以下命令会**立即发布一对一匹配计划**，不会创建广场组队招募。可重复提供 `--segment` 添加行程。可见范围必填，支持 `public`、`company` 和 `school`。

```sh
trackyourworld publish-plan --segment nz-queenstown,2027-04-01,2027-04-06 \
  --currency CNY --budget-min 4000 --budget-max 6000 --visibility company
```

预算可省略，按每人全程的整数金额填写，支持 CNY、NZD、USD。双方都填同一币种时预算区间须重叠。缺少预算或币种不同时无法直接比较。

更新前先运行 `trackyourworld plans`。将下例的 ID 和更新时间换成返回值。

```sh
trackyourworld update-plan --id 42 --status paused \
  --expected-updated-at '2027-01-01T08:15:20.123Z'
```

MCP 的 `update_plan` 必须传入刚读取的 `expectedUpdatedAt`。修改行程会整体替换所有分段。清除预算用 `--clear-budget`。省略状态时计划会暂停匹配，继续匹配需传 `--status published`。修改或暂停可能撤回邀请。遇到版本冲突或网络超时，先查 `plans` 核对结果再决定是否重试。

## 足迹与隐私

`trackyourworld footprints "./旅行足迹.kmz"` 在本机统计 KML、KMZ 或星迹 JSON 的足迹数、去重地点数和已标注国家或地区数量，支持标准输入。输入和解压后 KML 上限均为 5 MiB。希望原始数据始终留在本机时请直接使用 CLI。MCP 的 `footprint_summary` 会接收 AI 客户端提供的文本。

联网命令默认访问 `https://api.trackyourworld.cn/api`。本机登录记录按 API 地址隔离，保存在 `$XDG_CONFIG_HOME/trackyourworld` 或 `~/.config/trackyourworld`，可用 `trackyourworld logout` 清除。自行部署兼容 API 时，可配置以 `/api` 结尾的 `TRACKYOURWORLD_API_BASE_URL`，仅本机回环地址可用 HTTP。进程环境中的 `TRACKYOURWORLD_TOKEN` 优先于本地会话，退出时还需在环境中移除该变量。

## 从源码构建和验证

```sh
npm ci
npm test
npm run pack:release
npm run check:clients
npm run check:plugin
```

打包使用系统的 `zip`。`check:clients` 使用 `unzip` 检查发行文件、目录结构和校验值。`check:plugin` 另需 Codex CLI，在临时用户目录里从 ZIP 安装并启动 MCP。两项检查都可追加 `-- --online` 联机验证公开查询。`check:plugin` 追加 `-- --github --online` 可改为从公开 GitHub 仓库安装。

运行 `npm run start:public` 可在 `http://127.0.0.1:3031/mcp` 测试无状态 Streamable HTTP 服务，只提供三个游客只读工具。该进程不需要登录或数据库。通过 `TRACKYOURWORLD_PUBLIC_API_BASE_URL` 配置数据源，`TRACKYOURWORLD_PUBLIC_HOST` 设置受信任的部署主机名。面向公网时需使用 HTTPS 反向代理。带 `directory-draft` 的 ZIP 是远程目录送审草稿，仅包含游客查询和对应 Skill，不能当作本地市场包安装。

## 许可与来源

本仓库代码采用 [MIT 许可](LICENSE)。插件内打包依赖的许可见 [第三方声明](https://github.com/hoverhua/trackyourworld-tools/blob/main/plugins/trackyourworld/runtime/THIRD-PARTY-NOTICES.txt)。许可范围不含服务中的用户内容。全球地点搜索的数据来源和变更说明随响应的 `attribution` 返回，包括 [GeoNames](https://www.geonames.org/) 和 [Wikidata](https://www.wikidata.org/)。
