# 发布检查

当前 manifest / npm 元数据为 **0.8.1**。本地存在尚未提交的编辑体验与性能改动；此清单不表示已经推送或发布。

1. 核对 `manifest.json`、`package.json`、`package-lock.json` 与 README 中的版本号；正式升版时同步调整。当前清理不自动改版本号。
2. 在插件目录运行 `npm run check`、`npm test`，涉及交互或工作流时运行对应隔离宿主回归，记录实际版本与未验证事项。入口与当前结果见 [TESTING.md](TESTING.md)。
3. 如需 ZIP，运行 `npm run package`、`npm run check:package`，确认运行依赖齐备，安装包不含历史交付记录、测试产物、个人配置、密钥或聊天。
4. 手工查看 `git status --short` 和准备提交的差异。已有忽略规则也匹配部分开发文档/测试，新文件应逐项加入，不能对未知文件执行宽泛的强制暂存。
5. 用户手动暂存后运行 `git --no-pager diff --cached`，确认仅包含本插件的源码、维护文档与确定要公开的合成测试。
6. 用户手动 commit / push；不执行强制推送，不改变账号、凭据或全局 Git 配置。

远程仓库：`https://github.com/KojiPan/SillyTavern-Spark-Planner`，当前分支 `main`。酒馆原生扩展安装直接使用仓库根目录的运行文件，无需 npm 构建。

真实手机键盘和所有第三方组合没有全面验证；用户恢复数据用的世界书/账户备份与旧开发安装包不同，不应作为工程垃圾删除。所有 Git 提交及公开发布由用户手动完成。
