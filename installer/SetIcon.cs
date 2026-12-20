// Writes an .ico into a finished .exe (Electron ships with its own icon). Loaded by build.ps1.
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class SetIcon
{
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string file, bool deleteAll);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);

    public static void Apply(string exe, string ico)
    {
        byte[] file = File.ReadAllBytes(ico);
        int count = BitConverter.ToUInt16(file, 4);
        var group = new MemoryStream();
        group.Write(file, 0, 6);
        IntPtr h = BeginUpdateResource(exe, false);
        if (h == IntPtr.Zero) throw new Exception("Cannot open " + exe);
        for (int i = 0; i < count; i++)
        {
            int entry = 6 + 16 * i, size = BitConverter.ToInt32(file, entry + 8);
            var image = new byte[size];
            Array.Copy(file, BitConverter.ToInt32(file, entry + 12), image, 0, size);
            if (!UpdateResource(h, (IntPtr)3, (IntPtr)(i + 1), 1033, image, size)) throw new Exception("Cannot write the icon");
            group.Write(file, entry, 12);
            group.Write(BitConverter.GetBytes((ushort)(i + 1)), 0, 2);
        }
        byte[] g = group.ToArray();
        // 1 is the icon group Electron's exe already uses, in US English
        if (!UpdateResource(h, (IntPtr)14, (IntPtr)1, 1033, g, g.Length) || !EndUpdateResource(h, false)) throw new Exception("Cannot write the icon");
    }
}
