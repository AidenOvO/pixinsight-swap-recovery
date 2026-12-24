/*
 * PISwapRecovery.js —— PixInsight swap file (.swp) recovery / 交换文件恢复
 *
 * 作用 / What it does:
 *    扫描交换目录里的 .swp，按视图分组，默认只勾每个视图最新的存点，
 *    把它们读成图像并直接另存为 XISF。
 *    Scans the swap directory, groups states by view, preselects the newest
 *    state of every view and saves each one as XISF.
 *
 * 适用 / Requires: PixInsight 1.9.4+ (V8 runtime), single swap directory.
 * 局限 / Limit: pixels only - processing history, masks and FITS keywords
 *               are not stored inside swap files.
 *
 * 界面语言 / UI language: 顶部下拉框切换，选择会被记住。
 *                         Switched by the combo box at the top; the choice is
 *                         remembered between sessions.
 *
 * 编码注意：下面的 #feature-id / #feature-info 由 PI 核心按系统代码页解析，
 * 写成中文会在 Script 菜单里变乱码，所以这两条保持纯 ASCII 英文；
 * 对话框里的文字由 V8 按 UTF-8 读取，中英文都正常。
 */

#engine v8

#feature-id    PISwapRecovery : Utilities > Swap File Recovery
#feature-info  Recover image pixels from PixInsight swap files (.swp) left behind by a crash.<br/>\
Scans the swap directory, groups states by view, preselects the newest state<br/>\
of every view and saves each one as XISF. The image only: no processing<br/>\
history, masks or FITS keywords. Single swap directory only. Bilingual UI.<br/>\
Copyright &copy; 2026.

#include <pjsr/UndoFlag.jsh>

/* ======== 默认路径（界面里随时可改，不用改代码） ======== */
/* ======== Default paths (editable in the dialog, no code editing) ======== */
const DEFAULT_SWAP_DIR = "";
const DEFAULT_OUT_DIR  = "";
/* ======================================================================= */

/* 设置里保存的键名 / keys used to remember user choices */
const K_LANG = "PISwapRecovery/language";
const K_SWAP = "PISwapRecovery/swapDirectory";
const K_OUT  = "PISwapRecovery/outputDirectory";

/* ================= 界面文字表 / UI strings ================= */
const STR =
{
   zh:
   {
      title:        "交换文件恢复（.swp → XISF）",
      langLabel:    "语言 Language：",
      swapLabel:    "交换目录：",
      outLabel:     "恢复到目录：",
      swapTip:      "<p>PixInsight 的交换目录。位置见：<br/>"
                  + "Edit &gt; Global Preferences &gt; Directories and Network &gt; Swap storage directories</p>",
      outTip:       "<p>恢复出的 XISF 保存到这里，目录不存在会自动创建。</p>",
      pickSwapTip:  "<p>选择交换目录。</p>",
      pickOutTip:   "<p>选择输出目录。</p>",
      pickSwapCap:  "选择 PixInsight 交换目录",
      pickOutCap:   "选择恢复结果的保存目录",

      group:        "找到的存点",
      colView:      "视图",
      colState:     "存点",
      colTime:      "存点时间",
      colSize:      "大小",
      newest:       "最新",

      rescan:       "重新扫描",
      rescanTip:    "<p>重新读取交换目录。</p>",
      allBtn:       "全选",
      allTip:       "<p>勾选全部存点（同一张图的所有中间状态）。</p>",
      newestBtn:    "只留最新",
      newestTip:    "<p>每张图只保留最新的一个存点。</p>",
      resetBtn:     "恢复默认",
      resetTip:     "<p>把两个目录和列宽都恢复成默认值。语言选择不受影响。</p>",
      runBtn:       "开始恢复",
      runTip:       "<p>读取勾选的存点，保存为 XISF。</p>",
      closeBtn:     "关闭",
      hint:         "说明：存点越靠上越新；恢复出来的是「最后一次操作之前」的那张图本身——"
                  + "只有图像，没有处理历史、蒙版和参数记录。",

      stScanning:   "正在扫描…",
      stNoDir:      "请先填写交换目录。",
      stMissing:    "目录不存在：%1",
      stEmpty:      "这个目录里没有 .swp 文件。注意 PI 重启时可能会清掉上次崩溃留下的孤儿"
                  + "交换文件，闪退后请先把目录整份复制出来。",
      stFound:      "共 %1 个视图、%2 个存点；已勾选每个视图最新的一个。",
      stFoundNoSel: "共 %1 个视图、%2 个存点；当前没有勾选任何存点。",
      stSelected:   "已勾选 %1 个存点（共 %2 个）",
      stPartFound:  "　注意：还有 %1 个分片文件（-partNNN），说明开了 parallel swap，本脚本处理不了。",
      stPartSel:    "　注意：检测到 %1 个 parallel swap 分片，本脚本处理不了。",

      msgTitle:     "交换文件恢复",
      msgNoSel:     "还没有勾选任何存点。",
      msgNoOut:     "请先填写输出目录。",
      msgCantCreate: "无法创建输出目录：\n%1\n\n%2",

      logHeader:    "=== 交换文件恢复 ===",
      logOut:       "输出目录: %1",
      logTodo:      "待恢复: %1 个存点",
      logOk:        "=== 完成：成功 %1 个，失败 %2 个 ===",
      logFail:      "     失败: %1",
      logSaveFail:  "saveAs 失败",

      doneBody:     "恢复完成。\n\n成功 %1 个",
      doneFail:     "，失败 %1 个（%2）",
      doneDir:      "\n\n保存目录：\n%1",
      doneHint:     "\n\n失败的通常是格式不被识别或文件已写坏，"
                  + "可以再用 Python 工具 pi_swap_to_xisf.py 试一次。",

      errTitle:     "脚本出错",
      errBody:      "脚本出错：\n%1\n\n"
                  + "常见原因：PixInsight 版本低于 1.9.4（需要 V8 运行时），"
                  + "或交换目录路径不正确。"
   },

   en:
   {
      title:        "Swap File Recovery (.swp → XISF)",
      langLabel:    "语言 Language：",
      swapLabel:    "Swap directory:",
      outLabel:     "Recover to:",
      swapTip:      "<p>The PixInsight swap directory. See:<br/>"
                  + "Edit &gt; Global Preferences &gt; Directories and Network &gt; Swap storage directories</p>",
      outTip:       "<p>Recovered XISF files are saved here; the folder is created if missing.</p>",
      pickSwapTip:  "<p>Select the swap directory.</p>",
      pickOutTip:   "<p>Select the output directory.</p>",
      pickSwapCap:  "Select the PixInsight swap directory",
      pickOutCap:   "Select the output directory",

      group:        "States found",
      colView:      "View",
      colState:     "State",
      colTime:      "Time",
      colSize:      "Size",
      newest:       "newest",

      rescan:       "Rescan",
      rescanTip:    "<p>Read the swap directory again.</p>",
      allBtn:       "Select all",
      allTip:       "<p>Select every state, including all intermediate states of each image.</p>",
      newestBtn:    "Newest only",
      newestTip:    "<p>Keep only the newest state of every image.</p>",
      resetBtn:     "Reset",
      resetTip:     "<p>Restore the default directories and column widths. The language choice is kept.</p>",
      runBtn:       "Recover",
      runTip:       "<p>Read the selected states and save them as XISF.</p>",
      closeBtn:     "Close",
      hint:         "Note: newer states are listed first. What you get back is the image as it "
                  + "was right before the last operation - the image itself only, without its "
                  + "processing history, masks or metadata.",

      stScanning:   "Scanning…",
      stNoDir:      "Please specify the swap directory.",
      stMissing:    "Directory not found: %1",
      stEmpty:      "No .swp files in this directory. PixInsight removes orphaned swap files when "
                  + "it restarts, so copy the whole directory out right after a crash.",
      stFound:      "%1 view(s), %2 state(s) found; the newest state of each view is preselected.",
      stFoundNoSel: "%1 view(s), %2 state(s) found; nothing is selected.",
      stSelected:   "%1 of %2 state(s) selected",
      stPartFound:  "  Note: %1 parallel swap part file(s) (-partNNN) found - this script cannot handle those.",
      stPartSel:    "  Note: %1 parallel swap part file(s) detected - this script cannot handle those.",

      msgTitle:     "Swap File Recovery",
      msgNoSel:     "Nothing is selected.",
      msgNoOut:     "Please specify the output directory.",
      msgCantCreate: "Cannot create the output directory:\n%1\n\n%2",

      logHeader:    "=== Swap File Recovery ===",
      logOut:       "Output directory: %1",
      logTodo:      "To recover: %1 state(s)",
      logOk:        "=== Done: %1 succeeded, %2 failed ===",
      logFail:      "     failed: %1",
      logSaveFail:  "saveAs failed",

      doneBody:     "Recovery finished.\n\n%1 succeeded",
      doneFail:     ", %2 failed (%3)",
      doneDir:      "\n\nSaved to:\n%1",
      doneHint:     "\n\nFailures usually mean an unrecognized format or a damaged file. "
                  + "You can retry those with the Python tool pi_swap_to_xisf.py.",

      errTitle:     "Script error",
      errBody:      "Script error:\n%1\n\n"
                  + "Typical causes: PixInsight older than 1.9.4 (no V8 runtime), "
                  + "or a wrong swap directory path."
   }
};

/* 当前语言 / current language */
let LANG = "zh";

/* 设置存哪里：PI 自带的 Settings 在某些环境下写不进去（读回来永远是空），
   所以自己维护一个很小的 ini 文件，放在用户主目录下。
   Where settings live: PixInsight's Settings object turned out to be unreliable here,
   so we keep a tiny ini file in the user's home directory. */
function confFile()
{
   try { return File.homeDirectory + "/.piswap_recovery.ini"; }
   catch ( e ) { return ""; }
}

let CONF = null;

function loadConf()
{
   if ( CONF !== null )
      return CONF;
   CONF = {};
   try
   {
      const p = confFile();
      if ( p.length > 0 && File.exists( p ) )
      {
         const rows = File.readTextFile( p ).split( "\n" );
         for ( let i = 0; i < rows.length; ++i )
         {
            const line = rows[ i ].replace( /\r$/, "" );
            const k = line.indexOf( "=" );
            if ( k > 0 )
               CONF[ line.substring( 0, k ).trim() ] = line.substring( k + 1 ).trim();
         }
      }
   }
   catch ( e ) {}
   return CONF;
}

function flushConf()
{
   const p = confFile();
   if ( p.length === 0 || CONF === null )
      return;
   try
   {
      let s = "";
      for ( const k in CONF )
         s += k + "=" + CONF[ k ] + "\n";
      File.writeTextFile( p, s );
   }
   catch ( e ) {}
}

function loadLang()
{
   const v = readSetting( K_LANG, "" );
   if ( v === "zh" || v === "en" )
      return v;

   /* 首次运行：按系统区域猜一下 / first run: guess from the system locale */
   try
   {
      if ( typeof CoreApplication !== "undefined" && CoreApplication.locale !== undefined )
      {
         const loc = "" + CoreApplication.locale;
         if ( /^zh/i.test( loc ) )
            return "zh";
         if ( loc.length > 0 )
            return "en";
      }
   }
   catch ( e ) {}

   return "zh";
}

function saveSetting( key, value )
{
   const c = loadConf();
   c[ key ] = "" + value;
   flushConf();
}

function readSetting( key, def )
{
   const c = loadConf();
   const v = c[ key ];
   if ( v === undefined || v === null )
      return def;
   const s = "" + v;
   return (s.length > 0) ? s : def;
}

/* 取当前语言的字符串，%1 %2 … 依次替换 / localized string with %1 %2 … replaced */
function fmt( key )
{
   let s = STR[ LANG ][ key ];
   if ( s === undefined )
      s = STR.zh[ key ];
   if ( s === undefined )
      s = key;
   for ( let i = 1; i < arguments.length; ++i )
      s = s.split( "%" + i ).join( "" + arguments[ i ] );
   return s;
}

function normalizeDir( s )
{
   s = ("" + s).trim().replace( /\\/g, "/" );
   while ( s.length > 1 && s.endsWith( "/" ) )
      s = s.substring( 0, s.length - 1 );
   return s;
}

/* 交换文件名形如  ~PI~XXXXXXXX~NGC7000_HOO.swp，最后一个 ~ 之后是原视图名 */
function viewNameOf( fileName )
{
   const base = File.extractName( fileName );
   const parts = base.split( "~" ).filter( s => s.length > 0 );
   if ( parts.length === 0 )
      return base;
   while ( parts.length > 1 && /^\d+$/.test( parts[ parts.length - 1 ] ) )
      parts.pop();
   let name = parts[ parts.length - 1 ].replace( /-part\d+$/i, "" );
   return (name.length > 0) ? name : base;
}

function safeFileName( s )
{
   let out = s.replace( /[\\\/:\*\?"<>\|]/g, "_" ).trim();
   if ( out.length === 0 )
      out = "recovered";
   return out;
}

function timeStamp( date )
{
   const p = n => ("0" + n).slice( -2 );
   return date.getFullYear() + p( date.getMonth() + 1 ) + p( date.getDate() )
        + "-" + p( date.getHours() ) + p( date.getMinutes() ) + p( date.getSeconds() );
}

function humanTime( date )
{
   const p = n => ("0" + n).slice( -2 );
   return date.getFullYear() + "-" + p( date.getMonth() + 1 ) + "-" + p( date.getDate() )
        + " " + p( date.getHours() ) + ":" + p( date.getMinutes() ) + ":" + p( date.getSeconds() );
}

function humanSize( bytes )
{
   if ( bytes >= 1024 * 1024 * 1024 )
      return (bytes / (1024 * 1024 * 1024)).toFixed( 2 ) + " GB";
   return (bytes / (1024 * 1024)).toFixed( 0 ) + " MB";
}

class SwapRecoverDialog extends Dialog
{
   constructor()
   {
      super();

      const self = this;
      this.items = [];                       // { view, path, time, size, index, selected }
      this.partCount = 0;                    // 分片文件数量 / number of -partNNN files
      this.stat = { kind: "init" };          // 状态栏状态，切换语言时据此重绘
      this.updatingLang = false;

      /* ---------- 语言 / language ---------- */
      /* 优先用下拉框；万一运行时不提供 ComboBox，退化成一颗切换按钮 */
      this.langCombo = null;
      this.langBtn = null;

      if ( typeof ComboBox !== "undefined" )
      {
         this.langCombo = new ComboBox( this );
         this.langCombo.addItem( "中文 (Chinese)" );
         this.langCombo.addItem( "English (英文)" );
         this.langCombo.currentItem = (LANG === "en") ? 1 : 0;
         this.langCombo.toolTip = "<p>中文 / English</p>";
         this.langCombo.onItemSelected = ( idx ) =>
         {
            if ( self.updatingLang )       // 防止 applyLang 回写 currentItem 时自激
               return;
            LANG = (idx === 1) ? "en" : "zh";
            saveSetting( K_LANG, LANG );
            self.applyLang();
         };
      }
      else
      {
         this.langBtn = new PushButton( this );
         this.langBtn.onClick = () =>
         {
            LANG = (LANG === "en") ? "zh" : "en";
            saveSetting( K_LANG, LANG );
            self.applyLang();
         };
      }

      this.langLabel = new Label( this );
      this.langLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;

      const langRow = new HorizontalSizer;
      langRow.spacing = 6;
      langRow.addStretch();
      langRow.add( this.langLabel );
      langRow.add( this.langCombo ? this.langCombo : this.langBtn );

      /* ---------- 交换目录 / swap directory ---------- */
      this.swapEdit = new Edit( this );
      this.swapEdit.text = readSetting( K_SWAP, DEFAULT_SWAP_DIR );

      this.swapBtn = new ToolButton( this );
      this.swapBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.swapBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = fmt( "pickSwapCap" );
         gdd.initialPath = normalizeDir( self.swapEdit.text );
         if ( gdd.execute() )
         {
            self.swapEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
            saveSetting( K_SWAP, self.swapEdit.text );
            self.scan();
         }
      };

      this.swapLabel = new Label( this );
      this.swapLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;

      const swapSizer = new HorizontalSizer;
      swapSizer.spacing = 6;
      swapSizer.add( this.swapLabel );
      swapSizer.add( this.swapEdit, 100 );
      swapSizer.add( this.swapBtn );

      /* ---------- 输出目录 / output directory ---------- */
      this.outEdit = new Edit( this );
      this.outEdit.text = readSetting( K_OUT, DEFAULT_OUT_DIR );

      this.outBtn = new ToolButton( this );
      this.outBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.outBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = fmt( "pickOutCap" );
         gdd.initialPath = normalizeDir( self.outEdit.text );
         if ( gdd.execute() )
         {
            self.outEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
            saveSetting( K_OUT, self.outEdit.text );
         }
      };

      this.outLabel = new Label( this );
      this.outLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;

      const outSizer = new HorizontalSizer;
      outSizer.spacing = 6;
      outSizer.add( this.outLabel );
      outSizer.add( this.outEdit, 100 );
      outSizer.add( this.outBtn );

      /* ---------- 存点列表 / list of states ---------- */
      this.group = new GroupBox( this );
      this.group.sizer = new VerticalSizer;
      this.group.sizer.margin = 6;
      this.group.sizer.spacing = 4;

      this.tree = new TreeBox( this.group );
      /* 第 5 列是空的占位列：它吃掉多余宽度，让「大小」紧跟在「存点时间」后面，
         而不是被拉到窗口最右边 / 5th column is an empty filler so the Size column
         stays right after the Time column instead of being pushed to the far right */
      this.tree.numberOfColumns = 5;
      this.tree.multipleSelection = true;
      this.tree.rootDecoration = false;
      this.tree.alternateRowColor = true;
      this.tree.setScaledMinSize( 560, 280 );
      /* 四列统一居中：拉开列宽时文字也停在中间，不会跟着边框跑 */
      for ( let c = 0; c < 4; ++c )
         this.tree.setHeaderAlignment( c, TextAlignment.Center );
      /* 占位列的表头必须清空，否则 PI 会默认填上列序号「5」 */
      this.tree.setHeaderText( 4, "" );
      this.tree.onNodeSelectionUpdated = () =>
      {
         for ( let i = 0; i < self.items.length; ++i )
            if ( i < self.tree.numberOfChildren )
               self.items[ i ].selected = self.tree.child( i ).selected;
         self.updateStatus();
      };

      this.status = new Label( this.group );
      this.status.textAlignment = TextAlignment.Left | TextAlignment.VertCenter;
      /* 状态栏文字较长时换行，而不是把整个窗口撑宽 */
      this.status.wordWrapping = true;
      this.status.setScaledMaxWidth( 560 );

      this.group.sizer.add( this.tree, 100 );
      this.group.sizer.add( this.status );

      /* ---------- 按钮 / buttons ---------- */
      this.rescanBtn = new PushButton( this );
      this.rescanBtn.onClick = () => self.scan();

      this.allBtn = new PushButton( this );
      this.allBtn.onClick = () =>
      {
         for ( let i = 0; i < self.items.length; ++i )
            self.items[ i ].selected = true;
         self.applySelection();
      };

      this.newestBtn = new PushButton( this );
      this.newestBtn.onClick = () =>
      {
         for ( let i = 0; i < self.items.length; ++i )
            self.items[ i ].selected = (self.items[ i ].index === 0);
         self.applySelection();
      };

      this.runBtn = new PushButton( this );
      this.runBtn.icon = this.scaledResource( ":/icons/power.png" );
      this.runBtn.onClick = () => self.recover();

      this.resetBtn = new PushButton( this );
      this.resetBtn.onClick = () => self.resetAll();

      this.closeBtn = new PushButton( this );
      this.closeBtn.onClick = () => self.cancel();

      const buttonRow = new HorizontalSizer;
      buttonRow.spacing = 6;
      buttonRow.add( this.rescanBtn );
      buttonRow.add( this.allBtn );
      buttonRow.add( this.newestBtn );
      buttonRow.add( this.resetBtn );
      buttonRow.addStretch();
      buttonRow.add( this.runBtn );
      buttonRow.add( this.closeBtn );

      /* ---------- 提示 / hint ---------- */
      this.hint = new Label( this );
      this.hint.textAlignment = TextAlignment.Left | TextAlignment.VertCenter;
      this.hint.wordWrapping = true;
      /* 同理：提示文字换行显示，别把窗口宽度顶出去 */
      this.hint.setScaledMaxWidth( 560 );

      const mainSizer = new VerticalSizer;
      mainSizer.margin = 8;
      mainSizer.spacing = 6;
      mainSizer.add( langRow );
      mainSizer.add( swapSizer );
      mainSizer.add( outSizer );
      mainSizer.add( this.group, 100 );
      mainSizer.add( this.hint );
      mainSizer.add( buttonRow );

      this.sizer = mainSizer;

      /* 标签宽度按两种语言里更长的一边算，切换语言时不再跳动 */
      const lw = Math.max( this.font.width( STR.zh.swapLabel ), this.font.width( STR.zh.outLabel ),
                           this.font.width( STR.en.swapLabel ), this.font.width( STR.en.outLabel ) );
      this.swapLabel.setScaledMinWidth( lw );
      this.outLabel.setScaledMinWidth( lw );

      this.applyLang();
      this.setScaledMinWidth( 620 );
      this.scan();
      /* 目录为空时 scan() 会提前返回，列宽得在这里补一次 */
      this.autoColumnWidths();
   }

   /* 把当前语言套到所有控件上 / push the current language into every widget */
   applyLang()
   {
      this.updatingLang = true;

      this.windowTitle = fmt( "title" );

      this.langLabel.text = fmt( "langLabel" );
      if ( this.langCombo )
         this.langCombo.currentItem = (LANG === "en") ? 1 : 0;
      else
         this.langBtn.text = (LANG === "en") ? "中文 (Chinese)" : "English (英文)";

      this.swapLabel.text = fmt( "swapLabel" );
      this.swapEdit.toolTip = fmt( "swapTip" );
      this.swapBtn.toolTip = fmt( "pickSwapTip" );

      this.outLabel.text = fmt( "outLabel" );
      this.outEdit.toolTip = fmt( "outTip" );
      this.outBtn.toolTip = fmt( "pickOutTip" );

      this.group.title = fmt( "group" );
      this.tree.setHeaderText( 0, fmt( "colView" ) );
      this.tree.setHeaderText( 1, fmt( "colState" ) );
      this.tree.setHeaderText( 2, fmt( "colTime" ) );
      this.tree.setHeaderText( 3, fmt( "colSize" ) );

      this.rescanBtn.text = fmt( "rescan" );
      this.rescanBtn.toolTip = fmt( "rescanTip" );
      this.allBtn.text = fmt( "allBtn" );
      this.allBtn.toolTip = fmt( "allTip" );
      this.newestBtn.text = fmt( "newestBtn" );
      this.newestBtn.toolTip = fmt( "newestTip" );
      this.resetBtn.text = fmt( "resetBtn" );
      this.resetBtn.toolTip = fmt( "resetTip" );
      this.runBtn.text = fmt( "runBtn" );
      this.runBtn.toolTip = fmt( "runTip" );
      this.closeBtn.text = fmt( "closeBtn" );

      this.hint.text = fmt( "hint" );

      for ( let i = 0; i < this.tree.numberOfChildren && i < this.items.length; ++i )
         this.tree.child( i ).setText( 1, this.stateText( this.items[ i ] ) );

      /* 切语言时不再重算列宽，沿用（或保持用户拖出来的）宽度 */
      this.tree.setColumnWidth( 4, 12 );

      this.updateStatus();
      this.updatingLang = false;
      this.adjustToContents();
   }

   /* 第二列文字：最新 / 序号 / "newest" */
   stateText( it )
   {
      return (it.index === 0) ? fmt( "newest" ) : ("" + (it.index + 1));
   }

   applySelection()
   {
      for ( let i = 0; i < this.items.length && i < this.tree.numberOfChildren; ++i )
         this.tree.child( i ).selected = this.items[ i ].selected;
      this.updateStatus();
   }

   /* 扫描交换目录 / scan the swap directory */
   scan()
   {
      const dir = normalizeDir( this.swapEdit.text );
      this.items = [];
      this.partCount = 0;
      this.tree.clear();

      if ( dir.length === 0 )
      {
         this.stat = { kind: "noDir" };
         this.updateStatus();
         return;
      }

      if ( !File.directoryExists( dir ) )
      {
         this.stat = { kind: "missing", dir: dir };
         this.updateStatus();
         return;
      }

      saveSetting( K_SWAP, dir );

      const find = new FileFind;
      if ( find.begin( dir + "/*.swp" ) )
      {
         do
         {
            if ( find.isDirectory )
               continue;
            const name = find.name;
            if ( /-part\d+\.swp$/i.test( name ) )
            {
               ++this.partCount;
               continue;
            }
            const path = dir + "/" + name;
            this.items.push( {
               view: viewNameOf( name ),
               path: path,
               time: new Date( find.lastModified ),
               size: new FileInfo( path ).size,
               index: 0,
               selected: false
            } );
         }
         while ( find.next() );
      }

      /* 按视图分组，每组按时间倒序，组也按最新时间倒序 */
      const groups = {};
      this.items.forEach( it =>
      {
         if ( !groups[ it.view ] )
            groups[ it.view ] = [];
         groups[ it.view ].push( it );
      } );

      const views = Object.keys( groups ).sort( ( a, b ) =>
      {
         const ta = Math.max.apply( null, groups[ a ].map( x => x.time.getTime() ) );
         const tb = Math.max.apply( null, groups[ b ].map( x => x.time.getTime() ) );
         return tb - ta;
      } );

      this.items = [];
      views.forEach( v =>
      {
         groups[ v ].sort( ( a, b ) => b.time.getTime() - a.time.getTime() );
         groups[ v ].forEach( ( it, i ) =>
         {
            it.index = i;
            this.items.push( it );
         } );
      } );

      /* 填表：默认只勾每组最新的一个 */
      this.items.forEach( it =>
      {
         const node = new TreeBoxNode( this.tree );
         node.setText( 0, it.view );
         node.setText( 1, this.stateText( it ) );
         node.setText( 2, humanTime( it.time ) );
         node.setText( 3, humanSize( it.size ) );
         for ( let c = 0; c < 4; ++c )
            node.setAlignment( c, TextAlignment.Center );
         it.selected = (it.index === 0);
         node.selected = it.selected;
      } );

      this.autoColumnWidths();

      this.stat = (this.items.length === 0)
         ? { kind: "empty", part: this.partCount }
         : { kind: "ok", views: views.length, items: this.items.length, part: this.partCount };

      this.updateStatus();
   }

   /* ---------- 列宽：每次打开都按内容重排，不做记忆 ---------- */
   columnNeeds()
   {
      const need = [ 40, 40, 40, 40 ];
      const pad = 40;   /* 图标位 + 左右内边距 */

      const consider = ( c, s ) =>
      {
         try
         {
            const w = this.font.width( "" + s ) + pad;
            if ( w > need[ c ] )
               need[ c ] = w;
         }
         catch ( e ) {}
      };

      consider( 0, fmt( "colView" ) );
      consider( 1, fmt( "colState" ) );
      consider( 2, fmt( "colTime" ) );
      consider( 3, fmt( "colSize" ) );
      consider( 1, fmt( "newest" ) );
      consider( 3, "000.0 MB" );

      for ( let i = 0; i < this.items.length; ++i )
      {
         const it = this.items[ i ];
         consider( 0, it.view );
         consider( 1, this.stateText( it ) );
         consider( 2, humanTime( it.time ) );
         consider( 3, humanSize( it.size ) );
      }
      return need;
   }

   /* 先压到最小再按内容排版：adjustColumnWidthToContents 只会加宽不会缩窄 */
   autoColumnWidths()
   {
      for ( let c = 0; c < 4; ++c )
      {
         try { this.tree.setColumnWidth( c, 30 ); } catch ( e ) {}
      }
      for ( let c = 0; c < 4; ++c )
      {
         try { this.tree.adjustColumnWidthToContents( c ); } catch ( e ) {}
      }

      /* 兜底：装不下内容就撑开，绝不截断 */
      const need = this.columnNeeds();
      for ( let c = 0; c < 4; ++c )
      {
         let cur = 0;
         try { cur = this.tree.columnWidth( c ); } catch ( e ) { cur = 0; }
         if ( cur < need[ c ] )
         {
            try { this.tree.setColumnWidth( c, need[ c ] ); } catch ( e ) {}
         }
      }
      try { this.tree.setColumnWidth( 4, 12 ); } catch ( e ) {}
   }

   /* 恢复默认：两个目录清空、列宽重排，语言不动 */
   resetAll()
   {
      saveSetting( K_SWAP, "" );
      saveSetting( K_OUT, "" );
      this.items = [];
      try { this.tree.clear(); } catch ( e ) {}
      this.swapEdit.text = DEFAULT_SWAP_DIR;
      this.outEdit.text  = DEFAULT_OUT_DIR;
      this.autoColumnWidths();
      this.scan();
      if ( this.items.length === 0 )
         this.autoColumnWidths();
   }

   updateStatus()
   {
      if ( this.stat.kind === "init" )
         this.status.text = fmt( "stScanning" );
      else if ( this.stat.kind === "noDir" )
         this.status.text = fmt( "stNoDir" );
      else if ( this.stat.kind === "missing" )
         this.status.text = fmt( "stMissing", this.stat.dir );
      else if ( this.stat.kind === "empty" )
         this.status.text = fmt( "stEmpty" )
            + ((this.stat.part > 0) ? fmt( "stPartFound", this.stat.part ) : "");
      else
      {
         let n = 0;
         for ( let i = 0; i < this.items.length; ++i )
            if ( this.items[ i ].selected )
               ++n;

         this.status.text = ((n === 0)
               ? fmt( "stFoundNoSel", this.stat.views, this.stat.items )
               : fmt( "stFound", this.stat.views, this.stat.items )
                 + "　" + fmt( "stSelected", n, this.stat.items ))
            + ((this.stat.part > 0) ? fmt( "stPartSel", this.stat.part ) : "");
      }
      try { this.status.adjustToContents(); } catch ( e ) {}
   }

   /* 正式恢复 / run the recovery */
   recover()
   {
      const picked = [];
      for ( let i = 0; i < this.items.length; ++i )
         if ( this.items[ i ].selected )
            picked.push( this.items[ i ] );

      if ( picked.length === 0 )
      {
         (new MessageBox( fmt( "msgNoSel" ), fmt( "msgTitle" ),
            StdIcon.Information, StdButton.Ok )).execute();
         return;
      }

      const outDir = normalizeDir( this.outEdit.text );
      if ( outDir.length === 0 )
      {
         (new MessageBox( fmt( "msgNoOut" ), fmt( "msgTitle" ),
            StdIcon.Information, StdButton.Ok )).execute();
         return;
      }

      try
      {
         if ( !File.directoryExists( outDir ) )
            File.createDirectory( outDir, true );
      }
      catch ( e )
      {
         (new MessageBox( fmt( "msgCantCreate", outDir, e.toString() ),
            fmt( "msgTitle" ), StdIcon.Error, StdButton.Ok )).execute();
         return;
      }

      saveSetting( K_OUT, outDir );

      this.ok();   // 关掉窗口，之后只在控制台看进度

      console.show();
      console.noteln( "" );
      console.noteln( "<b>" + fmt( "logHeader" ) + "</b>" );
      console.noteln( fmt( "logOut", outDir ) );
      console.noteln( fmt( "logTodo", picked.length ) );

      let ok = 0, bad = 0;
      const failed = [];

      for ( let i = 0; i < picked.length; ++i )
      {
         const it = picked[ i ];
         console.writeln( "<b>[" + (i + 1) + "/" + picked.length + "]</b> " + it.path );
         let w = null;
         try
         {
            w = new ImageWindow( 1, 1 );
            const v = w.mainView;
            v.beginProcess( UndoFlag_NoSwapFile );   // 别为这次读取再生成交换文件
            v.image.readRawFile( it.path );          // .swp 本身就是 raw 图像数据
            v.endProcess();

            v.id = "recov_" + it.view;

            const outPath = outDir + "/" + safeFileName( it.view )
                          + "_" + timeStamp( it.time ) + ".xisf";

            if ( !w.saveAs( outPath, false /*queryOptions*/, false /*allowMessages*/,
                            true /*strict*/, false /*verifyOverwrite*/ ) )
               throw new Error( fmt( "logSaveFail" ) );

            console.writeln( "     → " + outPath );
            ++ok;

            w.forceClose();
            w = null;
         }
         catch ( e )
         {
            ++bad;
            failed.push( it.view );
            console.criticalln( fmt( "logFail", e.toString() ) );
            if ( w !== null )
            {
               try { w.forceClose(); } catch ( e2 ) {}
            }
         }
      }

      console.noteln( fmt( "logOk", ok, bad ) );
      console.noteln( "" );

      let msg = fmt( "doneBody", ok );
      if ( bad > 0 )
         msg += fmt( "doneFail", bad, failed.join( LANG === "en" ? ", " : "、" ) );
      msg += fmt( "doneDir", outDir );
      if ( bad > 0 )
         msg += fmt( "doneHint" );

      (new MessageBox( msg, fmt( "msgTitle" ),
         (bad > 0) ? StdIcon.Warning : StdIcon.Information, StdButton.Ok )).execute();
   }
}

/* ================= 入口 / entry point ================= */
function main()
{
   LANG = loadLang();

   try
   {
      console.show();
      const dlg = new SwapRecoverDialog;
      dlg.execute();
   }
   catch ( e )
   {
      console.criticalln( "script error: " + e.toString() );
      (new MessageBox( fmt( "errBody", e.toString() ), fmt( "errTitle" ),
         StdIcon.Error, StdButton.Ok )).execute();
   }
}

main();
