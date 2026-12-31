# 验证与复现

测试只用于可丢弃的独立酒馆实例；模型调用使用本地 Mock，不得把端到端测试指向日常实例。

## 当前结果（2026-12-31）

| 检查 | 结果与范围 |
| --- | --- |
| `npm run check` | 运行模块语法通过 |
| `npm test` | 165/165：状态机、世界书事务、导入导出、模型版本、ECoT、请求证据、渲染调度 |
| `npm run test:ui-batch2` | 11 组专项通过：360/390/430/1280px，复制草稿／Planner 视野／嵌套试用返回／三模式单轮试用／失败取消／刷新与跨聊天组合；页面错误 0 |
| `npm run test:ui-batch1` | 12 组专项通过，360/390/430/1280px；106+ 条磁吸、版本草稿/复制/默认补建、全屏保留/放弃、位置映射、单次保存；页面错误 0 |
| `npm run test:ux03` | 原 UI 任务路径通过，302 条素材模拟触控、生成中编辑、光标/滚动保留、主题与诊断；页面错误 0 |
| `npm run test:creation` | 403 条素材、10 次本地 Mock 请求；ECoT、模型版本、历史恢复、审核/手动操作、提示词全屏与原自动保存；100 次无关设置通知没有页面渲染；页面错误 0 |

本轮实页宿主：官方 SillyTavern 1.19.1 / `82b64a45c`，独立数据目录。1.18.0 有既往兼容验证，本轮 UI 改动未重新运行该宿主；详见 [接口兼容](docs/compatibility.md)。

本轮逐项验收、组合排查及默认提示词迁移风险见 [第二批验收](docs/ui-batch2-validation.md)；第一批记录见 [创作库与编辑验收](docs/ui-batch1-validation.md)。

## 本地运行

插件目录执行：

```powershell
npm ci
npm run check
npm test
```

启动可丢弃的测试宿主并绑定开发插件后执行：

```powershell
$env:ST_TEST_URL='http://127.0.0.1:8063'
$env:ST_TEST_LABEL='1.19.1'
npm run test:ui-batch2
npm run test:ui-batch1
npm run test:ux03
npm run test:creation
```

四个脚本顺序执行，不能同时操作同一数据目录。专项会重建 `UI-Batch1-Fixture` 世界书，其他脚本也会改写各自的测试角色、配置和测试世界书。脚本位于 `tests/`，截图及结果位于 `test-results/`，均不打入用户安装包。

其他现有回归入口为 `test:ux02`、`test:round`、`test:guidance`、`test:assets`。各脚本使用的隔离端口与数据初始化应先阅读源码；旧阶段脚本保留为开发回归材料，不代表当前全部路径已经复跑。

## 本地安装包检查

```powershell
npm run package
npm run check:package
```

白名单仅包含运行文件、许可证、简明说明和长期维护文档；不包含历史交付报告、测试证据、个人配置、密钥或聊天。构建只写入 `dist/`，不会提交或上传。

## 验证边界

- 真实手机软键盘、安全区、地址栏伸缩和横竖屏尚未实机验证；短视口和模拟触控不能替代真机。
- 不承诺所有第三方主题、Provider、群聊工具循环和扩展组合兼容；本地 Mock 不代表真实模型质量。
- 装配快照、预计注入和最终请求是不同证据层级；没有逐素材来源映射时不声称实际注入成功。
- 跨客户端原生世界书写入没有服务器 CAS，仍可能存在最后写入窗口。
