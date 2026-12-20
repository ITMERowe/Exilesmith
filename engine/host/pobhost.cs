// Runs a Lua script with Path of Building's own lua51.dll (the LuaJIT build PoB ships), so PoB's Lua files load unmodified.
// Usage: pobhost.exe <script.lua>   (working directory = the PoB folder to run in)
using System;
using System.IO;
using System.Runtime.InteropServices;
static class H {
  const string L = "lua51.dll";
  [DllImport(L, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr luaL_newstate();
  [DllImport(L, CallingConvention = CallingConvention.Cdecl)] static extern void luaL_openlibs(IntPtr s);
  [DllImport(L, CallingConvention = CallingConvention.Cdecl)] static extern int luaL_loadfile(IntPtr s, [MarshalAs(UnmanagedType.LPStr)] string f);
  [DllImport(L, CallingConvention = CallingConvention.Cdecl)] static extern int lua_pcall(IntPtr s, int a, int r, int e);
  [DllImport(L, CallingConvention = CallingConvention.Cdecl)] static extern IntPtr lua_tolstring(IntPtr s, int i, out UIntPtr n);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool SetDllDirectory(string p);
  static int Main(string[] a) {
    if (a.Length < 1) { Console.Error.WriteLine("usage: pobhost <script.lua>"); return 2; }
    SetDllDirectory(Path.GetDirectoryName(System.Reflection.Assembly.GetExecutingAssembly().Location));
    IntPtr s = luaL_newstate(); luaL_openlibs(s);
    int rc = luaL_loadfile(s, a[0]); if (rc == 0) rc = lua_pcall(s, 0, 0, 0);
    if (rc != 0) { UIntPtr n; IntPtr p = lua_tolstring(s, -1, out n); Console.Error.WriteLine("Lua error: " + Marshal.PtrToStringAnsi(p)); return 1; }
    return 0;
  }
}
