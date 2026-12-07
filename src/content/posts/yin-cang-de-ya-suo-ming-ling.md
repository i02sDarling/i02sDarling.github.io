---
title: "隐藏的compact命令"
date: "2026-07-05"
updated: "2026-07-06"
slug: "yin-cang-de-ya-suo-ming-ling"
description: "`/compact` 不是用多了被禁用，是一行 disabled 判断加一次菜单过滤；你连它存在过都看不见。"
tags: ["OpenCode", "源码", "排错"]
public: true
source: "隐藏的压缩命令"
---

> metadata:
> title: 隐藏的compact命令
> slug: yin-cang-de-ya-suo-ming-ling
> date: 2026-07-05
> updated: 2026-07-06
> tags: OpenCode, 源码, 排错
> description: `/compact` 不是用多了被禁用，是一行 disabled 判断加一次菜单过滤；你连它存在过都看不见。
> public: true

前两天在 OpenCode 里跑长会话，上下文眼看要顶满，顺手在输入框敲了个 `/co` 想压缩一下，结果下拉菜单只弹出两项——`/connect` 和 `/reload`。扫了一眼右边的统计面板：消息数 80，助手消息 79，用户消息 0。

![](/images/yin-cang-de-ya-suo-ming-ling/a27bdc6766.webp)

当时第一反应挺直觉的：难道 `/compact` 压缩次数用超了，被系统禁掉了？🤔 毕竟一个常用命令凭空从列表里蒸发，最省脑子的解释就是触发了某种配额上限。

我顺手把截图丢给 AI 查了圈源码和 GitHub issue，结果翻出来的真相完全反过来了：<span class="hl-red-bg">不是 compact 用多了被禁用，是按钮置灰后被菜单滤掉了。</span>压根就不存在「压缩次数上限」这回事。

## 第一层：它没被禁用，是被菜单直接滤掉了

往客户端源码里看，注册 `session.compact` 这条命令时，挂了一行 `disabled` 判断（路径在 `packages/app/src/session/commands/use-session-commands.tsx`）：

```ts
sessionCommand({
  id: "session.compact",
  slash: "compact",
  disabled: !sessionID || visibleUserMessages().length === 0,
  ...
})
```

前半句 `!sessionID` 很好理解，连会话都没有自然压不了；真正动手的在后半句：`visibleUserMessages().length === 0`。它既不关心历史总共聊了多少条，也不关心你之前压过几次，只盯死一件事——当前这一页里，用户消息是不是 0 条。

紧接着，斜杠建议列表（`packages/app/src/composer/model.ts`）生成候选菜单时，会把 `disabled` 的项一刀切掉：

```ts
command.options.filter(
  (item) => !item.disabled && !item.id.startsWith("suggested.") && item.slash
)
```

两步一接，现象就闭环了：`session.compact` 触发 `disabled: true`，然后菜单 `filter` 把灰项直接踢出队列，你敲 `/co` 自然只剩 `/connect` 和 `/reload`。

| 命令 | 状态 | 你看到的结果 |
|---|---|---|
| `/connect` | 始终可用 | 在菜单里 |
| `/reload` | 始终可用 | 在菜单里 |
| `/compact` | `disabled: true` | 被 filter 掉，看不见 |

「置灰」和「隐藏」在体验上差太远了。置灰好歹留着一行灰色文字，告诉你这功能还在、只是眼下点不了；直接 filter 掉之后，你连它存在过都看不出来（这设计属实有点让人怀疑人生 😑）。

## 第二层：`visibleUserMessages()` 到底在数哪几条

光看函数名，很容易脑补成「整个会话里所有可见的用户消息」。其实差了一大截，它只数**已经加载到客户端当前窗口里**的那一小撮消息：

- 客户端不会一口气把整段历史全拉下来，默认只拉最近 **20 条**；时间线切成 compact 模式时拉 **40 条**，更早的得自己往上滚才会加载。
- 如果你之前用过 undo 暂存了 revert，所有 `id ≥ revertMessageID` 的消息还会被再筛掉一层。
- 它只认 `user` 角色，哪怕屏幕里塞满 assistant 和 tool 调用，计数依然纹丝不动。

所以「当前这一页里一条 user 消息都没有」完全合情合理。回头看开头那张截图，统计面板明明白白写着 **用户消息 0**，刚好踩中 `length === 0` 的机关。

顺带也能解释为什么会出现「79 条助手消息、0 条用户消息」这么诡异的配比：要么是上次压缩把唯一一轮对话收进了摘要，后面又连着跑了一大串纯 assistant / tool 调用；要么压根没压过，纯属单轮任务太长，几十次工具调用一路狂飙。单看截图没法断定是哪一种，但落到 `visibleUserMessages()` 眼里效果一模一样——都是 0。

## 第三层：为什么「用多了被禁用」传得这么像真的

这个误会能传开，其实因为它确实挨着一条真实的触发路径。

OpenCode 2.x 有一条改动（CHANGELOG #59020）：会话历史改成从「最近一次完成的 compaction」往后算。也就是说，压缩完之后你眼前加载出来的那段窗口，起点直接变成了压缩点。如果那次压缩刚好把唯一一轮用户提问整个收进了摘要，后面又全是模型自己调工具，那你刚加载进来的这一页里就真的找不出一条 `user` 消息了。

于是现象完美对上：你刚用过压缩，转头 `/compact` 就不见了。可 compaction 动的其实是「这一页里装了什么」，跟「允不允许你再压一次」隔着一层呢。归因跑偏了一格，听起来却严丝合缝。

反过来查服务端也能印证这点。如果真有次数配额，服务端肯定得拦你，但翻下来服务端只有两种拒绝：一种是 `compaction.unavailable: "Nothing to compact yet"`（压根没东西可总结，比如只剩 checkpoint 自己），另一种是 compaction 请求本身太大、实在缩不动了。官方文档甚至直接写了一句大白话：**Manual compaction always works**（手动压缩永远可用）。

> 需要单独标一下的疑似错误：「compact 用多了会被禁用」这个说法，和服务端实现以及官方文档直接冲突。现象是真的，但机制全靠客户端那一行 `disabled` 判断加一次菜单过滤，没必要把它圆成「某种意义上也算被禁」。

顺手也拆穿一个常见错觉：很多人发现敲 `/reload` 之后 `/compact` 又回来了，就以为「压缩次数被重置了」。其实 `/reload` 干的是让服务端重建、客户端数据层刷新、会话视图重新挂载，跟「切到 Changes 再切回 Session」本质上是同一类副作用——只不过把 `length === 0` 这道判断重新算了一遍，而新拉回来的窗口里刚好带进了 user 消息（要是指望它当万能解药，换个依然没 user 消息的窗口照样失灵）。

## 救法与版本边界

既然病根清楚了，救法按代价从轻到重排下来其实挺多：

| 做法 | 说明 |
|---|---|
| 切 tab（Session → Changes → 回 Session） | 最轻，官方 issue 里验证有效 |
| 切到别的会话再切回来 | 同上，本质是重新挂载视图 |
| 往上滚动加载更多历史 | 把 user 消息加载回来，条件不再是 0 |
| `/redo` | 如果暂存了 undo，先把 revert 清掉 |
| 直接调 API | `POST /api/session/{id}/compact` |
| 用 TUI | TUI 里有独立的 `/compact` 识别，不受这个判断影响 |

<span class="hl-red">只有一个动作千万别手快：菜单里没弹出 `/compact` 的时候，别直接敲回车发出去。</span>客户端不会把它当命令解析，而是原样当成一条普通聊天文本发给模型——不仅白烧一轮 token，这句干巴巴的 `/compact` 还会留在记录里污染上下文。

记一下这套排查对应的版本边界：我测的是 Desktop **2.2.6**，写这篇的时候 dev 分支里那行判断还在。GitHub 上的 issue **#51638**（Desktop/Web：`/compact` 从斜杠菜单消失）依然是 **open**，2.2.4 和 2.2.5 都有人复现过，后来的 #60841、#61246 都被标成重复关掉了。要真想根治，大概得把 `disabled` 条件从 `visibleUserMessages().length === 0` 挪成 `messages().length === 0`，或者干脆别拦着手动压缩。

以后在客户端里再碰到某个命令凭空蒸发，我多半先翻它的 `disabled` 条件，再看它数的是全量历史还是当前分页。至于 `/reload`——能救急，但别真把它当成修好了。
