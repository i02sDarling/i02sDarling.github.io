---
title: "Nuxt 3 初体验：四条不报错的坑"
date: "2024-06-14"
updated: "2026-11-13"
slug: "nuxt-3-chu-ti-yan-si-tiao-bu-bao-cuo-de-keng"
description: "2024 年 6 月第一次上手 Nuxt 3 撞到的四个坑：空白页、两次请求、动态路由卡死、跨请求状态泄漏，全都不抛错。"
tags: ["Nuxt", "Vue", "SSR", "数据获取"]
public: true
source: "未命名-20261109-2256"
---

> metadata:
> title: Nuxt 3 初体验：四条不报错的坑
> slug: nuxt-3-chu-ti-yan-si-tiao-bu-bao-cuo-de-keng
> date: 2024-06-14
> updated: 2026-11-13
> tags: Nuxt, Vue, SSR, 数据获取
> description: 2024 年 6 月第一次上手 Nuxt 3 撞到的四个坑：空白页、两次请求、动态路由卡死、跨请求状态泄漏，全都不抛错。
> public: true

2024 年 6 月，我第一次正经拿 Nuxt 3 搭项目。

`npx nuxi init` 跑完，三分钟页面就亮起来了，第一印象好得不行。目录约定确实省事：`pages/post/[id].vue` 往里一丢就是一条路由，`composables/` 里的函数自动导入，`server/api/` 写个文件就能当接口调。省下来的样板代码肉眼可见。

但真正把时间耗掉的，是后面连续撞上的四件事——**它们全都不抛错**。页面空白、接口发两遍、路由切了内容纹丝不动、并发串数据，dev server 一路绿灯，控制台干干净净。先把这四笔账摊在桌面上，后面一条条拆：

| 坑 | 会不会报错 | 发现难度 |
|---|---|---|
| 漏 `<NuxtPage />` | 3.10+ 有 warning | 低 |
| `$fetch` 两次请求 | 完全静默 | 中 |
| 动态路由不刷新 | 完全静默 | 高 |
| 模块级 `ref` 泄漏 | 完全静默 | 最高 |

## 空白页：入口没接上路由

第一个坑最直给：`pages/` 建好了，`app.vue` 也写了，浏览器一刷，白茫茫一片。

原因很朴素：`app.vue` 只是应用入口，它自己不会去挂载 `pages/` 里的路由组件。你得给路由留个落脚点，也就是 `<NuxtPage />`：

```vue
<!-- 这样写，pages/ 里的内容不会出现 -->
<template>
  <div>
    <NuxtWelcome />
  </div>
</template>
```

换成下面这样，页面才算接上：

```vue
<template>
  <div>
    <NuxtPage />
  </div>
</template>
```

顺嘴提一句，别手快写成 Vue Router 的 `<RouterView />`。`<NuxtPage />` 底层虽然包着 `RouterView`，但它还管着页面过渡、keep-alive 和 `useRoute()` 的路径同步——直接裸写 `RouterView`，后面很容易撞上「路由参数和页面对不上」的灵异现象。

从 Nuxt 3.10 开始，漏写这条至少会在终端打一句 warning（`Your project has pages but the <NuxtPage /> component has not been used`），早先版本干脆纯静默。<span class="hl-red">warning 不会中断渲染，所以页面上什么都没有，dev server 依然给你一行绿色的 ready。</span>（盯着绿色的 ready 和浏览器一片白发呆那十秒，真的会怀疑自己是不是进错了端口。）

排查倒快：Network 面板状态码 200，HTML 里能看到 `<div id="__nuxt">`，点开里面空的，八成就是入口没挂路由。

## 两次请求：`$fetch` 不认识 SSR

第二个坑比空白页阴多了：接口被调了两次，而且两次都稳稳返回 200。

```ts
const posts = await $fetch('/api/posts')
```

把这行直接扔进 `<script setup>`，服务端渲染生成 HTML 时它会跑一遍，等页面发到浏览器做 hydration（水合）时，脚本重新执行，它又跑一遍。`$fetch` 官方文档里其实把话撂得很直白：

> Using `$fetch` in components without wrapping it with `useAsyncData` causes fetching the data twice: initially on the server, then again on the client-side during hydration, because `$fetch` does not transfer state from the server to the client.

说穿了，<span class="hl-red">`$fetch` 只是 ofetch 挂了个全局别名，它压根不知道自己跑在 SSR 里。</span> 服务端拿回来的数据没地方往客户端传，浏览器醒过来一看手里空着，只能自己再发一次。

想打通服务端到客户端的通道，得用 `useFetch` 或 `useAsyncData`。它们会把服务端的结果序列化进 payload，客户端 hydration 时直接从 payload 拿，不再重复发请求：

```ts
// 一次
const { data } = await useFetch('/api/posts')

// 一次，但能塞任意逻辑
const { data } = await useAsyncData('posts', () => $fetch('/api/posts'))
```

验证五秒够了：打开 Vue DevTools 的 Payload 面板，数据躺在里头说明复用了；要是空的，切到 Network 面板就能抓到同一个接口出现两次。

另外记个小细节：`dedupe` 的默认值是 `'cancel'`。同一个 key 同时发出去两个请求，先发的那个会被直接掐掉。绝大多数时候这很省心，但如果你恰好指望两次请求都跑完，突然冒出个 `canceled` 别太意外。

## 动态路由：URL 变了，组件没重建

第三个坑最容易让人查错方向：从 `/post/1` 点进 `/post/2`，地址栏明明变了，页面内容纹丝不动。

回头看代码，挑不出半点毛病：

```ts
const route = useRoute()
const { data } = await useFetch(`/api/post/${route.params.id}`)
```

卡壳的地方在于，`/post/1` 和 `/post/2` 用的是**同一个页面组件**。Vue Router 碰到同组件换参数，默认复用现有实例，`setup()` 压根不会重跑——里面的 `useFetch` 自然也就没机会再执行。（我当时第一反应是去翻接口缓存，白白折腾了二十分钟，后来才拍大腿想起 Vue Router 的组件复用机制。）

要把数据拉活，直接把 URL 写成 getter 函数，交给 Nuxt 去 watch 就行：

```ts
const route = useRoute()
const { data } = await useFetch(() => `/api/post/${route.params.id}`)
```

传函数进去，Nuxt 会自动把 key 变成响应式的，路由参数一变立刻重新拉数据。

要是你希望整页干脆推倒重来，也可以给页面指定一个动态 key，逼着它重新挂载：

```ts
definePageMeta({
  key: route => route.fullPath,
})
```

两种写法差别很明确：传 getter 只重拉数据，组件里已有的局部状态留着；配 page key 等于整页重建，里面的 `ref` 全归零。<span class="hl-red-bg">参数变了但组件没重建——这才是数据不刷新的真正原因，跟缓存和接口都没关系。</span>

## 跨请求状态：本地永远复现不了

第四个坑最让人头皮发麻，因为你在本地开发机上怎么测都是好的。

想写个全局共享状态，写习惯纯前端 Vue 的人顺手就会这么来：

```ts
// composables/useCart.ts
import { ref } from 'vue'

export const cart = ref<string[]>([])
```

单机 `npm run dev`，就你一个人在浏览器里点点点，跑得比谁都顺。但真上了线，服务端是**一个常驻的 Node 进程**，模块顶层这行 `ref()` 只在进程启动时执行一次。用户 A 往购物车塞了东西，下一秒用户 B 请求页面，服务端渲染出来的 HTML 里可能直接带着 A 的数据。

`useState` 文档里的警告写得相当重：

> Never define `const state = ref()` outside of `<script setup>` or `setup()` function. Such state will be shared across all users visiting your website and can lead to memory leaks!

在 Nuxt 里，跨组件状态得换成 `useState`。它把数据挂在当前请求的 Nuxt 实例上，每个请求独立一份，服务端渲染完打包进 payload，客户端再接手水合：

```ts
export const useCart = () => useState<string[]>('cart', () => [])
```

写的时候留个心眼，第二个参数必须传**工厂函数** `() => []`，这样每次请求才会新造一个数组；要是图省事直接传个 `[]`，全进程还是共用同一个引用。

这条最坑的地方在于，<span class="hl-red-bg">单用户开发时它 100% 正常，只有并发请求打上来才会串数据</span>，等线上真出事才撞见，往往已经晚了。

## 版本核对与一点没踩透的边角

6 月 11 日 Nuxt 刚发了 3.12.0，主要动静是加了个 `future.compatibilityVersion: 4` 开关，让 3.x 用户提前试水 Nuxt 4 的变更。我让 agent 对着 3.12 的文档和 changelog 把这四条过了一遍，行为在 3.11 和 3.12 上完全一样。

<span class="hl-red">第四条我到现在也没找到什么顺手的本地复现法子</span>，只能靠「绝不在模块顶层放响应式状态」这条死规矩扛着。（当然，如果你项目配了 `ssr: false` 跑纯 SPA，它倒也不会炸——毕竟压根没服务端渲染；可只要哪天切回 SSR，这颗雷就准时响。）

另外还有个点我心里没完全落底：`useState` 的 key 是全局共享的。万一两个毫不相干的模块都偷懒写了 `useState('data', ...)`，按理说会拿到同一个 ref。文档只嘱咐「用唯一的 key」，没细写撞车后具体怎么表现，我这边还没专门建 demo 去测跨模块撞 key 的现场。

折腾完这一圈，回过头看 Nuxt 3，目录约定省事是真的省事，但上手真正费劲的地方不在「怎么写」，而在「它什么时候一声不吭地按另一套逻辑跑」。<span class="hl-red">框架不报错，不等于它按你的意思干活了</span>——页面空白、请求 200、进程健康，这三件事在 SSR 里完全可以同时成立 😑
