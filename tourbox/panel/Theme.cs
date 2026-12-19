// SPDX-License-Identifier: GPL-2.0-or-later
// The panel's look: Appearance (Match system, Light or Dark, saved as "appearance" in config.json) chooses it, and Match
// system follows Windows' app mode (Settings → Personalisation → Colours → "Choose your default app mode"). Read once
// when the panel opens; --theme dark or --theme light chooses it for one run. Windows High Contrast always wins and keeps
// Windows' own colours. The light panel is untouched: every change here happens only when Dark is set. The dark colours
// are the suite's shared dark palette. The header, the feedback window and the blue and red buttons are the same in both.
using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Fadester.TourBox {
  internal static class Theme {
    internal static bool Dark;
    // The suite's shared dark palette (sRGB).
    internal static readonly Color Back = Color.FromArgb(24, 27, 34), Strip = Color.FromArgb(33, 38, 49), Field = Color.FromArgb(38, 44, 56),
      Raised = Color.FromArgb(48, 56, 72), Hover = Color.FromArgb(58, 68, 88), Line = Color.FromArgb(59, 68, 87), Divider = Color.FromArgb(44, 51, 66),
      Text = Color.FromArgb(238, 242, 248), Dim = Color.FromArgb(160, 171, 190), Ink = Color.FromArgb(238, 242, 248), AccentText = Color.FromArgb(128, 180, 250),
      AmberBack = Color.FromArgb(61, 46, 18), AmberText = Color.FromArgb(246, 200, 110), Selected = Color.FromArgb(38, 90, 158);
    /** A cell that cannot be edited (the game controller's LB while it is the shift button). */
    internal static Color LockedCell { get { return Dark ? Color.FromArgb(62, 66, 78) : Color.Gainsboro; } }

    /** The three Appearance choices as saved in config.json ("appearance"); the first is the default. */
    internal static readonly string[] Choices = { "system", "light", "dark" };

    /** --theme dark, --theme light (or --theme=...) for this run, else the saved Appearance, else what Windows says. */
    internal static void Choose(string[] args, string saved) {
      string asked = null;
      for (int i = 0; i < args.Length; i++) {
        if (args[i].Equals("--theme", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) asked = args[i + 1];
        else if (args[i].StartsWith("--theme=", StringComparison.OrdinalIgnoreCase)) asked = args[i].Substring("--theme=".Length);
      }
      Dark = Pick(asked, saved, SystemInformation.HighContrast, ReadAppsUseLightTheme());
    }
    /** High Contrast always keeps Windows' own colours; then --theme; then the saved choice; then Windows' app mode. */
    internal static bool Pick(string asked, string saved, bool highContrast, object appsUseLightTheme) {
      if (highContrast) return false;
      string choice = Known(asked) ?? Known(saved) ?? "system";
      return choice == "system" ? AppsUseDark(appsUseLightTheme) : choice == "dark";
    }
    /** light, dark or system in any case; null for anything else. */
    internal static string Known(string choice) {
      if (choice == null) return null;
      string c = choice.Trim().ToLowerInvariant();
      return Array.IndexOf(Choices, c) >= 0 ? c : null;
    }
    /** The saved Appearance in this config.json: system, light or dark; system when the file, the key or its value is missing or unreadable. */
    internal static string Saved(string configFile) {
      try {
        if (!File.Exists(configFile)) return "system";
        var root = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(configFile, Encoding.UTF8)) as System.Collections.Generic.Dictionary<string, object>;
        object v; if (root == null || !root.TryGetValue("appearance", out v)) return "system";
        return Known(v as string) ?? "system";
      } catch (Exception) { return "system"; }
    }
    /** Windows writes 0 for dark app mode; anything else, or no value (Windows before 10 1607), is light. */
    internal static bool AppsUseDark(object appsUseLightTheme) { return appsUseLightTheme is int && (int)appsUseLightTheme == 0; }
    static object ReadAppsUseLightTheme() {
      try {
        using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")) {
          return key == null ? null : key.GetValue("AppsUseLightTheme");
        }
      } catch (Exception) { return null; }
    }

    [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] static extern int SetWindowTheme(IntPtr window, string app, string ids);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    /** Dark scroll bars and, for a window, a dark title bar. Older Windows refuses: the control then keeps its light ones. */
    static void DarkChrome(Control c) {
      Action set = delegate {
        try {
          SetWindowTheme(c.Handle, "DarkMode_Explorer", null);
          if (c is Form) { int on = 1; if (DwmSetWindowAttribute(c.Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(c.Handle, 19, ref on, 4); }
        } catch (Exception) { }
      };
      if (c.IsHandleCreated) set();
      c.HandleCreated += delegate { set(); };
    }

    static void DrawChoice(object sender, DrawItemEventArgs e) {
      var combo = (ComboBox)sender;
      bool chosen = (e.State & DrawItemState.Selected) != 0 && (e.State & DrawItemState.ComboBoxEdit) == 0;
      using (var fill = new SolidBrush(chosen ? Selected : Field)) e.Graphics.FillRectangle(fill, e.Bounds);
      if (e.Index >= 0 && e.Index < combo.Items.Count)
        TextRenderer.DrawText(e.Graphics, combo.GetItemText(combo.Items[e.Index]), combo.Font, e.Bounds, chosen ? Color.White : (combo.Enabled ? Text : Dim),
          TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
      if ((e.State & DrawItemState.Focus) != 0 && (e.State & DrawItemState.NoFocusRect) == 0) e.DrawFocusRectangle();
    }

    static bool Is(Color a, Color b) { return a.ToArgb() == b.ToArgb(); }

    /** The notification-area menu in the dark colours (it is not in the window, so Apply does not reach it). */
    internal static void Menu(ToolStrip menu) {
      if (!Dark) return;
      menu.Renderer = new ToolStripProfessionalRenderer(new DarkMenuColours()) { RoundedEdges = false };
      menu.BackColor = Strip; menu.ForeColor = Text;
      foreach (ToolStripItem item in menu.Items) { item.ForeColor = Text; item.BackColor = Strip; }
    }
    sealed class DarkMenuColours : ProfessionalColorTable {
      public override Color ToolStripDropDownBackground { get { return Strip; } }
      public override Color ImageMarginGradientBegin { get { return Strip; } }
      public override Color ImageMarginGradientMiddle { get { return Strip; } }
      public override Color ImageMarginGradientEnd { get { return Strip; } }
      public override Color MenuBorder { get { return Line; } }
      public override Color MenuItemBorder { get { return Hover; } }
      public override Color MenuItemSelected { get { return Hover; } }
      public override Color MenuItemSelectedGradientBegin { get { return Hover; } }
      public override Color MenuItemSelectedGradientEnd { get { return Hover; } }
      public override Color MenuItemPressedGradientBegin { get { return Selected; } }
      public override Color MenuItemPressedGradientEnd { get { return Selected; } }
      public override Color SeparatorDark { get { return Divider; } }
      public override Color SeparatorLight { get { return Divider; } }
    }

    /** Recolours a finished window. navy and accent are the panel's own two colours: text in them is made readable on dark. */
    internal static void Apply(Control root, Color navy, Color accent, Color stop) {
      if (!Dark) return;
      var form = root as Form;
      if (form != null) { form.BackColor = Back; form.ForeColor = Text; }
      Paint(root, navy, accent, stop);
    }
    static void Paint(Control c, Color navy, Color accent, Color stop) {
      var label = c as Label; var button = c as Button; var grid = c as DataGridView; var combo = c as ComboBox; var page = c as TabPage;
      if (label != null) {
        var link = c as LinkLabel;
        if (link != null) { link.LinkColor = AccentText; link.ActiveLinkColor = Text; }
        if (Is(label.ForeColor, navy)) label.ForeColor = Ink;
        else if (Is(label.ForeColor, accent)) label.ForeColor = AccentText;
        else if (Is(label.ForeColor, Color.FromArgb(90, 98, 112))) label.ForeColor = Dim;
        else if (Is(label.ForeColor, Color.FromArgb(71, 85, 105))) label.ForeColor = Dim; // hints
        else if (Is(label.ForeColor, Color.FromArgb(107, 74, 0))) { label.ForeColor = AmberText; label.BackColor = AmberBack; }
      } else if (button != null) {
        // The blue and red buttons stay as they are; the plain ones lose Windows' light button face.
        if (!(button.FlatStyle == FlatStyle.Flat && (Is(button.BackColor, accent) || Is(button.BackColor, stop)))) {
          // Words in the panel's blue (Setup's controller cards) stay blue, in the blue that reads on dark.
          bool blueWords = Is(button.ForeColor, accent);
          button.FlatStyle = FlatStyle.Flat; button.UseVisualStyleBackColor = false; button.BackColor = Raised; button.ForeColor = blueWords ? AccentText : Text;
          button.FlatAppearance.BorderColor = Line; button.FlatAppearance.BorderSize = 1;
          // Hover is a step lighter than the face; a light hover face would put light text on near-white.
          button.FlatAppearance.MouseOverBackColor = Hover; button.FlatAppearance.MouseDownBackColor = blueWords ? Hover : Selected; // blue words on the blue fill read at 3.2:1
        }
      } else if (grid != null) {
        grid.BackgroundColor = Back; grid.GridColor = Line; grid.BorderStyle = BorderStyle.FixedSingle; grid.EnableHeadersVisualStyles = false;
        grid.DefaultCellStyle.BackColor = Field; grid.DefaultCellStyle.ForeColor = Text;
        grid.DefaultCellStyle.SelectionBackColor = Selected; grid.DefaultCellStyle.SelectionForeColor = Color.White;
        grid.ColumnHeadersDefaultCellStyle.BackColor = Strip; grid.ColumnHeadersDefaultCellStyle.ForeColor = Text;
        grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = Strip; grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = Text;
        grid.ColumnHeadersBorderStyle = DataGridViewHeaderBorderStyle.Single;
        DarkChrome(grid);
      } else if (combo != null) {
        // Windows paints a drop-down list's own field white whatever BackColor says, so the panel draws the items itself.
        combo.FlatStyle = FlatStyle.Flat; combo.BackColor = Field; combo.ForeColor = Text;
        if (combo.DrawMode == DrawMode.Normal) { combo.DrawMode = DrawMode.OwnerDrawFixed; combo.DrawItem += DrawChoice; }
      } else if (c is TextBox) {
        ((TextBox)c).BorderStyle = BorderStyle.FixedSingle; c.BackColor = Field; c.ForeColor = Text;
      } else if (c is NumericUpDown) {
        ((NumericUpDown)c).BorderStyle = BorderStyle.FixedSingle; c.BackColor = Field; c.ForeColor = Text; DarkChrome(c);
      } else if (c is ListBox) {
        c.BackColor = Field; c.ForeColor = Text; DarkChrome(c);
      } else if (page != null) {
        page.UseVisualStyleBackColor = false; page.BackColor = Back; page.ForeColor = Text;
      } else if (c is CheckBox) {
        c.ForeColor = Text;
      } else if (c is ScrollableControl || c is ScrollBar) {
        if (Is(c.BackColor, Color.White)) c.BackColor = Back;
        else if (Is(c.BackColor, Color.FromArgb(241, 244, 249))) c.BackColor = Strip;
        else if (Is(c.BackColor, Color.FromArgb(226, 230, 238))) c.BackColor = Divider; // the hairline between steps, quieter than Line
        else if (Is(c.BackColor, Color.FromArgb(255, 241, 214))) c.BackColor = AmberBack;
        DarkChrome(c);
      }
      foreach (Control child in c.Controls) Paint(child, navy, accent, stop);
    }

    internal static void Test() {
      if (!AppsUseDark(0) || AppsUseDark(1) || AppsUseDark(null) || AppsUseDark("0")) throw new Exception("theme: Windows' app mode");
      bool was = Dark;
      try {
        // High Contrast wins over everything; --theme over the saved choice; the saved choice over Windows; else Windows.
        if (Pick("dark", "dark", true, 0) || !Pick("dark", "light", false, 1) || Pick("light", "dark", false, 0) || Pick("--x", "light", false, 0) ||
            !Pick(null, "dark", false, 1) || Pick(null, "light", false, 0) || !Pick(null, "system", false, 0) || Pick(null, "system", false, 1) ||
            !Pick(null, null, false, 0) || !Pick(null, "purple", false, 0) || !Pick(null, " Dark ", false, 1))
          throw new Exception("theme: which look wins");
        if (!SystemInformation.HighContrast) {
          Choose(new[] { "--theme", "dark" }, "light"); if (!Dark) throw new Exception("theme: --theme dark");
          Choose(new[] { "--theme=light" }, "dark"); if (Dark) throw new Exception("theme: --theme=light");
        }
        // The saved choice: read back, and system for a missing file, a missing key, an unknown value or bad JSON.
        string file = Path.Combine(Path.GetTempPath(), "fadester-appearance-" + Guid.NewGuid().ToString("N") + ".json");
        try {
          if (Saved(file) != "system") throw new Exception("theme: no file");
          File.WriteAllText(file, "{\"appearance\":\"dark\",\"port\":4455}"); if (Saved(file) != "dark") throw new Exception("theme: saved dark");
          File.WriteAllText(file, "{\"appearance\":\"LIGHT\"}"); if (Saved(file) != "light") throw new Exception("theme: saved light");
          File.WriteAllText(file, "{\"appearance\":\"blue\"}"); if (Saved(file) != "system") throw new Exception("theme: unknown value");
          File.WriteAllText(file, "{\"port\":4455}"); if (Saved(file) != "system") throw new Exception("theme: no key");
          File.WriteAllText(file, "{not json"); if (Saved(file) != "system") throw new Exception("theme: bad JSON");
        } finally { try { File.Delete(file); } catch (Exception) { } }
        // Dark: navy text becomes readable, a plain button loses the light face, the blue button stays blue.
        Dark = true;
        Color navy = Color.FromArgb(26, 34, 51), accent = Color.FromArgb(38, 90, 158), stop = Color.FromArgb(184, 52, 44);
        using (var host = new Panel { BackColor = Color.White }) {
          var title = new Label { ForeColor = navy }; var plain = new Button(); var go = new Button { FlatStyle = FlatStyle.Flat, BackColor = accent, ForeColor = Color.White };
          var card = new Button { ForeColor = accent, BackColor = Color.FromArgb(248, 250, 253) };
          var box = new TextBox(); host.Controls.Add(title); host.Controls.Add(plain); host.Controls.Add(go); host.Controls.Add(box); host.Controls.Add(card);
          Apply(host, navy, accent, stop);
          if (!Is(host.BackColor, Back) || !Is(title.ForeColor, Ink) || !Is(plain.BackColor, Raised) || !Is(go.BackColor, accent) || !Is(box.BackColor, Field))
            throw new Exception("theme: dark colours");
          // A card: raised face, line border, blue words that read on dark, a hover lighter than the face.
          if (!Is(card.BackColor, Raised) || !Is(card.ForeColor, AccentText) || !Is(card.FlatAppearance.BorderColor, Line) || !Is(card.FlatAppearance.MouseOverBackColor, Hover) ||
              Hover.GetBrightness() <= Raised.GetBrightness())
            throw new Exception("theme: dark card");
        }
        // Light: nothing is touched.
        Dark = false;
        using (var host = new Panel { BackColor = Color.White }) {
          var title = new Label { ForeColor = navy }; host.Controls.Add(title);
          Apply(host, navy, accent, stop);
          if (!Is(host.BackColor, Color.White) || !Is(title.ForeColor, navy)) throw new Exception("theme: light is left alone");
        }
      } finally { Dark = was; }
    }
  }

  /// The tab strip, drawn by the panel in dark mode: Windows draws its own tab strip light whatever the colours set.
  internal sealed class DarkTabs : TabControl {
    internal DarkTabs() {
      SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
    }
    protected override void OnPaintBackground(PaintEventArgs e) { }
    protected override void OnPaint(PaintEventArgs e) {
      e.Graphics.Clear(Theme.Back);
      if (TabCount == 0) return;
      // Flat: a quiet frame round the page (it also sets the footer apart), the tabs as words over a hairline, and the
      // chosen tab marked by a 2 px blue line under its words. No boxes and no bright outlines.
      var frame = DisplayRectangle; frame.Inflate(3, 3);
      using (var pen = new Pen(Theme.Divider)) e.Graphics.DrawRectangle(pen, frame.Left, frame.Top, frame.Width - 1, frame.Height - 1);
      for (int i = 0; i < TabCount; i++) {
        var tab = GetTabRect(i); bool chosen = i == SelectedIndex;
        TextRenderer.DrawText(e.Graphics, TabPages[i].Text, Font, tab, chosen ? Theme.Text : Theme.Dim,
          TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine);
        if (chosen) using (var mark = new SolidBrush(Theme.AccentText)) e.Graphics.FillRectangle(mark, tab.Left + 6, frame.Top - 2, Math.Max(0, tab.Width - 12), 2);
        if (chosen && Focused && ShowFocusCues) { var cue = tab; cue.Inflate(-3, -3); ControlPaint.DrawFocusRectangle(e.Graphics, cue, Theme.Text, Theme.Back); }
      }
    }
    protected override void OnSelectedIndexChanged(EventArgs e) { base.OnSelectedIndexChanged(e); Invalidate(); }
    protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
    protected override void OnLostFocus(EventArgs e) { base.OnLostFocus(e); Invalidate(); }
  }
}
