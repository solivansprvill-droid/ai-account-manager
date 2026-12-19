# Windows 构建、签名与验收

## 无发布验证

在包含这些改动的分支运行 GitHub Actions → Release，**先不要勾选 publish**。请使用同一次构建的 `verified-installers-版本号` 与 `windows-smoke-版本号` 两份附件，按后者的 README.md 在隔离 Windows 环境测试。两个附件分开存放，验收脚本不随安装包公开发布。已公开的旧包不包含新代码，不能代替新构建验收。

常用本地检查（仓库根目录，Node 22+、Python 3.10+）：

```powershell
npm ci
npm run typecheck
npm test
npm run test:release
python -B -m unittest discover -s scripts/release -p test_check_site.py
python -B scripts/release/check_site.py --require-msi
```

- 需要 Bash 的工作流测试会探测 Git for Windows，找不到时设置 `GIT_BASH_PATH` 为 Git Bash 的完整路径，不要选择 WSL 启动器。
- 官网脚本比对四个静态下载链接与最新正式 Release，退出码 0=匹配、1=不匹配、2=网络或输入问题。可传 `--release-json latest.json --html site.html` 离线核对；前者取自 GitHub 仓库 `releases/latest` API。它不执行安装包，不检查运行时登录。
- 验收包只适用于同一次构建。重新生成：先执行 `python scripts/release/verify_installers.py release-assets`，确认该目录含可信构建生成的 `SHA256SUMS.txt`，再执行 `python scripts/release/build_windows_smoke.py release-assets windows-smoke`（目标目录必须不存在）。不能用从不明文件自行生成的摘要证明来源。

## 可选 Authenticode 签名

没有证书时，默认保留无签名构建并在流水线显示警告。配置强制签名后，缺证书、指纹不合法或验签失败都会阻止新构建上传；不要把 Tauri updater 的签名密钥当作 Windows 证书。

| GitHub Actions 设置 | 类型 | 值 |
| --- | --- | --- |
| WINDOWS_SIGNING_THUMBPRINT | Variable | 证书 SHA-1 指纹，40 位十六进制；仅用于选择证书 |
| WINDOWS_SIGNING_REQUIRED | Variable | 正式启用后设为 true，避免缺少指纹时意外退回无签名 |
| WINDOWS_PFX_BASE64 | Secret | 仅限允许导出的带私钥代码签名证书 PFX 的 Base64 |
| WINDOWS_PFX_PASSWORD | Secret | PFX 密码 |

只在受信任的仓库及受保护的发布分支配置签名，限制工作流修改权。不得把 PFX、密码或 Base64 写入源码、构建日志、聊天或附件。GitHub 托管 Windows 临时 runner 只在导入步骤读取这两个 Secret，临时文件随即删除；用户证书库随临时 runner 销毁。硬件 Key 和云签名服务不走 PFX 导入，需按服务商另接签名端。

本地使用已安装在当前用户个人证书库的证书，安装 PowerShell 7、含 SignTool 的 Windows SDK 和项目构建依赖。将上表两个 Variable 作为环境变量设置后，使用 `node scripts/tauri.cjs build --ci --target x86_64-pc-windows-msvc --bundles msi,nsis`。签名流程对暂存的 CLI 签名，通过 Tauri 配置对主程序和安装包签名，使用 SHA-256 和 RFC 3161 时间戳。CI 在上传前检查 EXE、MSI 以及 ZIP 内的主程序与 CLI；ZIP 本身仍用 SHA-256 核对。

可以单独校验生成的发布目录（需要设置签名指纹）：

```powershell
pwsh -File scripts/release/windows-signing.ps1 -Action Verify -Path release-assets -Arch x64
pwsh -File scripts/release/windows-signing.ps1 -Action Verify -Path release-assets -Arch arm64
```

参考：[Tauri Windows 签名](https://v2.tauri.app/distribute/sign/windows/) · [Microsoft SignTool](https://learn.microsoft.com/windows/win32/seccrypto/signtool) · [GitHub 托管 runner 环境变量](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)

## 真实账号验收（独立于离线沙箱）

离线沙箱禁网，不会验证登录。用经过验收的新构建，在单独的联网 Windows 测试用户或虚拟机中，由账号持有人操作正常的官方登录界面。不要使用日常工作资料或将凭据粘贴到报告。

| 步骤 | 预期 | 实测 |
| --- | --- | --- |
| 首次启动、设置 → 关于 → 更新记录 | 版本正确；本仓库条目出现下载按钮，上游条目不误链 | 未测 |
| 启动授权并取消，然后重新授权 | 取消不新增空账号，正常授权后只新增一条 | 未测 |
| 编辑标签、筛选、调整顺序 | 无须重启，列表与计数一致 | 未测 |
| 退出应用、重新打开 | 账号列表及标签保留，页面可用 | 未测 |
| 正常刷新一次，断网再恢复 | 失败可见、不会凭空清空账号，恢复后可以重试 | 未测 |
| 从本地列表移除测试记录并重启 | 列表与当前选择更新，旧记录不再出现 | 未测 |

记录系统版本、构建编号、平台、动作与通过/失败，不记录密码、验证码或完整登录链接。必要时在服务商账号页撤销测试授权。
