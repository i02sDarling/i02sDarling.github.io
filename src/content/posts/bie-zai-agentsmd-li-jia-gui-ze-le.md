---
title: "别在 AGENTS.md 里加规则了"
date: "2026-11-22"
updated: "2026-11-22"
slug: "bie-zai-agentsmd-li-jia-gui-ze-le"
description: "让 agent 少犯错的杠杆不在提示词里——把纠正变成检查、把选择从 API 里删掉，规则层永远是最后那一点。"
tags: ["AI 编程", "AGENTS.md", "代码质量"]
cover: "/images/bie-zai-agentsmd-li-jia-gui-ze-le/99d82cb566.webp"
public: true
breaks: true
source: "未命名-20261123-130512-397"
---

> metadata:
> title: 别在 AGENTS.md 里加规则了
> slug: bie-zai-agentsmd-li-jia-gui-ze-le
> date: 2026-11-22
> updated: 2026-11-22
> tags: AI 编程, AGENTS.md, 代码质量
> description: 让 agent 少犯错的杠杆不在提示词里——把纠正变成检查、把选择从 API 里删掉，规则层永远是最后那一点。
> cover: /images/bie-zai-agentsmd-li-jia-gui-ze-le/99d82cb566.webp
> public: true
> breaks: true

我的 `AGENTS.md` 很久没人管。每次 agent 犯错，我说「下次别这样」，它自己就往文件末尾补一条。

补了一年，里面躺着几十条「不要 xxx」，一条都没被执行过。

我刷到一篇量子位的[报道](https://www.qbitai.com/2026/11/511830.html)，标题起得很猛：《全网疯传！Grok 一姐教你如何月提交 3000 个 PR》。顺着找到[原始演讲](https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine)，讲的是 Lauren Tan（poteto），之前在 Cursor，现在在 Grok Bot，团队上个月合并了一万多个 PR，撤回率 0.5%。

这些数字我扫一眼就过了。让我停下来的是一个排序：她没讲怎么调提示词，也没讲换哪个模型，而是把「时间该往哪投」画成了一个倒金字塔。

## 倒金字塔

![](/images/bie-zai-agentsmd-li-jia-gui-ze-le/c1152e2bb2.webp)


面积从上到下递减，一根标着「cost」的箭头指向下面。这个形状本身就是结论：**最有效的手段是改代码让错误写不出来，最没效的是写一句话让 agent 别这么写。**

我那个没人管的 `AGENTS.md`，正好压在最底下那一层——而且它还在自己变长。

她还补了一个我没想到的角度：agent 的错误不是孤立的，是会被复制的。代码库里有一段临时补丁、一段废弃逻辑、一个反模式，下一个 agent 看到会以为「原来这个仓库是这么写的」，然后照着长。所以她说工程师越来越像园艺师——不是你写代码，是你在决定什么东西可以留在土里。

## 定时器

她给了一条时间线，比我读过的任何「AI 编程注意事项」都具体。

9 月 9 日，一个界面闪烁，agent 加了一行：

```js
// release later, in case it comes back
setTimeout(() => release(id), 0)
```

注释写得很合理，理由也给了：改根本原因会是个更大的改动。

10 月 3 日，这段代码被复制进一个共享模块。10 月 17 日，仓库里有 183 个定时器。

后果不是「代码难看」。反复创建销毁定时器触发大量 GC，用户感觉到的是卡顿。而且每个定时器旁边都有一句很合理的注释——**注释把「临时补丁」解释成了「有意设计」**，下一个 agent 看到的是「这里有惯例，大家都这么写」。

所以她干脆禁了大部分注释：7 月 31 日 65,824 条，演讲时 1,227 条。不到 2%。

<span class="hl-red-bg">注释不是写给未来的人看的提醒，是写给下一个 agent 的证据。</span>

这条我认。写注释的时候我在解释自己的处境；读注释的 agent 不知道那个处境，只看到「这里允许这么干」。

配套的动作是另一条曲线：从 7 月 1 日到 11 月 1 日，他们的 lint 规则从 7 条涨到 167 条。每被纠正一次，就换一条检查，而不是换一句叮嘱。

<span class="hl-red">真正贵的是你留在仓库里的例子，不是那句叮嘱。</span>

<!-- 图 1 | https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine | quick fixes considered harmful 那张幻灯片，Sep 9 / Oct 3 / Oct 17 三个方框 | 183 个定时器的时间线，以及那句「it would be a larger change」 -->

## 目录名

第二个例子更狠：他们不让 agent 有能力犯错。

Cursor 是 Electron 应用，agent 老把主进程代码 import 进渲染进程，长任务一多就卡。Grok Bot 的解法不是写文档提醒，是把目录名本身变成上下文：

```
electron-renderer/
electron-main/
shared/
```

两个顶层目录，名字就是说明。再用依赖图分析加 lint 规则禁止两边互相 import——**连类型都不行**，共享类型只能放 `shared/`。规则只有几行，但从此不用在 review 里想「这个文件属于哪边」。

React 的 `useEffect` 也一样。她的原话是 nuance tends to lead to slop，需要拿捏的 API 最后都是一坨。于是产品代码里直接禁用，只允许在框架自己的 API 内部用。她说这话的时候我笑了：这等于承认「我们知道这东西有用，但不信任使用它的人——包括 agent，也包括我们自己」。

<span class="hl-red">一劳永逸的规则，是让错误写法编译不过，而不是让人记住别这么写。</span>

## 验证

静态检查能挡住「写法错」，挡不住「做错了事」。所以她团队把审查的一大半挪到了验证环节。

做法很土但很聪明：给 agent 一个能跑起来的应用，再给它一张**功能地图**——像 sitemap，但是用户视角：有哪些功能、用户怎么走到这里、什么算它工作正常。然后把这些操作封成 CLI：

```
$ app aria-click --accessible-name "Settings"
$ app snapshot
$ app screenshot proof.png
```

Agent 自己点、自己看、自己截图当证据。这解决了一个特别真实的问题：你说「左边侧边栏下面那个东西」，它不知道你指哪个；有了功能地图，人和 agent 至少有同一套词。

再往上是形式化那一层：TLA+ 给跨设备通知建模，检查每个状态都守规矩；Lean 给虚拟列表的算法写证明，专门治闪烁和抖动；Bombadil 拿属性测试打 UI。这些听着遥远，但位置很清楚——当一次运行只能覆盖一种可能时，你得靠模型去覆盖其余的可能。

成本数据也诚实。Cindy Sridharan 在 5 月 15 日还在抱怨：好几个 AI 生成的 PR 带着隐蔽 bug 合进去了，修了几天。11 月 5 日她自己回来更新：**70% 的 token 花在验证补丁上，只有 20%~30% 花在生成。**

<span class="hl-red">写代码从来不是主要成本，信它才是。</span>

这条对我冲击最大。我一直默认「写」是主要开销，验证是收尾。实际上在能信任 agent 之后，比例整个翻过来了。

## 边界

这段是整篇里我最想抄下来的部分——它没把话说满。

- 0.5% 是**撤回率**，不是 bug 率。修在下一个 PR 里的 bug 不计入这个数。
- 她花了六个月才到「睡着的时候合代码」这一步。那张柱状图是结果，不是起点。
- 99% 禁注释是极端做法。他们的产品代码能这么干，因为团队一种语言、一个框架、一套规范。老项目、多人协作、强合规的地方照搬会出事。
- 形式化验证挑的是**能建模的东西**：状态机、算法。业务里那些「这个字段到底该不该给运营看」，TLA+ 帮不上。
- 还有一层没被明说：他们的产品是桌面客户端，有界面、能截图、能录屏、能让人一眼看出对不对。后端服务、数据管道、批处理任务，验证的形态完全不同。

<span class="hl-red">这套方法的前提不是「用 agent」，而是「你的系统可被观察」。</span>

## 我这边

回到开头那个文件。

我把里面「以后不要 xxx」的条目全删了——那些是 agent 自己写给自己看的，换一个上下文照样犯。留下的只剩三类：代码里读不出来的坑、能复现的事故、跑得起来的验证步骤。

删完顺手查了这个仓库的两个缺口：`tsconfig` 没开 `strict`，lint 只有两条规则。

<span class="hl-red-bg">我攒了一整年的规则，但真正能拦住错误的那两层基本是空的。</span>

顺序错了。正确顺序应该是：先开 strict，先把上一个 bug 写成测试，先把容易误用的 API 收紧，最后才回来写规则——而且写的时候默认它不会被遵守。

<!-- 图 2 | https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine | comments are liabilities 那张柱状图，65,824 对上 1,227 | 证明不是砍一半，是砍到 2% -->
<!-- 图 3 | https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine | runtime verification 那张，feature map 加三条 CLI 命令 | 功能地图长什么样，比文字描述清楚 -->

三条判断维度，留着以后自查：

1. 这个错，能不能让代码写不出来？
2. 写不出来做不到，能不能让检查跑出来？
3. 都做不到，才值得写一句话——而且写在最少、最显眼的那一版。

她演讲里还有一句我一直在想：以前一年看三个 PR，现在一天看三百个。多出来的不是工作量，是**你看代码时该看什么变了**——以前看逻辑对不对，现在看这段代码会不会被下一个 agent 当成榜样。

散场的时候她说「turn that slop into gold」，台下鼓掌。我关掉视频，把那个文件又翻了一遍，删掉三条。
