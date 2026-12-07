---
title: "Tailwind的长处并非没有代价"
date: "2025-08-23"
updated: "2025-08-23"
slug: "space-y-4-de-yang-shi-wei-shen-me-bu-zai-ta-zi-ji-shen-shang"
description: "space-y-4 贴在父元素上，规则却落在子元素上。工具类省掉的那一半「选择器决策」，只是换了个地方生效。"
tags: ["Tailwind", "CSS", "前端"]
public: true
source: "未命名-20261110-2333"
---

> metadata:
> title: Tailwind的长处并非没有代价
> slug: space-y-4-de-yang-shi-wei-shen-me-bu-zai-ta-zi-ji-shen-shang
> date: 2025-08-23
> updated: 2025-08-23
> tags: Tailwind, CSS, 前端
> description: space-y-4 贴在父元素上，规则却落在子元素上。工具类省掉的那一半「选择器决策」，只是换了个地方生效。
> public: true

前两天给页面里一列卡片调间距，顺手在父容器上加了个 `space-y-4`。切回预览盯着看了十几秒，越看越不对劲：卡片之间的缝压根没动，反倒是别处多出了空隙。

我的第一反应是类名贴错层级了。删掉，改贴到每张卡片自己身上，卡片顶上倒是挤出了一截空白，可第一张卡片也跟着往下掉了一块。来回折腾了两趟，我才想起来去扒一下这个工具类到底编译出了什么 CSS——结果发现它压根没生成一条普通的单行声明。

## 剥开编译产物

拿最简单的结构试一下：

```html
<div class="space-y-4">
  <div class="card">一</div>
  <div class="card">二</div>
</div>
```

用 Tailwind v4 编译（`npx @tailwindcss/cli -i in.css -o out.css`），吐出来的东西长这样：

```css
.space-y-4 {
  :where(& > :not(:last-child)) {
    --tw-space-y-reverse: 0;
    margin-block-start: calc(calc(var(--spacing) * 4) * var(--tw-space-y-reverse));
    margin-block-end: calc(calc(var(--spacing) * 4) * calc(1 - var(--tw-space-y-reverse)));
  }
}
```

真正干活的藏在里层那句 `:where(& > :not(:last-child))` 里。`&` 指回 `.space-y-4` 自己，`> :not(:last-child)` 直接把主语换成了「除了最后一个以外的所有直接子元素」。

也就是说，margin 根本没写在父容器上，而是落在了每张卡片的下边。`--spacing` 默认 `0.25rem`，乘四就是 `1rem`，最后一张卡片被排除了所以没有。

<span class="hl-red-bg">你贴 class 的位置，和样式真正落下去的位置，完全可以是两个元素。</span>（我当时盯着 DevTools 里卡片自身的样式面板翻了半天，愣是没找着那条 margin 从哪冒出来的。）

## 「只影响当前元素」在这里破了功

顺藤摸瓜看一圈，Tailwind 里干这种「隔山打牛」的事的类还真不止一个。`divide-y` 是同一个模子刻出来的，也是贴在父容器上、去选除最后一个以外的直接子元素，只不过画的是边框；`group-hover` 扯得更远，样式改在后代身上，触发开关却挂在祖先那儿。

| 类名 | 贴在哪 | 命中谁 |
|---|---|---|
| `space-y-4` | 父元素 | 除最后一个以外的直接子元素 |
| `divide-y` | 父元素 | 同上，画边框 |
| `group-hover:underline` | 后代元素 | 后代元素，条件是祖先 hover |
| `sm:grid-cols-3` | 元素自己 | 元素自己，包在媒体查询里 |

Tailwind 文档里有一句很经典的卖点：「adding or removing a utility class to an element only ever affects that element」。这话拿来夸 `p-4`、`text-sm` 没毛病，可放在上面前三行，明显站不住脚。

<span class="hl-red">前三个类动的是这棵子树，而你盯着父元素那行 HTML 读半天，连一个 margin 字眼都看不见。</span>

## 省掉选择器之后，账单转去了哪

工具类确实帮我们省掉了自己写 `.card + .card` 的麻烦，可选择器决策并没有消失，只是被塞进了编译器，顺便把阅读和排查的成本转嫁给了写模板的人。

像 `p-4` 这种类，扫一眼就知道它在干嘛。`space-y-4` 的意思却有一半藏在 DOM 结构里——你得搞清楚父元素下面有几个直系孩子、谁排最后、中间有没有被人顺手多套了一层 `<div>`。只要模板里挪动了一个包裹标签，或者 `v-for` / `map` 里加了个条件渲染，`:not(:last-child)` 命中的就换了人。CSS 一行没动，页面自己歪了。等到真去排错，人的本能是先点开间距不对的那张卡片查样式，绕完两圈才想起来抬头看父元素。

翻到官方文档的 `margin` 页面，底下的 Limitations 段其实把丑话说在了前头：

> The space utilities are really just a shortcut for adding margin to all-but-the-last-item in a group, and aren't designed to handle complex cases like grids, layouts that wrap…

> …the space utilities are not designed to work together with the divide utilities.

一口气叠了这么多前提：必须是直接子元素、排除最后一个、普通流顺序、不管 grid、不管换行、还不能跟 `divide` 一起用。（名字起得这么无辜，只写了「垂直间距」四个字，限制条件倒能写满半页文档。）

<span class="hl-red-bg">名字描述的是意图，实现卡死的是条件，中间那段落差，全得靠读代码的人自己在脑子里补齐。</span>

## 什么时候划算，什么时候翻车

话说回来，如果页面里就摆着几张互不相干的静态卡片，间距调一次就定型，那写个 `space-y-4` 确实比手写 `.card + .card` 痛快，也省得给每个子元素重复挂 class，这笔买卖划算。

一旦卡片数量跟着后端数据动态变，它就开始掉链子了。列表空了，或者只剩一条数据时，`:not(:last-child)` 一个元素都选不中，卡片和底下的按钮直接贴成一团。<span class="hl-red">它只管子元素彼此之间，不管子元素和外头的距离。</span>

还有个容易漏掉的版本坑：上面看的是 Tailwind v4 的输出。v3 编译出来用的是相邻兄弟选择器（`~ :not([hidden])`），碰到条件渲染或者带 `hidden` 属性的节点，两个版本的表现压根不一样。（老项目升级 v4 时要是没留意这条，样式莫名其妙错位都不知道找谁说理。）

绕了这么一大圈回头看，代码其实一行没写错，类名我也没看漏，纯粹是自己顺着字面意思去理解了一条藏着结构假设的规则。真正把时间吃掉的，往往不是读懂一条 CSS，而是后知后觉地发现，你其实在读一段根本没写出来的 CSS。😑

![](/images/space-y-4-de-yang-shi-wei-shen-me-bu-zai-ta-zi-ji-shen-shang/6f1bdc82be.webp)

![](/images/space-y-4-de-yang-shi-wei-shen-me-bu-zai-ta-zi-ji-shen-shang/b1c64ef52e.webp)

![](/images/space-y-4-de-yang-shi-wei-shen-me-bu-zai-ta-zi-ji-shen-shang/6c974087ae.webp)
