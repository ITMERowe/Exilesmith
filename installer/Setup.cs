// Exilesmith's installer window, after the layout of TYPR's (github.com/ITMERowe/TYPR, MIT).
// One source, two programs: Setup.exe carries the app as app.zip; the same code without it is Uninstall.exe.
// Built by installer\build.ps1 with the C# compiler that ships with Windows.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

public class SetupForm : Form
{
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Exilesmith";
    static readonly Color Bg = Color.FromArgb(17, 17, 16), Panel1 = Color.FromArgb(25, 25, 24), Line = Color.FromArgb(49, 48, 46),
        Ink = Color.FromArgb(231, 229, 224), Muted = Color.FromArgb(165, 162, 154), Accent = Color.FromArgb(163, 39, 43);

    readonly bool uninstalling = Assembly.GetExecutingAssembly().GetManifestResourceInfo("app.zip") == null;
    readonly Label heading = Text_(14f, Ink, true), message = Text_(9.5f, Muted, false);
    readonly Panel card = new Panel { BackColor = Panel1, Bounds = new Rectangle(24, 140, 512, 140) };
    readonly TextBox folder = new TextBox { BorderStyle = BorderStyle.FixedSingle, AccessibleName = "Install folder", Font = new Font("Segoe UI", 10.5f) };
    readonly CheckBox shortcut = new CheckBox { Text = "Create a desktop shortcut", ForeColor = Ink, AutoSize = true, Checked = true };
    readonly CheckBox wipe = new CheckBox { Text = "Also remove my saved build and settings", ForeColor = Ink, AutoSize = true, Checked = true, Location = new Point(24, 150) };
    readonly ProgressBar progress = new ProgressBar { Style = ProgressBarStyle.Marquee, Bounds = new Rectangle(24, 160, 512, 6), Visible = false };
    readonly Button primary = Btn(true), secondary = Btn(false);
    bool busy, done;
    static string leftover, updating; // the folder to update, when the app started us with /update

    static Label Text_(float size, Color color, bool bold)
    { return new Label { ForeColor = color, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular) }; }

    static Button Btn(bool main)
    {
        var b = new Button { FlatStyle = FlatStyle.Flat, BackColor = main ? Accent : Panel1, ForeColor = main ? Color.White : Ink, Cursor = Cursors.Hand };
        b.FlatAppearance.BorderColor = main ? Accent : Line;
        return b;
    }

    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
    void Drag(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); } }

    static string DefaultFolder()
    {
        using (var k = Registry.CurrentUser.OpenSubKey(Key))
        {
            var old = k == null ? null : k.GetValue("InstallLocation") as string;
            return old ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Exilesmith");
        }
    }

    public SetupForm()
    {
        AutoScaleDimensions = new SizeF(96, 96); AutoScaleMode = AutoScaleMode.Dpi;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text = uninstalling ? "Uninstall Exilesmith" : "Exilesmith Setup";
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(560, 380); BackColor = Bg; Font = new Font("Segoe UI", 9.5f);

        var title = Text_(9.5f, Muted, false); title.Text = Text; title.Bounds = new Rectangle(12, 8, 400, 22);
        var close = Btn(false); close.Text = "\u2715"; close.AccessibleName = "Close"; close.BackColor = Bg; close.FlatAppearance.BorderSize = 0;
        close.Bounds = new Rectangle(514, 1, 45, 32); close.Click += (s, e) => Close();
        heading.Bounds = new Rectangle(22, 52, 516, 32); message.Bounds = new Rectangle(24, 88, 512, 46);

        var to = Text_(9f, Muted, false); to.Text = "Install to"; to.Bounds = new Rectangle(16, 14, 300, 20);
        folder.Bounds = new Rectangle(16, 42, 374, 28); folder.BackColor = Bg; folder.ForeColor = Ink;
        var browse = Btn(false); browse.Text = "Browse"; browse.Bounds = new Rectangle(400, 38, 96, 34);
        browse.Click += (s, e) =>
        {
            using (var d = new FolderBrowserDialog { Description = "Choose where to install Exilesmith" })
                if (d.ShowDialog(this) == DialogResult.OK)
                    folder.Text = Path.GetFileName(d.SelectedPath.TrimEnd('\\')).Equals("Exilesmith", StringComparison.OrdinalIgnoreCase) ? d.SelectedPath : Path.Combine(d.SelectedPath, "Exilesmith");
        };
        shortcut.Location = new Point(14, 98);
        card.Controls.AddRange(new Control[] { to, folder, browse, shortcut });

        secondary.Bounds = new Rectangle(308, 320, 100, 36); primary.Bounds = new Rectangle(416, 320, 120, 36);
        secondary.Click += (s, e) => Close(); primary.Click += async (s, e) => await Go();
        AcceptButton = primary; CancelButton = secondary;
        Controls.AddRange(new Control[] { title, close, heading, message, card, progress, secondary, primary });
        MouseDown += Drag; title.MouseDown += Drag;
        Paint += (s, e) => e.Graphics.DrawRectangle(new Pen(Line), 0, 0, ClientSize.Width - 1, ClientSize.Height - 1);
        FormClosing += (s, e) => { if (busy) e.Cancel = true; };

        if (uninstalling) Controls.Add(wipe);
        folder.Text = DefaultFolder();
        card.Visible = !uninstalling; secondary.Text = "Cancel"; primary.Text = uninstalling ? "Uninstall" : "Install";
        heading.Text = uninstalling ? "Uninstall Exilesmith" : "Install Exilesmith";
        message.Text = uninstalling ? "Removes the app and its shortcuts. Path of Building is not touched."
            : "Path of Exile 2 build viewer and upgrade finder. No admin rights needed.";
        if (updating != null && !uninstalling)
        {
            folder.Text = updating; shortcut.Checked = File.Exists(Desktop()); // keep the user's choice
            Shown += async (s, e) => await Go();
        }
    }

    async Task Go()
    {
        if (done) { if (!uninstalling) Process.Start(Path.Combine(Own(folder.Text.Trim()), "Exilesmith.exe")); Close(); return; }
        bool clean = wipe.Checked; wipe.Visible = false;
        busy = true; card.Visible = primary.Visible = secondary.Visible = false; progress.Visible = true;
        heading.Text = uninstalling ? "Uninstalling\u2026" : "Installing Exilesmith\u2026"; message.Text = "This takes a minute.";
        string target = folder.Text.Trim(), problem = null; bool link = shortcut.Checked, ready = true;
        try
        {
            if (uninstalling) await Task.Run(() => Uninstall(clean));
            else await Task.Run(() => { if (updating != null) WaitForExit(target); target = Own(target); ready = Install(target, link); });
        }
        catch (Exception ex) { problem = ex.Message; }
        busy = false; progress.Visible = false; done = problem == null; primary.Visible = secondary.Visible = true;
        if (problem != null)
        {
            heading.Text = uninstalling ? "Exilesmith was not removed" : "Exilesmith was not installed";
            wipe.Visible = uninstalling;
            message.Text = problem; card.Visible = !uninstalling; primary.Text = "Try again"; return;
        }
        if (updating != null && ready) { Process.Start(Path.Combine(target, "Exilesmith.exe")); Close(); return; }
        secondary.Text = "Close"; primary.Text = uninstalling ? "Done" : "Launch";
        heading.Text = uninstalling ? "Exilesmith is removed" : "Exilesmith is installed";
        message.Text = uninstalling ? "" : ready ? "Find it in the Start menu."
            : "Setup could not finish here. Open Exilesmith and it tries again.";
    }

    // the app that started us is still closing; its programs stay locked until it has
    static void WaitForExit(string target)
    {
        for (int i = 0; i < 30; i++)
            try
            {
                foreach (var f in new[] { "Exilesmith.exe", @"resources\app\engine\host\pobhost.exe" })
                    if (File.Exists(Path.Combine(target, f))) File.Open(Path.Combine(target, f), FileMode.Open, FileAccess.ReadWrite, FileShare.None).Dispose();
                return;
            }
            catch (IOException) { System.Threading.Thread.Sleep(1000); }
    }

    static string StartMenu() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Exilesmith.lnk"); }
    static string Desktop() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Exilesmith.lnk"); }

    static void Link(string path, string exe)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        var l = shell.CreateShortcut(path); l.TargetPath = exe; l.WorkingDirectory = Path.GetDirectoryName(exe); l.Save();
    }

    // false: installed, but the setup step has not finished
    static bool Ours(string dir) { return File.Exists(Path.Combine(dir, "Exilesmith.exe")) || File.Exists(Path.Combine(dir, @"resources\app\src\main.js")); }

    // a new install always gets a folder of its own: what the user typed may collect other things later
    static string Own(string dir)
    {
        if (!Path.IsPathRooted(dir)) return dir;
        dir = Path.GetFullPath(dir);
        return Ours(dir) || Path.GetFileName(dir.TrimEnd('\\')).Equals("Exilesmith", StringComparison.OrdinalIgnoreCase) ? dir : Path.Combine(dir, "Exilesmith");
    }

    public static bool Install(string target, bool desktop)
    {
        if (!Path.IsPathRooted(target) || Path.GetPathRoot(target).TrimEnd('\\') == target.TrimEnd('\\'))
            throw new Exception("Enter a full folder path, like C:\\Apps\\Exilesmith.");
        target = Path.GetFullPath(target);
        string exe = Path.Combine(target, "Exilesmith.exe");
        // uninstalling deletes this folder, so it must never be one that holds other things
        if (Directory.Exists(target) && !Ours(target) && Directory.GetFileSystemEntries(target).Length > 0)
            throw new Exception("That folder already has other files in it. Choose an empty one.");
        if (File.Exists(Path.Combine(target, @"resources\app\portable")))
            throw new Exception("That folder holds a portable copy. Choose another folder.");
        if (File.Exists(exe))
        {
            try { File.Delete(exe); } catch { throw new Exception("Close Exilesmith, then try again."); }
        }
        using (var zip = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")))
            foreach (var e in zip.Entries)
            {
                string file = Path.GetFullPath(Path.Combine(target, e.FullName));
                if (!file.StartsWith(target.TrimEnd('\\') + "\\") || e.Name.Length == 0) continue;
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                e.ExtractToFile(file, true);
            }
        // what uninstall may remove: only what was put here, never the folder's other contents
        using (var zip = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")))
            File.WriteAllLines(Path.Combine(target, "installed.txt"), zip.Entries.Select(e => e.FullName.Split('/', '\\')[0]).Distinct().ToArray());
        // the setup step: copy Path of Building's files into the app
        var setup = Process.Start(new ProcessStartInfo("powershell.exe",
            "-NoProfile -ExecutionPolicy Bypass -File \"" + Path.Combine(target, @"resources\app\setup.ps1") + "\"")
            { UseShellExecute = false, CreateNoWindow = true });
        setup.WaitForExit();

        Link(StartMenu(), exe);
        if (desktop) Link(Desktop(), exe);
        using (var k = Registry.CurrentUser.CreateSubKey(Key))
        {
            k.SetValue("DisplayName", "Exilesmith"); var version = System.Text.RegularExpressions.Regex.Match(File.ReadAllText(Path.Combine(target, @"resources\app\package.json")), "\"version\":\\s*\"([^\"]+)\"");
            k.SetValue("DisplayVersion", version.Groups[1].Value);
            k.SetValue("InstallLocation", target); k.SetValue("DisplayIcon", exe);
            k.SetValue("UninstallString", "\"" + Path.Combine(target, "Uninstall.exe") + "\"");
            k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
        }
        return setup.ExitCode == 0;
    }

    static void Uninstall(bool clean)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\'), exe = Path.Combine(dir, "Exilesmith.exe");
        string list = Path.Combine(dir, "installed.txt");
        // not the exe: a try that stopped at a locked folder has already deleted it
        if (!File.Exists(list) && !File.Exists(Path.Combine(dir, @"resources\app\src\main.js"))) throw new Exception("This is not an Exilesmith folder.");
        try { File.Delete(exe); } catch { throw new Exception("Close Exilesmith, then try again."); }
        foreach (var name in File.Exists(list) ? File.ReadAllLines(list) : new[] { "resources", "locales" })
        {
            string item = Path.GetFullPath(Path.Combine(dir, name));
            if (name.Length == 0 || name == "Uninstall.exe" || Path.GetDirectoryName(item) != dir) continue;
            if (Directory.Exists(item)) Directory.Delete(item, true); else File.Delete(item);
        }
        File.Delete(list);
        File.Delete(StartMenu()); File.Delete(Desktop());
        Registry.CurrentUser.DeleteSubKey(Key, false);
        // what the app left elsewhere: the installer it downloaded to update itself, and the saved build
        try { File.Delete(Path.Combine(Path.GetTempPath(), "Exilesmith-Setup.exe")); } catch { }
        string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Exilesmith");
        if (clean && Directory.Exists(data)) Directory.Delete(data, true);
        leftover = dir;
    }

    // this program is inside the folder, so it is removed only after the window has closed
    static void RemoveLeftover()
    {
        if (leftover != null)
            Process.Start(new ProcessStartInfo("cmd.exe", "/c ping -n 4 127.0.0.1 >nul & del /q \"" + leftover + "\\Uninstall.exe\" & rmdir \"" + leftover + "\"")
                { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
    }

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread]
    static void Main(string[] args) { if (args.Length == 2 && args[0] == "/update") updating = args[1]; SetProcessDPIAware(); Application.EnableVisualStyles(); Application.Run(new SetupForm()); RemoveLeftover(); }
}
