# AI 账号管理器｜离线 Windows 验收

这是验收工具，不是已通过的实机报告。它只检验随附 release.json 对应的原始发布件，不含安装包；改版、重签或重新编译后的包不会通过固定哈希检查。工具不会给原安装包补签，也不会测试账号登录。

## 开始

1. 在支持并已启用 [Windows Sandbox 的电脑](https://learn.microsoft.com/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install) 上解压工具。从同一次构建的 verified-installers 附件或[对应版本发布页](https://github.com/solivansprvill-droid/ai-account-manager/releases) 取得安装包，把要测的原包和 `SHA256SUMS.txt` 放在同一目录，例如 `D:\AAM\Packages`。不要在宿主运行安装包或 Guest.ps1。
2. 在工具目录打开 PowerShell。以下命令只校验材料、生成配置并复制选定包，不启动应用和安装器。默认输出目录为工具目录，必须可写。

    ```powershell
    .\Prepare.ps1 -PackageDirectory D:\AAM\Packages -Kind Exe
    ```

    可改为 `Msi`、`Portable`、`Arm64`。省略 `-Kind` 需备齐四个包；加 `-VerifyOnly` 只核对 SHA-256。若沙箱缺 WebView2，去 [微软 WebView2 官网](https://developer.microsoft.com/microsoft-edge/webview2/) 下载对应架构的 **Evergreen Standalone Installer**（不是联网引导程序），重新生成：

    ```powershell
    .\Prepare.ps1 -PackageDirectory D:\AAM\Packages -Kind Portable -WebViewInstaller D:\AAM\MicrosoftEdgeWebView2RuntimeInstallerX64.exe
    ```

    可选运行时需有有效的 Microsoft Corporation 签名，仅在沙箱缺少运行时时在沙箱内安装。主程序原始包通过固定摘要核对，**摘要不是发布者签名**。
3. 在新生成的 `AAM-版本号-xxxxxxxx` 子目录双击相应 `.wsb`。路径内含本机绝对地址，移动后请重新生成。x64 电脑使用 Exe、Msi、Portable；Arm64 需要原生 ARM64 Windows 沙箱。**一次只运行一个，关闭整个沙箱后再打开下一个。**
4. 脚本自动安装或解压、逐项校验清单内所有资源、启动主程序，检查窗口持续响应。看到主界面后，检查首页不是白屏、设置 → 关于显示该次构建的版本号。不要登录。切回沙箱的 PowerShell，确认正常才输入 `y`。脚本会关闭测试进程；对 EXE/MSI 自动卸载并检查主程序和卸载注册项不再存在。便携版检查没有新增安装注册项。卸载检查不代表用户数据已清空。
5. 记录最终屏幕。只有 `[PASS]` 算该包离线冒烟通过；`[PREPARED, NOT RUN]` 仅表示配置就绪，`BLOCKED` 是环境不满足，`[NOT PASSED]` 需检查具体报错。出现超时或失败，先记录报错再关闭沙箱，勿在同一实例继续。MSI 安装日志仅存在于沙箱的 `C:\AAMTest`，未映射任何可写宿主目录。

沙箱禁用网络、剪贴板、音视频输入、打印机和 vGPU。每份配置只向沙箱[只读映射](https://learn.microsoft.com/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file)独立输入目录，关闭时测试数据随沙箱销毁，不回传日志。不要在自动生成的输入目录中放置个人文件。

## 没有 Sandbox 时

使用具备图形界面的干净 Windows 虚拟机，先安装 WebView2、断网、拍快照，禁用宿主磁盘共享和剪贴板。只复制已验证的单个包。不要在虚拟机手动调用 Guest.ps1；它会拒绝非 Sandbox 环境。

- EXE/MSI：按默认流程安装 → 确认应用列表出现正确的版本号 → 启动，首页和设置正常 → 从托盘彻底退出 → 系统设置卸载 → 确认主程序和应用列表项消失。
- ZIP：完整解压，不在压缩包内直接运行；启动解压目录中的 `cockpit-tools.exe` → 检查首页、图标、关于页 → 退出并重新启动 → 确认未增加安装注册项。
- 每个包从同一干净快照重新开始，记录架构、操作系统版本、包名、日期、结果和错误原文。ARM64 请使用真实 ARM64 环境。

| 包 | 系统/架构 | 安装或解压 | 启动与界面 | 卸载或无注册项 | 结论/备注 |
|---|---|---|---|---|---|
| x64 EXE | | 未测 | 未测 | 未测 | |
| x64 MSI | | 未测 | 未测 | 未测 | |
| x64 ZIP | | 未测 | 未测 | 未测 | |
| ARM64 EXE | | 未测 | 未测 | 未测 | |
