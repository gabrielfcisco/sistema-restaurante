using System;
using System.Diagnostics;
using System.IO;
class Panel {
    [STAThread] static void Main() {
        var script = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "painel.ps1");
        var process = new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe"));
        process.Arguments = "-NoProfile -ExecutionPolicy Bypass -STA -File \"" + script + "\"";
        process.UseShellExecute = false;
        process.CreateNoWindow = true;
        Process.Start(process);
    }
}
