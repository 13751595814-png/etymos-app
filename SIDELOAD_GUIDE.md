# Etymos — iPhone 16 侧载打包与安装指南（Sideloadly / AltStore）

本项目严格遵循 **Single Target（单主程序）** 侧载架构：
- 不捆绑 Widget / Live Activity 原生扩展，**仅占用 1 个 App ID**，彻底规避免费 Apple ID 每周 10 App ID 限额与 App Groups 签名失败问题。
- 词库与用户状态全本地持久化，并内置 **侧载数据保险箱**（一键导出/还原 `.json` 快照 + 可选 WebDAV 增量备份），防止 7 天重签过期或换签重装丢失进度。

---

## 一、 云端自动编译无签名 `.ipa`（Windows 无需 Mac）

仓库已内置 GitHub Actions 流水线：`.github/workflows/build-ios-ipa.yml`。

1. 将本目录推送到你的 GitHub 私有或公开仓库。
2. 在 GitHub 仓库页面点击 **Actions → Build iOS Unsigned IPA (Sideloadly / AltStore) → Run workflow**。
3. 流水线会在 `macos-15` 运行器上自动完成：
   - 同步词库离线包 `mobile/src/data/bundle/*.json`
   - 执行 `npx expo prebuild --platform ios --clean`
   - 安装 CocoaPods 并以 `CODE_SIGNING_ALLOWED=NO` 编译 Release `.app`
   - 打包产出 **`Etymos-iPhone16-Unsigned.ipa`**
4. 在本次构建的 **Artifacts** 区域下载 `Etymos-iPhone16-Unsigned-IPA.zip` 并解压得到 `.ipa`。

---

## 二、 使用 Sideloadly 安装到 iPhone 16（推荐 Windows）

1. 在 Windows 安装并打开 **Sideloadly**，用数据线连接 iPhone 16 并信任此电脑。
2. 在 iPhone 16 开启「设置 → 隐私与安全性 → 开发者模式」。
3. 将 `Etymos-iPhone16-Unsigned.ipa` 拖入 Sideloadly 左侧 IPA 框，输入你的 Apple ID。
4. 展开 **Advanced Options**：
   - 勾选 **Remove limitation on supported devices**（可选）
   - 勾选 **Enable File Sharing**（确保可在 iTunes / 文件 App 访问快照）
5. 点击 **Start** 完成签名与安装。
6. 在 iPhone 16 上进入「设置 → 通用 → VPN 与设备管理」信任你的开发者证书，即可桌面启动 **Etymos**。

---

## 三、 使用 AltStore / SideStore 安装与自动续签

1. 在 Windows 运行 AltServer 并在 iPhone 16 上安装好 AltStore / SideStore。
2. 将 `Etymos-iPhone16-Unsigned.ipa` 传至 iPhone 的「文件」App（通过 iCloud Drive 或数据线）。
3. 打开 AltStore / SideStore → **My Apps → 左上角 `+`** → 选择 `Etymos-iPhone16-Unsigned.ipa` 安装。
4. 只要在同一局域网（或 SideStore 本机 VPN）下，即可实现 7 天到期前一键续签。

---

## 四、 侧载防丢数据习惯（强烈建议）

- 每次重签前，在 App 底部进入 **配置（Profile）→ 侧载数据保险箱 → 一键导出快照**，保存到「文件 / iCloud Drive」。
- 若更换 Apple ID 或 Bundle ID 重装，打开新装的 Etymos → **从备份还原** 选中该 `.json` 文件即可无损找回全部记忆曲线、错题记录与 AI 缓存。

---

## 五、 本地启动伴随后端与 Web 预览（开发/联调）

```powershell
# 1. 启动后端服务（端口 8787）
npm.cmd --prefix backend run dev

# 2. 启动前端 Web 预览（自带 iPhone 16 393×852pt 模拟视口）
npm.cmd --prefix mobile run web
```
