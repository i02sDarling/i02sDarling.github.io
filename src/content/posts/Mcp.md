---
title: "MCP还是我们的优先选择吗"
date: "2026-02-08"
updated: "2026-02-08"
slug: "Mcp"
description: "同一件事在微软、Anthropic、Cloudflare 那里的统计互相打架；省 token 的地方不在换壳，在决定读多少。"
tags: ["AI", "MCP", "CLI", "Agent"]
public: true
source: "001"
---

> metadata:
> title: MCP还是我们的优先选择吗
> slug: Mcp
> date: 2026-02-08
> updated: 2026-02-08
> tags: AI, MCP, CLI, Agent
> description: 同一件事在微软、Anthropic、Cloudflare 那里的统计互相打架；省 token 的地方不在换壳，在决定读多少。
> public: true

今天本来只是让 opencode 帮我调研一套能长期跑下来的爬虫方案。需求很具体：主力用 MediaCrawler，新闻、政策原文、招标公告这类通用网页交给 Crawl4AI，碰到需要登录态的站点再临时挂浏览器。

结果它给出的建议里，冷不丁夹了一条跟爬虫本身没太大关系的备注：

> 一个反直觉但重要的点：微软自己在 playwright-mcp 的 README 里说——现代 coding agent 更偏好 CLI + skill 而不是 MCP，因为 CLI 调用更省 token；MCP 只在「需要持续保持浏览器状态」的长任务里才划算。

顺带还附了句合规提醒，说这类采集适合自己研究和小规模跑，批量商用和二次分发风险很高。不过让我盯着屏幕发呆的，是前面那条备注。在同一份方案里，它直接把「包成 skill，用 `uv run main.py` 跑脚本」排在了「上 playwright-mcp 走流程」前面。一个卖铲子的在自家门口劝你别买铲子，这事怎么看都得深挖一下。

## 为什么「CLI 更省」听起来特别有道理

我让 agent 别光甩结论，直接把 README 里「Playwright MCP vs Playwright CLI」那段原文贴出来：

> This package provides MCP interface into Playwright. If you are using a **coding agent**, you might benefit from using the [CLI+SKILLS](https://github.com/microsoft/playwright-cli) instead.
>
> **CLI**: Modern **coding agents** increasingly favor CLI–based workflows exposed as SKILLs over MCP because CLI invocations are more token-efficient: they avoid loading large tool schemas and verbose accessibility trees into the model context, allowing agents to act through concise, purpose-built commands.

第一遍扫过去，我差点漏掉三个限定词：**might**、**coding agent**、**token**。把这三个词补回句子里，微软的措辞其实克制得很——前提是你是个 coding agent，目标是省 token，那你「可能」更适合 CLI。

往下拆一层，MCP 的开销确实躲不开两笔固定的「接口税」。

第一笔叫 **schema 税**。MCP（Model Context Protocol）要把服务器上的能力注册成工具，模型才能按 JSON schema 调用。关键卡在「注册」这一步：说明书得先整个塞进上下文，页面还没打开，token 已经先扣掉一截。实测过 `@playwright/mcp` 0.0.83 的 25 个工具定义，按 `o200k_base` 算，常驻就要吃掉约 **3,747 tokens**（换 tokenizer 会有波动）。Anthropic 举的例子更夸张：GitHub 35 个工具约 26K，Slack 11 个工具约 21K，五个服务器凑齐 58 个工具，开局还没说一句话，**55K tokens** 就已经占上坑了。

第二笔是 **快照税**。accessibility tree 把网页压成带引用编号的文本树（比如 `button "提交" [ref=e15]`），比直接塞截图省，但终归是一整棵树，每动一下都得交一次流量税。同一份实测里，一张 50 行的订单表格，完整快照是 **6,583 tokens**。而且上下文是累加的，第三步读进来的树，走到第三十步还赖在窗口里。有人算过一笔账：30 步任务每步塞一份 6,583 tokens，光页面数据就能堆到 19 万 tokens，一个 200K 窗口直接撑满。

> 这里有个特别容易绕晕的地方：prompt caching 确实能让重复内容变便宜，但它**不会让内容不占地方**。缓存改的是账单价格，改不了窗口上限，两码事经常被混在一起讲。

那 CLI 是怎么绕开这两笔税的？让它实际跑一条命令就一眼看穿了：

```
> playwright-cli goto https://example.com
### Page
- Page URL: https://example.com/
- Page Title: Example Domain
### Snapshot
[Snapshot](.playwright-cli/page-2026-02-14T19-22-42-679Z.yml)
```

它吐回来的压根就是个磁盘路径。模型真要看内容，再去按需拿一小块就行：

- `playwright-cli find "Add to cart"`——在快照里搜，返回匹配节点加前后 3 行，手感很像 `grep -C`
- `playwright-cli snapshot --depth=4`——只截前四层，不够再往下钻
- `playwright-cli snapshot e34`——只看单个元素，不拉整页
- `--raw`——剥掉状态和生成代码，直接管道接给 `jq` 或 `diff`

所以它省下来的重点，在于**把页面状态从「上下文里的内容」降级成了「磁盘上的文件」**（毕竟命令本身的长度跟工具调用差不了多少）。东西落了盘，就能被寻址、被 grep、被直接扔掉，上下文里只留一个轻量指针。README 里那句 **「Token-efficient. Does not force page data into LLM.」** 挑词极准——决定权交回了模型手上。

裸 CLI 唯一别扭的是模型不知道怎么拼参数，微软用 skill 补了这一刀，而且做成三级展开：frontmatter 里的 `name` 和 `description` 常驻上下文（几十个 token），用来判断要不要触发；命中后再加载 `SKILL.md` 正文（`playwright-cli` 那份 493 行，约 15 KB）；真用到测试生成、trace、录屏或 mock 时，再去翻正文指过去的 `references/*.md`。

分工一下子就明朗了：**CLI 负责把数据留在外面，skill 负责把知识按需拿进来**。Anthropic 管这套叫 progressive disclosure，而 MCP 的默认接法正好反着来，开局就把整本说明书摊在桌上。

## 然后数据就开始互相打架了

看到这儿的时候，我其实已经差不多被说服了。结果手贱又去翻了几篇文章和几组复测统计，好家伙，各家数字直接掐起来了——而且掐架的方式比结论本身有意思得多。

传播最广的是 Playwright 团队 2026 年 2 月放出的那组对比：同一个任务，MCP 约 **114,000 tokens**，CLI 约 **26,800 tokens**，差出 4 倍多。

可往前翻到 2025 年 11 月，UI Verify 拿当时的版本（`@playwright/mcp` 0.0.84 / `@playwright/cli` 0.1.23）做了次对照，跑出来完全是另一副光景：

| 做法 | MCP | CLI |
|---|---|---|
| 每步都读整页 | 163,786 | 163,804 |
| 只读需要的那一点 | 445 | 465 |
| 先在 shell 里 grep 再读 | — | 246 |

第一行只差了 18 个 token。原因简单到好笑：那次测试里 agent 每一步都要看完整快照，CLI 老老实实把快照写进了磁盘，agent 转头又原封不动全读回了上下文（这波属于脱裤子放屁，文件落了盘但一点没少读）。换接口只挪动了约 5%，换读法直接挪动了约 **370 倍**。

还有两组更扎眼的反例：Outpost 的对比里，CLI 结束时上下文确实只有 MCP 的一半，但它跑了 42 轮，MCP 只跑了 15 轮，最后算账 CLI 花了 \$0.54，MCP 只花了 \$0.39；Dejo 在 19 个真实网站上跑完，CLI 烧掉 559K tokens，反而比 MCP 的 409K 高出一截，因为 CLI 平均要调 8.4 次工具，MCP 只要 6.5 次。

接口只能决定「单次交互搬多少数据」，管不了模型到底要来回折腾几轮。轮次一上去，输出 token、cache write 和每轮重复的系统提示全跟着涨，token 总量和最终账单根本两码事。

> 需要单独拎出来避个坑：不少二手文章把「CLI 比 MCP 省 4 倍」当成了铁律。按上面这些复测看，那更像是「特定任务、特定读法下的 4 倍」——方向没错，倍数千万别直接平移。

有意思的是，差不多同一时期，好几家都在各自的地盘上折腾同一件事。11 月 4 日 Anthropic 写 code execution with MCP，把一个 Google Drive 到 Salesforce 的流程从 150,000 tokens 压到 2,000（**-98.7%**）；11 月 24 日又发了 Tool Search Tool，58 个工具约 55K 改成按需拉 3–5 个定义，总量降到约 8.7K（**-85%**）；Cloudflare 的 Code Mode 在 2,500 个 endpoint 的 API 面上甚至喊到了 **99.9%**（顺带一提，外面经常把 98.7% 和 85% 拼成同一篇的数据来引，其实分别来自 11 月 4 日和 24 日两篇；而且 98.7% 是单个 workflow 案例，Cloudflare 那个 99.9% 也是极值，一般场景它报的是 81%）。

微软动的是浏览器这层，Anthropic 动的是协议接法，Cloudflare 动的是 API 面，绕来绕去指向的都是同一句话：<span class="hl-red">工具的定义和工具的返回，默认就不该整段穿过模型上下文。</span>

## 各自的地盘，README 后半句早就划好了

其实微软在 README 里留了后半句，只是大家转发的时候总爱截掉：

> MCP remains relevant for specialized agentic loops that benefit from persistent state, rich introspection, and iterative reasoning over page structure, such as exploratory automation, self-healing tests, or long-running autonomous workflows where maintaining continuous browser context outweighs token cost concerns.

翻成大白话，MCP 真正顺手的战场是「持续状态 + 反复盯着同一棵树」。像探索式自动化、自愈测试、长时间自己跑的自治流程，任务本身就要求 agent 赖在页面里改一点、看一眼、再接着改，这时候把整棵树留进上下文反而是刚需。

CLI 舒服的则是「打开、干完、关掉」。coding agent 正好卡在这个节奏上——上下文里本来就塞满了代码、测试和 diff，浏览器只是顺手借来验个结果，用完实在不该在历史里留一坨页面快照。

还有个很少被提、但一票否决的硬门槛：CLI 吃 shell 权限（skill 的 frontmatter 里明明白白挂着 `allowed-tools: Bash(playwright-cli:*)`），MCP 不需要。要是你的客户端压根没给 shell 权限，省不省 token 都白搭，MCP 就是唯一能跑的路子（等所有客户端都把沙箱 shell 权限统一起来，估计 GTA6 都发售了）。

绕回开头那个爬虫需求，这条分界线一下就亮堂了。MediaCrawler 对我来说就是典型的「打开、干完、关掉」，包成 skill 直接跑 `uv run main.py --platform xhs --type search --keywords xxx`，结果落到 `data/` 再转 CSV，模型压根不用看它内部怎么实现。至于必须带登录态的页面，挂个 chrome-devtools-mcp 或 playwright-mcp 调试一次流程就够了，真拿它去批量抓数据纯属自己跟 token 过不去。

这趟查下来，我倒不觉得谁把谁淘汰了。以后再决定一个能力该包成 MCP 还是 CLI + skill，我也懒得追哪个更潮，就盯死三件事：说明书有多厚（十个以内简单工具随便接）、单次返回有多重（一行文本跟一棵树或 10MB JSON 是两套设计）、以及需不需要跨调用维持状态。都小就怎么顺手怎么来，但凡有一项偏大，就得把「读多少」的开关交给 agent。

<span class="hl-red-bg">省 token 的地方不在换壳，在于把「要不要读、读多少」从默认动作变成一次显式决定。</span>页面数据可以留在文件里，工具说明可以压进 skill 里，中间结果可以丢进 shell 管道里，只要不穿过模型上下文，它几乎就不花钱。

当然，上面这堆实测数字全都绑死在具体版本上（比如 `@playwright/mcp` 0.0.84、`@playwright/cli` 0.1.23、Claude Code 2.1.316），工具换两代，倍率大概又得重写。README 里那个 `might`，是真的 `might`；记住为什么就行，几倍倒不必背下来。
