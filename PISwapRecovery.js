/*
 * PISwapRecovery.js —— PixInsight 交换文件（.swp）一键恢复
 *
 * 作用：扫描交换目录里的 .swp，按视图分组，默认只勾每个视图最新的存点，
 *       把它们读成图像并直接另存为 XISF。
 * 适用：PixInsight 1.9.4 或更高（V8 运行时）；单一交换目录配置。
 * 说明：只能恢复像素，处理历史 / 掩膜 / FITS 关键字不在 swap 文件里。
 *
 * 编码注意：下面的 #feature-id / #feature-info 由 PI 核心按系统代码页解析，
 * 写成中文会在 Script 菜单里变乱码，所以这两条保持纯 ASCII 英文；
 * 对话框里的文字由 V8 按 UTF-8 读取，可以正常用中文。
 */

#engine v8

#feature-id    PISwapRecovery : Utilities > Swap File Recovery
#feature-info  Recover image pixels from PixInsight swap files (.swp) left behind by a crash.<br/>\
Scans the swap directory, groups states by view, preselects the newest state<br/>\
of every view and saves each one as XISF. Pixel data only: no processing<br/>\
history, masks or FITS keywords. Single swap directory only.<br/>\
Copyright &copy; 2026.

#include <pjsr/UndoFlag.jsh>

/* ======== 默认路径（界面里随时可改，不用改代码） ======== */
const DEFAULT_SWAP_DIR = "";
const DEFAULT_OUT_DIR  = "";
/* ====================================================== */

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
      this.items = [];        // { view, path, time(Date), size, index }
      this.partCount = 0;     // 检测到的分片文件数量

      this.windowTitle = "交换文件恢复（.swp → XISF）";

      const labelWidth = this.font.width( "恢复到目录：" );

      /* ---------- 交换目录 ---------- */
      this.swapEdit = new Edit( this );
      this.swapEdit.text = DEFAULT_SWAP_DIR;
      this.swapEdit.toolTip = "<p>PixInsight 的交换目录。位置见：<br/>"
         + "Edit &gt; Global Preferences &gt; Directories and Network &gt; Swap storage directories</p>";

      this.swapBtn = new ToolButton( this );
      this.swapBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.swapBtn.toolTip = "<p>选择交换目录。</p>";
      this.swapBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = "选择 PixInsight 交换目录";
         gdd.initialPath = normalizeDir( self.swapEdit.text );
         if ( gdd.execute() )
         {
            self.swapEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
            self.scan();
         }
      };

      const swapLabel = new Label( this );
      swapLabel.text = "交换目录：";
      swapLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      swapLabel.setScaledMinWidth( labelWidth );

      const swapSizer = new HorizontalSizer;
      swapSizer.spacing = 6;
      swapSizer.add( swapLabel );
      swapSizer.add( this.swapEdit, 100 );
      swapSizer.add( this.swapBtn );

      /* ---------- 输出目录 ---------- */
      this.outEdit = new Edit( this );
      this.outEdit.text = DEFAULT_OUT_DIR;
      this.outEdit.toolTip = "<p>恢复出的 XISF 保存到这里，目录不存在会自动创建。</p>";

      this.outBtn = new ToolButton( this );
      this.outBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.outBtn.toolTip = "<p>选择输出目录。</p>";
      this.outBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = "选择恢复结果的保存目录";
         gdd.initialPath = normalizeDir( self.outEdit.text );
         if ( gdd.execute() )
            self.outEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
      };

      const outLabel = new Label( this );
      outLabel.text = "恢复到目录：";
      outLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      outLabel.setScaledMinWidth( labelWidth );

      const outSizer = new HorizontalSizer;
      outSizer.spacing = 6;
      outSizer.add( outLabel );
      outSizer.add( this.outEdit, 100 );
      outSizer.add( this.outBtn );

      /* ---------- 存点列表 ---------- */
      this.group = new GroupBox( this );
      this.group.title = "找到的存点";
      this.group.sizer = new VerticalSizer;
      this.group.sizer.margin = 6;
      this.group.sizer.spacing = 4;

      this.tree = new TreeBox( this.group );
      this.tree.numberOfColumns = 4;
      this.tree.setHeaderText( 0, "视图" );
      this.tree.setHeaderText( 1, "存点" );
      this.tree.setHeaderText( 2, "存点时间" );
      this.tree.setHeaderText( 3, "大小" );
      this.tree.multipleSelection = true;
      this.tree.rootDecoration = false;
      this.tree.alternateRowColor = true;
      this.tree.setScaledMinSize( 720, 280 );
      this.tree.setHeaderAlignment( 1, TextAlignment.Center );
      this.tree.setHeaderAlignment( 3, TextAlignment.Right );
      this.tree.onNodeSelectionUpdated = () => self.updateStatus();

      this.status = new Label( this.group );
      this.status.text = "正在扫描…";
      this.status.textAlignment = TextAlignment.Left | TextAlignment.VertCenter;

      this.group.sizer.add( this.tree, 100 );
      this.group.sizer.add( this.status );

      /* ---------- 按钮 ---------- */
      this.rescanBtn = new PushButton( this );
      this.rescanBtn.text = "重新扫描";
      this.rescanBtn.toolTip = "<p>重新读取交换目录。</p>";
      this.rescanBtn.onClick = () => self.scan();

      this.allBtn = new PushButton( this );
      this.allBtn.text = "全选";
      this.allBtn.toolTip = "<p>勾选全部存点（同一张图的所有中间状态）。</p>";
      this.allBtn.onClick = () =>
      {
         for ( let i = 0; i < self.tree.numberOfChildren; ++i )
            self.tree.child( i ).selected = true;
         self.updateStatus();
      };

      this.newestBtn = new PushButton( this );
      this.newestBtn.text = "只留最新";
      this.newestBtn.toolTip = "<p>每张图只保留最新的一个存点。</p>";
      this.newestBtn.onClick = () =>
      {
         for ( let i = 0; i < self.tree.numberOfChildren; ++i )
            self.tree.child( i ).selected = (self.items[ i ].index === 0);
         self.updateStatus();
      };

      this.runBtn = new PushButton( this );
      this.runBtn.text = "开始恢复";
      this.runBtn.icon = this.scaledResource( ":/icons/power.png" );
      this.runBtn.toolTip = "<p>读取勾选的存点，保存为 XISF。</p>";
      this.runBtn.onClick = () => self.recover();

      this.closeBtn = new PushButton( this );
      this.closeBtn.text = "关闭";
      this.closeBtn.onClick = () => self.cancel();

      const buttonRow = new HorizontalSizer;
      buttonRow.spacing = 6;
      buttonRow.add( this.rescanBtn );
      buttonRow.add( this.allBtn );
      buttonRow.add( this.newestBtn );
      buttonRow.addStretch();
      buttonRow.add( this.runBtn );
      buttonRow.add( this.closeBtn );

      /* ---------- 提示 ---------- */
      this.hint = new Label( this );
      this.hint.text = "说明：存点越靠上越新；恢复出的是「最后一次操作之前」的画面，"
                     + "只有像素，没有处理历史。";
      this.hint.textAlignment = TextAlignment.Left | TextAlignment.VertCenter;
      this.hint.wordWrapping = true;

      const mainSizer = new VerticalSizer;
      mainSizer.margin = 8;
      mainSizer.spacing = 6;
      mainSizer.add( swapSizer );
      mainSizer.add( outSizer );
      mainSizer.add( this.group, 100 );
      mainSizer.add( this.hint );
      mainSizer.add( buttonRow );

      this.sizer = mainSizer;
      this.adjustToContents();
      this.setScaledMinWidth( 780 );

      this.scan();
   }

   /* 扫描交换目录 */
   scan()
   {
      const dir = normalizeDir( this.swapEdit.text );
      this.items = [];
      this.partCount = 0;
      this.tree.clear();

      if ( dir.length === 0 )
      {
         this.status.text = "请先填写交换目录。";
         return;
      }

      if ( !File.directoryExists( dir ) )
      {
         this.status.text = "目录不存在：" + dir;
         return;
      }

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
               index: 0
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
         node.setText( 1, (it.index === 0) ? "最新" : "" + (it.index + 1) );
         node.setText( 2, humanTime( it.time ) );
         node.setText( 3, humanSize( it.size ) );
         node.selected = (it.index === 0);
      } );

      this.tree.adjustColumnWidthToContents( 1 );
      this.tree.adjustColumnWidthToContents( 3 );

      if ( this.items.length === 0 )
      {
         this.status.text = "这个目录里没有 .swp 文件。注意 PI 重启时可能会清掉上次崩溃留下的孤儿"
            + "交换文件，闪退后请先把目录整份复制出来。";
      }
      else
      {
         this.status.text = "共 " + views.length + " 个视图、" + this.items.length
            + " 个存点；已勾选每个视图最新的一个。"
            + (this.partCount > 0
               ? "　注意：还有 " + this.partCount + " 个分片文件（-partNNN），说明开了 parallel swap，本脚本处理不了。"
               : "");
      }
   }

   updateStatus()
   {
      let n = 0;
      for ( let i = 0; i < this.tree.numberOfChildren; ++i )
         if ( this.tree.child( i ).selected )
            ++n;
      this.status.text = "已勾选 " + n + " 个存点（共 " + this.items.length + " 个）"
         + (this.partCount > 0
            ? "　注意：检测到 " + this.partCount + " 个 parallel swap 分片，本脚本处理不了。"
            : "");
   }

   /* 正式恢复 */
   recover()
   {
      const picked = [];
      for ( let i = 0; i < this.tree.numberOfChildren; ++i )
         if ( this.tree.child( i ).selected )
            picked.push( this.items[ i ] );

      if ( picked.length === 0 )
      {
         (new MessageBox( "还没有勾选任何存点。", "交换文件恢复",
            StdIcon.Information, StdButton.Ok )).execute();
         return;
      }

      const outDir = normalizeDir( this.outEdit.text );
      if ( outDir.length === 0 )
      {
         (new MessageBox( "请先填写输出目录。", "交换文件恢复",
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
         (new MessageBox( "无法创建输出目录：\n" + outDir + "\n\n" + e.toString(),
            "交换文件恢复", StdIcon.Error, StdButton.Ok )).execute();
         return;
      }

      this.ok();   // 关掉窗口，之后只在控制台看进度

      console.show();
      console.noteln( "" );
      console.noteln( "<b>=== 交换文件恢复 ===</b>" );
      console.noteln( "输出目录: " + outDir );
      console.noteln( "待恢复: " + picked.length + " 个存点" );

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
               throw new Error( "saveAs 失败" );

            console.writeln( "     → " + outPath );
            ++ok;

            w.forceClose();
            w = null;
         }
         catch ( e )
         {
            ++bad;
            failed.push( it.view );
            console.criticalln( "     失败: " + e.toString() );
            if ( w !== null )
            {
               try { w.forceClose(); } catch ( e2 ) {}
            }
         }
      }

      console.noteln( "=== 完成：成功 " + ok + " 个，失败 " + bad + " 个 ===" );
      console.noteln( "" );

      let msg = "恢复完成。\n\n成功 " + ok + " 个";
      if ( bad > 0 )
         msg += "，失败 " + bad + " 个（" + failed.join( "、" ) + "）";
      msg += "\n\n保存目录：\n" + outDir;
      if ( bad > 0 )
         msg += "\n\n失败的通常是格式不被识别或文件已写坏，"
              + "可以再用 Python 工具 pi_swap_to_xisf.py 试一次。";

      (new MessageBox( msg, "交换文件恢复",
         (bad > 0) ? StdIcon.Warning : StdIcon.Information, StdButton.Ok )).execute();
   }
}

/* ================= 入口 ================= */
function main()
{
   try
   {
      console.show();
      const dlg = new SwapRecoverDialog;
      dlg.execute();
   }
   catch ( e )
   {
      console.criticalln( "脚本出错: " + e.toString() );
      (new MessageBox( "脚本出错：\n" + e.toString() + "\n\n"
         + "常见原因：PixInsight 版本低于 1.9.4（需要 V8 运行时），"
         + "或交换目录路径不正确。", "交换文件恢复",
         StdIcon.Error, StdButton.Ok )).execute();
   }
}

main();
