# PixInsight Swap File Recovery

**Pull your images back out of PixInsight's swap files after a crash — one dialog, two clicks.**

When PixInsight dies mid-process, your pixel data is usually still on disk in the swap directory as `.swp` files. This script turns those files back into normal XISF images.

*English* · [中文说明](#中文说明)

---

## The problem

PixInsight keeps the pixel data of every undo step in **swap files** inside its swap directory. When the application crashes:

- the images in the workspace are gone, together with the whole processing history;
- the `.swp` files **cannot be opened** with `File > Open` — they are not XISF/FITS, they are an internal format;
- and PixInsight **deletes orphaned swap files when it starts**, so if you relaunch first, the data may be gone for good.

Anyone who has lost a three-hour deconvolution or a big drizzle integration to a crash knows how painful this is.

## How it works

A `.swp` file is not encrypted or proprietary in any complicated way: it is PixInsight's own **raw image format**, a small header (magic `rawimage`) followed by the pixel array, in the same 32-bit float layout the application uses in memory.

So the script simply hands each file to PixInsight's own raw reader (`Image.readRawFile`), opens the result as a normal image window and saves it as XISF. No external tools, no format guessing, no pixel conversion — the data comes back at full precision.

## What you get, what you don't

| | |
|---|---|
| ✅ **You get** | The pixel data of a state just before one of your processes — full resolution, all channels, 32-bit float (or whatever bit depth the view used). |
| ⚠️ **You get** | The state *before* the last process. Each swap file snapshots the image as it was before an operation ran, so the very last step you applied is the one that is missing. Pick the newest swap file per view and you lose only that step. |
| ❌ **You don't get** | Processing history (History Explorer), masks, previews, STF, FITS headers, astrometric solutions. Swap files store pixels only. |

## Requirements

- **PixInsight 1.9.4 or later** (the script uses the V8 script engine; `#engine v8`).
- **A single swap directory.** If you configured several swap directories / parallel swap, PixInsight splits the data into `-partNNN.swp` slices and this script cannot reassemble them — it will warn you instead of producing garbage.

## Install

1. Download one of the two scripts:

   | File | Dialog language |
   |---|---|
   | [`PISwapRecovery.js`](https://raw.githubusercontent.com/AidenOvO/pixinsight-swap-recovery/main/PISwapRecovery.js) | 中文 |
   | [`PISwapRecovery_en.js`](https://raw.githubusercontent.com/AidenOvO/pixinsight-swap-recovery/main/PISwapRecovery_en.js) | English |

2. Put it in any folder of your own, e.g. `D:\PI-Scripts\`.
3. In PixInsight: `Script → Feature Scripts… → Add`, select that folder, then close the dialog.
4. The tool is now in the menu: `Script → Utilities → Swap File Recovery`.

Nothing is written into the PixInsight installation directory, so no administrator rights are needed.

## Usage

> **First rule after a crash: copy the whole swap directory somewhere safe *before* restarting PixInsight.** PixInsight can purge orphaned swap files on startup.

1. `Script → Utilities → Swap File Recovery`.
2. Point **Swap directory** at your swap folder — you can see the path in `Edit → Global Preferences → Directories and Network → Swap storage directories`.
3. Point **Output directory** at an empty folder.
4. The table lists every state found, grouped by view, newest first. **The newest state of each view is preselected** — that is almost always what you want.
5. Press **Start recovery**. Progress is printed to the console; each image is saved as `<view>_<yyyyMMdd-HHmmss>.xisf`.
6. Open the recovered XISF files and continue where you left off.

Notes:

- Use **Newest only** to reset the selection to one state per view, **Select all** if you want every intermediate state as well.
- Recovering many large images costs RAM and disk; do it in small batches if you are short on either.
- The recovered windows are closed automatically after saving — the files are on disk, open them from there.

## Why the dialog language matters

PixInsight renders non-ASCII string literals in dialogs using the **system code page**, not UTF-8. That is why `PISwapRecovery_en.js` is deliberately pure ASCII, and why in the Chinese version the `#feature-id` / `#feature-info` pragmas (which the core parses and shows in the Script menu) stay English: a Chinese menu label shows up as garbage even when the dialog itself renders fine.

## Preventing this in the future

Swap recovery is a rescue tool, not a backup strategy. Worth setting up:

- **Save projects** (`.pxiproject`) at milestones — only a project keeps per-view history, masks, previews and workspaces.
- **XISF with embedded history**: in the `Save As` dialog tick `Embedded Data → Processing history` (or force it in `Format Explorer → XISF → Edit Preferences`), so every saved image carries its own processing chain.
- **PSM AutoSave** (`Auto-save period: 30 seconds` in the startup banner) keeps the process icons on your workspace, which is often enough to re-run the last few steps.

## Related

- For **parallel swap** slices there is a Python tool that can rebuild them: [zakky2k/pixinsight-swap-recovery](https://github.com/zakky2k/pixinsight-swap-recovery).
- Original community discussion of the technique: [Cloudy Nights thread](https://www.cloudynights.com/forums/topic/986109-sharing-script-i-used-to-recover-images-after-pixinsight-crashed/).

## License

MIT — see [LICENSE](LICENSE). Not affiliated with Pleiades Astrophoto; PixInsight is their trademark. Use at your own risk, and always keep a copy of the swap directory before experimenting.

---

## 中文说明

**崩溃后把图像从 PixInsight 的交换文件里救回来，一个对话框两次点击。**

### 它解决什么问题

PixInsight 会把每一步撤销状态对应的像素数据写进交换目录里的 `.swp` 文件。程序闪退之后：

- 工作区里的图没了，处理历史也一起没了；
- `.swp` 用 `File > Open` **打不开**，它不是 XISF 也不是 FITS，是内部格式；
- 而且 PixInsight **启动时会清掉孤儿交换文件**，先重开程序，数据可能就彻底没了。

熬了三小时的解卷积、跑完的大幅面 drizzle，一次闪退全丢，说的就是这个坑。

### 原理

`.swp` 没什么玄机：它就是 PixInsight 自己的 **raw 图像格式**，一个很小的文件头（魔数 `rawimage`）加后面的像素数组，布局和程序内存里完全一致。

所以脚本做的事很直接：把文件交给 PixInsight 自带的 raw 读取器（`Image.readRawFile`）读进一个普通图像窗口，再另存为 XISF。不转换位深、不猜格式，精度原样保留。

### 能拿到什么、拿不到什么

- **能拿到**：某一步操作之前的像素数据，完整分辨率、全通道、原样位深（通常是 32 位浮点）。
- **注意**：交换文件存的是「那次操作之前」的快照，所以**最后一步操作的影响会丢**。选每个视图最新的那个存点，就只损失这一步。
- **拿不到**：处理历史（History Explorer）、掩膜、预览、STF、FITS 头、解析解。交换文件里只有像素。

### 要求

- PixInsight **1.9.4 或更高**（脚本用 V8 引擎）。
- **只有一个交换目录**。如果配了多个交换目录 / parallel swap，数据会被拆成 `-partNNN.swp` 分片，本脚本无法拼回，会在界面上提示而不是输出垃圾文件。

### 安装

1. 下载 `PISwapRecovery.js`（中文界面）或 `PISwapRecovery_en.js`（英文界面）。
2. 放到你自己的任意文件夹，例如 `D:\PI-Scripts\`。
3. PixInsight 里 `Script → Feature Scripts… → Add`，选中这个文件夹，关掉对话框。
4. 菜单里就有：`Script → Utilities → Swap File Recovery`。

不会写入 PixInsight 安装目录，不需要管理员权限。

### 使用

> **闪退后的第一条规矩：先别重开 PixInsight，把整个交换目录复制一份到别处。**

1. `Script → Utilities → Swap File Recovery`。
2. 「交换目录」填你的 swap 目录——路径见 `Edit → Global Preferences → Directories and Network → Swap storage directories`。
3. 「恢复到目录」填一个空文件夹。
4. 表格按视图分组、最新的排最上面，**每个视图最新的存点已经默认勾好**。
5. 点「开始恢复」。进度在控制台里刷，每张图存成 `<视图名>_<时间戳>.xisf`。
6. 打开恢复出来的 XISF，接着干。

补充：「只留最新」把勾选还原成每个视图一个；「全选」连中间状态一起导出。大图一次别恢复太多，吃内存也吃磁盘。

### 以后怎么少踩这个坑

交换文件恢复是急救，不是备份方案。建议：

- 关键节点 **存工程**（`.pxiproject`），只有工程能保住每个视图的历史、掩膜、预览和工作区。
- 存 XISF 时勾上 `Embedded Data → Processing history`（或在 `Format Explorer → XISF → Edit Preferences` 里强制勾），历史就跟着文件走。
- **PSM AutoSave**（启动横幅里那个 30 秒）会把工作区的 process icon 存下来，重跑最后几步通常够用。

### 许可

MIT，见 [LICENSE](LICENSE)。与 Pleiades Astrophoto 无关，PixInsight 是其商标。动手前请务必先备份交换目录。
