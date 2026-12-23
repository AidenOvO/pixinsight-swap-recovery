/*
 * PISwapRecovery_en.js -- PixInsight swap file (.swp) recovery, English UI
 *
 * Scans the swap directory, groups .swp files by view, preselects the newest
 * state of every view, reads each state as an image and saves it as XISF.
 *
 * Requires PixInsight 1.9.4 or later (V8 runtime).
 * Single swap directory configuration only (parallel swap is not supported).
 * Pixel data only: no processing history, masks or FITS keywords.
 *
 * This file is pure ASCII on purpose: PixInsight dialogs render non-ASCII
 * literals with the system code page, so UTF-8 text shows up as garbage.
 *
 * Author: PISwapRecovery contributors. License: MIT.
 */

#engine v8

#feature-id    PISwapRecoveryEN : Utilities > Swap File Recovery (English)
#feature-info  Recover image pixels from PixInsight swap files (.swp) left behind by a crash.<br/>\
Scans the swap directory, groups states by view, preselects the newest state<br/>\
of every view and saves each one as XISF. Pixel data only: no processing<br/>\
history, masks or FITS keywords. Single swap directory only.<br/>\
Copyright &copy; 2026.

#include <pjsr/UndoFlag.jsh>

/* ------- default paths: left empty on purpose, set them in the dialog ------- */
const DEFAULT_SWAP_DIR = "";
const DEFAULT_OUT_DIR  = "";
/* -------------------------------------------------------------------------- */

function normalizeDir( s )
{
   s = ("" + s).trim().replace( /\\/g, "/" );
   while ( s.length > 1 && s.endsWith( "/" ) )
      s = s.substring( 0, s.length - 1 );
   return s;
}

/* Swap names look like  ~PI~XXXXXXXX~NGC7000_HOO.swp  -- the last ~ part is the view */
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
      this.partCount = 0;     // number of -partNNN slices seen

      this.windowTitle = "Swap File Recovery (.swp to XISF)";

      const labelWidth = this.font.width( "Output directory:M" );

      /* ---------- swap directory ---------- */
      this.swapEdit = new Edit( this );
      this.swapEdit.text = DEFAULT_SWAP_DIR;
      this.swapEdit.toolTip = "<p>PixInsight swap directory. Find it in:<br/>"
         + "Edit &gt; Global Preferences &gt; Directories and Network &gt; Swap storage directories</p>";

      this.swapBtn = new ToolButton( this );
      this.swapBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.swapBtn.toolTip = "<p>Select the swap directory.</p>";
      this.swapBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = "Select the PixInsight swap directory";
         gdd.initialPath = normalizeDir( self.swapEdit.text );
         if ( gdd.execute() )
         {
            self.swapEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
            self.scan();
         }
      };

      const swapLabel = new Label( this );
      swapLabel.text = "Swap directory:";
      swapLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      swapLabel.setScaledMinWidth( labelWidth );

      const swapSizer = new HorizontalSizer;
      swapSizer.spacing = 6;
      swapSizer.add( swapLabel );
      swapSizer.add( this.swapEdit, 100 );
      swapSizer.add( this.swapBtn );

      /* ---------- output directory ---------- */
      this.outEdit = new Edit( this );
      this.outEdit.text = DEFAULT_OUT_DIR;
      this.outEdit.toolTip = "<p>Recovered XISF files go here. The directory is created if missing.</p>";

      this.outBtn = new ToolButton( this );
      this.outBtn.icon = this.scaledResource( ":/browser/select-file.png" );
      this.outBtn.toolTip = "<p>Select the output directory.</p>";
      this.outBtn.onClick = () =>
      {
         const gdd = new GetDirectoryDialog;
         gdd.caption = "Select the output directory";
         gdd.initialPath = normalizeDir( self.outEdit.text );
         if ( gdd.execute() )
            self.outEdit.text = normalizeDir( gdd.directoryPath || gdd.directory );
      };

      const outLabel = new Label( this );
      outLabel.text = "Output directory:";
      outLabel.textAlignment = TextAlignment.Right | TextAlignment.VertCenter;
      outLabel.setScaledMinWidth( labelWidth );

      const outSizer = new HorizontalSizer;
      outSizer.spacing = 6;
      outSizer.add( outLabel );
      outSizer.add( this.outEdit, 100 );
      outSizer.add( this.outBtn );

      /* ---------- swap file list ---------- */
      this.group = new GroupBox( this );
      this.group.title = "Swap files found";
      this.group.sizer = new VerticalSizer;
      this.group.sizer.margin = 6;
      this.group.sizer.spacing = 4;

      this.tree = new TreeBox( this.group );
      this.tree.numberOfColumns = 4;
      this.tree.setHeaderText( 0, "View" );
      this.tree.setHeaderText( 1, "State" );
      this.tree.setHeaderText( 2, "Saved at" );
      this.tree.setHeaderText( 3, "Size" );
      this.tree.multipleSelection = true;
      this.tree.rootDecoration = false;
      this.tree.alternateRowColor = true;
      this.tree.setScaledMinSize( 720, 280 );
      this.tree.setHeaderAlignment( 1, TextAlignment.Center );
      this.tree.setHeaderAlignment( 3, TextAlignment.Right );
      this.tree.onNodeSelectionUpdated = () => self.updateStatus();

      this.status = new Label( this.group );
      this.status.text = "Pick the swap directory to start.";
      this.status.textAlignment = TextAlignment.Left | TextAlignment.VertCenter;

      this.group.sizer.add( this.tree, 100 );
      this.group.sizer.add( this.status );

      /* ---------- buttons ---------- */
      this.rescanBtn = new PushButton( this );
      this.rescanBtn.text = "Rescan";
      this.rescanBtn.toolTip = "<p>Read the swap directory again.</p>";
      this.rescanBtn.onClick = () => self.scan();

      this.allBtn = new PushButton( this );
      this.allBtn.text = "Select all";
      this.allBtn.toolTip = "<p>Select every state, including intermediate ones.</p>";
      this.allBtn.onClick = () =>
      {
         for ( let i = 0; i < self.tree.numberOfChildren; ++i )
            self.tree.child( i ).selected = true;
         self.updateStatus();
      };

      this.newestBtn = new PushButton( this );
      this.newestBtn.text = "Newest only";
      this.newestBtn.toolTip = "<p>Keep one state per view: the newest one.</p>";
      this.newestBtn.onClick = () =>
      {
         for ( let i = 0; i < self.tree.numberOfChildren; ++i )
            self.tree.child( i ).selected = (self.items[ i ].index === 0);
         self.updateStatus();
      };

      this.runBtn = new PushButton( this );
      this.runBtn.text = "Start recovery";
      this.runBtn.icon = this.scaledResource( ":/icons/power.png" );
      this.runBtn.toolTip = "<p>Read the selected states and save them as XISF.</p>";
      this.runBtn.onClick = () => self.recover();

      this.closeBtn = new PushButton( this );
      this.closeBtn.text = "Close";
      this.closeBtn.onClick = () => self.cancel();

      const buttonRow = new HorizontalSizer;
      buttonRow.spacing = 6;
      buttonRow.add( this.rescanBtn );
      buttonRow.add( this.allBtn );
      buttonRow.add( this.newestBtn );
      buttonRow.addStretch();
      buttonRow.add( this.runBtn );
      buttonRow.add( this.closeBtn );

      /* ---------- hint ---------- */
      this.hint = new Label( this );
      this.hint.text = "Rows are sorted newest first. A recovered image is the state just before "
                     + "the last process; pixels only, no processing history.";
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

   /* scan the swap directory */
   scan()
   {
      const dir = normalizeDir( this.swapEdit.text );
      this.items = [];
      this.partCount = 0;
      this.tree.clear();

      if ( dir.length === 0 )
      {
         this.status.text = "Set the swap directory first: Edit > Global Preferences > "
            + "Directories and Network > Swap storage directories.";
         return;
      }

      if ( !File.directoryExists( dir ) )
      {
         this.status.text = "Directory not found: " + dir;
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

      /* group by view, each group sorted newest first, groups by newest state */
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

      /* fill the table, preselect the newest state of every view */
      this.items.forEach( it =>
      {
         const node = new TreeBoxNode( this.tree );
         node.setText( 0, it.view );
         node.setText( 1, (it.index === 0) ? "newest" : "" + (it.index + 1) );
         node.setText( 2, humanTime( it.time ) );
         node.setText( 3, humanSize( it.size ) );
         node.selected = (it.index === 0);
      } );

      this.tree.adjustColumnWidthToContents( 1 );
      this.tree.adjustColumnWidthToContents( 3 );

      if ( this.items.length === 0 )
      {
         this.status.text = "No .swp files in this directory. Note that PixInsight deletes orphaned "
            + "swap files when it starts, so copy the directory first after a crash.";
      }
      else
      {
         this.status.text = views.length + " views, " + this.items.length
            + " states; the newest state of every view is preselected."
            + (this.partCount > 0
               ? "  WARNING: " + this.partCount + " slice files (-partNNN) found, "
                 + "parallel swap is enabled and this script cannot recover them."
               : "");
      }
   }

   updateStatus()
   {
      let n = 0;
      for ( let i = 0; i < this.tree.numberOfChildren; ++i )
         if ( this.tree.child( i ).selected )
            ++n;
      this.status.text = n + " of " + this.items.length + " states selected."
         + (this.partCount > 0
            ? "  WARNING: " + this.partCount + " parallel swap slices found, not supported."
            : "");
   }

   /* recover selected states */
   recover()
   {
      const picked = [];
      for ( let i = 0; i < this.tree.numberOfChildren; ++i )
         if ( this.tree.child( i ).selected )
            picked.push( this.items[ i ] );

      if ( picked.length === 0 )
      {
         (new MessageBox( "No state selected.", "Swap File Recovery",
            StdIcon.Information, StdButton.Ok )).execute();
         return;
      }

      const outDir = normalizeDir( this.outEdit.text );
      if ( outDir.length === 0 )
      {
         (new MessageBox( "Please enter the output directory.", "Swap File Recovery",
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
         (new MessageBox( "Cannot create the output directory:\n" + outDir + "\n\n" + e.toString(),
            "Swap File Recovery", StdIcon.Error, StdButton.Ok )).execute();
         return;
      }

      this.ok();   // close the dialog, progress is reported in the console

      console.show();
      console.noteln( "" );
      console.noteln( "<b>=== Swap file recovery ===</b>" );
      console.noteln( "Output directory: " + outDir );
      console.noteln( "States to recover: " + picked.length );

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
            v.beginProcess( UndoFlag_NoSwapFile );   // do not create a swap file for this read
            v.image.readRawFile( it.path );          // .swp is raw image data
            v.endProcess();

            v.id = "recov_" + it.view;

            const outPath = outDir + "/" + safeFileName( it.view )
                          + "_" + timeStamp( it.time ) + ".xisf";

            if ( !w.saveAs( outPath, false /*queryOptions*/, false /*allowMessages*/,
                            true /*strict*/, false /*verifyOverwrite*/ ) )
               throw new Error( "saveAs failed" );

            console.writeln( "     -> " + outPath );
            ++ok;

            w.forceClose();
            w = null;
         }
         catch ( e )
         {
            ++bad;
            failed.push( it.view );
            console.criticalln( "     failed: " + e.toString() );
            if ( w !== null )
            {
               try { w.forceClose(); } catch ( e2 ) {}
            }
         }
      }

      console.noteln( "=== Done: " + ok + " recovered, " + bad + " failed ===" );
      console.noteln( "" );

      let msg = "Recovery finished.\n\nRecovered: " + ok;
      if ( bad > 0 )
         msg += "\nFailed: " + bad + " (" + failed.join( ", " ) + ")";
      msg += "\n\nSaved to:\n" + outDir;
      if ( bad > 0 )
         msg += "\n\nFailed files are usually malformed or in an unsupported layout.";

      (new MessageBox( msg, "Swap File Recovery",
         (bad > 0) ? StdIcon.Warning : StdIcon.Information, StdButton.Ok )).execute();
   }
}

/* ---------------- entry point ---------------- */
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
      console.criticalln( "Script error: " + e.toString() );
      (new MessageBox( "Script error:\n" + e.toString() + "\n\n"
         + "Typical causes: PixInsight older than 1.9.4 (V8 runtime required), "
         + "or a wrong swap directory path.", "Swap File Recovery",
         StdIcon.Error, StdButton.Ok )).execute();
   }
}

main();
