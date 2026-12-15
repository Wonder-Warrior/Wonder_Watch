using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("WonderWatch Desktop")]
[assembly: AssemblyDescription("WonderWatch Desktop Client")]
[assembly: AssemblyProduct("WonderWatch Desktop")]


namespace WonderWatchDesktop
{
    internal static class NativeMethods
    {
        public const int DWMWA_USE_IMMERSIVE_DARK_MODE_OLD = 19;
        public const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        public const int DWMWA_BORDER_COLOR = 34;
        public const int DWMWA_CAPTION_COLOR = 35;

        public const int WM_SYSCOMMAND = 0x0112;
        public const int MF_SEPARATOR = 0x0800;
        public const int MF_STRING = 0x0000;

        public const int CMD_HOME = 0x1002;
        public const int CMD_RELOAD = 0x1003;
        public const int CMD_FULLSCREEN = 0x1004;
        public const int CMD_CHECK_UPDATES = 0x1005;

        [DllImport("dwmapi.dll")]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr GetSystemMenu(IntPtr hWnd, bool bRevert);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool AppendMenu(IntPtr hMenu, int uFlags, int uIDNewItem, string lpNewItem);

        public const int GWL_STYLE = -16;
        public const int WS_MINIMIZEBOX = 0x00020000;
        public const int WS_SYSMENU = 0x00080000;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_FRAMECHANGED = 0x0020;

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        // WinForms strips WS_MINIMIZEBOX when FormBorderStyle = None, which blocks Windows' three-finger swipe down minimize gesture.
        public static void EnableBorderlessMinimize(IntPtr handle)
        {
            try
            {
                int style = GetWindowLong(handle, GWL_STYLE);
                SetWindowLong(handle, GWL_STYLE, style | WS_MINIMIZEBOX | WS_SYSMENU);
                SetWindowPos(handle, IntPtr.Zero, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);
            }
            catch { }
        }

        public static void ApplyDarkTitleBar(IntPtr handle)
        {
            try
            {
                int darkMode = 1;
                if (DwmSetWindowAttribute(handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkMode, sizeof(int)) != 0)
                {
                    DwmSetWindowAttribute(handle, DWMWA_USE_IMMERSIVE_DARK_MODE_OLD, ref darkMode, sizeof(int));
                }
                // Match #050608 surface-950 caption color (Win32 COLORREF is 0x00BBGGRR)
                int captionColor = 0x00080605;
                DwmSetWindowAttribute(handle, DWMWA_CAPTION_COLOR, ref captionColor, sizeof(int));

                // Match #171821 surface-800 border color
                int borderColor = 0x00211817;
                DwmSetWindowAttribute(handle, DWMWA_BORDER_COLOR, ref borderColor, sizeof(int));
            }
            catch
            {
                // Non-critical on older Windows 10 builds
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private const string DefaultHomeUrl = "https://wonder-warrior.github.io/Wonder_Watch/";
        private static readonly Color BgDark = Color.FromArgb(255, 5, 6, 8);       // #050608
        private static readonly Color BrandLime = Color.FromArgb(255, 59, 255, 83); // #3BFF53

        private readonly WebView2 webView;
        private readonly Panel splashPanel;
        private readonly AnimatedEmblemSpinner splashSpinner;
        private readonly Label splashStatusLabel;
        private readonly Panel errorPanel;
        private readonly Label errorTitleLabel;
        private readonly Label errorMessageLabel;
        private readonly Label errorCodeLabel;
        private readonly RoundedActionButton errorRetryButton;
        private string lastAttemptedUrl;
        private readonly string startUrl;
        private readonly string appDataDir;
        private readonly string userDataDir;
        private readonly string smokeTestLogPath;

        private CoreWebView2Environment sharedEnvironment;
        private readonly DiscordRpcClient discordRpc = new DiscordRpcClient();
        private bool isInitialized;
        private bool isFullscreen;
        private readonly LocalMediaServer localMediaServer = new LocalMediaServer();
        private bool isAppFullscreen;
        private bool isElementFullscreen;
        private bool isEpisodeFsTransition;
        private int episodeFsTransitionSeq;
        private readonly System.Collections.Generic.List<CoreWebView2Frame> childFrames = new System.Collections.Generic.List<CoreWebView2Frame>();
        private int simFullscreenSeq;
        private int fullscreenEventSeq;
        private FormWindowState prevWindowState = FormWindowState.Normal;
        private FormBorderStyle prevBorderStyle = FormBorderStyle.Sizable;
        private Rectangle prevBounds;
        private string pendingUpdateExeUrl = null;
        private string pendingUpdateLocalVer = null;
        private string pendingUpdateRemoteVer = null;
        private string pendingStartupUpdateJson = null;
        private bool isDownloadingUpdate = false;
        private string anime4kMode = "off";
        private string activeRpcAnimeId = null;
        private string activeRpcThumbUrl = null;
        private string activeRpcTitle = null;

        private static string SanitizeStartUrl(string initialUrl)
        {
            if (string.IsNullOrWhiteSpace(initialUrl)) return DefaultHomeUrl;
            try
            {
                Uri u = new Uri(initialUrl);
                if (u.Scheme == Uri.UriSchemeHttps && u.Host.Equals("wonder-warrior.github.io", StringComparison.OrdinalIgnoreCase))
                {
                    return u.AbsoluteUri;
                }
                if ((u.Scheme == Uri.UriSchemeHttp || u.Scheme == Uri.UriSchemeHttps) &&
                    (u.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || u.Host == "127.0.0.1"))
                {
                    return u.AbsoluteUri;
                }
            }
            catch { }
            return DefaultHomeUrl;
        }

        private static void EnsureHighPerformanceGpuPreference()
        {
            try
            {
                using (var key = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\DirectX\UserGpuPreferences"))
                {
                    if (key != null)
                    {
                        key.SetValue(Application.ExecutablePath, "GpuPreference=2;", Microsoft.Win32.RegistryValueKind.String);
                    }
                }
            }
            catch { }
        }

        private static string EscapeJsString(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "\\n");
        }

        private void DispatchUpdateStatusToWeb(string state, string currentVer, string latestVer, string message, int progress, bool queueIfNotReady)
        {
            string payloadJson = string.Format(
                "{{\"state\":\"{0}\",\"platform\":\"desktop\",\"currentVersion\":\"{1}\",\"latestVersion\":\"{2}\",\"message\":\"{3}\",\"progress\":{4}}}",
                EscapeJsString(state),
                EscapeJsString(currentVer),
                EscapeJsString(latestVer),
                EscapeJsString(message),
                progress
            );

            Action sendAction = delegate
            {
                if (IsDisposed) return;
                if (webView != null && webView.CoreWebView2 != null)
                {
                    string js = "(function(){if(typeof window.__wwOnUpdateStatus==='function'){window.__wwOnUpdateStatus(" + payloadJson + ");return 'OK';}return 'NO_FN';})()";
                    var t = webView.CoreWebView2.ExecuteScriptAsync(js);
                    t.ContinueWith(resTask =>
                    {
                        try
                        {
                            string r = resTask.Result != null ? resTask.Result.Trim('"') : "";
                            if (r != "OK" && queueIfNotReady)
                            {
                                pendingStartupUpdateJson = payloadJson;
                            }
                        }
                        catch
                        {
                            if (queueIfNotReady) pendingStartupUpdateJson = payloadJson;
                        }
                    });
                }
                else if (queueIfNotReady)
                {
                    pendingStartupUpdateJson = payloadJson;
                }
            };

            if (InvokeRequired) BeginInvoke(sendAction);
            else sendAction();
        }

        private void CheckForUpdatesAsync(bool manual)
        {
            if (isDownloadingUpdate) return;
            Version localVerInit = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version;
            string localStrInit = new Version(localVerInit.Major, localVerInit.Minor, Math.Max(0, localVerInit.Build)).ToString(3);
            if (manual)
            {
                DispatchUpdateStatusToWeb("checking", localStrInit, "", "Looking for the latest WonderWatch release...", 0, false);
            }

            System.Threading.Tasks.Task.Run(() =>
            {
                Version localVer = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version;
                Version local3 = new Version(localVer.Major, localVer.Minor, Math.Max(0, localVer.Build));
                string localStr = local3.ToString(3);
                try
                {
                    try { System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12 | (System.Net.SecurityProtocolType)12288; }
                    catch { System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12; }

                    string json = null;
                    Exception lastErr = null;
                    string ts = DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString();
                    string[] urls = new string[]
                    {
                        "https://wonder-warrior.github.io/Wonder_Watch/version.json?t=" + ts,
                        "https://raw.githubusercontent.com/wonder-warrior/Wonder_Watch/main/version.json?t=" + ts
                    };
                    foreach (string url in urls)
                    {
                        try
                        {
                            using (var wc = new System.Net.WebClient())
                            {
                                wc.Encoding = System.Text.Encoding.UTF8;
                                wc.Headers.Add("User-Agent", "WonderWatchDesktop");
                                wc.Headers.Add("Cache-Control", "no-cache");
                                json = wc.DownloadString(url);
                                if (!string.IsNullOrWhiteSpace(json)) break;
                            }
                        }
                        catch (Exception ex)
                        {
                            lastErr = ex;
                        }
                    }

                    if (string.IsNullOrWhiteSpace(json))
                    {
                        if (manual && !IsDisposed)
                        {
                            string errText = lastErr != null ? lastErr.Message : "Network error";
                            DispatchUpdateStatusToWeb("error", localStr, "", "Unable to check for updates: " + errText, 0, false);
                        }
                        return;
                    }

                    var verMatch = System.Text.RegularExpressions.Regex.Match(json, @"""desktop""\s*:\s*\{[^}]*""version""\s*:\s*""([0-9]+\.[0-9]+\.[0-9]+)""");
                    var urlMatch = System.Text.RegularExpressions.Regex.Match(json, @"""desktop""\s*:\s*\{[^}]*""exeUrl""\s*:\s*""([^""]+)""");
                    if (!verMatch.Success || !urlMatch.Success)
                    {
                        if (manual && !IsDisposed)
                        {
                            DispatchUpdateStatusToWeb("error", localStr, "", "Unable to read version info from update server.", 0, false);
                        }
                        return;
                    }

                    Version remoteVer = new Version(verMatch.Groups[1].Value);
                    string remoteStr = remoteVer.ToString(3);
                    if (remoteVer <= local3)
                    {
                        pendingUpdateExeUrl = null;
                        if (manual && !IsDisposed)
                        {
                            DispatchUpdateStatusToWeb("up_to_date", localStr, remoteStr, "You are running the latest version of WonderWatch Desktop.", 0, false);
                        }
                        return;
                    }

                    pendingUpdateExeUrl = urlMatch.Groups[1].Value;
                    pendingUpdateLocalVer = localStr;
                    pendingUpdateRemoteVer = remoteStr;
                    if (!IsDisposed)
                    {
                        DispatchUpdateStatusToWeb(
                            "available",
                            localStr,
                            remoteStr,
                            "A new version of WonderWatch Desktop is ready. Would you like to update now?",
                            0,
                            !manual
                        );
                    }
                }
                catch (Exception ex)
                {
                    if (manual && !IsDisposed)
                    {
                        DispatchUpdateStatusToWeb("error", localStr, "", "Unable to check for updates: " + ex.Message, 0, false);
                    }
                }
            });
        }

        private void StartPendingUpdateAsync()
        {
            if (isDownloadingUpdate) return;
            string exeUrl = pendingUpdateExeUrl;
            string localStr = pendingUpdateLocalVer ?? "";
            string remoteStr = pendingUpdateRemoteVer ?? "";
            if (string.IsNullOrEmpty(exeUrl))
            {
                DispatchUpdateStatusToWeb("error", localStr, remoteStr, "No pending update found. Please check for updates again.", 0, false);
                return;
            }

            isDownloadingUpdate = true;
            DispatchUpdateStatusToWeb("downloading", localStr, remoteStr, "Downloading WonderWatch v" + remoteStr + "...", 0, false);

            System.Threading.Tasks.Task.Run(() =>
            {
                try
                {
                    try { System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12 | (System.Net.SecurityProtocolType)12288; }
                    catch { System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12; }

                    string currentExe = Application.ExecutablePath;
                    string newExe = currentExe + ".new";
                    int lastReportedPct = -1;
                    string bustedUrl = exeUrl + (exeUrl.IndexOf('?') >= 0 ? "&t=" : "?t=") + DateTimeOffset.UtcNow.ToUnixTimeSeconds();

                    using (var dl = new System.Net.WebClient())
                    {
                        dl.Headers.Add("User-Agent", "WonderWatchDesktop");
                        dl.Headers.Add("Cache-Control", "no-cache");
                        dl.DownloadProgressChanged += delegate(object s, System.Net.DownloadProgressChangedEventArgs ev)
                        {
                            int pct = ev.ProgressPercentage;
                            if (pct != lastReportedPct && (pct == 100 || pct - lastReportedPct >= 3))
                            {
                                lastReportedPct = pct;
                                DispatchUpdateStatusToWeb("downloading", localStr, remoteStr, "Downloading WonderWatch v" + remoteStr + "...", pct, false);
                            }
                        };
                        dl.DownloadFileTaskAsync(new Uri(bustedUrl), newExe).GetAwaiter().GetResult();
                    }

                    if (!File.Exists(newExe) || new FileInfo(newExe).Length < 50000)
                    {
                        isDownloadingUpdate = false;
                        DispatchUpdateStatusToWeb("error", localStr, remoteStr, "Downloaded update file was incomplete. Please try again.", 0, false);
                        return;
                    }

                    // Verify downloaded EXE is actually newer than the running EXE to prevent infinite update loops
                    try
                    {
                        Version localVerCheck = System.Reflection.Assembly.GetExecutingAssembly().GetName().Version;
                        Version local3Check = new Version(localVerCheck.Major, localVerCheck.Minor, Math.Max(0, localVerCheck.Build));
                        FileVersionInfo fvi = FileVersionInfo.GetVersionInfo(newExe);
                        Version dlVer = new Version(fvi.FileMajorPart, fvi.FileMinorPart, Math.Max(0, fvi.FileBuildPart));
                        if (dlVer <= local3Check)
                        {
                            try { File.Delete(newExe); } catch { }
                            isDownloadingUpdate = false;
                            DispatchUpdateStatusToWeb("error", localStr, remoteStr, "Update server still has v" + dlVer.ToString(3) + " cached. Please wait a minute and retry.", 0, false);
                            return;
                        }
                    }
                    catch { }

                    DispatchUpdateStatusToWeb("installing", localStr, remoteStr, "Installing v" + remoteStr + " and restarting WonderWatch...", 100, false);
                    System.Threading.Thread.Sleep(400);

                    // Retry move up to 15 times so WebView2 has plenty of time to release its file lock before relaunching
                    string batPath = Path.Combine(Path.GetTempPath(), "ww_update_" + Process.GetCurrentProcess().Id + ".cmd");
                    string batContent =
                        "@echo off\r\n" +
                        "set /a tries=0\r\n" +
                        ":retry\r\n" +
                        "ping 127.0.0.1 -n 2 > nul\r\n" +
                        "move /y \"" + newExe + "\" \"" + currentExe + "\" > nul 2>&1\r\n" +
                        "if exist \"" + newExe + "\" (\r\n" +
                        "  set /a tries+=1\r\n" +
                        "  if %tries% LSS 15 goto retry\r\n" +
                        ")\r\n" +
                        "start \"\" \"" + currentExe + "\"\r\n" +
                        "del \"%~f0\"\r\n";
                    File.WriteAllText(batPath, batContent, Encoding.ASCII);

                    Process.Start(new ProcessStartInfo("cmd.exe", "/c \"" + batPath + "\"")
                    {
                        CreateNoWindow = true,
                        UseShellExecute = false
                    });
                    if (!IsDisposed)
                    {
                        BeginInvoke((Action)(() => Application.Exit()));
                    }
                }
                catch (Exception ex)
                {
                    isDownloadingUpdate = false;
                    DispatchUpdateStatusToWeb("error", localStr, remoteStr, "Update failed: " + ex.Message, 0, false);
                }
            });
        }

        public MainForm(string initialUrl, string customProfileDir, string smokeLogPath)
        {
            startUrl = SanitizeStartUrl(initialUrl);
            appDataDir = string.IsNullOrWhiteSpace(customProfileDir)
                ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WonderWatchDesktop")
                : customProfileDir;
            userDataDir = Path.Combine(appDataDir, "UserData");
            smokeTestLogPath = smokeLogPath;

            if (!string.IsNullOrEmpty(smokeTestLogPath))
            {
                ShowInTaskbar = false;
                Opacity = 0;
            }
            else
            {
                EnsureHighPerformanceGpuPreference();
                Shown += (s, e) => CheckForUpdatesAsync(false);
            }

            Text = "WonderWatch";
            BackColor = BgDark;
            MinimumSize = new Size(480, 360);
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1340, 840);
            KeyPreview = true;

            try
            {
                Icon exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (exeIcon != null)
                {
                    Icon = exeIcon;
                }
            }
            catch
            {
            }

            if (string.IsNullOrEmpty(smokeTestLogPath))
            {
                RestoreWindowState();
            }

            webView = new WebView2();
            webView.Dock = DockStyle.Fill;
            webView.DefaultBackgroundColor = BgDark;
            webView.KeyDown += delegate(object s, KeyEventArgs e)
            {
                if (e.KeyCode == Keys.F11)
                {
                    ToggleFullscreen();
                    e.Handled = true;
                    return;
                }
                if (e.KeyCode == Keys.Escape && isFullscreen && (webView.CoreWebView2 == null || !webView.CoreWebView2.ContainsFullScreenElement))
                {
                    isAppFullscreen = false;
                    SetFullscreen(false);
                    e.Handled = true;
                }
            };
            Controls.Add(webView);

            // Dark startup splash matching mobile animated loading emblem
            splashPanel = new Panel();
            splashPanel.Dock = DockStyle.Fill;
            splashPanel.BackColor = BgDark;

            Panel centerBox = new Panel();
            centerBox.Size = new Size(340, 210);
            centerBox.BackColor = BgDark;

            splashSpinner = new AnimatedEmblemSpinner();
            splashSpinner.Size = new Size(108, 108);
            splashSpinner.Location = new Point(116, 4);

            Panel brandRow = new Panel();
            brandRow.Size = new Size(340, 34);
            brandRow.Location = new Point(0, 124);
            brandRow.BackColor = BgDark;

            Label wonderLabel = new Label();
            wonderLabel.Text = "WONDER";
            wonderLabel.ForeColor = Color.White;
            wonderLabel.Font = new Font("Segoe UI", 16f, FontStyle.Bold);
            wonderLabel.AutoSize = true;

            Label watchLabel = new Label();
            watchLabel.Text = "WATCH";
            watchLabel.ForeColor = BrandLime;
            watchLabel.Font = new Font("Segoe UI", 16f, FontStyle.Bold);
            watchLabel.AutoSize = true;

            brandRow.Controls.Add(wonderLabel);
            brandRow.Controls.Add(watchLabel);
            brandRow.Layout += delegate
            {
                int totalW = wonderLabel.Width + watchLabel.Width - 4;
                int startX = Math.Max(0, (brandRow.Width - totalW) / 2);
                wonderLabel.Location = new Point(startX, 2);
                watchLabel.Location = new Point(startX + wonderLabel.Width - 4, 2);
            };

            splashStatusLabel = new Label();
            splashStatusLabel.Text = "Initializing WonderWatch...";
            splashStatusLabel.ForeColor = Color.FromArgb(255, 161, 161, 170);
            splashStatusLabel.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            splashStatusLabel.TextAlign = ContentAlignment.MiddleCenter;
            splashStatusLabel.SetBounds(0, 164, 340, 24);

            centerBox.Controls.Add(splashSpinner);
            centerBox.Controls.Add(brandRow);
            centerBox.Controls.Add(splashStatusLabel);

            splashPanel.Controls.Add(centerBox);
            splashPanel.Resize += delegate
            {
                centerBox.Location = new Point(
                    Math.Max(0, (splashPanel.Width - centerBox.Width) / 2),
                    Math.Max(0, (splashPanel.Height - centerBox.Height) / 2)
                );
            };

            Controls.Add(splashPanel);
            splashPanel.BringToFront();

            // Custom dark connection-error overlay (replaces Microsoft Edge's stock error screen)
            lastAttemptedUrl = startUrl;
            errorPanel = new Panel();
            errorPanel.Dock = DockStyle.Fill;
            errorPanel.BackColor = BgDark;
            errorPanel.Visible = false;

            Panel errorCard = new Panel();
            errorCard.Size = new Size(440, 326);
            errorCard.BackColor = Color.Transparent;
            errorCard.Paint += delegate(object s, PaintEventArgs pe)
            {
                Graphics g = pe.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                RectangleF cardRect = new RectangleF(1f, 1f, errorCard.Width - 3f, errorCard.Height - 3f);
                using (GraphicsPath path = CreateRoundedRectF(cardRect, 24f))
                using (SolidBrush bg = new SolidBrush(Color.FromArgb(255, 11, 12, 16)))
                using (Pen border = new Pen(Color.FromArgb(255, 42, 44, 54), 1.2f))
                {
                    g.FillPath(bg, path);
                    g.DrawPath(border, path);
                }
            };

            Control errorIcon = new OfflineIconBadge();
            errorIcon.Size = new Size(68, 68);
            errorIcon.Location = new Point((errorCard.Width - 68) / 2, 28);

            Label errBrandLabel = new Label();
            errBrandLabel.Text = "WONDERWATCH";
            errBrandLabel.ForeColor = BrandLime;
            errBrandLabel.BackColor = Color.FromArgb(255, 11, 12, 16);
            errBrandLabel.Font = new Font("Segoe UI", 8.5f, FontStyle.Bold);
            errBrandLabel.TextAlign = ContentAlignment.MiddleCenter;
            errBrandLabel.SetBounds(24, 108, errorCard.Width - 48, 18);

            errorTitleLabel = new Label();
            errorTitleLabel.Text = "Connection Failed";
            errorTitleLabel.ForeColor = Color.White;
            errorTitleLabel.BackColor = Color.FromArgb(255, 11, 12, 16);
            errorTitleLabel.Font = new Font("Segoe UI", 16f, FontStyle.Bold);
            errorTitleLabel.TextAlign = ContentAlignment.MiddleCenter;
            errorTitleLabel.SetBounds(24, 130, errorCard.Width - 48, 32);

            errorMessageLabel = new Label();
            errorMessageLabel.Text = "We couldn't connect to WonderWatch. Please check your internet connection and try again.";
            errorMessageLabel.ForeColor = Color.FromArgb(255, 161, 161, 170);
            errorMessageLabel.BackColor = Color.FromArgb(255, 11, 12, 16);
            errorMessageLabel.Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
            errorMessageLabel.TextAlign = ContentAlignment.TopCenter;
            errorMessageLabel.SetBounds(36, 166, errorCard.Width - 72, 44);

            errorCodeLabel = new Label();
            errorCodeLabel.Text = "OFFLINE";
            errorCodeLabel.ForeColor = Color.FromArgb(255, 113, 113, 122);
            errorCodeLabel.BackColor = Color.FromArgb(255, 11, 12, 16);
            errorCodeLabel.Font = new Font("Consolas", 8.5f, FontStyle.Regular);
            errorCodeLabel.TextAlign = ContentAlignment.MiddleCenter;
            errorCodeLabel.SetBounds(36, 214, errorCard.Width - 72, 20);

            errorRetryButton = new RoundedActionButton(
                "Try Again",
                BrandLime,
                Color.FromArgb(255, 106, 255, 127),
                Color.FromArgb(255, 8, 10, 12),
                Color.Transparent
            );
            errorRetryButton.SetBounds(48, 252, 166, 42);
            errorRetryButton.Click += delegate { RetryConnection(); };

            RoundedActionButton errorHomeButton = new RoundedActionButton(
                "Go Home",
                Color.FromArgb(255, 23, 24, 33),
                Color.FromArgb(255, 34, 36, 48),
                Color.FromArgb(255, 228, 228, 231),
                Color.FromArgb(255, 63, 63, 70)
            );
            errorHomeButton.SetBounds(226, 252, 166, 42);
            errorHomeButton.Click += delegate
            {
                lastAttemptedUrl = DefaultHomeUrl;
                RetryConnection();
            };

            errorCard.Controls.Add(errorIcon);
            errorCard.Controls.Add(errBrandLabel);
            errorCard.Controls.Add(errorTitleLabel);
            errorCard.Controls.Add(errorMessageLabel);
            errorCard.Controls.Add(errorCodeLabel);
            errorCard.Controls.Add(errorRetryButton);
            errorCard.Controls.Add(errorHomeButton);

            errorPanel.Controls.Add(errorCard);
            errorPanel.Resize += delegate
            {
                errorCard.Location = new Point(
                    Math.Max(0, (errorPanel.Width - errorCard.Width) / 2),
                    Math.Max(0, (errorPanel.Height - errorCard.Height) / 2)
                );
            };
            Controls.Add(errorPanel);
        }

        private void ShowConnectionError(CoreWebView2WebErrorStatus status)
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => ShowConnectionError(status)));
                return;
            }
            string title = "Connection Failed";
            string desc = "We couldn't reach WonderWatch right now. Check your internet connection and try again.";
            if (status == CoreWebView2WebErrorStatus.Disconnected || status == CoreWebView2WebErrorStatus.HostNameNotResolved)
            {
                title = "No Internet Connection";
                desc = "You appear to be offline. Reconnect to the internet and press Try Again.";
            }
            else if (status == CoreWebView2WebErrorStatus.Timeout)
            {
                title = "Connection Timed Out";
                desc = "The server took too long to respond. Please check your connection and try again.";
            }
            else if (status == CoreWebView2WebErrorStatus.CannotConnect || status == CoreWebView2WebErrorStatus.ServerUnreachable)
            {
                title = "Unable to Reach Server";
                desc = "WonderWatch could not connect to the server. Please try again in a moment.";
            }

            errorTitleLabel.Text = title;
            errorMessageLabel.Text = desc;
            errorCodeLabel.Text = "STATUS: " + status.ToString().ToUpperInvariant();
            errorRetryButton.Text = "Try Again";
            errorRetryButton.Enabled = true;
            errorPanel.Visible = true;
            errorPanel.BringToFront();
        }

        private void HideConnectionError()
        {
            if (InvokeRequired)
            {
                BeginInvoke((Action)(() => HideConnectionError()));
                return;
            }
            errorPanel.Visible = false;
            errorRetryButton.Text = "Try Again";
            errorRetryButton.Enabled = true;
        }

        private void RetryConnection()
        {
            if (webView == null || webView.CoreWebView2 == null) return;
            errorRetryButton.Text = "Reconnecting...";
            errorRetryButton.Enabled = false;
            string target = !string.IsNullOrWhiteSpace(lastAttemptedUrl) ? lastAttemptedUrl : DefaultHomeUrl;
            try
            {
                webView.CoreWebView2.Navigate(target);
            }
            catch
            {
                errorRetryButton.Text = "Try Again";
                errorRetryButton.Enabled = true;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            NativeMethods.ApplyDarkTitleBar(Handle);
            InstallSystemMenuItems();
        }

        protected override async void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (!isInitialized)
            {
                isInitialized = true;
                await InitializeWebViewAsync();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            SaveWindowState();
            KillActiveYtDlp();
            localMediaServer.Dispose();
            discordRpc.Dispose();
            base.OnFormClosing(e);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMethods.WM_SYSCOMMAND)
            {
                int cmd = m.WParam.ToInt32() & 0xFFF0;
                if (cmd == NativeMethods.CMD_HOME)
                {
                    NavigateHome();
                    return;
                }
                if (cmd == NativeMethods.CMD_RELOAD)
                {
                    ReloadPage();
                    return;
                }
                if (cmd == NativeMethods.CMD_FULLSCREEN)
                {
                    ToggleFullscreen();
                    return;
                }
                if (cmd == NativeMethods.CMD_CHECK_UPDATES)
                {
                    CheckForUpdatesAsync(true);
                    return;
                }
            }
            base.WndProc(ref m);
        }

        private void InstallSystemMenuItems()
        {
            try
            {
                IntPtr sysMenu = NativeMethods.GetSystemMenu(Handle, false);
                if (sysMenu == IntPtr.Zero) return;
                NativeMethods.AppendMenu(sysMenu, NativeMethods.MF_SEPARATOR, 0, null);
                NativeMethods.AppendMenu(sysMenu, NativeMethods.MF_STRING, NativeMethods.CMD_HOME, "WonderWatch Home\tAlt+H");
                NativeMethods.AppendMenu(sysMenu, NativeMethods.MF_STRING, NativeMethods.CMD_RELOAD, "Reload\tF5");
                NativeMethods.AppendMenu(sysMenu, NativeMethods.MF_STRING, NativeMethods.CMD_FULLSCREEN, "Toggle Fullscreen\tF11");
                NativeMethods.AppendMenu(sysMenu, NativeMethods.MF_STRING, NativeMethods.CMD_CHECK_UPDATES, "Check for Updates...");
            }
            catch
            {
            }
        }

        private async Task InitializeWebViewAsync()
        {
            try
            {
                Directory.CreateDirectory(userDataDir);

                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions();
                options.AreBrowserExtensionsEnabled = true;
                options.AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required --disable-features=OverscrollHistoryNavigation --force_high_performance_gpu";

                sharedEnvironment = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
                await webView.EnsureCoreWebView2Async(sharedEnvironment);

                ConfigureWebViewSettings();
                WireWebViewEvents();

                await EnsureContentFilterExtensionAsync();

                // Identify Desktop Client to WonderWatch frontend, enforce app-like selection, & hide Apps links
                await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                    "(function(){" +
                    "window.__WONDERWATCH_DESKTOP__=true;" +
                    "try{" +
                    "var g=document.createElement('style');" +
                    "g.textContent='html,body{overscroll-behavior-x:none!important;}';" +
                    "(document.head||document.documentElement).appendChild(g);" +
                    "}catch(e){}" +
                    "try{if(location.hostname.indexOf('github.io')!==-1||location.hostname==='localhost'||location.hostname==='127.0.0.1'||location.protocol==='file:'){" +
                    "var s=document.createElement('style');" +
                    "s.textContent='*,*::before,*::after{-webkit-user-select:none!important;user-select:none!important;}input,textarea,[contenteditable=\"true\"]{-webkit-user-select:text!important;user-select:text!important;}#navAppsLink,#mobileNavAppsLink,a[href=\"downloads.html\"]{display:none!important;}';" +
                    "(document.head||document.documentElement).appendChild(s);" +
                    "}}catch(e){}" +
                    "})();"
                );
                await webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(Anime4kEngine.GetDocumentCreatedScript());

                UpdateSplashStatus("Loading WonderWatch...");
                if (!string.IsNullOrEmpty(smokeTestLogPath))
                {
                    await RunSmokeTestAsync();
                    Close();
                    return;
                }
                webView.CoreWebView2.Navigate(startUrl);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                DialogResult res = MessageBox.Show(
                    "Microsoft Edge WebView2 Runtime is required to run WonderWatch Desktop.\n\nWould you like to open the official Microsoft download page now?",
                    "WonderWatch Desktop - Runtime Required",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Information
                );
                if (res == DialogResult.Yes)
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo("https://go.microsoft.com/fwlink/p/?LinkId=2124703") { UseShellExecute = true });
                    }
                    catch { }
                }
                Close();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to initialize WonderWatch Desktop:\n\n" + ex.Message,
                    "WonderWatch Desktop Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Close();
            }
        }

        private static void ApplyAppWebViewSettings(CoreWebView2Settings settings)
        {
            if (settings == null) return;
            settings.IsStatusBarEnabled = false;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreDevToolsEnabled = false;
            settings.IsZoomControlEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.IsSwipeNavigationEnabled = false;
            settings.IsBuiltInErrorPageEnabled = false;
            settings.IsWebMessageEnabled = true;
        }

        private void ConfigureWebViewSettings()
        {
            CoreWebView2Settings settings = webView.CoreWebView2.Settings;
            ApplyAppWebViewSettings(settings);
            try
            {
                if (!string.IsNullOrEmpty(settings.UserAgent) && settings.UserAgent.IndexOf("WonderWatchDesktop", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    settings.UserAgent = settings.UserAgent + " WonderWatchDesktop/2.4";
                }
            }
            catch { }
        }

        private async void ApplyAnime4kToFrame(CoreWebView2Frame frame, string mode)
        {
            if (frame == null) return;
            try
            {
                if (frame.IsDestroyed() != 0) return;
                string safeMode = Anime4kEngine.NormalizeMode(mode);
                if (safeMode != "off")
                {
                    string probe = await frame.ExecuteScriptAsync("(function(){if(window.__WW_A4K_LIB__)return 'OK';if(window.__WW_A4K_LOADING__)return 'LOADING';var v=document.querySelector('video');return (v&&v.offsetWidth>16&&v.offsetHeight>16)?'NEED':'NO';})()");
                    if (frame.IsDestroyed() != 0) return;
                    if (probe != null && probe.Trim('"') == "NEED")
                    {
                        string a4kUrl = localMediaServer.GetAnime4kBundleUrl();
                        if (!string.IsNullOrEmpty(a4kUrl))
                        {
                            // Load 3.5MB WebGPU library asynchronously via loopback HTTP so Chromium parses it off the main thread
                            await frame.ExecuteScriptAsync("(function(){if(window.__WW_A4K_LIB__||window.__WW_A4K_LOADING__)return;window.__WW_A4K_LOADING__=true;var s=document.createElement('script');s.async=true;s.src='" + EscapeJsString(a4kUrl) + "';s.onload=function(){window.__WW_A4K_LOADING__=false;if(typeof window.__wwSetAnime4kMode==='function')window.__wwSetAnime4kMode('" + safeMode + "');};s.onerror=function(){window.__WW_A4K_LOADING__=false;};(document.head||document.documentElement).appendChild(s);})();");
                            if (frame.IsDestroyed() != 0) return;
                        }
                    }
                }
                string loaded = await frame.ExecuteScriptAsync("(function(){if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + safeMode + "');return 'OK';}return 'MISS';})()");
                if (frame.IsDestroyed() != 0) return;
                if (loaded == null || loaded.Trim('"') != "OK")
                {
                    await frame.ExecuteScriptAsync(Anime4kEngine.GetApplyScript(safeMode));
                }
            }
            catch { }
        }

        private void InjectHelperToFrame(CoreWebView2Frame frame)
        {
            if (frame == null) return;
            try
            {
                if (frame.IsDestroyed() != 0) return;
                frame.ExecuteScriptAsync(Anime4kEngine.GetHelperInjectScript());
            }
            catch { }
        }

        private void SeekAllFrames(int seconds)
        {
            if (seconds <= 2) return;
            CoreWebView2Frame[] frames;
            lock (childFrames)
            {
                frames = childFrames.ToArray();
            }
            string js = Anime4kEngine.GetSeekScript(seconds);
            for (int i = 0; i < frames.Length; i++)
            {
                try
                {
                    if (frames[i] != null && frames[i].IsDestroyed() == 0)
                    {
                        frames[i].ExecuteScriptAsync(js);
                    }
                }
                catch { }
            }
        }

        private void ControlAllFrames(string action, int seconds)
        {
            string js = Anime4kEngine.GetControlScript(action, seconds);
            if (string.IsNullOrEmpty(js)) return;
            CoreWebView2Frame[] frames;
            lock (childFrames)
            {
                frames = childFrames.ToArray();
            }
            for (int i = 0; i < frames.Length; i++)
            {
                try
                {
                    if (frames[i] != null && frames[i].IsDestroyed() == 0)
                    {
                        frames[i].ExecuteScriptAsync(js);
                    }
                }
                catch { }
            }
            try
            {
                if (webView != null && webView.CoreWebView2 != null)
                {
                    string safeAct = (action ?? "").Trim().ToLowerInvariant();
                    if (safeAct == "play" || safeAct == "pause" || safeAct == "seek" || safeAct == "sync" || safeAct == "reset_rate")
                    {
                        webView.CoreWebView2.ExecuteScriptAsync("(function(){var f=document.getElementById('playerFrame');if(f&&f.contentWindow){try{f.contentWindow.postMessage({source:'wonderwatch_control',action:'" + safeAct + "',time:" + Math.Max(0, seconds) + "},'*');}catch(_){}}})();");
                    }
                }
            }
            catch { }
        }

        private async void ApplyAnime4kToAllFrames(string mode)
        {
            string safeMode = Anime4kEngine.NormalizeMode(mode);
            anime4kMode = safeMode;
            CoreWebView2Frame[] frames;
            lock (childFrames)
            {
                frames = childFrames.ToArray();
            }
            for (int i = 0; i < frames.Length; i++)
            {
                ApplyAnime4kToFrame(frames[i], safeMode);
            }
            try
            {
                if (webView != null && webView.CoreWebView2 != null)
                {
                    // Only inject and activate Anime4K on top-level watch.html when <video id="byosVideoPlayer"> is visibly active
                    string topProbe = await webView.CoreWebView2.ExecuteScriptAsync("(function(){var v=document.getElementById('byosVideoPlayer');var vis=!!(v&&!v.classList.contains('hidden')&&v.offsetWidth>16&&v.offsetHeight>16);if(!vis)return 'HIDDEN';if(window.__WW_A4K_LIB__)return 'OK';if(window.__WW_A4K_LOADING__)return 'LOADING';return 'NEED';})()");
                    if (IsDisposed || webView.CoreWebView2 == null) return;
                    string topState = topProbe != null ? topProbe.Trim('"') : "HIDDEN";
                    if (safeMode != "off" && topState == "NEED")
                    {
                        string a4kUrl = localMediaServer.GetAnime4kBundleUrl();
                        if (!string.IsNullOrEmpty(a4kUrl))
                        {
                            await webView.CoreWebView2.ExecuteScriptAsync("(function(){if(window.__WW_A4K_LIB__||window.__WW_A4K_LOADING__)return;window.__WW_A4K_LOADING__=true;var s=document.createElement('script');s.async=true;s.src='" + EscapeJsString(a4kUrl) + "';s.onload=function(){window.__WW_A4K_LOADING__=false;if(typeof window.__wwSetAnime4kMode==='function')window.__wwSetAnime4kMode('" + safeMode + "');};s.onerror=function(){window.__WW_A4K_LOADING__=false;};(document.head||document.documentElement).appendChild(s);})();");
                            if (IsDisposed || webView.CoreWebView2 == null) return;
                        }
                    }
                    string topMode = (topState == "HIDDEN") ? "off" : safeMode;
                    string topApplied = await webView.CoreWebView2.ExecuteScriptAsync("(function(){if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + topMode + "');return 'OK';}return 'MISS';})()");
                    if (IsDisposed || webView.CoreWebView2 == null) return;
                    if (topApplied == null || topApplied.Trim('"') != "OK")
                    {
                        await webView.CoreWebView2.ExecuteScriptAsync(Anime4kEngine.GetApplyScript(topMode));
                        if (IsDisposed || webView.CoreWebView2 == null) return;
                    }
                    await webView.CoreWebView2.ExecuteScriptAsync("(function(){var f=document.getElementById('playerFrame');if(f&&!f.classList.contains('hidden')&&f.contentWindow){try{f.contentWindow.postMessage({source:'wonderwatch_a4k',mode:'" + safeMode + "'},'*');}catch(_){}}})();");
                }
            }
            catch { }
        }

        private void TrackFrame(CoreWebView2Frame frame)
        {
            if (frame == null) return;
            lock (childFrames)
            {
                if (!childFrames.Contains(frame)) childFrames.Add(frame);
            }
            frame.FrameCreated += delegate(object s, CoreWebView2FrameCreatedEventArgs e)
            {
                TrackFrame(e.Frame);
            };
            frame.NavigationCompleted += delegate
            {
                if (!IsDisposed)
                {
                    BeginInvoke((Action)(() =>
                    {
                        if (anime4kMode != "off") ApplyAnime4kToFrame(frame, anime4kMode);
                        else InjectHelperToFrame(frame);
                    }));
                }
            };
            frame.Destroyed += delegate
            {
                lock (childFrames)
                {
                    childFrames.Remove(frame);
                }
            };
            int[] injectDelays = new int[] { 400, 1500, 3200 };
            foreach (int d in injectDelays)
            {
                int waitMs = d;
                System.Threading.Tasks.Task.Delay(waitMs).ContinueWith(_ =>
                {
                    if (!IsDisposed)
                    {
                        BeginInvoke((Action)(() =>
                        {
                            if (anime4kMode != "off") ApplyAnime4kToFrame(frame, anime4kMode);
                            else InjectHelperToFrame(frame);
                        }));
                    }
                });
            }
        }

        private async void SimulatePlayerFullscreenAsync()
        {
            int seq = ++simFullscreenSeq;
            const string findFsBtnJs =
                "(function(){" +
                "try{" +
                "if(document.fullscreenElement||document.webkitFullscreenElement)return 'ALREADY';" +
                "var sels=[" +
                "'button[aria-label*=\"fullscreen\" i]','[role=\"button\"][aria-label*=\"fullscreen\" i]'," +
                "'button[title*=\"fullscreen\" i]','[role=\"button\"][title*=\"fullscreen\" i]'," +
                "'button[aria-label*=\"full screen\" i]','button[title*=\"full screen\" i]'," +
                "'[data-plyr=\"fullscreen\"]','.art-control-fullscreen','.jw-icon-fullscreen','.vjs-fullscreen-control','media-fullscreen-button'," +
                "'button[class*=\"fullscreen\" i]','[role=\"button\"][class*=\"fullscreen\" i]','button[id*=\"fullscreen\" i]'" +
                "];" +
                "function isExitLabel(el){" +
                "var t=((el.getAttribute('aria-label')||'')+' '+(el.getAttribute('title')||'')+' '+(el.getAttribute('data-tooltip')||'')).toLowerCase();" +
                "return t.indexOf('exit')!==-1||t.indexOf('leave')!==-1||t.indexOf('minimize')!==-1;" +
                "}" +
                "function findBtn(root){" +
                "for(var i=0;i<sels.length;i++){" +
                "var list=root.querySelectorAll(sels[i]);" +
                "for(var j=0;j<list.length;j++){" +
                "var el=list[j];if(el.disabled||isExitLabel(el))continue;" +
                "var r=el.getBoundingClientRect();" +
                "if(r.width>=12&&r.height>=12&&r.width<=120&&r.height<=120){" +
                "var cs=getComputedStyle(el);" +
                "if(cs.display!=='none'&&cs.visibility!=='hidden'&&cs.pointerEvents!=='none'&&parseFloat(cs.opacity)>0.05){" +
                "return (r.left+r.width/2)+','+(r.top+r.height/2)+','+window.innerWidth+','+window.innerHeight;" +
                "}" +
                "}" +
                "}" +
                "}" +
                "var all=root.querySelectorAll('*');" +
                "for(var k=0;k<all.length;k++){" +
                "if(all[k].shadowRoot){var res=findBtn(all[k].shadowRoot);if(res)return res;}" +
                "}" +
                "return '';" +
                "}" +
                "return findBtn(document);" +
                "}catch(e){return '';}" +
                "})()";

            int[] delays = new int[] { 450, 600, 750, 900, 1000, 1100 };
            for (int attempt = 0; attempt < delays.Length; attempt++)
            {
                await System.Threading.Tasks.Task.Delay(delays[attempt]);
                if (IsDisposed || webView.CoreWebView2 == null || simFullscreenSeq != seq) return;
                if (webView.CoreWebView2.ContainsFullScreenElement) return;

                try
                {
                    string rectRaw = await webView.CoreWebView2.ExecuteScriptAsync(
                        "(function(){if(document.fullscreenElement||document.webkitFullscreenElement)return 'ALREADY';var f=document.getElementById('playerFrame');if(!f)return '';var r=f.getBoundingClientRect();return r.left+','+r.top+','+r.width+','+r.height;})()"
                    );
                    if (string.IsNullOrEmpty(rectRaw)) continue;
                    rectRaw = rectRaw.Trim('"');
                    if (rectRaw == "ALREADY") return;
                    string[] rp = rectRaw.Split(',');
                    if (rp.Length < 4) continue;

                    double fLeft, fTop, fWidth, fHeight;
                    var inv = System.Globalization.CultureInfo.InvariantCulture;
                    if (!double.TryParse(rp[0], System.Globalization.NumberStyles.Float, inv, out fLeft)) continue;
                    if (!double.TryParse(rp[1], System.Globalization.NumberStyles.Float, inv, out fTop)) continue;
                    if (!double.TryParse(rp[2], System.Globalization.NumberStyles.Float, inv, out fWidth)) continue;
                    if (!double.TryParse(rp[3], System.Globalization.NumberStyles.Float, inv, out fHeight)) continue;
                    if (fWidth < 50 || fHeight < 50) continue;

                    // Wake auto-hidden player controls with a gentle hover over the lower area of the player
                    double hoverX = fLeft + fWidth * 0.5;
                    double hoverY = fTop + fHeight * 0.85;
                    await webView.CoreWebView2.CallDevToolsProtocolMethodAsync(
                        "Input.dispatchMouseEvent",
                        string.Format(inv, "{{\"type\":\"mouseMoved\",\"x\":{0:0.##},\"y\":{1:0.##}}}", hoverX, hoverY)
                    );
                    await System.Threading.Tasks.Task.Delay(160);
                    if (IsDisposed || webView.CoreWebView2 == null || simFullscreenSeq != seq || webView.CoreWebView2.ContainsFullScreenElement) return;

                    CoreWebView2Frame[] frames;
                    lock (childFrames) { frames = childFrames.ToArray(); }

                    bool clicked = false;
                    for (int i = frames.Length - 1; i >= 0; i--)
                    {
                        CoreWebView2Frame fr = frames[i];
                        if (fr == null || fr.IsDestroyed() != 0) continue;
                        string res = null;
                        try { res = await fr.ExecuteScriptAsync(findFsBtnJs); } catch { continue; }
                        if (string.IsNullOrEmpty(res)) continue;
                        res = res.Trim('"');
                        if (res == "ALREADY") return;
                        string[] bp = res.Split(',');
                        if (bp.Length < 4) continue;

                        double bx, by, bw, bh;
                        if (!double.TryParse(bp[0], System.Globalization.NumberStyles.Float, inv, out bx)) continue;
                        if (!double.TryParse(bp[1], System.Globalization.NumberStyles.Float, inv, out by)) continue;
                        if (!double.TryParse(bp[2], System.Globalization.NumberStyles.Float, inv, out bw) || bw <= 0) continue;
                        if (!double.TryParse(bp[3], System.Globalization.NumberStyles.Float, inv, out bh) || bh <= 0) continue;

                        double vx = fLeft + (bx / bw) * fWidth;
                        double vy = fTop + (by / bh) * fHeight;
                        if (vx < fLeft || vx > fLeft + fWidth || vy < fTop || vy > fTop + fHeight) continue;

                        await webView.CoreWebView2.CallDevToolsProtocolMethodAsync(
                            "Input.dispatchMouseEvent",
                            string.Format(inv, "{{\"type\":\"mouseMoved\",\"x\":{0:0.##},\"y\":{1:0.##}}}", vx, vy)
                        );
                        await webView.CoreWebView2.CallDevToolsProtocolMethodAsync(
                            "Input.dispatchMouseEvent",
                            string.Format(inv, "{{\"type\":\"mousePressed\",\"x\":{0:0.##},\"y\":{1:0.##},\"button\":\"left\",\"buttons\":1,\"clickCount\":1}}", vx, vy)
                        );
                        await webView.CoreWebView2.CallDevToolsProtocolMethodAsync(
                            "Input.dispatchMouseEvent",
                            string.Format(inv, "{{\"type\":\"mouseReleased\",\"x\":{0:0.##},\"y\":{1:0.##},\"button\":\"left\",\"buttons\":0,\"clickCount\":1}}", vx, vy)
                        );
                        clicked = true;
                        break;
                    }

                    if (clicked)
                    {
                        // Poll for up to 800ms after clicking so we never double-click the toggle button back off
                        for (int p = 0; p < 16; p++)
                        {
                            await System.Threading.Tasks.Task.Delay(50);
                            if (IsDisposed || webView.CoreWebView2 == null || simFullscreenSeq != seq || webView.CoreWebView2.ContainsFullScreenElement) return;
                        }
                    }
                }
                catch { }
            }
        }

        private void WireWebViewEvents()
        {
            webView.CoreWebView2.FrameCreated += delegate(object s, CoreWebView2FrameCreatedEventArgs e)
            {
                TrackFrame(e.Frame);
            };
            webView.CoreWebView2.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs args)
            {
                try
                {
                    string msg = null;
                    try { msg = args.TryGetWebMessageAsString(); } catch { }
                    string json = args.WebMessageAsJson ?? "";
                    if (msg == "ww:check_updates" || json.IndexOf("ww:check_updates", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        CheckForUpdatesAsync(true);
                    }
                    else if (msg == "ww:start_update" || json.IndexOf("ww:start_update", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        StartPendingUpdateAsync();
                    }
                    else if (msg == "ww:fs_transition_start" || json.IndexOf("ww:fs_transition_start", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        int tSeq = ++episodeFsTransitionSeq;
                        isEpisodeFsTransition = true;
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => SetFullscreen(true)));
                        }
                        System.Threading.Tasks.Task.Delay(8500).ContinueWith(_ =>
                        {
                            if (!IsDisposed && episodeFsTransitionSeq == tSeq && isEpisodeFsTransition)
                            {
                                BeginInvoke((Action)(() =>
                                {
                                    isEpisodeFsTransition = false;
                                    simFullscreenSeq++;
                                    try
                                    {
                                        if (webView.CoreWebView2 != null)
                                        {
                                            webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnNativeFullscreenReady==='function')window.__wwOnNativeFullscreenReady();");
                                        }
                                    }
                                    catch { }
                                    SetFullscreen(isAppFullscreen || isElementFullscreen);
                                }));
                            }
                        });
                    }
                    else if (msg == "ww:fs_transition_cancel" || json.IndexOf("ww:fs_transition_cancel", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        isEpisodeFsTransition = false;
                        episodeFsTransitionSeq++;
                        simFullscreenSeq++;
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => SetFullscreen(isAppFullscreen || isElementFullscreen)));
                        }
                    }
                    else if (msg == "ww:pick_local_folder" || json.IndexOf("ww:pick_local_folder", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => HandlePickLocalFolder()));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:read_local_subtitle|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:read_local_subtitle|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawSub = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawSub.IndexOf("ww:read_local_subtitle|", StringComparison.OrdinalIgnoreCase);
                        string subPath = idx >= 0 ? rawSub.Substring(idx + "ww:read_local_subtitle|".Length) : "";
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => HandleReadLocalSubtitle(subPath)));
                        }
                    }
                    else if (msg == "ww:pick_local_file" || json.IndexOf("ww:pick_local_file", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => HandlePickLocalFile()));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:resolve_local_file|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:resolve_local_file|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawRes = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawRes.IndexOf("ww:resolve_local_file|", StringComparison.OrdinalIgnoreCase);
                        string filePath = idx >= 0 ? rawRes.Substring(idx + "ww:resolve_local_file|".Length) : "";
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => HandleResolveLocalFile(filePath)));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:resolve_youtube|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:resolve_youtube|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawYt = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawYt.IndexOf("ww:resolve_youtube|", StringComparison.OrdinalIgnoreCase);
                        string tail = idx >= 0 ? rawYt.Substring(idx + "ww:resolve_youtube|".Length) : "";
                        string[] parts = tail.Split('|');
                        string reqId = parts.Length >= 2 ? parts[0].Trim() : "";
                        string ytId = parts.Length >= 2 ? parts[1].Trim() : tail.Trim();
                        if (!IsDisposed)
                        {
                            HandleResolveYoutube(reqId, ytId);
                        }
                    }
                    else if (msg == "ww:sim_fullscreen" || json.IndexOf("ww:sim_fullscreen", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => SimulatePlayerFullscreenAsync()));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:anime4k_set|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:anime4k_set|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawA4k = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawA4k.IndexOf("ww:anime4k_set|", StringComparison.OrdinalIgnoreCase);
                        string mode = idx >= 0 ? rawA4k.Substring(idx + "ww:anime4k_set|".Length).Trim().ToLowerInvariant() : "off";
                        if (!IsDisposed)
                        {
                            BeginInvoke((Action)(() => ApplyAnime4kToAllFrames(mode)));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:seek_frame|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:seek_frame|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawSeek = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawSeek.IndexOf("ww:seek_frame|", StringComparison.OrdinalIgnoreCase);
                        int sec;
                        if (idx >= 0 && int.TryParse(rawSeek.Substring(idx + "ww:seek_frame|".Length).Trim(), out sec) && sec > 2 && !IsDisposed)
                        {
                            BeginInvoke((Action)(() => SeekAllFrames(sec)));
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:party_control|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:party_control|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawCtrl = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawCtrl.IndexOf("ww:party_control|", StringComparison.OrdinalIgnoreCase);
                        if (idx >= 0 && !IsDisposed)
                        {
                            string[] parts = rawCtrl.Substring(idx + "ww:party_control|".Length).Split('|');
                            string act = parts.Length > 0 ? parts[0].Trim().ToLowerInvariant() : "";
                            int sec = 0;
                            if (parts.Length > 1) int.TryParse(parts[1].Trim(), out sec);
                            if (act == "play" || act == "pause" || act == "seek" || act == "sync" || act == "reset_rate")
                            {
                                BeginInvoke((Action)(() => ControlAllFrames(act, Math.Max(0, sec))));
                            }
                        }
                    }
                    else if ((msg != null && msg.StartsWith("ww:discord_rpc|", StringComparison.OrdinalIgnoreCase)) ||
                             json.IndexOf("ww:discord_rpc|", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        string rawRpc = !string.IsNullOrEmpty(msg) ? msg : json.Trim().Trim('"');
                        int idx = rawRpc.IndexOf("ww:discord_rpc|", StringComparison.OrdinalIgnoreCase);
                        if (idx >= 0)
                        {
                            string payload = rawRpc.Substring(idx + "ww:discord_rpc|".Length).Replace("\\/", "/");
                            string[] parts = payload.Split('|');
                            string titlePart = parts.Length > 0 ? parts[0].Trim() : "Anime";
                            string epPart = parts.Length > 1 ? parts[1].Trim() : "";
                            string thumbPart = parts.Length > 2 ? parts[2].Trim() : "";
                            int curSec = 0;
                            int durSec = 0;
                            if (parts.Length > 3) int.TryParse(parts[3].Trim(), out curSec);
                            if (parts.Length > 4) int.TryParse(parts[4].Trim(), out durSec);
                            bool isPaused = parts.Length > 5 && (parts[5].Trim() == "1" || parts[5].Trim().Equals("true", StringComparison.OrdinalIgnoreCase));

                            if (string.IsNullOrEmpty(titlePart)) titlePart = "Anime";
                            if (!string.IsNullOrEmpty(thumbPart))
                            {
                                activeRpcThumbUrl = thumbPart;
                            }
                            activeRpcTitle = titlePart;
                            string useThumb = !string.IsNullOrEmpty(thumbPart) ? thumbPart : activeRpcThumbUrl;

                            long nowEpoch = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
                            long startEp = 0;
                            long endEp = 0;
                            string stateLine = !string.IsNullOrEmpty(epPart)
                                ? "Episode " + epPart + " on Wonder Watch"
                                : "on Wonder Watch";
                            if (!isPaused)
                            {
                                if (durSec > 10 && curSec >= 0 && curSec <= durSec)
                                {
                                    startEp = nowEpoch - curSec;
                                    endEp = startEp + durSec;
                                }
                                else if (curSec > 0)
                                {
                                    startEp = nowEpoch - curSec;
                                }
                            }
                            discordRpc.UpdatePresence("Watching " + titlePart, stateLine, useThumb, titlePart, 3, startEp, endEp, isPaused);
                        }
                    }
                }
                catch { }
            };
            webView.CoreWebView2.ContainsFullScreenElementChanged += delegate
            {
                int seq = ++fullscreenEventSeq;
                isElementFullscreen = webView.CoreWebView2.ContainsFullScreenElement;
                if (!isElementFullscreen)
                {
                    if (!isEpisodeFsTransition)
                    {
                        SetFullscreen(isAppFullscreen);
                    }
                }
                else
                {
                    simFullscreenSeq++;
                    if (isEpisodeFsTransition)
                    {
                        isEpisodeFsTransition = false;
                        episodeFsTransitionSeq++;
                        try
                        {
                            if (webView.CoreWebView2 != null)
                            {
                                webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnNativeFullscreenReady==='function')window.__wwOnNativeFullscreenReady();");
                            }
                        }
                        catch { }
                    }
                    System.Threading.Tasks.Task.Delay(50).ContinueWith(_ =>
                    {
                        if (!IsDisposed && fullscreenEventSeq == seq)
                        {
                            BeginInvoke((Action)(() => SetFullscreen(isAppFullscreen || isElementFullscreen || isEpisodeFsTransition)));
                        }
                    });
                }
            };
            webView.CoreWebView2.DocumentTitleChanged += delegate
            {
                string title = webView.CoreWebView2.DocumentTitle;
                if (!string.IsNullOrWhiteSpace(title))
                {
                    Text = title.IndexOf("WonderWatch", StringComparison.OrdinalIgnoreCase) >= 0
                        ? title
                        : title + " - WonderWatch";
                }
                else
                {
                    Text = "WonderWatch";
                }
                UpdateDiscordPresence();
            };

            webView.CoreWebView2.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
            {
                if (!string.IsNullOrWhiteSpace(e.Uri) &&
                    (e.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                     e.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase)))
                {
                    lastAttemptedUrl = e.Uri;
                }
            };

            webView.CoreWebView2.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs e)
            {
                simFullscreenSeq++;
                if (isEpisodeFsTransition)
                {
                    isEpisodeFsTransition = false;
                    episodeFsTransitionSeq++;
                    SetFullscreen(isAppFullscreen || isElementFullscreen);
                }
                if (splashPanel.Visible)
                {
                    splashSpinner.Stop();
                    splashPanel.Visible = false;
                }
                if (!e.IsSuccess)
                {
                    if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    {
                        ShowConnectionError(e.WebErrorStatus);
                    }
                    return;
                }
                HideConnectionError();
                if (!string.IsNullOrEmpty(pendingStartupUpdateJson) && webView.CoreWebView2 != null)
                {
                    string queued = pendingStartupUpdateJson;
                    webView.CoreWebView2.ExecuteScriptAsync(
                        "(function(){if(typeof window.__wwOnUpdateStatus==='function'){window.__wwOnUpdateStatus(" + queued + ");return 'OK';}return 'NO';})()"
                    ).ContinueWith(t =>
                    {
                        try
                        {
                            if (t.Result != null && t.Result.Trim('"') == "OK")
                            {
                                pendingStartupUpdateJson = null;
                            }
                        }
                        catch { }
                    });
                }
                UpdateDiscordPresence();
            };



            webView.CoreWebView2.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e)
            {
                try
                {
                    if (e.PermissionKind == CoreWebView2PermissionKind.Microphone ||
                        e.PermissionKind == CoreWebView2PermissionKind.FileReadWrite)
                    {
                        string uri = e.Uri ?? "";
                        bool trustedOrigin =
                            uri.IndexOf("wonder-warrior.github.io", StringComparison.OrdinalIgnoreCase) >= 0 ||
                            uri.StartsWith("http://localhost", StringComparison.OrdinalIgnoreCase) ||
                            uri.StartsWith("http://127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                            uri.StartsWith("https://localhost", StringComparison.OrdinalIgnoreCase) ||
                            uri.StartsWith("file://", StringComparison.OrdinalIgnoreCase);
                        e.State = trustedOrigin
                            ? CoreWebView2PermissionState.Allow
                            : CoreWebView2PermissionState.Deny;
                        e.Handled = true;
                    }
                }
                catch { }
            };

            webView.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
        }

        protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
        {
            if (keyData == Keys.F12 || keyData == (Keys.Control | Keys.Shift | Keys.I) || keyData == (Keys.Control | Keys.Shift | Keys.J))
            {
                return true;
            }
            if (keyData == Keys.F11)
            {
                ToggleFullscreen();
                return true;
            }
            if (keyData == Keys.Escape && isFullscreen && (webView.CoreWebView2 == null || !webView.CoreWebView2.ContainsFullScreenElement))
            {
                isAppFullscreen = false;
                SetFullscreen(false);
                return true;
            }
            if (keyData == Keys.F5 || keyData == (Keys.Control | Keys.R))
            {
                ReloadPage();
                return true;
            }
            if (keyData == (Keys.Alt | Keys.H))
            {
                NavigateHome();
                return true;
            }
            return base.ProcessCmdKey(ref msg, keyData);
        }

        private async void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            string uri = e.Uri ?? string.Empty;

            // Allow legitimate OAuth / Firebase Authentication popups with real window linkage
            if (IsTrustedAuthPopup(uri))
            {
                CoreWebView2Deferral deferral = e.GetDeferral();
                try
                {
                    CoreWebView2 popupCore = await OpenAuthPopupWindowAsync();
                    if (popupCore != null)
                    {
                        e.NewWindow = popupCore;
                    }
                    e.Handled = true;
                }
                finally
                {
                    deferral.Complete();
                }
                return;
            }

            // If a user explicitly initiated a navigation to an external http/https link (e.g. Official Platforms, AniList, MAL, GitHub), open in default browser
            if (e.IsUserInitiated && IsSafeExternalLink(uri))
            {
                e.Handled = true;
                try
                {
                    Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                }
                catch { }
                return;
            }

            // Ignore uninitiated background new-window requests
            e.Handled = true;
        }

        private static bool IsTrustedAuthPopup(string uri)
        {
            if (string.IsNullOrWhiteSpace(uri)) return false;
            try
            {
                Uri parsed = new Uri(uri);
                string host = parsed.Host.ToLowerInvariant();
                return host.EndsWith("accounts.google.com") ||
                       host.EndsWith("firebaseapp.com") ||
                       (host.EndsWith("google.com") && parsed.AbsolutePath.IndexOf("oauth", StringComparison.OrdinalIgnoreCase) >= 0) ||
                       host.EndsWith("wonder-warrior.github.io");
            }
            catch
            {
                return false;
            }
        }

        private static bool IsSafeExternalLink(string uri)
        {
            if (string.IsNullOrWhiteSpace(uri)) return false;
            try
            {
                Uri parsed = new Uri(uri);
                return parsed.Scheme == Uri.UriSchemeHttp || parsed.Scheme == Uri.UriSchemeHttps;
            }
            catch
            {
                return false;
            }
        }

        private async Task<CoreWebView2> OpenAuthPopupWindowAsync()
        {
            if (sharedEnvironment == null) return null;

            Form popup = new Form();
            popup.Text = "WonderWatch - Account Sign In";
            popup.Size = new Size(520, 680);
            popup.StartPosition = FormStartPosition.CenterParent;
            popup.BackColor = BgDark;
            if (Icon != null) popup.Icon = Icon;

            WebView2 popupWebView = new WebView2();
            popupWebView.Dock = DockStyle.Fill;
            popupWebView.DefaultBackgroundColor = BgDark;
            popup.Controls.Add(popupWebView);

            popup.HandleCreated += delegate
            {
                NativeMethods.ApplyDarkTitleBar(popup.Handle);
            };

            popup.Show(this);

            try
            {
                await popupWebView.EnsureCoreWebView2Async(sharedEnvironment);
                ApplyAppWebViewSettings(popupWebView.CoreWebView2.Settings);
                popupWebView.CoreWebView2.WindowCloseRequested += delegate { popup.Close(); };
                return popupWebView.CoreWebView2;
            }
            catch
            {
                popup.Close();
                return null;
            }
        }

        private void UpdateDiscordPresence()
        {
            try
            {
                if (webView == null || webView.CoreWebView2 == null) return;
                string source = webView.CoreWebView2.Source ?? string.Empty;
                if (source.IndexOf("watch.html", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    Uri parsed = new Uri(source);
                    string rawId = ExtractQueryParam(parsed.Query, "id");
                    string rawTitle = ExtractQueryParam(parsed.Query, "title");
                    string rawEp = ExtractQueryParam(parsed.Query, "ep");
                    if (!string.Equals(activeRpcAnimeId, rawId, StringComparison.OrdinalIgnoreCase))
                    {
                        activeRpcAnimeId = rawId;
                        activeRpcThumbUrl = null;
                        activeRpcTitle = null;
                    }
                    string animeName = !string.IsNullOrEmpty(activeRpcTitle)
                        ? activeRpcTitle
                        : (!string.IsNullOrEmpty(rawTitle) ? Uri.UnescapeDataString(rawTitle.Replace('+', ' ')) : "Anime");
                    string epLabel = !string.IsNullOrEmpty(rawEp) ? "Episode " + rawEp + " on Wonder Watch" : "on Wonder Watch";

                    // Don't burn Discord's rate limit with a premature null-thumbnail update; fetch the cover first!
                    if (string.IsNullOrEmpty(activeRpcThumbUrl) && !string.IsNullOrEmpty(rawId))
                    {
                        FetchAnimeThumbnailForRpcAsync(rawId, animeName, epLabel);
                    }
                    else if (!string.IsNullOrEmpty(activeRpcThumbUrl))
                    {
                        discordRpc.UpdatePresence("Watching " + animeName, epLabel, activeRpcThumbUrl, animeName, 3, 0, 0, true);
                    }
                }
                else
                {
                    activeRpcAnimeId = null;
                    activeRpcThumbUrl = null;
                    activeRpcTitle = null;
                    discordRpc.UpdatePresence("Browsing Anime", "on Wonder Watch", null, "Wonder Watch", 3, 0, 0, true);
                }
            }
            catch
            {
            }
        }

        private void FetchAnimeThumbnailForRpcAsync(string anilistId, string fallbackTitle, string epLabel)
        {
            int numericId;
            if (!int.TryParse(anilistId, out numericId) || numericId <= 0) return;

            // 1. Try grabbing coverImage directly from the already-loaded watch.html DOM/metadata
            try
            {
                if (webView != null && webView.CoreWebView2 != null)
                {
                    webView.CoreWebView2.ExecuteScriptAsync("(function(){try{var c=(typeof animeMetadata!=='undefined'&&animeMetadata&&animeMetadata.coverImage)?(animeMetadata.coverImage.large||animeMetadata.coverImage.extraLarge||animeMetadata.coverImage.medium||''):'';if(!c){var bg=document.getElementById('watchBackdropImg');if(bg&&bg.style.backgroundImage){var m=bg.style.backgroundImage.match(/url\\([\"']?([^\"')]+)[\"']?\\)/);if(m)c=m[1];}}return c;}catch(e){return '';}})()")
                        .ContinueWith(task =>
                        {
                            try
                            {
                                string raw = task.Result != null ? task.Result.Trim().Trim('"').Replace("\\/", "/") : "";
                                if (!string.IsNullOrEmpty(raw) && raw.StartsWith("http", StringComparison.OrdinalIgnoreCase) &&
                                    string.Equals(activeRpcAnimeId, anilistId, StringComparison.OrdinalIgnoreCase))
                                {
                                    activeRpcThumbUrl = raw;
                                    discordRpc.UpdatePresence("Watching " + fallbackTitle, epLabel, raw, fallbackTitle, 3, 0, 0, true);
                                }
                            }
                            catch { }
                        });
                }
            }
            catch { }

            // 2. Also query AniList GraphQL with a proper User-Agent header (required by AniList/Cloudflare)
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls12;
                    using (WebClient wc = new WebClient())
                    {
                        wc.Encoding = Encoding.UTF8;
                        wc.Headers[HttpRequestHeader.UserAgent] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
                        wc.Headers[HttpRequestHeader.ContentType] = "application/json";
                        wc.Headers[HttpRequestHeader.Accept] = "application/json";
                        string body = "{\"query\":\"query($id:Int){Media(id:$id,type:ANIME){title{english romaji}coverImage{large extraLarge medium}}}\",\"variables\":{\"id\":" + numericId + "}}";
                        string resp = wc.UploadString("https://graphql.anilist.co", "POST", body);
                        if (string.IsNullOrEmpty(resp)) return;

                        string coverUrl = ExtractJsonStringValue(resp, "large");
                        if (string.IsNullOrEmpty(coverUrl)) coverUrl = ExtractJsonStringValue(resp, "extraLarge");
                        if (string.IsNullOrEmpty(coverUrl)) coverUrl = ExtractJsonStringValue(resp, "medium");
                        string engTitle = ExtractJsonStringValue(resp, "english");
                        string romTitle = ExtractJsonStringValue(resp, "romaji");
                        string resolvedTitle = !string.IsNullOrEmpty(engTitle) ? engTitle : (!string.IsNullOrEmpty(romTitle) ? romTitle : fallbackTitle);

                        if (!string.IsNullOrEmpty(coverUrl) && string.Equals(activeRpcAnimeId, anilistId, StringComparison.OrdinalIgnoreCase))
                        {
                            activeRpcThumbUrl = coverUrl;
                            activeRpcTitle = resolvedTitle;
                            discordRpc.UpdatePresence("Watching " + resolvedTitle, epLabel, coverUrl, resolvedTitle, 3, 0, 0, true);
                        }
                    }
                }
                catch { }
            });
        }

        private static string FormatRpcTimestamp(int totalSec)
        {
            if (totalSec < 0) totalSec = 0;
            int h = totalSec / 3600;
            int m = (totalSec % 3600) / 60;
            int s = totalSec % 60;
            return h > 0
                ? string.Format("{0}:{1:D2}:{2:D2}", h, m, s)
                : string.Format("{0:D2}:{1:D2}", m, s);
        }

        private static string ExtractJsonStringValue(string json, string key)
        {
            if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(key)) return null;
            string token = "\"" + key + "\":\"";
            int idx = json.IndexOf(token, StringComparison.Ordinal);
            if (idx < 0) return null;
            int start = idx + token.Length;
            int end = start;
            while (end < json.Length)
            {
                if (json[end] == '"' && json[end - 1] != '\\') break;
                end++;
            }
            if (end <= start) return null;
            return json.Substring(start, end - start).Replace("\\/", "/").Replace("\\\"", "\"");
        }

        private static string ExtractQueryParam(string query, string key)
        {
            if (string.IsNullOrEmpty(query)) return null;
            string trimmed = query.StartsWith("?") ? query.Substring(1) : query;
            string[] pairs = trimmed.Split('&');
            foreach (string pair in pairs)
            {
                int idx = pair.IndexOf('=');
                if (idx <= 0) continue;
                string k = pair.Substring(0, idx);
                if (string.Equals(k, key, StringComparison.OrdinalIgnoreCase))
                {
                    return pair.Substring(idx + 1);
                }
            }
            return null;
        }

        private async Task EnsureContentFilterExtensionAsync()
        {
            string extPath = ResolveContentFilterPath();
            if (string.IsNullOrEmpty(extPath)) return;
            try
            {
                var existing = await webView.CoreWebView2.Profile.GetBrowserExtensionsAsync();
                CoreWebView2BrowserExtension found = null;
                foreach (CoreWebView2BrowserExtension ext in existing)
                {
                    if (ext.Name != null && ext.Name.IndexOf("uBlock", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        found = ext;
                        break;
                    }
                }
                if (found == null)
                {
                    found = await webView.CoreWebView2.Profile.AddBrowserExtensionAsync(extPath);
                }
                if (found != null && !found.IsEnabled)
                {
                    await found.EnableAsync(true);
                }
            }
            catch { }
        }

        private static string ResolveContentFilterPath()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string[] candidates = new string[]
            {
                Path.Combine(baseDir, "extensions", "ublock-origin"),
                Path.Combine(baseDir, "..", "extensions", "ublock-origin"),
                Path.Combine(Environment.CurrentDirectory, "extensions", "ublock-origin")
            };
            foreach (string candidate in candidates)
            {
                try
                {
                    string full = Path.GetFullPath(candidate);
                    if (File.Exists(Path.Combine(full, "manifest.json"))) return full;
                }
                catch { }
            }
            return null;
        }

        private void NavigateHome()
        {
            if (webView.CoreWebView2 != null)
            {
                webView.CoreWebView2.Navigate(DefaultHomeUrl);
            }
        }

        private void ReloadPage()
        {
            if (errorPanel != null && errorPanel.Visible)
            {
                RetryConnection();
                return;
            }
            if (webView.CoreWebView2 != null)
            {
                webView.CoreWebView2.Reload();
            }
        }

        private void ToggleFullscreen()
        {
            isAppFullscreen = !isAppFullscreen;
            SetFullscreen(isAppFullscreen || isElementFullscreen);
        }

        private void SetFullscreen(bool enable)
        {
            if (isFullscreen == enable) return;
            isFullscreen = enable;

            SuspendLayout();
            if (enable)
            {
                prevWindowState = WindowState;
                prevBorderStyle = FormBorderStyle;
                prevBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;

                FormBorderStyle = FormBorderStyle.None;
                if (WindowState == FormWindowState.Maximized)
                {
                    WindowState = FormWindowState.Normal;
                }
                Bounds = Screen.FromControl(this).Bounds;
                NativeMethods.EnableBorderlessMinimize(Handle);
            }
            else
            {
                FormBorderStyle = prevBorderStyle;
                WindowState = prevWindowState;
                if (prevWindowState == FormWindowState.Normal && prevBounds.Width > 0 && prevBounds.Height > 0)
                {
                    Bounds = prevBounds;
                }
                NativeMethods.ApplyDarkTitleBar(Handle);
            }
            ResumeLayout(true);
        }

        private static bool IsVideoExtension(string ext)
        {
            if (string.IsNullOrEmpty(ext)) return false;
            string e = ext.ToLowerInvariant();
            return e == ".mp4" || e == ".webm" || e == ".mkv" || e == ".m4v" || e == ".mov" || e == ".ogg" || e == ".ogv";
        }

        private static void CollectVideoFilesRecursive(string dir, string rootDir, System.Collections.Generic.List<string> results, int maxCount)
        {
            if (results.Count >= maxCount) return;
            try
            {
                string[] files = Directory.GetFiles(dir);
                for (int i = 0; i < files.Length && results.Count < maxCount; i++)
                {
                    if (IsVideoExtension(Path.GetExtension(files[i])))
                    {
                        results.Add(files[i]);
                    }
                }
            }
            catch { }
            try
            {
                string[] subDirs = Directory.GetDirectories(dir);
                for (int j = 0; j < subDirs.Length && results.Count < maxCount; j++)
                {
                    CollectVideoFilesRecursive(subDirs[j], rootDir, results, maxCount);
                }
            }
            catch { }
        }

        private void HandlePickLocalFolder()
        {
            try
            {
                using (FolderBrowserDialog dlg = new FolderBrowserDialog())
                {
                    dlg.Description = "Select an anime folder to scan and import into your Local Vault";
                    dlg.ShowNewFolderButton = false;
                    if (dlg.ShowDialog(this) != DialogResult.OK || string.IsNullOrEmpty(dlg.SelectedPath))
                    {
                        if (webView != null && webView.CoreWebView2 != null)
                        {
                            webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopFolderPicked==='function')window.__wwOnDesktopFolderPicked({cancelled:true});");
                        }
                        return;
                    }

                    string rootPath = dlg.SelectedPath;
                    string rootName = Path.GetFileName(rootPath.TrimEnd('\\', '/'));
                    if (string.IsNullOrEmpty(rootName)) rootName = rootPath;

                    System.Collections.Generic.List<string> videoFiles = new System.Collections.Generic.List<string>();
                    CollectVideoFilesRecursive(rootPath, rootPath, videoFiles, 1500);

                    StringBuilder sb = new StringBuilder();
                    sb.Append("{\"cancelled\":false,\"rootName\":\"").Append(EscapeJsString(rootName))
                      .Append("\",\"rootPath\":\"").Append(EscapeJsString(rootPath)).Append("\",\"files\":[");

                    string normRoot = rootPath.TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
                    for (int i = 0; i < videoFiles.Count; i++)
                    {
                        if (i > 0) sb.Append(',');
                        string full = videoFiles[i];
                        FileInfo fi = new FileInfo(full);
                        string rel = full.StartsWith(normRoot, StringComparison.OrdinalIgnoreCase)
                            ? full.Substring(normRoot.Length).Replace('\\', '/')
                            : fi.Name;
                        string dir = fi.DirectoryName ?? "";
                        string stem = Path.GetFileNameWithoutExtension(full);
                        string subPath = "";
                        string subName = "";
                        string vttCandidate = Path.Combine(dir, stem + ".vtt");
                        string srtCandidate = Path.Combine(dir, stem + ".srt");
                        if (File.Exists(vttCandidate)) { subPath = vttCandidate; subName = Path.GetFileName(vttCandidate); }
                        else if (File.Exists(srtCandidate)) { subPath = srtCandidate; subName = Path.GetFileName(srtCandidate); }

                        sb.Append("{\"path\":\"").Append(EscapeJsString(full))
                          .Append("\",\"relativePath\":\"").Append(EscapeJsString(rel))
                          .Append("\",\"name\":\"").Append(EscapeJsString(fi.Name))
                          .Append("\",\"size\":").Append(fi.Length)
                          .Append(",\"mimeType\":\"").Append(EscapeJsString(LocalMediaServer.GetMimeType(full)))
                          .Append("\",\"subtitlePath\":\"").Append(EscapeJsString(subPath))
                          .Append("\",\"subtitleName\":\"").Append(EscapeJsString(subName)).Append("\"}");
                    }
                    sb.Append("]}");

                    if (webView != null && webView.CoreWebView2 != null)
                    {
                        webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopFolderPicked==='function')window.__wwOnDesktopFolderPicked(" + sb.ToString() + ");");
                    }
                }
            }
            catch { }
        }

        private void HandleReadLocalSubtitle(string subPath)
        {
            try
            {
                string ext = Path.GetExtension(subPath ?? "").ToLowerInvariant();
                if ((ext == ".vtt" || ext == ".srt") && File.Exists(subPath))
                {
                    FileInfo fi = new FileInfo(subPath);
                    if (fi.Length <= 4 * 1024 * 1024)
                    {
                        string text = File.ReadAllText(subPath, Encoding.UTF8);
                        string payload = "{\"ok\":true,\"path\":\"" + EscapeJsString(subPath) + "\",\"text\":\"" + EscapeJsString(text) + "\"}";
                        if (webView != null && webView.CoreWebView2 != null)
                        {
                            webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopSubtitleRead==='function')window.__wwOnDesktopSubtitleRead(" + payload + ");");
                        }
                        return;
                    }
                }
                if (webView != null && webView.CoreWebView2 != null)
                {
                    webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopSubtitleRead==='function')window.__wwOnDesktopSubtitleRead({ok:false});");
                }
            }
            catch { }
        }

        private void HandlePickLocalFile()
        {
            try
            {
                using (OpenFileDialog dlg = new OpenFileDialog())
                {
                    dlg.Title = "Select Local Episode Video";
                    dlg.Filter = "Video Files (*.mp4;*.webm;*.mkv;*.m4v;*.mov;*.ogg)|*.mp4;*.webm;*.mkv;*.m4v;*.mov;*.ogg|All Files (*.*)|*.*";
                    dlg.CheckFileExists = true;
                    dlg.Multiselect = false;
                    if (dlg.ShowDialog(this) == DialogResult.OK && !string.IsNullOrEmpty(dlg.FileName))
                    {
                        string path = dlg.FileName;
                        FileInfo fi = new FileInfo(path);
                        string streamUrl = localMediaServer.RegisterFile(path);
                        string mime = LocalMediaServer.GetMimeType(path);
                        string payload = "{\"path\":\"" + EscapeJsString(path) + "\",\"name\":\"" + EscapeJsString(fi.Name) + "\",\"size\":" + fi.Length + ",\"mimeType\":\"" + EscapeJsString(mime) + "\",\"streamUrl\":\"" + EscapeJsString(streamUrl) + "\"}";
                        if (webView != null && webView.CoreWebView2 != null)
                        {
                            webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopLocalFilePicked==='function')window.__wwOnDesktopLocalFilePicked(" + payload + ");");
                        }
                    }
                }
            }
            catch { }
        }

        private static readonly object ytDlpDownloadLock = new object();
        private readonly object ytDlpProcLock = new object();
        private Process activeYtDlpProc = null;

        private static bool IsValidYoutubeId(string ytId)
        {
            if (string.IsNullOrEmpty(ytId) || ytId.Length < 8 || ytId.Length > 16) return false;
            for (int i = 0; i < ytId.Length; i++)
            {
                char ch = ytId[i];
                bool ok = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '_' || ch == '-';
                if (!ok) return false;
            }
            return true;
        }

        private void KillActiveYtDlp()
        {
            lock (ytDlpProcLock)
            {
                if (activeYtDlpProc != null)
                {
                    try
                    {
                        if (!activeYtDlpProc.HasExited) activeYtDlpProc.Kill();
                    }
                    catch { }
                    try { activeYtDlpProc.Dispose(); } catch { }
                    activeYtDlpProc = null;
                }
            }
        }

        private static string EnsureYtDlpBinary()
        {
            string binDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "WonderWatch", "bin");
            string localBin = Path.Combine(binDir, "yt-dlp.exe");
            if (File.Exists(localBin) && new FileInfo(localBin).Length > 100000) return localBin;

            string appBin = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "yt-dlp.exe");
            if (File.Exists(appBin) && new FileInfo(appBin).Length > 100000) return appBin;

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] dirs = pathEnv.Split(';');
            for (int i = 0; i < dirs.Length; i++)
            {
                string d = dirs[i].Trim();
                if (string.IsNullOrEmpty(d)) continue;
                try
                {
                    string candidate = Path.Combine(d, "yt-dlp.exe");
                    if (File.Exists(candidate)) return candidate;
                }
                catch { }
            }

            lock (ytDlpDownloadLock)
            {
                if (File.Exists(localBin) && new FileInfo(localBin).Length > 100000) return localBin;
                try
                {
                    Directory.CreateDirectory(binDir);
                    string tmpBin = localBin + ".tmp";
                    if (File.Exists(tmpBin)) File.Delete(tmpBin);
                    ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | (SecurityProtocolType)3072;
                    using (WebClient wc = new WebClient())
                    {
                        wc.Headers.Add("User-Agent", "WonderWatchDesktop");
                        wc.DownloadFile("https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe", tmpBin);
                    }
                    if (File.Exists(tmpBin) && new FileInfo(tmpBin).Length > 100000)
                    {
                        if (File.Exists(localBin)) File.Delete(localBin);
                        File.Move(tmpBin, localBin);
                        return localBin;
                    }
                }
                catch { }
            }
            return null;
        }

        private static void PruneYoutubeCache(string cacheDir)
        {
            try
            {
                if (!Directory.Exists(cacheDir)) return;
                DateTime cutoff = DateTime.UtcNow.AddHours(-24);
                string[] files = Directory.GetFiles(cacheDir, "*.mp4");
                for (int i = 0; i < files.Length; i++)
                {
                    try
                    {
                        if (File.GetLastWriteTimeUtc(files[i]) < cutoff) File.Delete(files[i]);
                    }
                    catch { }
                }
            }
            catch { }
        }

        private void SendYoutubeResolveResult(string reqId, bool ok, string ytId, string streamUrl, string err)
        {
            if (IsDisposed) return;
            try
            {
                string payload = "{\"reqId\":\"" + EscapeJsString(reqId ?? "")
                    + "\",\"ok\":" + (ok ? "true" : "false")
                    + ",\"ytId\":\"" + EscapeJsString(ytId ?? "")
                    + "\",\"streamUrl\":\"" + EscapeJsString(streamUrl ?? "")
                    + "\",\"error\":\"" + EscapeJsString(err ?? "") + "\"}";
                BeginInvoke((Action)(() =>
                {
                    try
                    {
                        if (!IsDisposed && webView != null && webView.CoreWebView2 != null)
                        {
                            webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopYoutubeResolved==='function')window.__wwOnDesktopYoutubeResolved(" + payload + ");");
                        }
                    }
                    catch { }
                }));
            }
            catch { }
        }

        private void HandleResolveYoutube(string reqId, string ytId)
        {
            if (!IsValidYoutubeId(ytId))
            {
                SendYoutubeResolveResult(reqId, false, ytId, "", "Invalid YouTube ID");
                return;
            }

            Task.Run(() =>
            {
                try
                {
                    string cacheDir = Path.Combine(Path.GetTempPath(), "WonderWatch_YT");
                    Directory.CreateDirectory(cacheDir);
                    PruneYoutubeCache(cacheDir);

                    string finalMp4 = Path.Combine(cacheDir, ytId + ".mp4");
                    if (File.Exists(finalMp4) && new FileInfo(finalMp4).Length > 10240)
                    {
                        try { File.SetLastWriteTimeUtc(finalMp4, DateTime.UtcNow); } catch { }
                        string cachedUrl = localMediaServer.RegisterFile(finalMp4);
                        SendYoutubeResolveResult(reqId, true, ytId, cachedUrl, "");
                        return;
                    }

                    string ytDlpPath = EnsureYtDlpBinary();
                    if (string.IsNullOrEmpty(ytDlpPath))
                    {
                        SendYoutubeResolveResult(reqId, false, ytId, "", "yt-dlp unavailable");
                        return;
                    }

                    KillActiveYtDlp();

                    string tmpMp4 = Path.Combine(cacheDir, ytId + "." + Guid.NewGuid().ToString("N").Substring(0, 6) + ".mp4");
                    string ytUrl = "https://www.youtube.com/watch?v=" + ytId;
                    string args = "--no-playlist --no-part --force-overwrites "
                        + "-f \"bestvideo[height<=1080][vcodec^=avc1][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best\" "
                        + "--merge-output-format mp4 "
                        + "-o \"" + tmpMp4 + "\" \"" + ytUrl + "\"";

                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = ytDlpPath;
                    psi.Arguments = args;
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.RedirectStandardOutput = true;
                    psi.RedirectStandardError = true;

                    Process proc = new Process();
                    proc.StartInfo = psi;
                    lock (ytDlpProcLock)
                    {
                        activeYtDlpProc = proc;
                    }

                    proc.Start();
                    Task<string> stdOutTask = proc.StandardOutput.ReadToEndAsync();
                    Task<string> stdErrTask = proc.StandardError.ReadToEndAsync();
                    bool exited = proc.WaitForExit(45000);
                    if (!exited)
                    {
                        try { proc.Kill(); } catch { }
                    }

                    int exitCode = exited ? proc.ExitCode : -1;
                    lock (ytDlpProcLock)
                    {
                        if (activeYtDlpProc == proc) activeYtDlpProc = null;
                    }
                    try { proc.Dispose(); } catch { }

                    if (exited && exitCode == 0 && File.Exists(tmpMp4) && new FileInfo(tmpMp4).Length > 10240)
                    {
                        try
                        {
                            if (File.Exists(finalMp4)) File.Delete(finalMp4);
                            File.Move(tmpMp4, finalMp4);
                        }
                        catch
                        {
                            finalMp4 = tmpMp4;
                        }
                        string streamUrl = localMediaServer.RegisterFile(finalMp4);
                        SendYoutubeResolveResult(reqId, true, ytId, streamUrl, "");
                        return;
                    }

                    try { if (File.Exists(tmpMp4)) File.Delete(tmpMp4); } catch { }
                    string errText = "";
                    try { errText = stdErrTask.Wait(500) ? stdErrTask.Result : ""; } catch { }
                    SendYoutubeResolveResult(reqId, false, ytId, "", string.IsNullOrEmpty(errText) ? "yt-dlp failed" : errText.Trim());
                }
                catch (Exception ex)
                {
                    SendYoutubeResolveResult(reqId, false, ytId, "", ex.Message);
                }
            });
        }

        private void HandleResolveLocalFile(string filePath)
        {
            try
            {
                bool exists = !string.IsNullOrEmpty(filePath) && File.Exists(filePath);
                string payload;
                if (exists)
                {
                    FileInfo fi = new FileInfo(filePath);
                    string streamUrl = localMediaServer.RegisterFile(filePath);
                    string mime = LocalMediaServer.GetMimeType(filePath);
                    payload = "{\"exists\":true,\"path\":\"" + EscapeJsString(filePath) + "\",\"name\":\"" + EscapeJsString(fi.Name) + "\",\"size\":" + fi.Length + ",\"mimeType\":\"" + EscapeJsString(mime) + "\",\"streamUrl\":\"" + EscapeJsString(streamUrl) + "\"}";
                }
                else
                {
                    payload = "{\"exists\":false,\"path\":\"" + EscapeJsString(filePath ?? "") + "\"}";
                }
                if (webView != null && webView.CoreWebView2 != null)
                {
                    webView.CoreWebView2.ExecuteScriptAsync("if(typeof window.__wwOnDesktopLocalFileResolved==='function')window.__wwOnDesktopLocalFileResolved(" + payload + ");");
                }
            }
            catch { }
        }

        private void UpdateSplashStatus(string text)
        {
            if (InvokeRequired)
            {
                BeginInvoke(new Action<string>(UpdateSplashStatus), text);
                return;
            }
            splashStatusLabel.Text = text;
        }

        private void RestoreWindowState()
        {
            try
            {
                string cfg = Path.Combine(appDataDir, "window.cfg");
                if (!File.Exists(cfg)) return;
                string[] parts = File.ReadAllText(cfg).Trim().Split(',');
                if (parts.Length < 5) return;

                int x = int.Parse(parts[0]);
                int y = int.Parse(parts[1]);
                int w = int.Parse(parts[2]);
                int h = int.Parse(parts[3]);
                bool maximized = parts[4] == "1";

                Rectangle rect = new Rectangle(x, y, Math.Max(480, w), Math.Max(360, h));
                foreach (Screen scr in Screen.AllScreens)
                {
                    if (scr.WorkingArea.IntersectsWith(rect))
                    {
                        StartPosition = FormStartPosition.Manual;
                        Bounds = rect;
                        break;
                    }
                }
                if (maximized)
                {
                    WindowState = FormWindowState.Maximized;
                }
            }
            catch
            {
            }
        }

        private void SaveWindowState()
        {
            try
            {
                Directory.CreateDirectory(appDataDir);
                Rectangle bounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                string data = string.Format(
                    "{0},{1},{2},{3},{4}",
                    bounds.X,
                    bounds.Y,
                    bounds.Width,
                    bounds.Height,
                    WindowState == FormWindowState.Maximized ? "1" : "0"
                );
                File.WriteAllText(Path.Combine(appDataDir, "window.cfg"), data);
            }
            catch
            {
            }
        }

        private sealed class OfflineIconBadge : Control
        {
            public OfflineIconBadge()
            {
                SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true);
                BackColor = Color.FromArgb(255, 11, 12, 16);
            }

            protected override void OnPaint(PaintEventArgs e)
            {
                base.OnPaint(e);
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(BackColor);

                RectangleF box = new RectangleF(2f, 2f, Width - 5f, Height - 5f);
                using (GraphicsPath path = CreateRoundedRectF(box, 18f))
                using (SolidBrush fill = new SolidBrush(Color.FromArgb(38, 239, 68, 68)))
                using (Pen border = new Pen(Color.FromArgb(115, 239, 68, 68), 1.4f))
                {
                    g.FillPath(fill, path);
                    g.DrawPath(border, path);
                }

                float cx = Width / 2f;
                float cy = Height * 0.62f;
                using (Pen arcPen = new Pen(Color.FromArgb(255, 248, 113, 113), 2.8f))
                {
                    arcPen.StartCap = LineCap.Round;
                    arcPen.EndCap = LineCap.Round;
                    g.DrawArc(arcPen, cx - 18f, cy - 18f, 36f, 36f, 225f, 90f);
                    g.DrawArc(arcPen, cx - 11f, cy - 11f, 22f, 22f, 225f, 90f);
                }
                using (SolidBrush dot = new SolidBrush(Color.FromArgb(255, 248, 113, 113)))
                {
                    g.FillEllipse(dot, cx - 3f, cy - 3f, 6f, 6f);
                }
                using (Pen slashBg = new Pen(Color.FromArgb(255, 26, 15, 18), 5.5f))
                using (Pen slash = new Pen(Color.FromArgb(255, 248, 113, 113), 2.6f))
                {
                    slashBg.StartCap = LineCap.Round;
                    slashBg.EndCap = LineCap.Round;
                    slash.StartCap = LineCap.Round;
                    slash.EndCap = LineCap.Round;
                    g.DrawLine(slashBg, 18f, 18f, Width - 18f, Height - 18f);
                    g.DrawLine(slash, 18f, 18f, Width - 18f, Height - 18f);
                }
            }
        }

        private sealed class RoundedActionButton : Control
        {
            private readonly Color normalBg;
            private readonly Color hoverBg;
            private readonly Color textColor;
            private readonly Color borderColor;
            private bool isHovered;

            public RoundedActionButton(string label, Color bg, Color hover, Color fg, Color border)
            {
                SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor, true);
                Text = label;
                normalBg = bg;
                hoverBg = hover;
                textColor = fg;
                borderColor = border;
                BackColor = Color.FromArgb(255, 11, 12, 16);
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
                Cursor = Cursors.Hand;
            }

            protected override void OnTextChanged(EventArgs e)
            {
                base.OnTextChanged(e);
                Invalidate();
            }

            protected override void OnEnabledChanged(EventArgs e)
            {
                base.OnEnabledChanged(e);
                Cursor = Enabled ? Cursors.Hand : Cursors.Default;
                Invalidate();
            }

            protected override void OnMouseEnter(EventArgs e)
            {
                base.OnMouseEnter(e);
                isHovered = true;
                Invalidate();
            }

            protected override void OnMouseLeave(EventArgs e)
            {
                base.OnMouseLeave(e);
                isHovered = false;
                Invalidate();
            }

            protected override void OnPaint(PaintEventArgs e)
            {
                base.OnPaint(e);
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(BackColor);

                RectangleF rect = new RectangleF(1f, 1f, Width - 3f, Height - 3f);
                Color bg = !Enabled ? Color.FromArgb(140, normalBg) : (isHovered ? hoverBg : normalBg);
                using (GraphicsPath path = CreateRoundedRectF(rect, 12f))
                using (SolidBrush brush = new SolidBrush(bg))
                {
                    g.FillPath(brush, path);
                    if (borderColor != Color.Transparent)
                    {
                        using (Pen pen = new Pen(borderColor, 1.1f))
                        {
                            g.DrawPath(pen, path);
                        }
                    }
                }

                TextRenderer.DrawText(
                    g,
                    Text,
                    Font,
                    new Rectangle(0, 0, Width, Height),
                    textColor,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis
                );
            }
        }

        private sealed class AnimatedEmblemSpinner : Control
        {
            private readonly System.Windows.Forms.Timer timer;
            private readonly Stopwatch clock = Stopwatch.StartNew();

            public AnimatedEmblemSpinner()
            {
                SetStyle(
                    ControlStyles.AllPaintingInWmPaint |
                    ControlStyles.UserPaint |
                    ControlStyles.OptimizedDoubleBuffer |
                    ControlStyles.SupportsTransparentBackColor,
                    true
                );
                BackColor = BgDark;
                timer = new System.Windows.Forms.Timer();
                timer.Interval = 16;
                timer.Tick += delegate { Invalidate(); };
                timer.Start();
            }

            public void Stop()
            {
                timer.Stop();
            }

            protected override void Dispose(bool disposing)
            {
                if (disposing)
                {
                    timer.Stop();
                    timer.Dispose();
                }
                base.Dispose(disposing);
            }

            protected override void OnPaint(PaintEventArgs e)
            {
                base.OnPaint(e);
                Graphics g = e.Graphics;
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.Clear(BgDark);

                double secs = clock.Elapsed.TotalSeconds;
                float angle = (float)((secs * 327.0) % 360.0);
                float pulseScale = 1.0f + 0.04f * (float)Math.Sin(secs * Math.PI / 0.9);

                int w = Width;
                int h = Height;
                float cx = w / 2f;
                float cy = h / 2f;

                // Soft ambient lime glow
                float glowRadius = (w * 0.38f) * pulseScale;
                using (SolidBrush glowBrush = new SolidBrush(Color.FromArgb(28, 59, 255, 83)))
                {
                    g.FillEllipse(glowBrush, cx - glowRadius, cy - glowRadius, glowRadius * 2f, glowRadius * 2f);
                }

                // Track ring & rotating neon orbital arc
                float pad = 7f;
                RectangleF ringRect = new RectangleF(pad, pad, w - pad * 2f, h - pad * 2f);
                using (Pen trackPen = new Pen(Color.FromArgb(255, 29, 33, 43), 3f))
                {
                    g.DrawEllipse(trackPen, ringRect);
                }

                using (LinearGradientBrush arcBrush = new LinearGradientBrush(
                    new PointF(0f, h),
                    new PointF(w, 0f),
                    Color.FromArgb(255, 34, 204, 55),
                    Color.FromArgb(255, 158, 255, 171)))
                using (Pen arcPen = new Pen(arcBrush, 3f))
                {
                    arcPen.StartCap = LineCap.Round;
                    arcPen.EndCap = LineCap.Round;
                    g.DrawArc(arcPen, ringRect, angle - 90f, 250f);
                }

                // Pulsing WonderWatch lime badge (sub-pixel float geometry to prevent 1px snapping jitter)
                float badgeSize = (w * 0.58f) * pulseScale;
                float left = cx - badgeSize / 2f;
                float top = cy - badgeSize / 2f;
                RectangleF rect = new RectangleF(left, top, badgeSize, badgeSize);
                float cornerRadius = Math.Max(4f, badgeSize * 0.27f);

                using (GraphicsPath path = CreateRoundedRectF(rect, cornerRadius))
                using (LinearGradientBrush badgeBrush = new LinearGradientBrush(
                    new PointF(left, top + badgeSize),
                    new PointF(left + badgeSize, top),
                    Color.FromArgb(255, 34, 204, 55),
                    Color.FromArgb(255, 158, 255, 171)))
                {
                    g.FillPath(badgeBrush, path);
                }

                PointF[] triangle = new PointF[]
                {
                    new PointF(left + badgeSize * 0.39f, top + badgeSize * 0.30f),
                    new PointF(left + badgeSize * 0.72f, top + badgeSize * 0.50f),
                    new PointF(left + badgeSize * 0.39f, top + badgeSize * 0.70f)
                };
                using (SolidBrush innerBrush = new SolidBrush(Color.FromArgb(255, 8, 10, 12)))
                using (Pen innerPen = new Pen(Color.FromArgb(255, 8, 10, 12), 2.5f))
                {
                    innerPen.LineJoin = LineJoin.Round;
                    g.FillPolygon(innerBrush, triangle);
                    g.DrawPolygon(innerPen, triangle);
                }
            }
        }

        private static Bitmap CreatePlayBadgeBitmap(int size)
        {
            Bitmap bmp = new Bitmap(size, size);
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);

                int radius = (int)(size * 0.26f);
                Rectangle rect = new Rectangle(2, 2, size - 4, size - 4);
                using (GraphicsPath path = CreateRoundedRect(rect, radius))
                using (LinearGradientBrush brush = new LinearGradientBrush(
                    new Point(0, size),
                    new Point(size, 0),
                    Color.FromArgb(255, 34, 204, 55),
                    Color.FromArgb(255, 158, 255, 171)))
                {
                    g.FillPath(brush, path);
                }

                PointF[] triangle = new PointF[]
                {
                    new PointF(size * 0.38f, size * 0.30f),
                    new PointF(size * 0.72f, size * 0.50f),
                    new PointF(size * 0.38f, size * 0.70f)
                };
                using (SolidBrush dark = new SolidBrush(Color.FromArgb(255, 8, 10, 12)))
                {
                    g.FillPolygon(dark, triangle);
                }
            }
            return bmp;
        }

        private async Task RunSmokeTestAsync()
        {
            var sb = new System.Text.StringBuilder();
            sb.AppendLine("WebViewReady=" + (webView.CoreWebView2 != null));
            webView.CoreWebView2.NavigateToString(
                "<html><body><h1>WonderWatch Desktop Ready</h1></body></html>"
            );
            await Task.Delay(500);
            File.WriteAllText(smokeTestLogPath, sb.ToString());
        }

        private static GraphicsPath CreateRoundedRect(Rectangle bounds, int radius)
        {
            return CreateRoundedRectF(bounds, radius);
        }

        private static GraphicsPath CreateRoundedRectF(RectangleF bounds, float radius)
        {
            float d = radius * 2f;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180f, 90f);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270f, 90f);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0f, 90f);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90f, 90f);
            path.CloseFigure();
            return path;
        }
    }

    internal sealed class DiscordRpcClient : IDisposable
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool PeekNamedPipe(
            Microsoft.Win32.SafeHandles.SafePipeHandle hNamedPipe,
            byte[] lpBuffer,
            uint nBufferSize,
            out uint lpBytesRead,
            out uint lpTotalBytesAvail,
            out uint lpBytesLeftThisMessage);

        private const string DefaultClientId = "1572722491514691694";
        private readonly string clientId;
        private readonly long sessionStartEpoch;
        private readonly object syncLock = new object();
        private NamedPipeClientStream pipe;
        private bool handshaken;
        private bool disposed;
        private DateTime lastSendUtc = DateTime.MinValue;
        private string pendingJson = null;
        private System.Threading.Timer flushTimer = null;

        public DiscordRpcClient()
        {
            sessionStartEpoch = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalSeconds;
            string customId = Environment.GetEnvironmentVariable("WONDERWATCH_DISCORD_CLIENT_ID");
            if (string.IsNullOrWhiteSpace(customId))
            {
                string cfg = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "discord_client_id.txt");
                if (File.Exists(cfg))
                {
                    try { customId = File.ReadAllText(cfg).Trim(); } catch { }
                }
            }
            clientId = string.IsNullOrWhiteSpace(customId) ? DefaultClientId : customId.Trim();
        }

        private const string WonderWatchIconUrl = "https://wonder-warrior.github.io/Wonder_Watch/favicon.png";
        private const string WonderWatchSmallIconUrl = "https://wonder-warrior.github.io/Wonder_Watch/rpc-badge.png";

        public void UpdatePresence(string details, string state)
        {
            UpdatePresence(details, state, null, "Wonder Watch", 3, 0, 0, false);
        }

        public void UpdatePresence(string details, string state, string largeImageUrl, string largeImageText, int activityType)
        {
            UpdatePresence(details, state, largeImageUrl, largeImageText, activityType, 0, 0, false);
        }

        public void UpdatePresence(string details, string state, string largeImageUrl, string largeImageText, int activityType, long startEpoch, long endEpoch, bool omitTimestamps)
        {
            if (disposed) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                lock (syncLock)
                {
                    if (disposed) return;
                    try
                    {
                        if (!EnsureConnected()) return;
                        int pid = Process.GetCurrentProcess().Id;
                        string imgUrl = (!string.IsNullOrWhiteSpace(largeImageUrl) &&
                            (largeImageUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                             largeImageUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase)))
                            ? largeImageUrl.Trim()
                            : WonderWatchIconUrl;
                        string imgText = !string.IsNullOrWhiteSpace(largeImageText) ? largeImageText.Trim() : "Wonder Watch";
                        string assetsJson = string.Equals(imgUrl, WonderWatchIconUrl, StringComparison.OrdinalIgnoreCase)
                            ? string.Format(
                                "\"assets\":{{\"large_image\":\"{0}\",\"large_text\":\"{1}\"}}",
                                EscapeJson(imgUrl),
                                EscapeJson(imgText))
                            : string.Format(
                                "\"assets\":{{\"large_image\":\"{0}\",\"large_text\":\"{1}\",\"small_image\":\"{2}\",\"small_text\":\"Wonder Watch\"}}",
                                EscapeJson(imgUrl),
                                EscapeJson(imgText),
                                EscapeJson(WonderWatchSmallIconUrl));

                        string tsJson = "";
                        if (!omitTimestamps)
                        {
                            if (startEpoch > 0 && endEpoch > startEpoch)
                            {
                                tsJson = string.Format(",\"timestamps\":{{\"start\":{0},\"end\":{1}}}", startEpoch, endEpoch);
                            }
                            else
                            {
                                long useStart = startEpoch > 0 ? startEpoch : sessionStartEpoch;
                                tsJson = string.Format(",\"timestamps\":{{\"start\":{0}}}", useStart);
                            }
                        }

                        string json = string.Format(
                            "{{\"cmd\":\"SET_ACTIVITY\",\"args\":{{\"pid\":{0},\"activity\":{{\"type\":{1},\"details\":\"{2}\",\"state\":\"{3}\",{4}{5}}}}},\"nonce\":\"{6}\"}}",
                            pid,
                            activityType,
                            EscapeJson(details),
                            EscapeJson(state),
                            assetsJson,
                            tsJson,
                            Guid.NewGuid().ToString("N")
                        );
                        double sinceMs = (DateTime.UtcNow - lastSendUtc).TotalMilliseconds;
                        if (sinceMs < 1800)
                        {
                            pendingJson = json;
                            int waitMs = Math.Max(250, (int)(1900 - sinceMs));
                            if (flushTimer == null)
                            {
                                flushTimer = new System.Threading.Timer(FlushPendingCallback, null, waitMs, Timeout.Infinite);
                            }
                            else
                            {
                                flushTimer.Change(waitMs, Timeout.Infinite);
                            }
                            return;
                        }
                        pendingJson = null;
                        lastSendUtc = DateTime.UtcNow;
                        WriteFrame(1, json);
                        ReadFrameNonBlocking();
                    }
                    catch
                    {
                        ResetPipe();
                    }
                }
            });
        }

        private void FlushPendingCallback(object state)
        {
            lock (syncLock)
            {
                if (disposed || string.IsNullOrEmpty(pendingJson)) return;
                string toSend = pendingJson;
                pendingJson = null;
                try
                {
                    if (!EnsureConnected()) return;
                    lastSendUtc = DateTime.UtcNow;
                    WriteFrame(1, toSend);
                    ReadFrameNonBlocking();
                }
                catch
                {
                    ResetPipe();
                }
            }
        }

        private bool EnsureConnected()
        {
            if (pipe != null && pipe.IsConnected && handshaken) return true;
            ResetPipe();

            for (int i = 0; i < 10; i++)
            {
                try
                {
                    NamedPipeClientStream candidate = new NamedPipeClientStream(".", "discord-ipc-" + i, PipeDirection.InOut);
                    candidate.Connect(150);
                    pipe = candidate;

                    // Handshake opcode 0
                    WriteFrame(0, string.Format("{{\"v\":1,\"client_id\":\"{0}\"}}", EscapeJson(clientId)));

                    // Read READY opcode 1 from Discord
                    byte[] header = new byte[8];
                    int read = ReadExact(header, 0, 8);
                    if (read == 8)
                    {
                        int opcode = BitConverter.ToInt32(header, 0);
                        int length = BitConverter.ToInt32(header, 4);
                        if (length > 0 && length < 65536)
                        {
                            byte[] payload = new byte[length];
                            ReadExact(payload, 0, length);
                        }
                        if (opcode == 1) // DISPATCH / READY
                        {
                            handshaken = true;
                            return true;
                        }
                    }
                    ResetPipe();
                }
                catch
                {
                    ResetPipe();
                }
            }
            return false;
        }

        private int ReadExact(byte[] buffer, int offset, int count)
        {
            int total = 0;
            while (total < count)
            {
                int read = pipe.Read(buffer, offset + total, count - total);
                if (read <= 0) break;
                total += read;
            }
            return total;
        }

        private void ReadFrameNonBlocking()
        {
            try
            {
                if (pipe == null || !pipe.IsConnected) return;
                // Wait briefly (up to 60ms) for a reply, then ONLY read if bytes are actually available via PeekNamedPipe
                for (int attempt = 0; attempt < 3; attempt++)
                {
                    uint bytesRead;
                    uint avail;
                    uint left;
                    if (!PeekNamedPipe(pipe.SafePipeHandle, null, 0, out bytesRead, out avail, out left)) break;
                    if (avail < 8)
                    {
                        if (attempt == 0) Thread.Sleep(25);
                        else break;
                        continue;
                    }
                    byte[] header = new byte[8];
                    int read = ReadExact(header, 0, 8);
                    if (read == 8)
                    {
                        int length = BitConverter.ToInt32(header, 4);
                        if (length > 0 && length < 65536)
                        {
                            byte[] payload = new byte[length];
                            ReadExact(payload, 0, length);
                        }
                    }
                }
            }
            catch { }
        }

        private void WriteFrame(int opcode, string json)
        {
            byte[] payload = Encoding.UTF8.GetBytes(json);
            byte[] header = new byte[8];
            byte[] opBytes = BitConverter.GetBytes(opcode);
            byte[] lenBytes = BitConverter.GetBytes(payload.Length);
            Buffer.BlockCopy(opBytes, 0, header, 0, 4);
            Buffer.BlockCopy(lenBytes, 0, header, 4, 4);
            pipe.Write(header, 0, 8);
            pipe.Write(payload, 0, payload.Length);
            pipe.Flush();
        }

        private void ResetPipe()
        {
            handshaken = false;
            if (pipe != null)
            {
                try { pipe.Dispose(); } catch { }
                pipe = null;
            }
        }

        private static string EscapeJson(string s)
        {
            if (string.IsNullOrEmpty(s)) return string.Empty;
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", " ").Replace("\n", " ");
        }

        public void Dispose()
        {
            lock (syncLock)
            {
                disposed = true;
                pendingJson = null;
                if (flushTimer != null)
                {
                    try { flushTimer.Dispose(); } catch { }
                    flushTimer = null;
                }
                ResetPipe();
            }
        }
    }

    internal sealed class LocalMediaServer : IDisposable
    {
        private readonly object syncLock = new object();
        private readonly System.Collections.Generic.Dictionary<string, string> tokenToPath = new System.Collections.Generic.Dictionary<string, string>(StringComparer.Ordinal);
        private readonly System.Collections.Generic.Dictionary<string, string> pathToToken = new System.Collections.Generic.Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private HttpListener listener;
        private int port;
        private bool disposed;

        public string GetAnime4kBundleUrl()
        {
            lock (syncLock)
            {
                if (disposed) return "";
                EnsureStartedLocked();
                if (port <= 0) return "";
                return "http://127.0.0.1:" + port + "/a4k.js";
            }
        }

        public string RegisterFile(string filePath)
        {
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath)) return "";
            lock (syncLock)
            {
                if (disposed) return "";
                EnsureStartedLocked();
                if (port <= 0) return "";
                string token;
                if (!pathToToken.TryGetValue(filePath, out token))
                {
                    token = Guid.NewGuid().ToString("N");
                    pathToToken[filePath] = token;
                    tokenToPath[token] = filePath;
                }
                return "http://127.0.0.1:" + port + "/media/" + token;
            }
        }

        private void EnsureStartedLocked()
        {
            if (listener != null && listener.IsListening) return;
            for (int attempt = 0; attempt < 8; attempt++)
            {
                try
                {
                    var tcp = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
                    tcp.Start();
                    int candidatePort = ((System.Net.IPEndPoint)tcp.LocalEndpoint).Port;
                    tcp.Stop();

                    HttpListener hl = new HttpListener();
                    hl.Prefixes.Add("http://127.0.0.1:" + candidatePort + "/");
                    hl.Start();
                    listener = hl;
                    port = candidatePort;
                    System.Threading.ThreadPool.QueueUserWorkItem(_ => AcceptLoop(hl));
                    return;
                }
                catch { }
            }
        }

        private void AcceptLoop(HttpListener hl)
        {
            while (hl != null && hl.IsListening)
            {
                try
                {
                    HttpListenerContext ctx = hl.GetContext();
                    System.Threading.ThreadPool.QueueUserWorkItem(_ => HandleRequest(ctx));
                }
                catch
                {
                    break;
                }
            }
        }

        private void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                ctx.Response.Headers["Access-Control-Allow-Origin"] = "*";
                ctx.Response.Headers["Accept-Ranges"] = "bytes";
                if (string.Equals(ctx.Request.HttpMethod, "OPTIONS", StringComparison.OrdinalIgnoreCase))
                {
                    ctx.Response.StatusCode = 204;
                    ctx.Response.Close();
                    return;
                }
                string rawPath = ctx.Request.Url != null ? ctx.Request.Url.AbsolutePath : "";
                if (string.Equals(rawPath, "/a4k.js", StringComparison.Ordinal))
                {
                    byte[] bundle = Anime4kEngine.GetWebGpuLibBytes();
                    ctx.Response.ContentType = "application/javascript; charset=utf-8";
                    ctx.Response.Headers["Cache-Control"] = "public, max-age=86400";
                    ctx.Response.StatusCode = 200;
                    ctx.Response.ContentLength64 = bundle.Length;
                    if (!string.Equals(ctx.Request.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase) && bundle.Length > 0)
                    {
                        ctx.Response.OutputStream.Write(bundle, 0, bundle.Length);
                    }
                    ctx.Response.Close();
                    return;
                }
                if (!rawPath.StartsWith("/media/", StringComparison.Ordinal))
                {
                    ctx.Response.StatusCode = 404;
                    ctx.Response.Close();
                    return;
                }
                string token = rawPath.Substring("/media/".Length).Trim('/');
                string filePath = null;
                lock (syncLock)
                {
                    tokenToPath.TryGetValue(token, out filePath);
                }
                if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath))
                {
                    ctx.Response.StatusCode = 404;
                    ctx.Response.Close();
                    return;
                }

                FileInfo fi = new FileInfo(filePath);
                long totalLen = fi.Length;
                long start = 0;
                long end = totalLen - 1;
                bool isRange = false;

                string rangeHdr = ctx.Request.Headers["Range"];
                if (!string.IsNullOrEmpty(rangeHdr) && rangeHdr.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase))
                {
                    string spec = rangeHdr.Substring("bytes=".Length).Split(',')[0].Trim();
                    int dash = spec.IndexOf('-');
                    if (dash >= 0)
                    {
                        string s1 = spec.Substring(0, dash).Trim();
                        string s2 = spec.Substring(dash + 1).Trim();
                        long parsedStart, parsedEnd;
                        if (!string.IsNullOrEmpty(s1) && long.TryParse(s1, out parsedStart))
                        {
                            start = Math.Max(0, Math.Min(totalLen - 1, parsedStart));
                            if (!string.IsNullOrEmpty(s2) && long.TryParse(s2, out parsedEnd))
                            {
                                end = Math.Max(start, Math.Min(totalLen - 1, parsedEnd));
                            }
                            isRange = true;
                        }
                        else if (!string.IsNullOrEmpty(s2) && long.TryParse(s2, out parsedEnd))
                        {
                            start = Math.Max(0, totalLen - parsedEnd);
                            end = totalLen - 1;
                            isRange = true;
                        }
                    }
                }

                long contentLen = Math.Max(0, (end - start) + 1);
                ctx.Response.ContentType = GetMimeType(filePath);
                ctx.Response.StatusCode = isRange ? 206 : 200;
                if (isRange)
                {
                    ctx.Response.Headers["Content-Range"] = "bytes " + start + "-" + end + "/" + totalLen;
                }
                ctx.Response.ContentLength64 = contentLen;

                if (!string.Equals(ctx.Request.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase))
                {
                    using (FileStream fs = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        fs.Seek(start, SeekOrigin.Begin);
                        byte[] buf = new byte[65536];
                        long remaining = contentLen;
                        while (remaining > 0)
                        {
                            int toRead = (int)Math.Min(buf.Length, remaining);
                            int read = fs.Read(buf, 0, toRead);
                            if (read <= 0) break;
                            ctx.Response.OutputStream.Write(buf, 0, read);
                            remaining -= read;
                        }
                    }
                }
                ctx.Response.Close();
            }
            catch
            {
                try { ctx.Response.Abort(); } catch { }
            }
        }

        public static string GetMimeType(string filePath)
        {
            string ext = Path.GetExtension(filePath ?? "").ToLowerInvariant();
            if (ext == ".webm") return "video/webm";
            if (ext == ".mkv") return "video/x-matroska";
            if (ext == ".ogg" || ext == ".ogv") return "video/ogg";
            if (ext == ".mov") return "video/quicktime";
            return "video/mp4";
        }

        public void Dispose()
        {
            lock (syncLock)
            {
                disposed = true;
                if (listener != null)
                {
                    try { listener.Stop(); listener.Close(); } catch { }
                    listener = null;
                }
                tokenToPath.Clear();
                pathToToken.Clear();
            }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string targetUrl = null;
            string customProfile = null;
            string smokeLog = null;
            if (args != null)
            {
                foreach (string arg in args)
                {
                    if (arg == null) continue;
                    if (arg.StartsWith("--url=", StringComparison.OrdinalIgnoreCase))
                    {
                        targetUrl = arg.Substring("--url=".Length).Trim('"');
                    }
                    else if (arg.StartsWith("--profile=", StringComparison.OrdinalIgnoreCase))
                    {
                        customProfile = arg.Substring("--profile=".Length).Trim('"');
                    }
                    else if (arg.StartsWith("--smoke-test=", StringComparison.OrdinalIgnoreCase))
                    {
                        smokeLog = arg.Substring("--smoke-test=".Length).Trim('"');
                    }
                }
            }

            Application.Run(new MainForm(targetUrl, customProfile, smokeLog));
        }
    }
}
