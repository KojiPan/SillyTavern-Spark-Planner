# 1.18.0 / 1.19.x 兼容核对

## 0.3.0 新接口与复验（2026-11-24）

以下补充优先于原阶段一记录。官方 1.18.0 与 1.19.1 固定源码均已核对并在隔离宿主执行回归，最低版本仍为 1.18.0；没有针对未来所有版本作全面保证。

| 新依赖 | 官方源码与使用边界 |
| --- | --- |
| `ChatCompletionService.sendRequest` | 两版 `public/scripts/custom-request.js` 导出并由 getContext 提供；支持 secret_id、流式与 AbortSignal；经两版真实服务代理验证。 |
| `Generate('quiet',…,true)` / `GENERATE_AFTER_DATA` | 两版原生 dry-run 构造完整上下文并在返回前发出载荷；不提交消息、不发主模型请求；独立 Planner 复用该载荷。dry-run 跳过其他扩展生成拦截器。 |
| `CHAT_COMPLETION_SETTINGS_READY` | 两版已有；继承模式调整本次 Quiet 最终 max_tokens，finally 移除监听，不改变常规正文预算。 |
| `/api/secrets/read,write,rotate`、`readSecretState` | 两版 `src/endpoints/secrets.js` 与 `public/scripts/secrets.js` 支持多 Key ID；只使用脱敏清单与 secret ID，写后恢复原活动项，刷新原生脱敏状态。 |
| `/api/backends/chat-completions/status,generate` | 两版接受 Custom URL、secret_id；模型刷新、思考强度 include-body 与排除参数通过官方代理，无新增后端或外部密钥中转。 |
| `/api/worldinfo/get,edit`、`worldInfoCache`、`WORLDINFO_UPDATED` | 两版已有。对保存响应检查并同步官方缓存；缓存导出及服务端端点属版本相关边界，后续升级必须回归。原生保存未提供 CAS，不承诺跨客户端原子更新。 |
| `accountStorage` / `SillyTavern.libs.localforage,yaml` | 两版存在，分别用于备份作用域、本地备份与 Markdown YAML 解析；ZIP 编解码附带 fflate 0.8.3，无远程运行时依赖。 |

结果：两版均通过原生链路、独立流式代理、密钥隔离、UI CRUD、ZIP 回导、历史回用、取消/超时/刷新/聊天隔离，以及每版 40 组布局检查；单元测试 19/19。模型侧使用本地测试服务，无私人数据；商业提供商、真实手机和群聊工具组合仍未穷举，当前测试入口见源码仓库中的 `TESTING.md`。下文保留此前兼容调查的历史说明。

本次只放宽经验证的最低版本、修正诊断中的版本文案，并扩展测试及文档。没有改变工作流、UI 结构、条目数据格式、模型提示词或世界书条目配置。

## 官方基准

| 版本 | 固定源码提交 | 独立测试目录 |
| --- | --- | --- |
| [1.18.0 Release](https://github.com/SillyTavern/SillyTavern/releases/tag/1.18.0) | `51ad27fb86d39a3daca3adaa970375c9670c12df` | `work/spark-reference/runtime-1.18.0` |
| [1.19.1 Release](https://github.com/SillyTavern/SillyTavern/releases/tag/1.19.1) | `82b64a45c34facbc98ff4b9f33c067d3ccab6a17` | `work/spark-reference/runtime` |

本地原工作区虽声明 1.18.0，HEAD 是 `8172dcd0e`，晚于官方 1.18.0 tag。本次使用固定官方 tag，不将该工作区等同于 1.18.0 Release。测试实例只使用独立数据目录；没有修改原工作区核心源码、聊天、世界书或密钥。

## 实际依赖核对

| 依赖 | 官方 1.18.0 源码位置 | 与 1.19.1 对照及结论 |
| --- | --- | --- |
| `SillyTavern.getContext()` 设置、聊天元数据、保存与生成工具 | `public/scripts/st-context.js:getContext` | 插件使用的属性均已存在。1.19.1 新增的 `messageFormatter` 未被本插件使用。 |
| `generateQuietPrompt({quietPrompt, quietToLoud, skipWIAN, responseLength, forceChId})` | `public/script.js:3025` | 用 AST 提取函数比较，两个 tag 的实现文本相同；对象参数及主模型请求复用方式不变。 |
| manifest `generate_interceptor` / `runGenerationInterceptors` | `public/scripts/extensions.js:2015` | 实现相同，仍 await `(chat, contextSize, abort, type)`；通过 `abort(true)` 阻止外层请求，不抛异常后静默继续。 |
| 原生 `Generate` 顺序 | `public/script.js:4240,4505,4576,5259` | 先生成开始事件，提交玩家输入/处理 Regenerate，再执行拦截器，之后世界书扫描和请求。Quiet/Swipe/Regenerate 的调用路径在两版真实宿主验证。 |
| 原生模型请求 | `public/script.js:sendGenerationRequest`、`public/scripts/openai.js` | 插件没有自行构造模型 HTTP 请求。两版均走原生 Chat Completion `/api/backends/chat-completions/generate`，测试仅在网络边界模拟响应。 |
| `loadWorldInfo/saveWorldInfo` | `public/scripts/world-info.js:2036,4097` | 函数实现相同；从 getContext 使用，保留原有标记与稳定 UID。 |
| `createWorldInfoEntry/createNewWorldInfo/openWorldInfoEditor` | `public/scripts/world-info.js:4057,4336,5818` | 两版均导出且函数实现相同，无需改名或 fallback；测试探测三个导出并调用创建接口。打开编辑器函数存在，但未做完整交互回归。 |
| `WORLDINFO_ENTRIES_LOADED` 扫描数组 | `public/scripts/world-info.js:4492` | 两版都 await 发出 `{globalLore,characterLore,chatLore,personaLore}`，之后排序并克隆。本插件继续只调整当前扫描数组。 |
| 深度与真实 Outlet 注入 | `public/script.js:4615`；`public/scripts/world-info.js:world_info_position.outlet` | 1.18.0 已支持 outlet position=7，原生映射到 NONE 扩展提示；原生 `{{outlet::koji_cot}}` 消费者在两版测试中得到展开。 |
| Outlet 宏 | `public/scripts/macros/definitions/core-macros.js:450`、`public/scripts/macros.js` | 已存在于 1.18.0，未用普通文字模拟。测试采用宿主默认宏设置，未穷举所有宏引擎配置。 |
| 生命周期事件 | `public/scripts/events.js` | 插件使用的 `GENERATION_STARTED/ENDED/STOPPED`、`CHAT_CHANGED`、`MESSAGE_RECEIVED`、`WORLDINFO_ENTRIES_LOADED` 在两版均存在；events.js 在两 tag 之间无差异。 |
| 生成锁/取消与恢复 | `public/script.js:stopGeneration,activateSendButtons,deactivateSendButtons` | 三个函数实现相同；保留原有递归保护与 Regenerate 恢复逻辑。 |

固定源码：[1.18.0 script.js](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/script.js)、[st-context.js](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/st-context.js)、[extensions.js](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/extensions.js)、[world-info.js](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/world-info.js)、[events.js](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/events.js)。对应文件也与 1.19.1 tag 做了本地对照。

结论：没有发现现有插件依赖 1.19.x 才新增的接口，所以不增加无必要的版本分支或适配包装。世界书模块辅助函数仍属于官方导出但未纳入 getContext 的版本相关接口，风险与原设计相同。

## 验证顺序与边界

正式 manifest 原先仍为 1.19.1。先将相同运行时代码复制到独立 1.18.0 测试宿主，只在测试副本放宽版本门槛。官方 1.18.0 与 1.19.1 实际运行通过后，才把正式 manifest 改为 1.18.0，并对最终文件复验。未把仅改 manifest 作为兼容证据。

测试通过：真实扩展加载、所需 getContext 函数与事件探测、世界书模块导出、Planner 与正文两阶段、同一次原始输入、条目正文与发现注入、真实 Outlet 展开、禁用条目从目录排除、原生 Swipe 复用、手动继续、Regenerate 失败恢复、总开关关闭后的正常发送/Swipe/Regenerate、Planner 失败不发送正文。两版每次测试均为 10 次模拟模型请求，页面 JS 错误为 0。语法与 11 项逻辑测试也通过。

1.18.0 首轮真实宿主测试在新安装欢迎页超时，未进入模型请求；修正测试脚本的初始化等待后通过。最终文件复验还发现测试在 Regenerate 恢复数组后、宿主尚未完成异步重载时就发送下一条输入；改为等待恢复完成提示后再继续。两处修改仅作用于测试，不改变插件交互。

未确认：真实模型渠道与预设组合、真实手机浏览器、所有 1.19.x 补丁版、群聊/工具循环、流式取消和断流、并发标签编辑与持久化错误。兼容声明针对已核对的接口及已列出的版本/场景，不扩展为全面验证保证。

## 新入口的接口补充

独立面板新增使用两版 getContext 已提供的 `Popup` 与 `POPUP_TYPE.DISPLAY`，以及公开实例的 `show()`、`completeCancelled()`、`onClose` 和 DOM 字段 `dlg`。已核对官方 1.18.0/1.19.1 的 `public/scripts/popup.js`：本插件所用构造参数和生命周期均存在；1.19.1 对自定义输入 autofocus 的新增不涉及本插件。魔法棒采用两版官方 Gallery 在 `public/scripts/extensions/gallery/index.js:addGalleryWandButton` 中使用的 `#extensionsMenu` 扩展挂载点与通用菜单类，无需另设版本分支。

参考：[官方弹窗文档](https://docs.sillytavern.app/for-contributors/writing-extensions/#custom-popups)、[1.18.0 Popup](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/popup.js)、[1.18.0 Gallery](https://github.com/SillyTavern/SillyTavern/blob/1.18.0/public/scripts/extensions/gallery/index.js)。自己的弹窗 `dlg` 样式类及原生输入区选择器属于版本相关边界，后续升级需回归，未修改核心文件或原生模板。
## 2026-12-10：局域网 HTTP 非安全上下文兼容修复（本地未发布）

### 已确认根因

用户提供的 `installTextStats(text-stats.js:66)` → `installTextTools` → `renderPrompts` 堆栈与本插件源码完全对应。原 `installTextStats` 同步调用 `crypto.randomUUID()` 生成辅助 DOM ID。`randomUUID` 只在安全上下文提供；localhost 通常被浏览器视为可信来源，但电脑通过手机 LAN IP 的 HTTP 地址访问通常不属于安全上下文。参见 [randomUUID](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID)、[getRandomValues](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) 和 [Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API)。

初始化末尾是 `renderPrompts(); refreshBooks(); flow.recoverInterrupted(); renderPlan()`。Token 统计同步异常会跳过后续世界书列表刷新、中断记录恢复和首轮素材/创作包渲染；不应说所有点击事件都没绑定，因为多数事件在此之前已注册。创作库浏览包本身通过 `browse` → `render`/`applyFilter` 切换，没有直接 UUID 调用，但依赖首轮世界书/包状态和选项渲染。素材编辑通过 `editSkill` → `editDialog` → `installTextTools` 也会触发同一个故障；只读查看可绕过统计控件，因此可能表现为部分入口正常、编辑失败。

本地宿主原生 Popup 使用 `utils.uuidv4()`，已检查它在原生 `randomUUID` 不存在时有自己的回退；世界书 `createWorldInfoEntry` 使用整数 UID，没有直接调用该受限 API。本轮未修改这些宿主实现。

### 最小兼容边界

- 新增 `browser-compat.js`，不修改 `window.crypto` 或其他宿主全局。所有插件生产代码 UUID 调用统一使用 `newUuid`：原生 `randomUUID` 可用时优先使用；不存在或调用受限时用 `getRandomValues` 生成随机字节，并设置 v4 版本位和 RFC 变体位。没有 `Math.random` 降级；连安全随机数都不可用时明确报告不支持，不生成低质量资产 ID。
- 覆盖统计控件、Skill/版本/包/模块/模型标签/渠道的新建与复制、导入冲突重映射、聊天轮次/草稿/运行/证据 ID 和备份作用域。只影响新 ID 的生成，既有素材 ID、包归属、聊天元数据和历史快照不迁移、不重置。
- 所有复制入口统一经过 `writeClipboardText`：优先 Clipboard API，缺失/拒绝则尝试 `execCommand('copy')`。临时文本框放在当前打开的 dialog 内，避免模态弹窗令外层 body inert 导致复制失效；复制后移除临时节点并恢复焦点、输入选区和文本选区。
- 两种自动复制方式都受限时，`copyTextWithFeedback` 使用现有原生只读弹窗展示完整文本及“全选文本”，允许系统手动复制，不显示“复制成功”。涵盖两个素材目录、火花目录、指导、原始输出、装配快照、完整请求和运行诊断；不截断内容，不改写正文。
- 本插件没有直接使用 `crypto.subtle`、文件系统选择器、Service Worker 等其他安全上下文 API。Web Locks 已有缺失时的本页串行写入队列，本次仅加强 `locks.request` 的函数检查，保留原有并发冲突检查和备份语义。
- localhost、HTTPS、LAN HTTP 走同一功能入口，按 API 实际能力选择兼容路径；不要求 HTTPS，不更改浏览器安全策略。

### SCRIPT_TYPES 的归属边界

本插件源码没有 `SCRIPT_TYPES` 标识或对正则引擎的相关导入。本地宿主 `public/scripts/extensions/regex/index.js` 从 `engine.js` 导入它，当前本地 `engine.js` 确实导出了该常量。仅凭未带完整 URL 的报错短句，无法确认手机部署中究竟是哪个文件/版本不匹配；没有修改宿主或其他插件。若修复 UUID 后仍出现此错误，需要以控制台给出的请求 URL 和导入位置另行定位，不能把它当作火花 UUID 问题的同一个根因。

### 已执行验证与实际环境边界

- `npm run check`：运行时 JS 语法通过。
- `npm test`：135 项全部通过。新增 UUID 原生/缺失/受限、合法 v4 位/变体位、随机 ID 唯一性，以及模拟 `isSecureContext=false`、没有 `randomUUID` 时的完整文本工具栏、后续事件注册和编辑操作。
- 同样缺失 `randomUUID` 时，手动草稿/轮次/策略/执行记录及 Planner 回归通过。缺失 Web Locks 时的实际世界书读写 Mock 覆盖新增 ID、并发串行化、既有字段、失败/冲突保护和备份恢复。
- 剪贴板 Mock 覆盖正常安全上下文、无 Clipboard API、权限拒绝、无复制权限、无旧 API、完整长文本、dialog 内临时节点、清理及焦点/选区恢复。生产代码扫描回归禁止重新引入分散的 UUID/Clipboard 调用。
- 本地构建与依赖完整性检查应包含新的 `browser-compat.js`。测试不调用真实模型、不访问用户手机实例，也没有配置浏览器安全例外；模拟 API 缺失不等于三类设备已完成实机验收。
- 部署本地修复后，电脑 LAN HTTP 刷新页面，检查控制台不再出现本插件的 UUID 异常，再依次测试首次包列表、切换浏览包、已有 Skill 编辑/保存/取消、新建/复制素材和两个目录复制。手机 localhost 与电脑 localhost/HTTPS 应复测同样路径；复制受浏览器权限阻止时应显示完整的手动复制窗口。
