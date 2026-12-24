# Swap File Recovery

A PixInsight script that turns the orphaned swap files (`.swp`) PixInsight leaves behind after a crash back into normal, openable XISF images — with a dialog instead of a command line.

## Features

- **Batch scan and recovery:** points at the swap directory, lists every recoverable state, groups them by view and recovers them in one go.
- **Newest state preselected:** the most recent state of each view is ticked by default, so the recovery is one click away.
- **Saved straight to XISF:** each state is read through PixInsight's own raw image reader and written as `<view>_<yyyyMMdd-HHmmss>.xisf`, with no bit-depth conversion.
- **Optional intermediate states:** `Select all` (`全选`) exports every stored state of every view, `Newest only` (`只留最新`) collapses back to one state per view.
- **Parallel-swap detection:** if the swap directory holds `-partNNN` slices, the script warns instead of writing corrupt files.
- **Non-destructive:** swap files are only read. Nothing in the swap directory is modified or deleted.
- **Chinese and English UI:** one file, one dialog. Switch the language from the drop-down in the top-right corner; the choice is remembered, and so are the last used directories. The switch itself is labelled in both languages, so it is readable whichever language you speak.

## Install through PixInsight's update system

1. Open **Resources → Updates → Manage Repositories…**
2. Add this repository URL:
```
https://raw.githubusercontent.com/AidenOvO/pixinsight-swap-recovery/main/updates/
```
3. Click **OK**, then open **Resources → Updates → Check for Updates…**
4. Select the package and apply the update. Restart PixInsight if prompted.
5. Launch the script from **Script → Utilities → Swap File Recovery**.

This repository is currently unsigned. PixInsight may display a security warning or require its unsigned-update/script setting to permit installation. Only install scripts from a source you trust.

## Manual installation

Download [`PISwapRecovery.js`](PISwapRecovery.js) — a single file with both the Chinese and the English dialog. In PixInsight, open **Script → Feature Scripts… → Add**, select the folder containing the JavaScript file, and confirm. The script is registered under **Script → Utilities → Swap File Recovery**.

## Use

1. After a crash, **copy the entire swap directory somewhere safe first**, and scan and recover from that copy. Swap files are removed when a view is closed normally or when PixInsight exits normally; the ones left behind by a crash stay in the directory, but if the swap directory is a system temporary folder, the operating system or cleanup tools may delete them — so keep a copy.
2. Launch **Swap File Recovery** from **Script → Utilities**.
3. Set the **swap directory** (its path is shown in **Edit → Global Preferences → Directories and Network → Swap storage directories**) and an empty **output directory**.
4. Check the preselection in the list — states are grouped by view, newest first, with the newest one already ticked.
5. Press **Recover** (`开始恢复`). Progress is printed to the console and each image is written to the chosen output directory. Existing files are never overwritten: every output name carries the timestamp of its state.
6. Open the recovered XISF files and carry on.

## What you can and cannot recover

| | |
|---|---|
| **Recovered** | The image data of a state just before one of your processes: full resolution, all channels, original bit depth (typically 32-bit float). |
| **Not recovered** | Processing history (History Explorer), masks, previews, STF, FITS keywords, astrometric solutions. A swap file holds image data only. |
| **Caveat** | Each swap file is the snapshot taken *before* an operation ran, so the very last process you applied is the one that is missing. Recovering the newest state per view therefore costs exactly that single step. |

## Notes

- Requires PixInsight **1.9.4 or later** (the script runs on the V8 script engine).
- Requires a **single swap directory**. With several swap directories or parallel swap enabled, PixInsight splits the data into `-partNNN.swp` slices that this script cannot reassemble — see [Related](#related).
- Do not work directly in the original directory. Swap files left behind by a crash are not removed by PixInsight automatically, but they can be wiped by system cleanup or disk tools; copy them out first and recover from the copy.
- In the Chinese interface the Script menu entry stays English: PixInsight's core parses `#feature-id` with the system code page, so a localized menu label would be displayed as garbage. Only the dialog is bilingual.
- Swap recovery is a rescue tool, not a backup strategy. Save projects at milestones, and consider ticking **Embedded Data → Processing history** when saving XISF so each image carries its own processing chain.

## Related

- **Parallel swap / multiple swap directories:** if your swap data is split into `-partNNN.swp` slices, this script cannot help. [`zakky2k/pixinsight-swap-recovery`](https://github.com/zakky2k/pixinsight-swap-recovery) is a standalone Python tool (3.9+, standard library only) that reassembles such slices into one XISF. It handles Float32 and UInt16 data with 1 or 3 channels, validates structure only, and reverse-engineers an undocumented layout — copy the swap directory first, and inspect every result in PixInsight before trusting it.

## Changelog

### 1.0.0

- Initial release: swap directory scan, per-view grouping, newest-state preselection, batch recovery to XISF, parallel-swap detection.
- One bilingual script: Chinese and English dialog, switched from a drop-down in the top-right corner.

## License

MIT — see [LICENSE](LICENSE).

## 中文说明

本脚本是 PixInsight 崩溃后的抢救工具：交换目录里残留的 `.swp` 其实就是 PixInsight 自己的 raw 图像数据，脚本把它交给 PixInsight 自带的读取器读成普通图像窗口，再直接另存为 XISF，全程图形界面操作，不需要命令行、不需要 Python。它会扫描交换目录、按视图分组、默认勾选每个视图最新的那个存点，一键批量导出；对 parallel swap 的分片文件只提示、不输出坏图，且**只读取不改动**交换文件。界面中英双语，右上角切换，语言和上次用的目录都会被记住。

### 安装

**方式一：走 PixInsight 的更新系统（推荐）**

1. 打开 **Resources → Updates → Manage Repositories…**
2. 把下面这个地址加进去，点 **OK**：
```
https://raw.githubusercontent.com/AidenOvO/pixinsight-swap-recovery/main/updates/
```
3. 打开 **Resources → Updates → Check for Updates…**，选中本更新包并应用；提示重启就重启。
4. 从 **Script → Utilities → Swap File Recovery** 启动。

本仓库目前未签名，PixInsight 可能弹出安全警告，或需要放开“允许未签名更新/脚本”的设置才能装。只安装你信任来源的脚本。

**方式二：手动安装**

下载 [`PISwapRecovery.js`](PISwapRecovery.js)（单文件，中英界面都在里面）。在 PI 里打开 **Script → Feature Scripts… → Add**，选中这个 js 所在的文件夹并确认，脚本就出现在 **Script → Utilities → Swap File Recovery** 下。

### 用法

1. **崩溃之后第一件事：把整个交换目录复制一份到别处**，扫描和恢复都在副本上做。交换文件只在视图正常关闭或 PI 正常退出时才被删除，崩溃留下的会一直躺在目录里；但如果交换目录设在系统临时文件夹，操作系统或清理工具可能把它清掉，所以先留一份底。
2. 从 **Script → Utilities** 启动 Swap File Recovery。
3. 填**交换目录**（路径见 **Edit → Global Preferences → Directories and Network → Swap storage directories**）和一个空的**输出目录**。
4. 看一眼列表：存点按视图分组、新的在上，每个视图最新的那个已默认勾好。
5. 按 **开始恢复**。进度打印到控制台，每张图写到输出目录，文件名是 `视图名_时间戳.xisf`，同名文件不会被覆盖。
6. 打开恢复出来的 XISF，继续处理。

### 能恢复什么、不能恢复什么

- **能拿回的**：某个存点在你某一步处理之前的图像本身——全分辨率、全部通道、原始位深（通常是 32 位浮点）。
- **拿不到的**：处理历史（History Explorer）、蒙版、预览、STF、FITS 关键字、解析解。交换文件里只有图像数据。
- **代价**：每个交换文件都是某一步操作**执行之前**的快照，所以你最后一步操作正好是丢掉的那一步；“每个视图只恢复最新存点”的代价恰好就是这一步。

### 注意事项

- 需要 PixInsight **1.9.4 或更高**（脚本跑在 V8 引擎上）。
- 只支持**单一交换目录**。配了多个交换目录或开了 parallel swap，PI 会把数据切成 `-partNNN.swp` 分片，本脚本无法重组——见下面的「分片怎么办」。
- 别在原目录上直接操作。崩溃留下的交换文件不会被 PI 自动删除，但可能被系统清理、磁盘工具清走；建议先复制出来，在副本上扫描和恢复。
- 中文界面下 Script 菜单那一项仍然是英文：PI 核心按系统代码页解析 `#feature-id`，本地化的菜单名会显示成乱码。只有对话框是双语的。
- 恢复是抢救手段，不是备份策略。关键节点记得存工程；存 XISF 时可以考虑勾上 **Embedded Data → Processing history**，让每张图自带处理链。

### 分片怎么办

如果交换数据已经被切成 `-partNNN.swp` 分片，本脚本处理不了。[`zakky2k/pixinsight-swap-recovery`](https://github.com/zakky2k/pixinsight-swap-recovery) 是一个独立的 Python 工具（3.9+，只用标准库），能把这些分片拼回一张 XISF：支持 Float32 和 UInt16、1 或 3 通道；但它只校验文件结构，且是基于未公开格式逆向的。用时先把交换目录复制一份，恢复结果务必在 PI 里肉眼检查。注意它的分片必须和主文件放在同一个文件夹里。

### 许可

MIT，见 [LICENSE](LICENSE)。
