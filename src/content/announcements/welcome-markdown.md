---
id: welcome-markdown
title: 公告 Markdown 展示示例
publishedAt: 2026-11-16
summary: 演示前端 Markdown 模板与动态变量注入
---

# 欢迎使用公告能力

你好，**{{viewerName}}**。当前日期：`{{today}}`。

本页用于验证：

1. 前端仓库内的 Markdown 模板可直接嵌入公告页（内置示例）
2. 模板中缺失的数据可通过 `{{变量}}` 在运行时注入
3. 管理员可在页面中新建 / 编辑通知，内容保存在数据库，无需改前端文件
4. 管理员可控制哪些公告对普通用户隐藏

## 写法说明

- 日常通知请用页面「新建通知 / 编辑」，Markdown 存数据库
- 动态字段使用 Mustache 风格占位符，例如 `{{viewerName}}`
- 需要交互表格时，可使用组件短码（见下方）

## 嵌入图片

管理员在编辑器中点击「上传图片」，图片会存到后端，并自动插入类似：

`![示意图](./xxxx.png)`

相对路径会按通知 `id` 解析到 `/api/announcement-images/<id>/`。

本示例内置图仍使用前端静态绝对路径（兼容旧资源）：

![公告图片嵌入示意](/announcements/welcome-markdown/demo-layout.svg)

:::component BoltBaseTable:::

> 若上方短码渲染成功，会嵌入现有「螺栓基数表」组件。管理员可将本公告设为「不展示」，普通用户将看不到本条。
