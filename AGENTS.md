# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# 项目状态怎么接续（给新开的对话看）

- 纯OTA应用：EAS Update + GitHub Actions，不走原生重新构建，永远不加需要原生编译的新依赖。
- 开发分支固定是 `claude/clever-einstein-4j55to`，push到这个分支会自动触发"EAS 自动发布更新" workflow。
- 2026-11-12 用户明确要求：App 功能完成测试后，直接通过上述发布分支发布到手机可试用的版本，并检查 EAS 发布结果；交付不能只停在代码提交、补丁或草稿 PR。她在手机里验收，不审查代码。
- 2026-11-12 用户明确要求：按没有开发经验来解释技术用途。能直接完成的配置由代理完成；必须由用户操作时，给具体页面链接、逐步入口、按钮、要填写的内容及预期结果，不只说“配置 OAuth / 配好环境”。
- 想知道项目做到哪一步：看 `git log --oneline -20`。每次提交的message都写了这轮改了什么、怎么真实验证的、发现并修了什么bug——不用把整个对话历史搬进新会话，读最近几条commit message基本就能接上。
- 需求文档的全文不在仓库里，在 Notion「📑 西米OS 需求文档」库（见下面「需求文档归档到 Notion」）；commit message 里没写细的需求去那里查。

# 验收纪律（每次写完代码都要做，不是可选项）

1. 先 `npx tsc --noEmit`，再 `rm -rf dist && npx expo export --platform web`（本地用web导出配合Playwright测；真正发布用 `--platform android`）。
2. 用 Playwright 真实点击/拖拽/滚动去走一遍功能，不能只读代码就说"应该没问题"。把需求里列出的验收点挨个对照，一条条确认过，能截图的截图留证。
3. 主动测边界情况（空状态、重叠数据、极短时长、多条并发写入等），不要等用户发现bug再修——历史上好几个真bug（滚轮选择器在web上不生效、拖拽排序并发读改写互相覆盖）都是靠这一步主动测出来的，光看代码看不出来。
4. 发现真bug自己诊断根因、自己改、改完重新验证，不要甩给用户。
5. 最后如实汇报：测了什么、发现并修了什么bug、最终验证结果、哪些东西在这个沙盒里测不了以及为什么（比如 `Alert.alert` 在react-native-web上完全不渲染，任何靠它做二次确认的删除/归档流程只能代码审查，测不了真实点击）。

# 需求文档归档到 Notion（每份都做，不用她提醒）

- 西米OS 的需求文档、改动清单、修复文档、验收报告：全文写在聊天里（手机能直接复制），同一轮里再存进 Notion「💓 2026 → 📑 西米OS 需求文档」库，一份一页。
- 名称写「YYYY-MM-DD｜标题」；类型、状态、模块、谁写的、版本都填上；正文最前面放她这次的原话（「她说的」）。
- 同一份文档改版就改同一页、版本号往上加；push 上线后把状态改成「已上线」，「提交」填提交号。
- 她直接发来的文档（她自己写的、GPT 写的）也存一份，「谁写的」选对。
- 文档不提交进这个仓库（仓库是公开的），只存 Notion。
- 要用 Notion 连接器。会话里没有 Notion 工具时，交付说明里写明「这份还没存进需求文档库」，下次有 Notion 的会话补上。
- 规则原文在 Notion「📐 系统规则」第 4 节，两边说法不一样时以那页为准。

# 在手机上直接改（DSH Go + 本机 Android 环境）

她日常在手机 App 里提需求，代理在这台手机上改代码、验证、发布，她只在手机里验收。

- 代码在 `~/ximi`（= 会话工作区的 `ximi/`），`node_modules` 已装好；分支、发布方式、验收纪律同上。
- 本机能跑的校验：`npx tsc --noEmit`、`npm test`（181 项）、`npx expo export --platform web`、`node tests/*-ui.mjs`。Playwright 的 Chromium 和系统库都装好了，直接跑，不用再 `playwright install`。
- 本机跑不了 `expo export --platform android`：`hermes-compiler` 只带 linux64 的 hermesc，手机是 aarch64，会报 `Syntax error: word unexpected (expecting ")")`。Hermes/Android 打包只在 GitHub Actions 里发生，所以 push 完必须盯 CI 结果，别把「本地 web 打包通过」当成发布成功。
- 推送凭据已存在本机（`~/.config/ximi/git-credentials`，权限 600，git 的 credential.helper 指向它），`git push origin claude/clever-einstein-4j55to` 就会触发自动发布；只有 `.md` 改动的 push 不会触发。
- 她在手机上确认：App「其他 → 版本信息 → 更新时间」= 这次更新的创建时间；「检查更新 → 现在重启」能拉到最新。
- 这台手机的会话没有 Notion 连接器：需求文档只能先全文写在聊天里，交付时注明「还没存进需求文档库」。
