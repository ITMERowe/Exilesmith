// Exilesmith's installer: no wizard, a small window with a progress line (after TYPR's, github.com/ITMERowe/TYPR, MIT).
// One source, two programs: Setup.exe carries the app as app.zip; the same code without it is Uninstall.exe.
// Built by installer\build.ps1 with the C# compiler that ships with Windows.
using System;
using System.Diagnostics;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

// a button with smooth rounded corners (a window region would make them jagged, and would not follow the DPI scaling)
class RoundButton : Button
{
    public Color Edge;
    bool over, down;
    public RoundButton() { SetStyle(ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true); }
    protected override void OnMouseEnter(EventArgs e) { over = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { over = false; down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        float r = Height * 0.24f, w = Width - 1, h = Height - 1;
        using (var p = new System.Drawing.Drawing2D.GraphicsPath())
        {
            p.AddArc(0, 0, 2 * r, 2 * r, 180, 90); p.AddArc(w - 2 * r, 0, 2 * r, 2 * r, 270, 90); p.AddArc(w - 2 * r, h - 2 * r, 2 * r, 2 * r, 0, 90); p.AddArc(0, h - 2 * r, 2 * r, 2 * r, 90, 90); p.CloseFigure();
            var fill = !Enabled ? Color.FromArgb(25, 25, 24) : down ? ControlPaint.Dark(BackColor, 0.1f) : over ? ControlPaint.Light(BackColor, 0.15f) : BackColor;
            using (var b = new SolidBrush(fill)) g.FillPath(b, p);
            bool ring = Focused && ShowFocusCues; // keyboard focus shows as a light edge
            using (var pen = new Pen(ring ? Color.FromArgb(231, 229, 224) : !Enabled ? Color.FromArgb(49, 48, 46) : Edge, ring ? 2f : 1f)) g.DrawPath(pen, p);
        }
        TextRenderer.DrawText(g, Text, Font, ClientRectangle, Enabled ? ForeColor : Color.FromArgb(120, 118, 112), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
}

// a text field drawn to match: rounded, with a red edge while it has focus
class Field : Control
{
    readonly TextBox box = new TextBox { BorderStyle = BorderStyle.None, BackColor = Color.FromArgb(25, 25, 24), ForeColor = Color.FromArgb(231, 229, 224), Font = new Font("Segoe UI", 9.5f) };
    public Field() { Controls.Add(box); SetStyle(ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true); box.TextChanged += (s, e) => OnTextChanged(EventArgs.Empty); box.Enter += (s, e) => Invalidate(); box.Leave += (s, e) => Invalidate(); }
    public override string Text { get { return box.Text; } set { box.Text = value; } }
    protected override void OnLayout(LayoutEventArgs e) { box.SetBounds(12, (Height - box.PreferredHeight) / 2, Width - 24, box.PreferredHeight); base.OnLayout(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        float r = Height * 0.24f, w = Width - 1, h = Height - 1;
        using (var p = new System.Drawing.Drawing2D.GraphicsPath())
        {
            p.AddArc(0, 0, 2 * r, 2 * r, 180, 90); p.AddArc(w - 2 * r, 0, 2 * r, 2 * r, 270, 90); p.AddArc(w - 2 * r, h - 2 * r, 2 * r, 2 * r, 0, 90); p.AddArc(0, h - 2 * r, 2 * r, 2 * r, 90, 90); p.CloseFigure();
            using (var b = new SolidBrush(box.BackColor)) g.FillPath(b, p);
            using (var pen = new Pen(box.Focused ? Color.FromArgb(163, 39, 43) : Color.FromArgb(49, 48, 46))) g.DrawPath(pen, p);
        }
    }
}

// a tick box drawn to match: rounded, red when ticked
class Tick : Control
{
    public bool Checked = true;
    public Tick() { SetStyle(ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.Selectable, true); TabStop = true; Cursor = Cursors.Hand; Height = 24; }
    protected override void OnClick(EventArgs e) { Checked = !Checked; Invalidate(); base.OnClick(e); }
    protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Space) { Checked = !Checked; Invalidate(); } base.OnKeyDown(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; g.Clear(Parent.BackColor);
        var box = new RectangleF(1, (Height - 18) / 2f, 18, 18);
        using (var p = new System.Drawing.Drawing2D.GraphicsPath())
        {
            float d = 10; p.AddArc(box.X, box.Y, d, d, 180, 90); p.AddArc(box.Right - d, box.Y, d, d, 270, 90); p.AddArc(box.Right - d, box.Bottom - d, d, d, 0, 90); p.AddArc(box.X, box.Bottom - d, d, d, 90, 90); p.CloseFigure();
            using (var b = new SolidBrush(Checked ? Color.FromArgb(163, 39, 43) : Color.FromArgb(25, 25, 24))) g.FillPath(b, p);
            using (var pen = new Pen(Checked || Focused ? Color.FromArgb(163, 39, 43) : Color.FromArgb(49, 48, 46))) g.DrawPath(pen, p);
        }
        if (Checked) using (var pen = new Pen(Color.White, 2f) { StartCap = System.Drawing.Drawing2D.LineCap.Round, EndCap = System.Drawing.Drawing2D.LineCap.Round, LineJoin = System.Drawing.Drawing2D.LineJoin.Round })
            g.DrawLines(pen, new[] { new PointF(box.X + 4.5f, box.Y + 9.5f), new PointF(box.X + 7.8f, box.Y + 12.8f), new PointF(box.X + 13.5f, box.Y + 5.5f) });
        TextRenderer.DrawText(g, Text, Font, new Rectangle(28, 0, Width - 28, Height), Color.FromArgb(231, 229, 224), TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis);
    }
}

// The logo, drawn in code: the anvil is hammered while the install runs, then the two blades drop into place.
class Anvil : Control
{
    const double K = 0.14, OX = 28, OY = 40, Period = 0.8, Impact = 0.32, Down = 143.7, Up = 198.7; // K: icon units to pixels
    static PointF[] Pts(params float[] v) { var p = new PointF[v.Length / 2]; for (int i = 0; i < p.Length; i++) p[i] = new PointF(v[2 * i], v[2 * i + 1]); return p; }
    static PointF[] At(params float[] v) { var p = Pts(v); for (int i = 0; i < p.Length; i++) p[i] = new PointF(512 + (p[i].X - 537) * 1.1f, 512 + (p[i].Y - 640) * 1.1f); return p; }
    // the same shapes as tools/build-icon.py draws
    static readonly PointF[] Blade = Pts(56, 62, 392, 62, 350, 150, 336, 300, 336, 790, 272, 968, 212, 800, 176, 700, 170, 250, 132, 148);
    static readonly PointF[] Face = At(112, 452, 330, 452, 330, 430, 892, 430, 892, 540, 760, 552, 668, 620, 656, 690, 418, 690, 408, 610, 356, 560, 244, 540);
    static readonly PointF[] Waist = At(418, 670, 656, 670, 668, 762, 668, 790, 406, 790, 406, 762); // runs on into the foot: merely touching it leaves a hairline when a blow squashes the anvil
    class Spark { public float X, Y, Vx, Vy, Born; }

    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly Timer tick = new Timer { Interval = 16 };
    readonly List<Spark> sparks = new List<Spark>();
    readonly Random rng = new Random();
    string mode = "hammer"; // hammer, settle, still; for uninstalling: unblade, hammer (cracking), break, gone
    bool bladesIn;
    int lastCycle = -1;
    // the anvil as a jagged grid of triangles; each flies off when it breaks
    class Piece { public PointF[] Tri; public PointF C; public float Vx, Vy, Spin, Delay; }
    static readonly List<Piece> Pieces = Shatter();
    static List<Piece> Shatter()
    {
        var rng = new Random(7); const int cols = 5, rows = 3;
        float x0 = 30, x1 = 915, y0 = 270, y1 = 755;
        var g = new PointF[cols + 1, rows + 1];
        for (int i = 0; i <= cols; i++)
            for (int j = 0; j <= rows; j++)
                g[i, j] = new PointF(x0 + (x1 - x0) * i / cols + (i == 0 || i == cols ? 0 : rng.Next(-50, 50)), y0 + (y1 - y0) * j / rows + (j == 0 || j == rows ? 0 : rng.Next(-40, 40)));
        var list = new List<Piece>();
        for (int i = 0; i < cols; i++)
            for (int j = 0; j < rows; j++)
            {
                PointF a = g[i, j], b = g[i + 1, j], c = g[i + 1, j + 1], d = g[i, j + 1];
                foreach (var tri in rng.Next(2) == 0 ? new[] { new[] { a, b, c }, new[] { a, c, d } } : new[] { new[] { a, b, d }, new[] { b, c, d } })
                {
                    var mid = new PointF((tri[0].X + tri[1].X + tri[2].X) / 3, (tri[0].Y + tri[1].Y + tri[2].Y) / 3);
                    double dx = mid.X - 512, dy = mid.Y - 480, len = Math.Max(1, Math.Sqrt(dx * dx + dy * dy)), speed = 500 + rng.Next(0, 600);
                    list.Add(new Piece { Tri = tri, C = mid, Vx = (float)(dx / len * speed), Vy = (float)(dy / len * speed) - rng.Next(300, 900), Spin = rng.Next(-420, 420), Delay = rng.Next(0, 60) / 1000f });
                }
            }
        return list;
    }
    // the cracks are the outlines of those pieces, nearest the blow first, so what breaks off is what cracked
    static readonly List<PointF[]> Edges = CrackEdges(); // each a broken line, from the blow outward
    static List<PointF[]> CrackEdges()
    {
        var seen = new HashSet<string>(); var list = new List<PointF[]>();
        foreach (var p in Pieces)
            for (int i = 0; i < 3; i++)
            {
                PointF a = p.Tri[i], b = p.Tri[(i + 1) % 3];
                if (a.X == b.X && (a.X == 30 || a.X == 915) || a.Y == b.Y && (a.Y == 270 || a.Y == 755)) continue; // the grid's outer border is the anvil's own edge
                string key = a.X < b.X || a.X == b.X && a.Y < b.Y ? a.X + "," + a.Y + "," + b.X + "," + b.Y : b.X + "," + b.Y + "," + a.X + "," + a.Y;
                if (seen.Add(key)) list.Add(new[] { a, b });
            }
        list.Sort((u, v) => Dist(Mid(u), new PointF(512, 281)).CompareTo(Dist(Mid(v), new PointF(512, 281))));
        var rng = new Random(11); var jag = new List<PointF[]>();
        foreach (var e in list)
        {
            double len = Dist(e[0], e[1]), nx = -(e[1].Y - e[0].Y) / len, ny = (e[1].X - e[0].X) / len; var pts = new List<PointF> { e[0] };
            int n = Math.Max(2, (int)(len / 45)); // a crack wanders: a kink about every 45 units, to either side
            for (int i = 1; i < n; i++)
            {
                double u = (double)i / n + (rng.NextDouble() - 0.5) * 0.5 / n, off = (rng.NextDouble() - 0.5) * 34;
                pts.Add(new PointF(e[0].X + (float)(u * (e[1].X - e[0].X) + nx * off), e[0].Y + (float)(u * (e[1].Y - e[0].Y) + ny * off)));
            }
            pts.Add(e[1]); jag.Add(pts.ToArray());
        }
        return jag;
    }
    static PointF Mid(PointF[] e) { return new PointF((e[0].X + e[e.Length - 1].X) / 2, (e[0].Y + e[e.Length - 1].Y) / 2); }
    double settleAt, hit = -9, angle = Down + 55, angleFrom, unbladeAt, breakAt;
    int hits;
    bool wantBreak;
    TaskCompletionSource<bool> landed;

    public Anvil()
    {
        SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint, true);
        tick.Tick += (s, e) => { Step(); Invalidate(); };
        tick.Start();
    }

    double Now() { return clock.Elapsed.TotalSeconds; }
    static double Clamp(double u) { return Math.Max(0, Math.Min(1, u)); }
    static double Back(double u) { double c = 1.2, v = u - 1; return 1 + (c + 1) * v * v * v + c * v * v; } // overshoots a little, then settles

    // shown whole and still, with no hammer
    public void Complete() { mode = "still"; bladesIn = true; }
    // the anvil alone, as when the install failed
    public void Stop() { mode = "still"; bladesIn = false; }
    // the install is running: hammer the bare anvil
    public void Hammer() { mode = "hammer"; bladesIn = false; }
    // uninstalling: the blades fly off, then the hammer cracks the anvil
    public void Smash() { mode = "unblade"; bladesIn = true; unbladeAt = Now(); hits = 0; crackOn = true; }
    // the next blows split the anvil in two; completes when the halves have fallen
    public Task Break() { landed = new TaskCompletionSource<bool>(); wantBreak = true; return landed.Task; }
    // the hammer lifts away and the blades come in; completes when the second one has landed
    public Task Settle()
    {
        landed = new TaskCompletionSource<bool>();
        mode = "settle"; settleAt = Now(); angleFrom = angle;
        return landed.Task;
    }

    void Step()
    {
        double t = Now();
        if (mode == "unblade" && t - unbladeAt > 0.45) { mode = "hammer"; bladesIn = false; }
        if (mode == "hammer")
        {
            double p = (t % Period) / Period; int cycle = (int)(t / Period);
            double raise = p < Impact ? 1 - Math.Pow(p / Impact, 3) : 1 - Math.Pow(1 - (p - Impact) / (1 - Impact), 3); // down fast, up easily
            angle = Down + 55 * raise;
            if (p >= Impact && cycle != lastCycle)
            {
                lastCycle = cycle; hit = t; hits++;
                for (int i = 0; i < 9; i++)
                    sparks.Add(new Spark { X = 512 + rng.Next(-40, 40), Y = 281, Vx = rng.Next(-520, 520), Vy = -rng.Next(350, 900), Born = (float)t });
            }
        }
        if (mode == "hammer" && wantBreak && hits >= 6 && lastCycle == (int)(t / Period) && t - hit < 0.05)
        {
            mode = "break"; breakAt = t; settleAt = t; angleFrom = angle;
            for (int i = 0; i < 24; i++) sparks.Add(new Spark { X = 512 + rng.Next(-60, 60), Y = 281, Vx = rng.Next(-800, 800), Vy = -rng.Next(300, 1100), Born = (float)t });
        }
        else if (mode == "break")
        {
            angle = angleFrom + (Up - angleFrom) * Clamp((t - breakAt) / 0.3);
            if (t - breakAt > 1.2) { mode = "gone"; if (landed != null) landed.TrySetResult(true); }
        }
        else if (mode == "settle")
        {
            angle = angleFrom + (Up - angleFrom) * Clamp((t - settleAt) / 0.25);
            if (t - settleAt > 0.15 + 0.1 + 0.5 + 0.02) { mode = "still"; bladesIn = true; hit = t; if (landed != null) landed.TrySetResult(true); }
        }
        sparks.RemoveAll(s => t - s.Born > 0.45);
    }

    void Blades(Graphics g, double t)
    {
        for (int side = 0; side < 2; side++)
        {
            double lift = bladesIn ? 0 : -1500;
            if (mode == "settle") lift = -(1 - Back(Clamp((t - settleAt - 0.15 - 0.1 * side) / 0.5))) * 1500;
            if (mode == "unblade") { double u = Clamp((t - unbladeAt) / 0.45); lift = -u * u * 1500; }
            var pts = new PointF[Blade.Length];
            for (int i = 0; i < pts.Length; i++) pts[i] = new PointF(side == 0 ? Blade[i].X + 45 : 979 - Blade[i].X, Blade[i].Y + (float)lift);
            using (var b = new SolidBrush(Color.FromArgb(163, 39, 43))) g.FillPolygon(b, pts);
        }
    }

    bool crackOn; // set when uninstalling

    void DrawAnvil(Graphics g, int alpha)
    {
        using (var bone = new SolidBrush(Color.FromArgb(alpha, 233, 226, 208)))
        {
            using (var body = new System.Drawing.Drawing2D.GraphicsPath(System.Drawing.Drawing2D.FillMode.Winding)) // one shape, so no seams, and overlaps do not show while it fades
            {
                body.AddPolygon(Face); body.AddPolygon(Waist);
                float x = 251.3f, y = 646.2f, w = 521.4f, h = 96.8f, d = 52;
                body.AddArc(x, y, d, d, 180, 90); body.AddArc(x + w - d, y, d, d, 270, 90); body.AddArc(x + w - d, y + h - d, d, d, 0, 90); body.AddArc(x, y + h - d, d, d, 90, 90); body.CloseFigure();
                g.FillPath(bone, body);
            }
        }
    }

    // the cracks spread out from the point of impact, thick near it and fine at the far end, in the window's own colour
    void DrawCrack(Graphics g, double frac)
    {
        double shown = Edges.Count * Clamp(frac);
        for (int i = 0; i < Edges.Count && shown > 0; i++, shown--)
        {
            var e = Edges[i]; double part = Math.Min(1, shown) * (e.Length - 1); float w = 10 - 6 * (float)i / Edges.Count;
            using (var pen = new Pen(Color.FromArgb(17, 17, 16), w) { LineJoin = System.Drawing.Drawing2D.LineJoin.Round, StartCap = System.Drawing.Drawing2D.LineCap.Round, EndCap = System.Drawing.Drawing2D.LineCap.Round })
                for (int k = 0; k < e.Length - 1 && part > 0; k++, part--)
                {
                    float u = (float)Math.Min(1, part);
                    g.DrawLine(pen, e[k], new PointF(e[k].X + u * (e[k + 1].X - e[k].X), e[k].Y + u * (e[k + 1].Y - e[k].Y)));
                }
        }
    }
    static double Dist(PointF a, PointF b) { return Math.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y)); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics; double t = Now();
        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
        g.Clear(Color.FromArgb(17, 17, 16));
        double f = Width / 200.0; // the control may be scaled for a high-DPI screen
        g.TranslateTransform((float)(OX * f), (float)(OY * f)); g.ScaleTransform((float)(K * f), (float)(K * f));
        Blades(g, t);
        if (mode == "break" || mode == "gone")
        {
            if (mode == "break")
                foreach (var pc in Pieces) // thrown outward, spinning, falling, fading
                {
                    double tau = Math.Max(0, t - breakAt - 0.03 - pc.Delay);
                    float x = pc.Vx * (float)tau, y = pc.Vy * (float)tau + 1800f * (float)(tau * tau);
                    var keep = g.Save();
                    g.TranslateTransform(pc.C.X + x, pc.C.Y + y); g.RotateTransform(pc.Spin * (float)tau); g.TranslateTransform(-pc.C.X, -pc.C.Y);
                    using (var path = new System.Drawing.Drawing2D.GraphicsPath()) { path.AddPolygon(pc.Tri); g.SetClip(path); }
                    DrawAnvil(g, (int)(255 * (1 - Clamp((tau - 0.25) / 0.6))));
                    g.Restore(keep);
                }
        }
        else
        {
            float sq = (float)(0.06 * Clamp(1 - (t - hit) / 0.14)); // the anvil takes the blow and springs back
            var keep = g.Save();
            g.TranslateTransform(512, 850); g.ScaleTransform(1 + sq * 0.5f, 1 - sq); g.TranslateTransform(-512, -850);
            DrawAnvil(g, 255);
            if (crackOn && hits > 0) { double grow = Clamp((t - hit) / 0.5); DrawCrack(g, (hits - 1 + (1 - Math.Pow(1 - grow, 2))) / 5.0); }
            g.Restore(keep);
        }
        if (mode != "still" && mode != "gone")
        {
            double fade = mode == "settle" || mode == "break" ? 1 - Clamp((t - settleAt) / 0.25) : 1;
            if (fade > 0.01)
            {
                var k2 = g.Save(); g.TranslateTransform(840, 40); g.RotateTransform((float)angle);
                float len = 407;
                using (var red = new SolidBrush(Color.FromArgb((int)(255 * fade), 163, 39, 43)))
                {
                    g.FillRectangle(red, 0, -24, len - 40, 48);
                    g.FillRectangle(red, len - 140, -120, 140, 240);
                }
                g.Restore(k2);
            }
        }
        foreach (var s in sparks)
        {
            double age = t - s.Born; float x = s.X + s.Vx * (float)age, y = s.Y + s.Vy * (float)age + 1800f * (float)(age * age) / 2;
            int a = (int)(255 * Clamp(1 - age / 0.45));
            using (var b = new SolidBrush(Color.FromArgb(a, 240, 192, 80))) g.FillEllipse(b, x - 9, y - 9, 18, 18);
        }
    }
}

public class SetupForm : Form
{
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Exilesmith";
    static readonly Color Bg = Color.FromArgb(17, 17, 16), Panel1 = Color.FromArgb(25, 25, 24), Line = Color.FromArgb(49, 48, 46),
        Ink = Color.FromArgb(231, 229, 224), Muted = Color.FromArgb(165, 162, 154), Accent = Color.FromArgb(163, 39, 43);

    readonly bool uninstalling = Assembly.GetExecutingAssembly().GetManifestResourceInfo("app.zip") == null;
    readonly Label heading = Text_(13f, Ink, true), message = Text_(9.5f, Muted, false);
    readonly Tick wipe = new Tick { Text = "Also remove my saved build and settings", Font = new Font("Segoe UI", 9f) };
    readonly Anvil logo = new Anvil();
    readonly RoundButton primary = Btn(true), secondary = Btn(false);
    bool rounded; // Windows 11 rounds the window itself
    // a fresh install asks where to put the app and whether to add a desktop shortcut; an update does not
    readonly Label folderLabel = new Label { Text = "Install location", ForeColor = Color.FromArgb(165, 162, 154), Font = new Font("Segoe UI", 9f), AutoSize = false, TextAlign = ContentAlignment.MiddleLeft, Visible = false };
    readonly Field folderBox = new Field { AccessibleName = "Install folder", Visible = false };
    readonly RoundButton browse = Btn(false);
    readonly Tick shortcutBox = new Tick { Text = "Create a desktop shortcut", Font = new Font("Segoe UI", 9f), Visible = false };
    bool busy, done;
    static string leftover, updating; // the folder to update, when the app started us with /update
    string folder = DefaultFolder();
    bool shortcut = true;

    static Label Text_(float size, Color color, bool bold)
    { return new Label { ForeColor = color, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular) }; }

    static RoundButton Btn(bool main)
    { return new RoundButton { BackColor = main ? Accent : Panel1, ForeColor = main ? Color.White : Ink, Edge = main ? Accent : Line, Cursor = Cursors.Hand, Visible = false }; }

    [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);
    // Windows 11 draws smooth rounded corners and a thin border for us; older Windows gets a plain cut-out
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        int corners = 2, edge = Line.R | Line.G << 8 | Line.B << 16;
        rounded = DwmSetWindowAttribute(Handle, 33, ref corners, 4) == 0 && DwmSetWindowAttribute(Handle, 34, ref edge, 4) == 0;
    }
    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        FadeIn();
        if (!rounded) Region = Region.FromHrgn(CreateRoundRectRgn(0, 0, Width + 1, Height + 1, 16, 16)); // 8 px like the app window; after DPI scaling, so it fits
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

    // no wizard: installing and updating start at once, in a small window that shows only what is happening
    public SetupForm()
    {
        AutoScaleDimensions = new SizeF(96, 96); AutoScaleMode = AutoScaleMode.Dpi;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text = uninstalling ? "Uninstall Exilesmith" : "Exilesmith";
        FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(360, 436); BackColor = Bg; Font = new Font("Segoe UI", 9.5f); ShowInTaskbar = true;

        int low = updating != null ? 90 : 0; // an update takes over from the app's updater window (src/updater.html), so the logo is already in the middle
        logo.Bounds = new Rectangle(80, 6 + low, 200, 190);
        heading.Bounds = new Rectangle(0, 200 + low, 360, 30); message.Bounds = new Rectangle(28, 234 + low, 304, 34);
        wipe.Bounds = new Rectangle(28, 278, 304, 24);
        secondary.Bounds = new Rectangle(76, 374, 100, 34); primary.Bounds = new Rectangle(184, 374, 100, 34);
        secondary.Click += (s, e) => Close(); primary.Click += async (s, e) => await Go();
        folderLabel.Bounds = new Rectangle(28, 252, 304, 20); folderBox.Bounds = new Rectangle(28, 276, 224, 32); browse.Bounds = new Rectangle(260, 276, 72, 32); browse.Text = "Browse";
        shortcutBox.Bounds = new Rectangle(28, 326, 304, 24);
        browse.Click += (s, e) =>
        {
            using (var d = new FolderBrowserDialog { Description = "Choose where to install Exilesmith", SelectedPath = Directory.Exists(Path.GetDirectoryName(folderBox.Text.Trim().TrimEnd('\\')) ?? "") ? Path.GetDirectoryName(folderBox.Text.Trim().TrimEnd('\\')) : "" })
                if (d.ShowDialog(this) == DialogResult.OK)
                    folderBox.Text = Path.GetFileName(d.SelectedPath.TrimEnd('\\')).Equals("Exilesmith", StringComparison.OrdinalIgnoreCase) ? d.SelectedPath : Path.Combine(d.SelectedPath, "Exilesmith");
        };
        folderBox.TextChanged += (s, e) => primary.Enabled = folderBox.Text.Trim().Length > 0; // nothing to install into without a folder
        AcceptButton = primary; CancelButton = secondary;
        Controls.AddRange(new Control[] { logo, heading, message, wipe, folderLabel, folderBox, browse, shortcutBox, secondary, primary });
        message.SendToBack(); // its box would otherwise paint over the buttons and tick boxes
        MouseDown += Drag; logo.MouseDown += Drag; heading.MouseDown += Drag; message.MouseDown += Drag;
        Paint += (s, e) =>
        {
            if (rounded) return;
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using (var p = new System.Drawing.Drawing2D.GraphicsPath())
            {
                int w = ClientSize.Width - 1, h = ClientSize.Height - 1, d = 16;
                p.AddArc(0, 0, d, d, 180, 90); p.AddArc(w - d, 0, d, d, 270, 90); p.AddArc(w - d, h - d, d, d, 0, 90); p.AddArc(0, h - d, d, d, 90, 90); p.CloseFigure();
                e.Graphics.DrawPath(new Pen(Line), p);
            }
        };
        FormClosing += (s, e) => { if (busy) e.Cancel = true; };
        wipe.Visible = uninstalling;
        if (uninstalling)
        {
            logo.Complete(); heading.Text = "Remove Exilesmith?"; message.Text = ""; secondary.Text = "Cancel"; primary.Text = "Uninstall";
            secondary.Visible = primary.Visible = true;
        }
        else if (updating != null)
        {
            folder = updating; shortcut = File.Exists(Desktop()); // keep the user's choice
            Shown += async (s, e) => await Go();
        }
        else
        {
            logo.Stop(); folderBox.Text = folder; Shown += (s, e) => Options("Install Exilesmith", "");
        }
    }

    // the questions: where, and a shortcut. The window grows to hold them and shrinks again once the install starts.
    void Options(string title, string problem)
    {
        float k = ClientSize.Width / 360f;
        logo.Top = (int)(6 * k); heading.Top = (int)(200 * k);
        heading.Text = title; message.Text = problem; message.Top = (int)(232 * k);
        folderLabel.Visible = folderBox.Visible = browse.Visible = shortcutBox.Visible = primary.Visible = secondary.Visible = true;
        folderLabel.BringToFront(); // the message box above would otherwise paint over it
        primary.Text = "Install"; secondary.Text = "Cancel"; primary.Top = secondary.Top = (int)(374 * k);
        message.Height = (int)(34 * k);
    }

    // slide the logo, heading and message to new places instead of jumping
    async Task Glide(int logoTo, int headTo, int msgTo)
    {
        if (!SystemInformation.UIEffectsEnabled) { logo.Top = logoTo; heading.Top = headTo; message.Top = msgTo; return; } // animations are off in Windows
        int l0 = logo.Top, h0 = heading.Top, m0 = message.Top; var clock = Stopwatch.StartNew();
        for (double u = 0; u < 1; )
        {
            u = Math.Min(1, clock.Elapsed.TotalMilliseconds / 450); double e = 1 - Math.Pow(1 - u, 3); // fast, then easing in
            logo.Top = l0 + (int)((logoTo - l0) * e); heading.Top = h0 + (int)((headTo - h0) * e); message.Top = m0 + (int)((msgTo - m0) * e);
            if (u < 1) await Task.Delay(12);
        }
    }

    async void FadeIn()
    {
        if (!SystemInformation.UIEffectsEnabled) return;
        var clock = Stopwatch.StartNew(); Opacity = 0;
        for (double u = 0; u < 1; ) { u = Math.Min(1, clock.Elapsed.TotalMilliseconds / 220); Opacity = 1 - Math.Pow(1 - u, 3); await Task.Delay(12); }
        Opacity = 1;
    }

    void Launch() { Process.Start(Path.Combine(Own(folder.Trim()), "Exilesmith.exe")); }

    async Task Go()
    {
        if (done) { if (!uninstalling) Launch(); Close(); return; }
        bool clean = wipe.Checked; wipe.Visible = false;
        if (!uninstalling && updating == null && folderBox.Visible)
        {
            folder = folderBox.Text.Trim(); shortcut = shortcutBox.Checked;
            folderLabel.Visible = folderBox.Visible = browse.Visible = shortcutBox.Visible = false;
        }
        busy = true; primary.Visible = secondary.Visible = false;
        heading.Text = uninstalling ? "Removing Exilesmith" : updating != null ? "Updating Exilesmith" : "Installing Exilesmith"; message.Text = "";
        float k = ClientSize.Width / 360f; // while it works, and when it is done, the logo sits in the middle
        await Glide((int)(96 * k), (int)(290 * k), (int)(324 * k));
        string target = folder.Trim(), problem = null; bool ready = true;
        try
        {
            if (uninstalling) { logo.Smash(); await Task.Run(() => Uninstall(clean)); }
            else { logo.Hammer(); await Task.Run(() => { if (updating != null) WaitForExit(target); target = Own(target); ready = Install(target, shortcut); }); }
        }
        catch (Exception ex) { problem = ex.Message; }
        busy = false; done = problem == null;
        if (problem != null && !uninstalling && updating == null) { logo.Stop(); busy = false; done = false; Options("Exilesmith was not installed", problem); return; } // back to the questions, with what went wrong
        if (problem != null)
        {
            logo.Stop(); heading.Text = uninstalling ? "Exilesmith was not removed" : "Exilesmith was not installed";
            wipe.Visible = uninstalling; message.Text = problem; logo.Top = (int)(6 * k); heading.Top = (int)(200 * k); message.Top = (int)(234 * k); // back to the questions' layout, with the tick box
            primary.Text = "Try again"; secondary.Text = "Close"; primary.Visible = secondary.Visible = true; return;
        }
        if (uninstalling) await logo.Break(); else await logo.Settle(); // the anvil breaks, or the blades come in
        if (!uninstalling && ready && updating != null) { await Task.Delay(450); Launch(); Close(); return; } // an update reopens the app by itself
        primary.Visible = true;
        heading.Text = uninstalling ? "Exilesmith is removed" : "Exilesmith is installed";
        if (uninstalling) { message.Text = ""; primary.Text = "Done"; primary.Left = 130; return; }
        message.Text = ready ? "" : "Setup could not finish here. Open Exilesmith and it tries again.";
        secondary.Text = "Close"; primary.Text = ready ? "Launch" : "Open"; secondary.Visible = true; // a fresh install asks before it launches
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

    // what unpacking adds on top of the files already there, and room for the setup step's two copies of Path of Building
    static long Needed(string target)
    {
        long size = 150L << 20;
        using (var zip = new ZipArchive(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")))
            foreach (var e in zip.Entries)
            {
                var old = new FileInfo(Path.Combine(target, e.FullName));
                size += e.Length - (old.Exists ? old.Length : 0);
            }
        return size;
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
        // checked before anything is deleted: a full disk must not leave half an app
        string root = Path.GetPathRoot(target);
        long need = Needed(target), have = root.StartsWith(@"\\") ? long.MaxValue : new DriveInfo(root).AvailableFreeSpace; // a network folder does not say
        if (have < need) throw new Exception("Not enough disk space: " + (need - have) / 1048576 + " MB more is needed.");
        if (File.Exists(exe))
        {
            try { File.Delete(exe); } catch { throw new Exception("Close Exilesmith, then try again."); }
        }
        // an update writes over the old copy, so clear what is made afresh: files dropped since would stay for good
        if (Ours(target))
            foreach (var old in new[] { "locales", @"resources\app\pob-bundle", @"resources\app\engine\pob", @"resources\app\upgrade-checker\vendor" })
                try { Directory.Delete(Path.Combine(target, old), true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        if (Ours(target))
            try { File.Delete(Path.Combine(target, "dxcompiler.dll")); } catch (IOException) { } catch (UnauthorizedAccessException) { }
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
