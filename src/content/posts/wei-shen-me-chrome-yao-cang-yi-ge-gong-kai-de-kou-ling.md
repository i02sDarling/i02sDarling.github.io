---
title: "为什么 Chrome 要藏一个公开的口令"
date: "2025-01-22"
updated: "2025-01-22"
slug: "wei-shen-me-chrome-yao-cang-yi-ge-gong-kai-de-kou-ling"
description: "Chromium 2018 年因为博客传播换过一次 SSL 后门口令，又用 base64 包了一层，可下一行就是 atob。它挡住的从来不是读源码的人。"
tags: ["Chrome", "安全", "浏览器"]
public: true
source: "未命名"
---

> metadata:
> title: 为什么 Chrome 要藏一个公开的口令
> slug: wei-shen-me-chrome-yao-cang-yi-ge-gong-kai-de-kou-ling
> date: 2025-01-22
> updated: 2025-01-22
> tags: Chrome, 安全, 浏览器
> description: Chromium 2018 年因为博客传播换过一次 SSL 后门口令，又用 base64 包了一层，可下一行就是 atob。它挡住的从来不是读源码的人。
> public: true

![](/images/wei-shen-me-chrome-yao-cang-yi-ge-gong-kai-de-kou-ling/274865fe4a.webp)

Chrome 的证书错误页上压根没有输入框。

整屏泛红，写着「您的连接不是私密连接」，底下通常只放着「高级」和「继续前往」。但只要页面保持焦点，你什么按钮都不用碰，对着空白处直接盲敲 `thisisunsafe` 这十二个字符，页面就会自己跳进正常内容。全程没有回显，也没有光标，中间按错一个字母就得从头再数。

第一次看到这套操作，我脑子里蹦出来的居然是魂斗罗的 `↑ ↑ ↓ ↓ ← → ← → B A`。一个现代浏览器，为什么要在安全警告页里藏个作弊码？顺着 [Thomas Countz 那篇文章](https://thomascountz.com/2025/07/17/chromes-ssl-bypass-cheatcode) 去翻 Chromium 的提交历史，真正让我愣住的是 2018 年那次改动给出的理由：<span class="hl-red">它被换掉，纯粹是因为博客和社交媒体上写它的人太多了。</span>

## 十二年换了四次名字，最后套了层 base64

同一个绕过功能，十二年里换过四回口令：

| 时间 | 源码里的写法 | 字符数 | 有据可查的理由 |
|---|---|---|---|
| 2014-08-11 | `'danger'` | 6 | 无。Gerrit 只说是合并 `safe_browsing/` 与 `ssl/` 两套重复代码的副产物 |
| 2015 | `'badidea'` | 7 | 无 |
| 2018-01-03 | `'thisisnotsafe'` | 13 | 被博客和社媒传播得太广，轮换以防滥用 |
| 2018-01-10 | `window.atob('dGhpc2lzdW5zYWZl')` | 12 | 无。从改法看是混淆 |

四次变动里，唯一留下明确解释的是 2018 年 1 月 3 日的 Chromium Gerrit #843085：

> The security interstitial bypass keyword hasn't changed in two years and awareness of the bypass has been increased in blogs and social media. Rotate the keyword to help prevent misuse.

大意很直白：这个绕过关键词两年没换过了，最近博客和社媒上聊它的人越来越多，得轮换一下防止被滥用。

结果七天之后，1 月 10 日，代码又被改了一笔。新写法长这样：

```js
var BYPASS_SEQUENCE = window.atob('dGhpc2lzdW5zYWZl');
```

随手解一下：

```bash
$ echo dGhpc2lzdW5zYWZl | base64 -d
thisisunsafe
```

还是同一个意思，只是外面套了层 base64 的壳。

## 同一行解开的「秘密」，防的到底是谁

把这行代码拆开看，会发现一个挺好玩的错位：这本质上是**轮换**，压根算不上加密。

加密需要密钥，且密钥不能跟密文躺在同一个地方。base64 既没有密钥，`window.atob` 还在同一行当场把它解开，浏览器每次打开警告页都主动替你跑一遍解码。任何人打开 DevTools 扫一眼源码，明文就在眼皮底下。

那这层壳到底改变了什么？<span class="hl-red-bg">你用 grep 直接搜 `thisisunsafe` 搜不到了。</span>（当然，真想找的人搜 `atob` 或者 `BYPASS_SEQUENCE` 一样三秒定位，主打一个防君子不防源码。）

所以 2018 年那次改动真正干成的事，是让 2018 年 1 月之前所有博客里写死的老口令集体失效。按标准密钥轮换的剧本，新密钥得没人知道才算数；落在一个随网页下发、当场 `atob` 解开的字符串上，这个前提从第一天起就没成立过。算笔账很清楚：它把**发现成本**从零抬到了「开一下 DevTools」，把**利用成本**死死留在零。读源码的人三十秒都拦不住，倒是把三年前收藏过旧攻略的读者拦了个正着。

至于「别再被写进博客」这个念头，2018 年之后基本彻底落空——口令再也没变过，网上的科普帖倒是越写越多。

## 按钮等半秒，键盘零延迟，还有个活了十二年的错别字

继续往同一个文件里翻，会看到一段跟这个「秘密」画风完全拧巴的代码：

```js
const PROCEED_CLICKJACKING_DELAY = 500;
```

如果你老老实实去点页面上的「继续前往」按钮，从页面加载或重新聚焦开始，必须硬等 500 毫秒。按钮的点击处理里调了 `clickjackingDelayHasPassed()`，时间没到直接不发命令。

可旁边的键盘通道却长这样：

```js
if (keyPressState === BYPASS_SEQUENCE.length) {
  sendCommand(SecurityInterstitialCommandId.CMD_PROCEED);
  keyPressState = 0;
}
```

没有延迟，没有焦点校验，敲完第十二个字符直接放行。**同一个文件里，两条通往 `CMD_PROCEED` 的路，正门要等半秒，侧门零等待。**

那 500 毫秒防的是点击劫持——防止攻击者在页面上盖一层透明按钮骗人误点。这种靠「加摩擦」拦住冲动操作的思路，其实正是 2014 年 Google 研究 SSL 警告页时的正统方法。Felt 等人在 *Experimenting At Scale With Google Chrome's SSL Warning*（2014）的摘要里写得很清楚，他们重点考察的是「the use of imagery, extra steps before the user can proceed, and style choices」——全在界面层做摩擦，压根没提过把绕过入口藏起来。

藏口令既没增加操作难度，也没减少误点，只是让查资料的人多花半分钟；更讽刺的是，前门刚加上的 500 毫秒保护，顺手就被旁边这条零延迟的键盘通道抵消了。

文件里还有个小细节，比 base64 更能暴露这段代码在项目里的真实地位。`handleKeypress` 上面的注释从 2014 年躺到现在：

```js
/**
 * This allows errors to be skippped by typing a secret phrase into the page.
 * @param {string} e The key that was just pressed.
 */
```

`skippped`，多敲了一个 p。<span class="hl-red">这个拼写错误从 2014 年一路活到现在，中间熬过了三次口令轮换、一次 base64 改造，愣是没人顺手删掉那个 p。</span>

我重新拉了 Chromium `main` 分支上这份文件（`components/security_interstitials/core/browser/resources/interstitial_large.js`，13904 字节，blob `5f42174`）：`atob` 还在，注释还在，`skippped` 也稳稳地在。（看到这个多出来的 p 还活得好好的，我差点笑出声——一个号称担心被滥用的安全机制，对代码评审的吸引力大概跟它对攻击者的吸引力差不多。）

## 官方给的正门为什么没人走

其实就在 `atob` 上面两行，源码注释已经把官方态度摆明了：

```js
// HTTPS errors are serious and should not be ignored. For testing purposes,
// other approaches are both safer and have fewer side-effects.
// See https://goo.gl/ZcZixP for more details.
```

意思很明确：HTTPS 错误很严重，别直接忽略；真要搞测试，有更安全、副作用更小的路子。

点进那个链接，是一份叫 *Deprecating Powerful Features on Insecure Origins* 的文档，里面推荐的正规做法有两条：

- 开 `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
- 或者给浏览器加启动参数 `--unsafely-treat-insecure-origin-as-secure="http://example.com"`

这两条写给开发者看没毛病，落到日常使用上就太重了：改 flags 要重启浏览器，加启动参数得去改快捷方式。随便哪一步都比对着屏幕盲敲十二个字母麻烦得多。

结果就长出了一个很尴尬的三层结构：

| 路径 | 谁用 | 门槛 | 副作用 |
|---|---|---|---|
| 点「高级 → 继续前往」 | 所有人 | 低 | 只这一次 |
| 敲 `thisisunsafe` | 知道这件事的人 | 低（但要先知道） | 只这一次，无提示 |
| 改 flags / 启动参数 | 开发者 | 高 | 会话级，可审计 |

中间那行最别扭：它比页面上公开的按钮还省事，只是没人主动告诉你。**警告页真正想拦住的人，恰好是绕过门槛最低的那批人。**

当然也别把它神化了。它只对 Chromium 系浏览器里的 SSL interstitial 生效（同源构建的浏览器大多带着这份资源，改不改看各家心情），跳不过登录也跳不过付费墙，而且只放行当前这一次导航，下次进来照样红屏。想反悔的话，点地址栏的「不安全」再选「重新启用警告」就能恢复。唯一要注意的是别在别人电脑或者公共设备上随手敲——等于替下一个坐过来的人把唯一一道提醒给关了。

## 想自己试一遍的话

验证起来很快，不用自己搭环境：

1. 打开 `https://expired.badssl.com/`，一个专门放过期证书的测试站。
2. 看到红屏「您的连接不是私密连接」和错误码 `NET::ERR_CERT_DATE_INVALID` 时，**停手，别点「高级」，什么都别点**。（手一滑点了「继续前往」再敲，你测出来的就是普通按钮了。）
3. 保持页面焦点，直接盲敲 `thisisunsafe`（屏幕不会有任何变化）。
4. 敲完最后一个字母，页面会自动刷新出 `expired.badssl.com` 的正常内容，地址栏亮着「不安全」。

![](/images/wei-shen-me-chrome-yao-cang-yi-ge-gong-kai-de-kou-ling/3b50bee137.webp)

<!-- 图 2 | https://expired.badssl.com/ | 整屏红色警告，地址栏要露出「不安全」和锁图标 | 复现的起点，也是第 2 步的对照 -->
<!-- 录屏 1 | 复现 | 从地址栏出现红色警告开始，到页面内容加载完成 | 8 秒够，别把 DNS 等待和输入法录进去 -->

兜了一大圈回到最开始的疑问：Chrome 藏这个口令，藏的不是秘密，是门槛。它挡得住随手乱点的人、照着几年前老帖子敲旧词的人和键盘误触，挡不住看源码的人，更挡不住自动化脚本——`sendCommand` 压根不管那十二个字符是人手敲的还是 `dispatchEvent` 派发的。真要哪天把它当秘密守，靠的肯定得是把正式版里的测试逃生门直接拆掉，而不是包一层 `atob`。在那之前，每次「轮换关键词以防滥用」，顶多是让新写的那篇科普博客比旧的那篇更吃香一点。

关掉源码页面前，我又瞄了一眼那个活了十二年的 `skippped`，突然想起我自己站点页脚也挂过一句话：演示站只跑 http，从 https 跳过去提示「不安全」，这是正常的。当时写完还觉得自己挺贴心。现在回头想想，它跟 `thisisunsafe` 干的其实是同一件事——都是哄着人绕过一次真实的警告，只不过人家挂在浏览器源码里，我写在页脚里。
