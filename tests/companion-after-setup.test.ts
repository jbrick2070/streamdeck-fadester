// SPDX-License-Identifier: GPL-2.0-or-later
// Fadester Companion (Windows) after Fadester Suite Setup and its Help page (help everywhere, design v2, A3 and C2).
// The behaviour is checked by the panel's own self-test on every Windows build (tourbox/build.ps1 runs
// "Fadester Companion.exe --self-test"); this keeps the shape that self-test relies on, on any machine.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repo = join(__dirname, "..");
const panel = readFileSync(join(repo, "tourbox/panel/FadesterTourBox.cs"), "utf8").replace(/\r\n/g, "\n");
const panelText = readFileSync(join(repo, "tourbox/panel/PanelText.cs"), "utf8").replace(/\r\n/g, "\n");

/** The body of the member that starts with `head`, up to the next member at the same indent. */
function member(source: string, head: string): string {
  const start = source.indexOf(head);
  expect(start, head).toBeGreaterThan(0);
  const next = source.slice(start + head.length).search(/\n {4}(?:\/\*\*|\/\/|[a-zA-Z])/);
  return source.slice(start, start + head.length + next);
}

describe("--after-setup: the Companion starts beside the clock, with one balloon", () => {
  it("an instance already running gets no show signal and no box", () => {
    const main = member(panel, "[STAThread] static int Main(string[] args) {");
    expect(main).toContain('bool afterSetup = args.Contains("--after-setup");');
    expect(main).toMatch(/if \(!created\) \{\s+\/\/[^\n]*\n\s+if \(afterSetup\) return 0;\s+\/\/[^\n]*\n\s+try \{ using \(var show = EventWaitHandle\.OpenExisting\(ShowName\)\)/);
    expect(main).toContain("Application.Run(new PanelWindow(text, false, afterSetup));");
  });

  it("all start-up work is in StartUp, run once; Load keeps only the first show's size check", () => {
    const startUp = member(panel, "async void StartUp() {");
    expect(startUp).toContain("if(startedUp) return; startedUp=true;");
    for (const step of ["ListenForShow();", "ListenForQuit();", "ReadSettings();", "FollowObsPort();", "Watch(); watch.Start();", "await Connect();", "AfterScan();"]) {
      expect(startUp, step).toContain(step);
    }
    const load = panel.slice(panel.indexOf("Load += delegate {"), panel.indexOf("FormClosing+=async"));
    expect(load).toContain("Screen.FromControl(this).WorkingArea");
    expect(load).toContain("StartUp(); };");
    for (const step of ["ListenForShow", "ListenForQuit", "ReadSettings", "Connect("]) expect(load, step).not.toContain(step);
  });

  it("the first show is held back with a handle made, StartUp and the balloon run on the message loop, and no icon means a normal window", () => {
    const visible = member(panel, "protected override void SetVisibleCore(bool value) {");
    expect(visible).toContain("if(value && startHidden){");
    expect(visible).toContain("startHidden=false;");
    expect(visible).toContain("if(!IsHandleCreated) CreateHandle();");
    expect(visible).toContain("base.SetVisibleCore(false);");
    expect(visible).toContain("BeginInvoke((Action)(()=>{ StartUp(); AfterSetupBalloon(); }));");
    expect(panel).toContain("startHidden=afterSetup && tray!=null;");
    expect(member(panel, "void AfterSetupBalloon() {")).toContain('tray.ShowBalloonTip(10000,"Fadester Companion",text.Get("afterSetupTray"),ToolTipIcon.Info);');
    // The self-test runs the hidden start: StartUp once while hidden, then a normal first show.
    expect(panel).toContain('throw new Exception("after setup: StartUp did not run hidden, once")');
    expect(panel).toContain('throw new Exception("after setup: the first real show ran StartUp again")');
  });
});

describe("Help opens the page for what is in use (PanelText.HelpPage)", () => {
  it("the selected tab first, then the controllers in use; mix-only, both or neither: the help home", () => {
    const page = member(panelText, "internal static string HelpPage(bool padTab, bool mapTab, bool padUsed, bool tourBoxUsed, bool mixOnly) {");
    const order = ['if (padTab) return "xbox";', 'if (mapTab) return "tourbox";', 'if (mixOnly) return "index";', 'if (padUsed && !tourBoxUsed) return "xbox";', 'if (tourBoxUsed && !padUsed) return "tourbox";', 'return "index";'];
    let at = 0;
    for (const step of order) {
      const found = page.indexOf(step, at);
      expect(found, step).toBeGreaterThan(at - 1);
      at = found + step.length;
    }
    expect(panel).toContain("return PanelText.HelpPage(tabs.SelectedTab==padTab,tabs.SelectedTab==mapTab,padUsed,TourBoxUsed(),mixOnly.Checked);");
  });

  it("two steps: the offline page in the language, else the web page in the language; the Store copy falls back to the same page", () => {
    const target = member(panelText, "internal string HelpTarget(string folder, string page) {");
    expect(target).toContain('Path.Combine(folder, "help", Locale, page + ".html")');
    expect(target).toContain('HelpSite + Locale + "/" + page + ".html"');
    expect(target).not.toContain('"en"');
    expect(panel).toContain('string web=PanelText.HelpSite+text.Locale+"/"+name+".html";');
    expect(panel).not.toContain('text.Locale+"/index.html"');
    // Every page Help can open is checked in all 13 languages when the Windows build makes the offline help.
    expect(readFileSync(join(repo, "tourbox/build.ps1"), "utf8")).toContain("foreach($page in 'xbox','tourbox')");
  });
});

describe("the --after-setup balloon", () => {
  it("opens the window when the balloon itself is clicked, as a click on the icon does (agy review 1, note 11)", () => {
    expect(panel).toContain("tray.BalloonTipClicked+=(s,e)=>ShowFromTray();");
  });
});
