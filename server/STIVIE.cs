using System;
using System.Diagnostics;
using GdiBitmap = System.Drawing.Bitmap;
using GdiGraphics = System.Drawing.Graphics;
using GdiRectangle = System.Drawing.Rectangle;
using GdiPixelFormat = System.Drawing.Imaging.PixelFormat;
using GdiImageFormat = System.Drawing.Imaging.ImageFormat;
using GdiEncoder = System.Drawing.Imaging.Encoder;
using GdiEncoderParameter = System.Drawing.Imaging.EncoderParameter;
using GdiEncoderParameters = System.Drawing.Imaging.EncoderParameters;
using GdiImageCodecInfo = System.Drawing.Imaging.ImageCodecInfo;
using GdiCopyPixelOp = System.Drawing.CopyPixelOperation;
using GdiInterpolation = System.Drawing.Drawing2D.InterpolationMode;
using System.Globalization;
using System.IO;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Threading;
using System.Runtime.InteropServices;
using System.Windows.Markup;
using WpfPath = System.Windows.Shapes.Path;
using WpfLine = System.Windows.Shapes.Line;
using WpfRectangle = System.Windows.Shapes.Rectangle;
using WpfEllipse = System.Windows.Shapes.Ellipse;
using WpfBrushes = System.Windows.Media.Brushes;
using WpfColor = System.Windows.Media.Color;
using WpfPoint = System.Windows.Point;
using WinFormsScreen = System.Windows.Forms.Screen;

namespace StivieDesktop {
    public class StivieWindow : Window {
        private const double FullWidth = 340;
        private const double FullHeight = 490;
        private const double DockWidth = 48;
        private const double DockHeight = 58;
        private const double TuckedWidth = 10; // Solo 10px visibles contra el borde lateral en reposo

        private double currentDockY = -1;
        private bool isExpanded = false;
        private bool isAnimating = false;
        private bool isDragging = false;
        private Point dragStartPoint;
        private double dragStartTop;

        private Border panelExpanded;
        private Border panelDocked;
        private TextBlock txtSpeech;
        private ScrollViewer speechScroll;
        private TextBlock txtFeedback;
        private TextBox txtInput;
        private TextBlock txtPlaceholder;
        private Border inputContainer;
        private Button btnSend;

        private readonly string apiBase;
        private readonly string hostname;
        private readonly string username;
        private DispatcherTimer remotePollTimer;
        private DispatcherTimer autoDockTimer;
        private DispatcherTimer remoteEndHideTimer;
        private DateTime lastRemoteEndAnnounceAt = DateTime.MinValue;
        private readonly Random announcementRng = new Random();
        private long monitorUntilTicks = 0;
        private int monitorThreadRunning = 0;

        // Frases ingeniosas para avisar al usuario cuando el técnico se desconecta
        private static readonly string[] TechDisconnectPhrases = new string[] {
            "¡Listo! El técnico ya se retiró de tu pantalla. Tu escritorio vuelve a ser territorio privado. 🔒",
            "El técnico se desconectó. Ni rastro de él en tu PC… bueno, dejó todo funcionando. 🛠️",
            "¡Misión cumplida! Soporte TI salió por la puerta grande. Puedes seguir con lo tuyo. 🚪✨",
            "Se acabó el paseo por tu escritorio. ¡Que vuelvas a tus cosas! 🖥️",
            "El técnico ya se bajó de tu pantalla. Puedes volver a hablar solo sin que nadie te juzgue. 😄",
            "Conexión remota cerrada. Tu mouse vuelve a obedecerte solo a ti. 🖱️",
            "Soporte TI se marchó, pero yo me quedo por si necesitas algo. 🤖",
            "¡Sesión finalizada! Tu pantalla recuperó su privacidad. 🕵️",
            "El técnico desconectó. Cero testigos y cero ventanas abiertas de más. 👀"
        };

        private static readonly string[] ClientDisconnectPhrases = new string[] {
            "Cerraste la sesión. El técnico ya no puede ver tu pantalla. 🔒",
            "¡Listo! Tú mandas: la conexión remota quedó finalizada. 👏",
            "Sesión cerrada por ti. Nadie más está mirando tu pantalla. 🕶️",
            "Conexión remota terminada por tu cuenta. Tu privacidad está a salvo. 🛡️"
        };

        // Panel dinámico de opciones (predeterminadas / sub-menú por incidencia)
        private StackPanel actionsPanel;
        // Modo ticket: el siguiente mensaje del chat se registra como ticket de atención
        private bool ticketMode = false;
        private string pendingTicketCategory = "General";

        // Asistencia Remota en Navegador con autorización del usuario
        private volatile bool remotePromptPending = false;
        private volatile bool remoteStreamActive = false;
        private string activeRemoteSessionId = null;
        private string lastPromptedSessionId = null;

        [DllImport("user32.dll")]
        internal static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool SetCursorPos(int X, int Y);

        [DllImport("user32.dll")]
        private static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);

        [DllImport("user32.dll")]
        private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;
        private const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        private const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        private const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        private const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        private const uint MOUSEEVENTF_WHEEL = 0x0800;
        private const uint KEYEVENTF_KEYUP = 0x0002;

        // ====================================================================
        // ENTRADA DE TEXTO UNICODE PARA CONTROL REMOTO TÁCTIL (TECLADO MÓVIL)
        // ====================================================================
        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        private const uint INPUT_KEYBOARD = 1;
        private const uint KEYEVENTF_UNICODE = 0x0004;
        private const byte VK_TAB = 0x09;
        private const byte VK_RETURN = 0x0D;

        [StructLayout(LayoutKind.Sequential)]
        private struct MOUSEINPUT {
            public int dx;
            public int dy;
            public uint mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KEYBDINPUT {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct HARDWAREINPUT {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [StructLayout(LayoutKind.Explicit)]
        private struct INPUTUNION {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct INPUT {
            public uint type;
            public INPUTUNION u;
        }

        private static INPUT MakeUnicodeKeyInput(char ch, bool keyUp) {
            INPUT input = new INPUT();
            input.type = INPUT_KEYBOARD;
            input.u.ki.wVk = 0;
            input.u.ki.wScan = (ushort)ch;
            input.u.ki.dwFlags = KEYEVENTF_UNICODE | (keyUp ? KEYEVENTF_KEYUP : 0);
            input.u.ki.time = 0;
            input.u.ki.dwExtraInfo = IntPtr.Zero;
            return input;
        }

        // Inyecta texto con acentos, ñ, ¿, ¡ y cualquier carácter Unicode en el equipo remoto
        private static void SendUnicodeText(string text) {
            if (string.IsNullOrEmpty(text)) return;
            try {
                foreach (char ch in text) {
                    if (ch == '\r') continue;
                    if (ch == '\n') {
                        keybd_event(VK_RETURN, 0, 0, UIntPtr.Zero);
                        keybd_event(VK_RETURN, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                        continue;
                    }
                    if (ch == '\t') {
                        keybd_event(VK_TAB, 0, 0, UIntPtr.Zero);
                        keybd_event(VK_TAB, 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
                        continue;
                    }
                    INPUT[] inputs = new INPUT[2];
                    inputs[0] = MakeUnicodeKeyInput(ch, false);
                    inputs[1] = MakeUnicodeKeyInput(ch, true);
                    SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
                }
            } catch { }
        }

        // ====================================================================
        // WIN32: CONFIGURACIÓN DE PANTALLAS (DUPLICACIÓN FORZADA REAL)
        // ====================================================================
        [DllImport("user32.dll")]
        private static extern int SetDisplayConfig(uint numPathArrayElements, IntPtr pathArray, uint numModeInfoArrayElements, IntPtr modeInfoArray, uint flags);

        [DllImport("user32.dll")]
        private static extern int GetDisplayConfigBufferSizes(uint flags, out uint numPathArrayElements, out uint numModeInfoArrayElements);

        [DllImport("user32.dll")]
        private static extern int QueryDisplayConfig(uint flags, ref uint numPathArrayElements, IntPtr pathArray, ref uint numModeInfoArrayElements, IntPtr modeInfoArray, out uint currentTopologyId);

        private const uint SDC_TOPOLOGY_CLONE = 0x00000002;
        private const uint SDC_APPLY = 0x00000080;
        private const uint QDC_DATABASE_CURRENT = 0x00000004;
        private const uint TOPOLOGY_CLONE = 0x00000002;
        private const uint MONITOR_DEFAULTTOPRIMARY = 0x00000001;

        [StructLayout(LayoutKind.Sequential)]
        private struct WIN32_POINT {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WIN32_RECT {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        private struct MONITORINFO {
            public int cbSize;
            public WIN32_RECT rcMonitor;
            public WIN32_RECT rcWork;
            public uint dwFlags;
        }

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(WIN32_POINT pt, uint dwFlags);

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        // Siempre devuelve el área útil del monitor PRINCIPAL en DIPs de WPF (soporta 1 o múltiples monitores)
        private Rect GetPrimaryWorkArea() {
            try {
                IntPtr hMon = MonitorFromPoint(new WIN32_POINT { X = 0, Y = 0 }, MONITOR_DEFAULTTOPRIMARY);
                MONITORINFO mi = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
                if (hMon != IntPtr.Zero && GetMonitorInfo(hMon, ref mi)) {
                    PresentationSource src = PresentationSource.FromVisual(this);
                    if (src != null && src.CompositionTarget != null) {
                        Matrix m = src.CompositionTarget.TransformFromDevice;
                        Point topLeft = m.Transform(new Point(mi.rcWork.Left, mi.rcWork.Top));
                        Point bottomRight = m.Transform(new Point(mi.rcWork.Right, mi.rcWork.Bottom));
                        double w = Math.Max(100, bottomRight.X - topLeft.X);
                        double h = Math.Max(100, bottomRight.Y - topLeft.Y);
                        return new Rect(topLeft.X, topLeft.Y, w, h);
                    }
                }
            } catch { }
            return SystemParameters.WorkArea;
        }

        public StivieWindow(string serverUrl) {
            apiBase = string.IsNullOrEmpty(serverUrl) ? "https://tay-audit.pages.dev" : serverUrl.TrimEnd('/');
            hostname = Environment.MachineName;
            username = Environment.UserName;

            InitializeWindow();
            BuildInterface();
            SetupRemotePolling();
            EnsureBrandFontsAsync();
            ReportHardwareInventoryAsync();
        }

        private HttpWebRequest CreateApiPostRequest(string path, int timeoutMs) {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(apiBase + path);
            req.Method = "POST";
            req.ContentType = "application/json; charset=utf-8";
            req.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TayAudit-STIVIE/2.0";
            req.Accept = "application/json";
            req.Timeout = timeoutMs;
            return req;
        }

        // ====================================================================
        // TIPOGRAFÍA DE MARCA (Plus Jakarta Sans + Space Grotesk, igual que la web)
        // ====================================================================
        private static readonly string[] BrandFontFiles = {
            "PlusJakartaSans-Regular.ttf",
            "PlusJakartaSans-SemiBold.ttf",
            "PlusJakartaSans-Bold.ttf",
            "PlusJakartaSans-ExtraBold.ttf",
            "SpaceGrotesk-Bold.ttf"
        };
        private static FontFamily brandFont;
        private static FontFamily titleFont;
        private TextBlock txtTitle;

        private static string GetAppDir() {
            try { return System.IO.Path.GetDirectoryName(Process.GetCurrentProcess().MainModule.FileName); }
            catch { return AppDomain.CurrentDomain.BaseDirectory; }
        }

        private static bool BrandFontsAvailable() {
            string dir = System.IO.Path.Combine(GetAppDir(), "fonts");
            foreach (string f in BrandFontFiles) {
                string fp = System.IO.Path.Combine(dir, f);
                if (!File.Exists(fp) || new FileInfo(fp).Length < 1000) return false;
            }
            return true;
        }

        private static void InitBrandFonts() {
            try {
                string dir = System.IO.Path.Combine(GetAppDir(), "fonts");
                if (File.Exists(System.IO.Path.Combine(dir, "PlusJakartaSans-Regular.ttf"))) {
                    Uri baseUri = new Uri(dir.TrimEnd('\\') + "\\");
                    brandFont = new FontFamily(baseUri, "./#Plus Jakarta Sans, Segoe UI Emoji, Segoe UI");
                    titleFont = File.Exists(System.IO.Path.Combine(dir, "SpaceGrotesk-Bold.ttf"))
                        ? new FontFamily(baseUri, "./#Space Grotesk, ./#Plus Jakarta Sans, Segoe UI")
                        : brandFont;
                    return;
                }
            } catch { }
            // Fallback: fuente instalada en el sistema o Segoe UI
            brandFont = new FontFamily("Plus Jakarta Sans, Segoe UI Emoji, Segoe UI");
            titleFont = new FontFamily("Space Grotesk, Plus Jakarta Sans, Segoe UI");
        }

        public static FontFamily BrandFont {
            get { if (brandFont == null) InitBrandFonts(); return brandFont; }
        }

        public static FontFamily TitleFont {
            get { if (titleFont == null) InitBrandFonts(); return titleFont; }
        }

        private void ApplyBrandFontsLive() {
            brandFont = null;
            titleFont = null;
            this.FontFamily = BrandFont;
            if (txtTitle != null) txtTitle.FontFamily = TitleFont;
        }

        // Descarga en segundo plano las fuentes de marca desde el servidor si aún no existen
        private void EnsureBrandFontsAsync() {
            if (BrandFontsAvailable()) return;
            Thread t = new Thread(() => {
                try {
                    string dir = System.IO.Path.Combine(GetAppDir(), "fonts");
                    Directory.CreateDirectory(dir);
                    foreach (string f in BrandFontFiles) {
                        string target = System.IO.Path.Combine(dir, f);
                        if (File.Exists(target) && new FileInfo(target).Length > 1000) continue;
                        string tmp = target + ".tmp";
                        try {
                            using (WebClient wc = new WebClient()) {
                                wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TayAudit-STIVIE/2.0");
                                wc.DownloadFile(apiBase + "/fonts/" + f, tmp);
                            }
                            if (new FileInfo(tmp).Length > 1000) {
                                if (File.Exists(target)) File.Delete(target);
                                File.Move(tmp, target);
                            } else {
                                File.Delete(tmp);
                            }
                        } catch {
                            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                        }
                    }
                    if (BrandFontsAvailable()) {
                        Dispatcher.BeginInvoke(new Action(ApplyBrandFontsLive));
                    }
                } catch { }
            });
            t.IsBackground = true;
            t.Start();
        }

        // Durante el primer arranque STIVIE permanece oculto en el borde (sin expandirse ni asomarse)
        private DateTime startupHiddenUntil = DateTime.Now.AddSeconds(2.5);

        private void ForceHiddenDockState() {
            Rect wa = GetPrimaryWorkArea();
            this.BeginAnimation(Window.LeftProperty, null);
            if (panelExpanded != null) {
                panelExpanded.BeginAnimation(UIElement.OpacityProperty, null);
                panelExpanded.Visibility = Visibility.Collapsed;
                panelExpanded.Opacity = 0.0;
            }
            if (panelDocked != null) {
                panelDocked.Visibility = Visibility.Visible;
                panelDocked.Opacity = 1.0;
                panelDocked.BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0));
            }
            if (currentDockY < 0) {
                currentDockY = wa.Top + (wa.Height / 2.0) - (DockHeight / 2.0);
            }
            currentDockY = Math.Max(wa.Top + 10, Math.Min(wa.Bottom - DockHeight - 10, currentDockY));
            this.Width = DockWidth;
            this.Height = DockHeight;
            this.Left = wa.Right - TuckedWidth;
            this.Top = currentDockY;
            isExpanded = false;
            isAnimating = false;
            isDragging = false;
        }

        private void OnDisplaySettingsChanged(object sender, EventArgs e) {
            try {
                Dispatcher.BeginInvoke(new Action(() => {
                    Rect wa = GetPrimaryWorkArea();
                    if (isExpanded) {
                        this.Left = wa.Right - FullWidth - 8;
                        this.Top = Math.Max(wa.Top + 10, Math.Min(wa.Bottom - FullHeight - 10, this.Top));
                    } else {
                        ForceHiddenDockState();
                    }
                }), DispatcherPriority.Background);
            } catch { }
        }

        private void InitializeWindow() {
            Title = "STIVIE - Asistente de Operaciones Virtual";
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ShowActivated = false; // No roba el foco al iniciar con Windows
            ResizeMode = ResizeMode.NoResize;
            WindowStartupLocation = WindowStartupLocation.Manual;
            FontFamily = BrandFont; // Tipografía de marca heredada por todos los textos

            UseLayoutRounding = true;
            SnapsToDevicePixels = true;

            // En ventanas con AllowsTransparency=true, Ideal + Grayscale renderiza suavizado limpio sin bordes mascados
            TextOptions.SetTextFormattingMode(this, TextFormattingMode.Ideal);
            TextOptions.SetTextRenderingMode(this, TextRenderingMode.Grayscale);
            RenderOptions.SetClearTypeHint(this, ClearTypeHint.Auto);

            // Inicia acoplado y oculto dentro del borde lateral derecho del monitor principal (solo asoman 10px)
            Rect workArea = GetPrimaryWorkArea();
            currentDockY = Math.Max(workArea.Top + 40, (workArea.Height / 2.0) - (DockHeight / 2.0));
            Width = DockWidth;
            Height = DockHeight;
            Left = workArea.Right - TuckedWidth; // Tucked en el borde
            Top = currentDockY;

            // Auto-guardado al lateral de la pantalla al perder el foco (usuario trabajando en otra ventana)
            this.Deactivated += (s, e) => {
                if (isExpanded && !isDragging && !remotePromptPending) {
                    DockToSide();
                }
            };

            // Temporizador de inactividad: si STIVIE queda abierto sin interacción por 25s, se guarda al lateral
            autoDockTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(25) };
            autoDockTimer.Tick += (s, e) => {
                if (isExpanded && !isDragging) {
                    DockToSide();
                }
            };

            this.PreviewMouseMove += (s, e) => ResetAutoDockTimer();
            this.PreviewKeyDown += (s, e) => ResetAutoDockTimer();
            this.PreviewMouseDown += (s, e) => ResetAutoDockTimer();

            // Primer render: garantizar que STIVIE arranca escondido en el borde lateral del monitor principal
            this.SourceInitialized += (s, e) => ForceHiddenDockState();
            this.ContentRendered += (s, e) => ForceHiddenDockState();
            this.Loaded += (s, e) => ForceHiddenDockState();
            Microsoft.Win32.SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
            this.Closed += (s, e) => {
                try { Microsoft.Win32.SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged; } catch { }
            };
        }

        private void ResetAutoDockTimer() {
            if (isExpanded && autoDockTimer != null) {
                autoDockTimer.Stop();
                autoDockTimer.Start();
            }
        }

        private static Canvas CreateStylizedMascotCanvas(double size) {
            Canvas canvas = new Canvas {
                Width = size,
                Height = size,
                ClipToBounds = false
            };
            double scale = size / 32.0;
            canvas.RenderTransform = new ScaleTransform(scale, scale);

            // 1. Antena
            WpfLine antenna = new WpfLine {
                X1 = 16, Y1 = 2.5,
                X2 = 16, Y2 = 7,
                Stroke = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                StrokeThickness = 2,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round
            };
            canvas.Children.Add(antenna);

            // 2. Foco indicador de la antena (Cyan inteligente)
            WpfEllipse bulb = new WpfEllipse {
                Width = 4.5,
                Height = 4.5,
                Fill = new SolidColorBrush(Color.FromRgb(56, 189, 248)) // Cyan #38BDF8
            };
            Canvas.SetLeft(bulb, 13.75);
            Canvas.SetTop(bulb, 0.5);
            canvas.Children.Add(bulb);

            // 3. Pernos / Orejas cibernéticas laterales
            WpfRectangle leftEar = new WpfRectangle {
                Width = 2.6,
                Height = 6.5,
                RadiusX = 1.3,
                RadiusY = 1.3,
                Fill = new SolidColorBrush(Color.FromRgb(255, 184, 0))
            };
            Canvas.SetLeft(leftEar, 2.0);
            Canvas.SetTop(leftEar, 12.0);
            canvas.Children.Add(leftEar);

            WpfRectangle rightEar = new WpfRectangle {
                Width = 2.6,
                Height = 6.5,
                RadiusX = 1.3,
                RadiusY = 1.3,
                Fill = new SolidColorBrush(Color.FromRgb(255, 184, 0))
            };
            Canvas.SetLeft(rightEar, 27.4);
            Canvas.SetTop(rightEar, 12.0);
            canvas.Children.Add(rightEar);

            // 4. Chasis exterior de la cabeza
            WpfRectangle head = new WpfRectangle {
                Width = 23,
                Height = 19,
                RadiusX = 5.5,
                RadiusY = 5.5,
                Fill = new SolidColorBrush(Color.FromRgb(11, 19, 43)), // #0B132B
                Stroke = new SolidColorBrush(Color.FromRgb(255, 184, 0)), // #FFB800
                StrokeThickness = 2
            };
            Canvas.SetLeft(head, 4.5);
            Canvas.SetTop(head, 6.5);
            canvas.Children.Add(head);

            // 5. Pantalla visor cibernética
            WpfRectangle visor = new WpfRectangle {
                Width = 17,
                Height = 11,
                RadiusX = 3.5,
                RadiusY = 3.5,
                Fill = new SolidColorBrush(Color.FromRgb(7, 12, 30)), // #070C1E
                Stroke = new SolidColorBrush(Color.FromArgb(120, 56, 189, 248)),
                StrokeThickness = 0.8
            };
            Canvas.SetLeft(visor, 7.5);
            Canvas.SetTop(visor, 10.0);
            canvas.Children.Add(visor);

            // 6. Ojos cibernéticos luminosos
            WpfRectangle eyeLeft = new WpfRectangle {
                Width = 3.6,
                Height = 4.8,
                RadiusX = 1.8,
                RadiusY = 1.8,
                Fill = new SolidColorBrush(Color.FromRgb(56, 189, 248)) // Cyan #38BDF8
            };
            Canvas.SetLeft(eyeLeft, 10.5);
            Canvas.SetTop(eyeLeft, 12.2);
            canvas.Children.Add(eyeLeft);

            WpfRectangle eyeRight = new WpfRectangle {
                Width = 3.6,
                Height = 4.8,
                RadiusX = 1.8,
                RadiusY = 1.8,
                Fill = new SolidColorBrush(Color.FromRgb(56, 189, 248)) // Cyan #38BDF8
            };
            Canvas.SetLeft(eyeRight, 17.9);
            Canvas.SetTop(eyeRight, 12.2);
            canvas.Children.Add(eyeRight);

            // 7. Sonrisa amigable estilizada
            WpfPath smile = new WpfPath {
                Data = Geometry.Parse("M 13.5 17.8 Q 16 19.3 18.5 17.8"),
                Stroke = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                StrokeThickness = 1.3,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round
            };
            canvas.Children.Add(smile);

            return canvas;
        }

        private static Style CreateModernScrollBarStyle() {
            string xaml = @"<Style xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' xmlns:x='http://schemas.microsoft.com/winfx/2006/xaml' TargetType='ScrollBar'>
                <Setter Property='Width' Value='5'/>
                <Setter Property='MinWidth' Value='5'/>
                <Setter Property='Background' Value='Transparent'/>
                <Setter Property='Template'>
                    <Setter.Value>
                        <ControlTemplate TargetType='ScrollBar'>
                            <Grid Background='Transparent'>
                                <Track Name='PART_Track' IsDirectionReversed='True'>
                                    <Track.Thumb>
                                        <Thumb>
                                            <Thumb.Template>
                                                <ControlTemplate TargetType='Thumb'>
                                                    <Border CornerRadius='2.5' Background='#475569' Margin='0,1,0,1'/>
                                                </ControlTemplate>
                                            </Thumb.Template>
                                        </Thumb>
                                    </Track.Thumb>
                                </Track>
                            </Grid>
                        </ControlTemplate>
                    </Setter.Value>
                </Setter>
            </Style>";
            return (Style)XamlReader.Parse(xaml);
        }

        private static ControlTemplate CreateRoundedButtonTemplate(double cornerRadius) {
            string xaml = @"<ControlTemplate xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation' TargetType='Button'>
                <Border Background='{TemplateBinding Background}' BorderBrush='{TemplateBinding BorderBrush}' BorderThickness='{TemplateBinding BorderThickness}' CornerRadius='" + cornerRadius.ToString(CultureInfo.InvariantCulture) + @"' SnapsToDevicePixels='True'>
                    <ContentPresenter HorizontalAlignment='{TemplateBinding HorizontalContentAlignment}' VerticalAlignment='{TemplateBinding VerticalContentAlignment}' Margin='{TemplateBinding Padding}' RecognizesAccessKey='True'/>
                </Border>
            </ControlTemplate>";
            return (ControlTemplate)XamlReader.Parse(xaml);
        }

        private void BuildInterface() {
            Grid root = new Grid();

            // ====================================================================
            // 1. PANEL EXPANDIDO (VENTANA DE ASISTENCIA TÉCNICA)
            // ====================================================================
            panelExpanded = new Border {
                Width = FullWidth,
                Height = FullHeight,
                Background = new SolidColorBrush(Color.FromRgb(14, 14, 16)), // #0E0E10 Negro Grafito
                BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0)), // #FFB800 UPN Oro
                BorderThickness = new Thickness(1.8),
                CornerRadius = new CornerRadius(14),
                Visibility = Visibility.Collapsed,
                Opacity = 0.0
            };

            Grid expandedGrid = new Grid { Margin = new Thickness(14) };
            expandedGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 0: Header
            expandedGrid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(1, GridUnitType.Star) }); // 1: Speech Scrollable
            expandedGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 2: Actions
            expandedGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 3: Feedback
            expandedGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto }); // 4: Chat input

            // HEADER: Drag Area + Logo + Clean Branding
            Grid header = new Grid { Cursor = Cursors.SizeAll, Margin = new Thickness(0, 0, 0, 10), Background = Brushes.Transparent };
            header.MouseLeftButtonDown += (s, e) => {
                if (e.ButtonState == MouseButtonState.Pressed) DragMove();
            };
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel brandStack = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };

            // Logo Icon Badge con mascota STIVIE estilizada
            Border logoBadge = new Border {
                Width = 34,
                Height = 34,
                CornerRadius = new CornerRadius(8),
                Background = new SolidColorBrush(Color.FromRgb(14, 14, 16)),
                BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                BorderThickness = new Thickness(1.5),
                Margin = new Thickness(0, 0, 8, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            Canvas headerMascot = CreateStylizedMascotCanvas(26);
            headerMascot.HorizontalAlignment = HorizontalAlignment.Center;
            headerMascot.VerticalAlignment = VerticalAlignment.Center;
            logoBadge.Child = headerMascot;
            brandStack.Children.Add(logoBadge);

            StackPanel titleStack = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            txtTitle = new TextBlock {
                Text = "STIVIE",
                FontWeight = FontWeights.Bold,
                FontSize = 15,
                Foreground = Brushes.White,
                FontFamily = TitleFont
            };
            titleStack.Children.Add(txtTitle);
            titleStack.Children.Add(new TextBlock {
                Text = "Asistente de Operaciones Virtual",
                FontSize = 10,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
            });
            brandStack.Children.Add(titleStack);
            Grid.SetColumn(brandStack, 0);
            header.Children.Add(brandStack);

            // Botón Cerrar (Con esquinas redondeadas circulares y deslizamiento suave al lateral)
            Button btnClose = new Button {
                Width = 26,
                Height = 26,
                Background = new SolidColorBrush(Color.FromRgb(239, 68, 68)),
                BorderThickness = new Thickness(0),
                Cursor = Cursors.Hand,
                ToolTip = "Ocultar STIVIE al lateral de la pantalla",
                Template = CreateRoundedButtonTemplate(13) // Redondeado circular
            };
            Canvas xCanvas = new Canvas { Width = 10, Height = 10, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
            xCanvas.Children.Add(new WpfLine { X1 = 1, Y1 = 1, X2 = 9, Y2 = 9, Stroke = Brushes.White, StrokeThickness = 1.8 });
            xCanvas.Children.Add(new WpfLine { X1 = 9, Y1 = 1, X2 = 1, Y2 = 9, Stroke = Brushes.White, StrokeThickness = 1.8 });
            btnClose.Content = xCanvas;
            btnClose.MouseEnter += (s, e) => {
                btnClose.Background = new SolidColorBrush(Color.FromRgb(248, 113, 113));
            };
            btnClose.MouseLeave += (s, e) => {
                btnClose.Background = new SolidColorBrush(Color.FromRgb(239, 68, 68));
            };
            btnClose.Click += (s, e) => DockToSide();
            Grid.SetColumn(btnClose, 1);
            header.Children.Add(btnClose);
            Grid.SetRow(header, 0);
            expandedGrid.Children.Add(header);

            // SPEECH BUBBLE: Tipografía de máxima legibilidad y Scrollbar moderno 5px
            Border speechBorder = new Border {
                Background = new SolidColorBrush(Color.FromRgb(24, 24, 27)), // #18181B Gris Oscuro
                BorderBrush = new SolidColorBrush(Color.FromArgb(160, 63, 63, 70)),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(10),
                Padding = new Thickness(14, 12, 12, 12),
                Margin = new Thickness(0, 0, 0, 8)
            };
            txtSpeech = new TextBlock {
                Text = string.Format("¡Hola {0}! Soy STIVIE, tu Asistente de Operaciones Virtual. Tengo herramientas directas y soporte inteligente para resolver cualquier requerimiento en tu equipo.", username),
                TextWrapping = TextWrapping.Wrap,
                Foreground = Brushes.White, // Blanco puro 100% de alto contraste
                FontSize = 12.5,
                FontWeight = FontWeights.Normal,
                LineHeight = 20,
            };
            speechScroll = new ScrollViewer {
                MaxHeight = 175,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled,
                Content = txtSpeech,
                Padding = new Thickness(0, 2, 6, 2)
            };
            try {
                speechScroll.Resources.Add(typeof(ScrollBar), CreateModernScrollBarStyle());
            } catch { }
            speechBorder.Child = speechScroll;
            Grid.SetRow(speechBorder, 1);
            expandedGrid.Children.Add(speechBorder);

            // ACTIONS STACK: Opciones Predeterminadas con botones redondeados
            actionsPanel = new StackPanel { Margin = new Thickness(0, 0, 0, 6) };
            ShowDefaultOptions();
            Grid.SetRow(actionsPanel, 2);
            expandedGrid.Children.Add(actionsPanel);

            // FEEDBACK TEXT
            txtFeedback = new TextBlock {
                Text = "",
                FontSize = 10,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(Color.FromRgb(56, 189, 248)), // #38BDF8 Cyan original
                Margin = new Thickness(0, 0, 0, 4),
                TextAlignment = TextAlignment.Center,
            };
            Grid.SetRow(txtFeedback, 3);
            expandedGrid.Children.Add(txtFeedback);

            // CHAT INPUT ROW: Campo con esquinas redondeadas + Placeholder + Botón Consultar redondeado
            Grid inputGrid = new Grid();
            inputGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            inputGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            // Campo con esquinas redondeadas (CornerRadius = 10)
            inputContainer = new Border {
                Background = new SolidColorBrush(Color.FromRgb(24, 24, 27)),
                BorderBrush = new SolidColorBrush(Color.FromRgb(63, 63, 70)),
                BorderThickness = new Thickness(1.5),
                CornerRadius = new CornerRadius(10),
                Height = 36,
                ClipToBounds = true
            };

            Grid innerInputGrid = new Grid();

            txtPlaceholder = new TextBlock {
                Text = "Escribe tu problema o consulta...",
                Foreground = new SolidColorBrush(Color.FromRgb(113, 113, 122)),
                FontSize = 11.5,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(12, 0, 12, 0),
                IsHitTestVisible = false,
            };
            innerInputGrid.Children.Add(txtPlaceholder);

            txtInput = new TextBox {
                Background = Brushes.Transparent,
                Foreground = Brushes.White,
                CaretBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                BorderThickness = new Thickness(0),
                FontSize = 11.5,
                Padding = new Thickness(12, 0, 12, 0),
                VerticalContentAlignment = VerticalAlignment.Center,
            };
            txtInput.GotFocus += (s, e) => {
                inputContainer.BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0));
            };
            txtInput.LostFocus += (s, e) => {
                inputContainer.BorderBrush = new SolidColorBrush(Color.FromRgb(63, 63, 70));
            };
            txtInput.TextChanged += (s, e) => {
                txtPlaceholder.Visibility = string.IsNullOrEmpty(txtInput.Text) ? Visibility.Visible : Visibility.Collapsed;
            };
            txtInput.KeyDown += (s, e) => {
                if (e.Key == Key.Enter) SendChatMessage();
            };
            innerInputGrid.Children.Add(txtInput);
            inputContainer.Child = innerInputGrid;

            Grid.SetColumn(inputContainer, 0);
            inputGrid.Children.Add(inputContainer);

            // Botón Consultar con esquinas redondeadas (CornerRadius = 10)
            btnSend = new Button {
                Content = "Consultar",
                Height = 36,
                Padding = new Thickness(14, 0, 14, 0),
                Margin = new Thickness(6, 0, 0, 0),
                Background = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                Foreground = new SolidColorBrush(Color.FromRgb(14, 14, 16)),
                FontWeight = FontWeights.Bold,
                FontSize = 11.5,
                Cursor = Cursors.Hand,
                BorderThickness = new Thickness(0),
                Template = CreateRoundedButtonTemplate(10) // Botón con esquinas redondeadas
            };
            btnSend.MouseEnter += (s, e) => {
                btnSend.Background = new SolidColorBrush(Color.FromRgb(255, 204, 51));
            };
            btnSend.MouseLeave += (s, e) => {
                btnSend.Background = new SolidColorBrush(Color.FromRgb(255, 184, 0));
            };
            btnSend.Click += (s, e) => SendChatMessage();
            Grid.SetColumn(btnSend, 1);
            inputGrid.Children.Add(btnSend);
            Grid.SetRow(inputGrid, 4);
            expandedGrid.Children.Add(inputGrid);

            panelExpanded.Child = expandedGrid;
            root.Children.Add(panelExpanded);

            // ====================================================================
            // 2. PANEL DOCKED (PESTAÑA LATERAL OCULTA AL BORDE DE LA PANTALLA)
            // ====================================================================
            panelDocked = new Border {
                Width = DockWidth,
                Height = DockHeight,
                Background = new SolidColorBrush(Color.FromRgb(14, 14, 16)),
                BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                BorderThickness = new Thickness(2.4, 2.4, 0, 2.4),
                CornerRadius = new CornerRadius(14, 0, 0, 14), // Curvado hacia adentro, plano contra el borde
                Visibility = Visibility.Visible,
                Opacity = 1.0,
                Cursor = Cursors.Hand,
                ToolTip = "STIVIE - Asistente de Operaciones Virtual (Pasa el cursor para ver)"
            };

            // Mascota STIVIE estilizada con trazos vectoriales limpios
            Canvas dockMascot = CreateStylizedMascotCanvas(32);
            dockMascot.HorizontalAlignment = HorizontalAlignment.Center;
            dockMascot.VerticalAlignment = VerticalAlignment.Center;
            panelDocked.Child = dockMascot;

            // Arrastre vertical de la pestaña (SIEMPRE anclada al borde lateral derecho)
            panelDocked.PreviewMouseLeftButtonDown += (s, e) => {
                isDragging = false;
                dragStartPoint = e.GetPosition(this);
                dragStartTop = Top;
                panelDocked.CaptureMouse();
            };

            panelDocked.PreviewMouseMove += (s, e) => {
                if (e.LeftButton == MouseButtonState.Pressed && panelDocked.IsMouseCaptured) {
                    Point current = e.GetPosition(this);
                    double deltaY = current.Y - dragStartPoint.Y;
                    if (Math.Abs(deltaY) > 4) {
                        isDragging = true;
                        Rect wa = GetPrimaryWorkArea();
                        double newTop = Math.Max(wa.Top + 10, Math.Min(wa.Bottom - DockHeight - 10, dragStartTop + deltaY));
                        Top = newTop;
                        Left = wa.Right - DockWidth; // Se mantiene completamente visible mientras se arrastra
                        currentDockY = newTop;
                    }
                }
            };

            panelDocked.PreviewMouseLeftButtonUp += (s, e) => {
                panelDocked.ReleaseMouseCapture();
                if (DateTime.Now < startupHiddenUntil) { isDragging = false; return; }
                if (!isDragging) {
                    Expand();
                }
                isDragging = false;
            };

            // Hover: cuando el cursor pasa sobre el borde, STIVIE sale suavemente de su escondite
            panelDocked.MouseEnter += (s, e) => {
                if (DateTime.Now < startupHiddenUntil) return;
                if (!isExpanded && !isDragging) {
                    panelDocked.BorderBrush = new SolidColorBrush(Color.FromRgb(255, 215, 0));
                    PeekOut();
                }
            };

            // Cuando el cursor sale, STIVIE se vuelve a ocultar en el lateral de la pantalla
            panelDocked.MouseLeave += (s, e) => {
                if (!isExpanded && !isDragging) {
                    panelDocked.BorderBrush = new SolidColorBrush(Color.FromRgb(255, 184, 0));
                    TuckIn();
                }
            };

            root.Children.Add(panelDocked);
            Content = root;
        }

        private Button CreateStyledActionButton(string title, Color bg, Color hoverBg, Color fg, Color border, Color hoverBorder, Action onClick) {
            Button btn = new Button {
                Content = title,
                Height = 32,
                Margin = new Thickness(0, 0, 0, 5),
                Background = new SolidColorBrush(bg),
                Foreground = new SolidColorBrush(fg),
                BorderBrush = new SolidColorBrush(border),
                BorderThickness = new Thickness(1),
                FontSize = 11,
                FontWeight = FontWeights.SemiBold,
                HorizontalContentAlignment = HorizontalAlignment.Left,
                Padding = new Thickness(12, 0, 12, 0),
                Cursor = Cursors.Hand,
                Template = CreateRoundedButtonTemplate(8)
            };
            btn.MouseEnter += (s, e) => {
                btn.Background = new SolidColorBrush(hoverBg);
                btn.BorderBrush = new SolidColorBrush(hoverBorder);
            };
            btn.MouseLeave += (s, e) => {
                btn.Background = new SolidColorBrush(bg);
                btn.BorderBrush = new SolidColorBrush(border);
            };
            btn.Click += (s, e) => onClick();
            return btn;
        }

        private Button CreateActionButton(string title, Action onClick) {
            return CreateStyledActionButton(
                title,
                Color.FromRgb(28, 28, 31),
                Color.FromRgb(39, 39, 42),
                Color.FromRgb(255, 184, 0),
                Color.FromArgb(140, 255, 184, 0),
                Color.FromRgb(255, 215, 0),
                onClick
            );
        }

        // ====================================================================
        // TRANSICIONES SUAVES NATIVAS (AUTO-OCULTAR Y SALIR AL PASAR EL CURSOR)
        // ====================================================================
        private void PeekOut() {
            if (isExpanded || isAnimating) return;
            Rect wa = GetPrimaryWorkArea();
            double targetLeft = wa.Right - DockWidth;
            if (Math.Abs(Left - targetLeft) < 1) return;

            DoubleAnimation slideOut = new DoubleAnimation {
                From = Left,
                To = targetLeft,
                Duration = TimeSpan.FromMilliseconds(130),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            };
            slideOut.Completed += (s, e) => {
                this.BeginAnimation(Window.LeftProperty, null);
                this.Left = targetLeft;
            };
            this.BeginAnimation(Window.LeftProperty, slideOut);
        }

        private void TuckIn() {
            if (isExpanded || isAnimating || isDragging) return;
            Rect wa = GetPrimaryWorkArea();
            double targetLeft = wa.Right - TuckedWidth;
            if (Math.Abs(Left - targetLeft) < 1) return;

            DoubleAnimation slideIn = new DoubleAnimation {
                From = Left,
                To = targetLeft,
                Duration = TimeSpan.FromMilliseconds(160),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn },
                FillBehavior = FillBehavior.Stop
            };
            slideIn.Completed += (s, e) => {
                this.BeginAnimation(Window.LeftProperty, null);
                this.Left = targetLeft;
            };
            this.BeginAnimation(Window.LeftProperty, slideIn);
        }

        public void DockToSide() {
            if (isAnimating || !isExpanded) return;
            isAnimating = true;
            if (autoDockTimer != null) autoDockTimer.Stop();

            Rect wa = GetPrimaryWorkArea();
            currentDockY = Math.Max(wa.Top + 20, Math.Min(wa.Bottom - DockHeight - 20, Top + 40));
            // Al cerrar, se oculta directamente dentro del lateral de la pantalla
            double targetLeft = wa.Right - TuckedWidth;

            DoubleAnimation slide = new DoubleAnimation {
                From = Left,
                To = targetLeft,
                Duration = TimeSpan.FromMilliseconds(200),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn },
                FillBehavior = FillBehavior.Stop
            };

            DoubleAnimation fade = new DoubleAnimation {
                From = 1.0,
                To = 0.0,
                Duration = TimeSpan.FromMilliseconds(180),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn },
                FillBehavior = FillBehavior.Stop
            };

            slide.Completed += (s, e) => {
                // Liberar cualquier reloj de animación
                this.BeginAnimation(Window.LeftProperty, null);
                this.Left = targetLeft;
                this.Top = currentDockY;
                this.Width = DockWidth;
                this.Height = DockHeight;

                panelExpanded.Visibility = Visibility.Collapsed;
                panelExpanded.Opacity = 0.0;

                // Mostrar pestaña lateral anclada y metida en el borde
                panelDocked.Visibility = Visibility.Visible;
                panelDocked.Opacity = 1.0;

                isExpanded = false;
                isAnimating = false;
            };

            panelExpanded.BeginAnimation(UIElement.OpacityProperty, fade);
            this.BeginAnimation(Window.LeftProperty, slide);
        }

        public void Expand() {
            if (isAnimating || isExpanded) return;
            isAnimating = true;

            Rect wa = GetPrimaryWorkArea();
            double targetLeft = wa.Right - FullWidth - 8;
            double startLeft = wa.Right - DockWidth;
            double targetTop = Math.Max(wa.Top + 10, Math.Min(wa.Bottom - FullHeight - 10, Top - 50));

            // Ocultar pestaña lateral y preparar panel expandido
            panelDocked.Visibility = Visibility.Collapsed;
            panelDocked.Opacity = 0.0;

            this.Width = FullWidth;
            this.Height = FullHeight;
            this.Left = startLeft;
            this.Top = targetTop;

            panelExpanded.Visibility = Visibility.Visible;
            panelExpanded.Opacity = 1.0;

            // Deslizamiento suave hacia la izquierda abriendo la ventana
            DoubleAnimation slide = new DoubleAnimation {
                From = startLeft,
                To = targetLeft,
                Duration = TimeSpan.FromMilliseconds(210),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            };

            slide.Completed += (s, e) => {
                this.BeginAnimation(Window.LeftProperty, null);
                this.Left = targetLeft;
                isExpanded = true;
                isAnimating = false;
                if (autoDockTimer != null) {
                    autoDockTimer.Stop();
                    autoDockTimer.Start();
                }
            };

            this.BeginAnimation(Window.LeftProperty, slide);
        }

        // ====================================================================
        // ACCIONES PREDETERMINADAS DE SOPORTE TI
        // ====================================================================

        private TextBlock CreateSectionHeader(string text) {
            return new TextBlock {
                Text = text,
                FontSize = 9.5,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(Color.FromRgb(255, 184, 0)),
                Margin = new Thickness(0, 0, 0, 4),
            };
        }

        // Menú principal: 3 opciones predeterminadas + creación de ticket
        private void ShowDefaultOptions() {
            actionsPanel.Children.Clear();
            actionsPanel.Children.Add(CreateSectionHeader("OPCIONES PREDETERMINADAS:"));
            actionsPanel.Children.Add(CreateActionButton("📺 No se proyecta la pantalla", () => ShowScreenOptions()));
            actionsPanel.Children.Add(CreateActionButton("🔊 Tengo problemas con el audio", () => ShowAudioOptions()));
            actionsPanel.Children.Add(CreateActionButton("⚡ El equipo está lento", () => ShowPerformanceOptions()));
            actionsPanel.Children.Add(CreateActionButton("🎫 Crear ticket de atención", () => StartTicketMode("General")));
        }

        // Sub-menú por incidencia: solución directa + llamar a un técnico (ticket)
        private void ShowIssueOptions(string title, string fixLabel, Action fix, string category, string ticketDescription) {
            ExitTicketMode();
            actionsPanel.Children.Clear();
            actionsPanel.Children.Add(CreateSectionHeader(title));
            actionsPanel.Children.Add(CreateActionButton(fixLabel, fix));
            actionsPanel.Children.Add(CreateActionButton("📞 Llamar a un técnico", () => CreateSupportTicket(category, ticketDescription, "alta")));
            Button back = CreateActionButton("← Volver a opciones", () => {
                ShowDefaultOptions();
                txtFeedback.Text = "";
                txtSpeech.Text = "¿En qué más puedo ayudarte? Elige una opción o escribe tu consulta.";
            });
            back.Foreground = new SolidColorBrush(Color.FromRgb(161, 161, 170));
            actionsPanel.Children.Add(back);
        }

        private void ShowScreenOptions() {
            txtFeedback.Text = "";
            txtSpeech.Text = "Entiendo, tu pantalla no se proyecta. Puedo forzar ahora mismo la duplicación de pantalla hacia el proyector, o generar un ticket para que un técnico venga a atenderte.";
            speechScroll.ScrollToTop();
            ShowIssueOptions("NO SE PROYECTA LA PANTALLA:", "🖥 Duplicar pantalla", () => ExecuteScreenTroubleshoot(),
                "Pantalla / Proyector", "No se proyecta la pantalla en el proyector. Solicitado desde STIVIE.");
        }

        private void ShowAudioOptions() {
            txtFeedback.Text = "";
            txtSpeech.Text = "Entiendo, tienes problemas con el audio. Puedo reiniciar los servicios de sonido de Windows, o generar un ticket para que un técnico te atienda.";
            speechScroll.ScrollToTop();
            ShowIssueOptions("PROBLEMAS CON EL AUDIO:", "🔊 Reparar audio", () => ExecuteAudioTroubleshoot(),
                "Audio / Sonido", "El equipo presenta problemas con el audio. Solicitado desde STIVIE.");
        }

        private void ShowPerformanceOptions() {
            txtFeedback.Text = "";
            txtSpeech.Text = "Entiendo, el equipo está lento: se cuelga, tarda en abrir programas o las páginas tardan en cargar. Puedo optimizarlo ahora mismo (cerrar programas colgados, limpiar temporales, renovar DNS y revisar internet), o generar un ticket para que un técnico lo revise.";
            speechScroll.ScrollToTop();
            ShowIssueOptions("EL EQUIPO ESTÁ LENTO / RENDIMIENTO:", "🚀 Optimizar equipo", () => ExecutePerformanceTroubleshoot(),
                "Rendimiento / Lentitud", "El equipo está lento: lentitud, se cuelga o las páginas tardan en cargar. Solicitado desde STIVIE.");
        }

        // Lee la topología de pantallas activa (1=interna, 2=duplicada, 4=extendida, 8=externa, 0=desconocida)
        private static uint GetCurrentTopology() {
            try {
                uint numPath, numMode;
                if (GetDisplayConfigBufferSizes(QDC_DATABASE_CURRENT, out numPath, out numMode) != 0) return 0;
                IntPtr pathBuf = Marshal.AllocHGlobal((int)Math.Max(1, numPath) * 72); // sizeof(DISPLAYCONFIG_PATH_INFO)
                IntPtr modeBuf = Marshal.AllocHGlobal((int)Math.Max(1, numMode) * 64); // sizeof(DISPLAYCONFIG_MODE_INFO)
                try {
                    uint topology;
                    int r = QueryDisplayConfig(QDC_DATABASE_CURRENT, ref numPath, pathBuf, ref numMode, modeBuf, out topology);
                    return r == 0 ? topology : 0;
                } finally {
                    Marshal.FreeHGlobal(pathBuf);
                    Marshal.FreeHGlobal(modeBuf);
                }
            } catch {
                return 0;
            }
        }

        private static bool IsCloneActive(int lastApiResult) {
            uint t = GetCurrentTopology();
            return t == TOPOLOGY_CLONE || (t == 0 && lastApiResult == 0);
        }

        // Duplicación forzada: API nativa SetDisplayConfig + verificación + respaldos DisplaySwitch
        private static string ForceCloneDisplay() {
            if (GetCurrentTopology() == TOPOLOGY_CLONE) return "already";

            // 1) API Win32 directa (equivalente a Win+P > Duplicar, sin interfaz)
            int apiResult = SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, SDC_APPLY | SDC_TOPOLOGY_CLONE);
            Thread.Sleep(1200);
            if (IsCloneActive(apiResult)) return "ok";

            // 2) DisplaySwitch.exe con ruta absoluta: sintaxis clásica (/clone) y Windows 11 24H2+ (2)
            string ds = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "DisplaySwitch.exe");
            foreach (string arg in new[] { "/clone", "2" }) {
                try {
                    Process p = Process.Start(new ProcessStartInfo {
                        FileName = ds,
                        Arguments = arg,
                        UseShellExecute = true,
                        WindowStyle = ProcessWindowStyle.Hidden
                    });
                    if (p != null) p.WaitForExit(4000);
                } catch { }
                Thread.Sleep(1500);
                if (GetCurrentTopology() == TOPOLOGY_CLONE) return "ok";
            }
            return "fail";
        }

        // 1. No se proyecta la pantalla -> Duplicar pantalla (forzado)
        private void ExecuteScreenTroubleshoot() {
            txtFeedback.Text = "Forzando duplicación de pantalla...";
            ThreadPool.QueueUserWorkItem((state) => {
                string result = "fail";
                try { result = ForceCloneDisplay(); } catch { }
                Dispatcher.Invoke((Action)(() => {
                    if (result == "ok" || result == "already") {
                        txtFeedback.Text = "[OK] Pantalla duplicada en el proyector";
                        txtSpeech.Text = (result == "already" ? "Tu pantalla ya estaba en modo Duplicar. " : "Listo, he forzado el modo Duplicar pantalla. ") +
                            "Si el proyector sigue sin imagen, verifica que el cable HDMI/VGA esté bien conectado y que el proyector esté en la fuente correcta. Si no se soluciona, pulsa 'Llamar a un técnico'.";
                    } else {
                        txtFeedback.Text = "No se detecta un proyector o segunda pantalla";
                        txtSpeech.Text = "Intenté forzar la duplicación de pantalla, pero Windows no detecta un proyector o segunda pantalla conectada. Revisa que el cable HDMI/VGA esté firmemente conectado y que el proyector esté encendido, y vuelve a pulsar 'Duplicar pantalla'. Si persiste, pulsa 'Llamar a un técnico' y generaré un ticket.";
                    }
                    speechScroll.ScrollToTop();
                }));
            });
        }

        // ====================================================================
        // TICKETS DE ATENCIÓN (SE REGISTRAN EN EL PANEL CENTRAL DE SOPORTE TI)
        // ====================================================================
        private void StartTicketMode(string category) {
            ticketMode = true;
            pendingTicketCategory = string.IsNullOrEmpty(category) ? "General" : category;
            txtFeedback.Text = "";
            txtSpeech.Text = "Vamos a crear un ticket de atención. Describe brevemente tu problema en el campo de abajo y pulsa 'Enviar ticket'. Un técnico de Soporte TI será notificado al instante.";
            speechScroll.ScrollToTop();
            txtPlaceholder.Text = "Describe tu problema para el ticket...";
            btnSend.Content = "Enviar ticket";
            txtInput.Focus();
        }

        private void ExitTicketMode() {
            ticketMode = false;
            if (txtPlaceholder != null) txtPlaceholder.Text = "Escribe tu problema o consulta...";
            if (btnSend != null) btnSend.Content = "Consultar";
        }

        private void CreateSupportTicket(string category, string description, string urgency) {
            txtFeedback.Text = "Generando ticket de atención...";
            ThreadPool.QueueUserWorkItem((state) => {
                string ticketId = "";
                string error = null;
                try {
                    string json = string.Format("{{\"hostname\":\"{0}\",\"userName\":\"{1}\",\"category\":\"{2}\",\"description\":\"{3}\",\"urgency\":\"{4}\"}}",
                        EscapeJson(hostname), EscapeJson(username), EscapeJson(category), EscapeJson(description), EscapeJson(urgency));
                    byte[] data = Encoding.UTF8.GetBytes(json);

                    HttpWebRequest req = CreateApiPostRequest("/api/tickets", 12000);
                    using (Stream s = req.GetRequestStream()) {
                        s.Write(data, 0, data.Length);
                    }
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) {
                        ticketId = ExtractJsonStringField(reader.ReadToEnd(), "id");
                    }
                } catch (Exception ex) {
                    error = ex.Message;
                }

                Dispatcher.Invoke((Action)(() => {
                    if (error == null) {
                        string idText = string.IsNullOrEmpty(ticketId) ? "" : " #" + ticketId.ToUpperInvariant();
                        txtFeedback.Text = "[OK] Ticket" + idText + " creado";
                        txtSpeech.Text = string.Format("He creado tu ticket de atención{0} en la categoría '{1}'. El equipo de Soporte TI ya fue notificado y un técnico se acercará a tu equipo ({2}) lo antes posible.", idText, category, hostname);
                    } else {
                        txtFeedback.Text = "No se pudo crear el ticket";
                        txtSpeech.Text = "No pude registrar el ticket porque no hay conexión con la central de Soporte TI (" + error + "). Intenta nuevamente en unos minutos.";
                    }
                    speechScroll.ScrollToTop();
                }));
            });
        }

        // 2. Tengo problemas con el audio (100% nativo .NET sin cmd.exe)
        private void ExecuteAudioTroubleshoot() {
            ThreadPool.QueueUserWorkItem((state) => {
                try {
                    Dispatcher.Invoke((Action)(() => {
                        txtFeedback.Text = "Reiniciando servicios de audio...";
                    }));

                    bool restarted = false;
                    bool needsAdmin = false;
                    try {
                        using (ServiceController sc = new ServiceController("Audiosrv")) {
                            if (sc.Status == ServiceControllerStatus.Running || sc.Status == ServiceControllerStatus.Paused) {
                                sc.Stop();
                                sc.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(6));
                            }
                            sc.Start();
                            sc.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(6));
                            restarted = true;
                        }
                    } catch (Exception svcEx) {
                        string msg = svcEx.ToString().ToLowerInvariant();
                        if (msg.Contains("access") || msg.Contains("acceso") || msg.Contains("denied") || msg.Contains("denegado") || msg.Contains("cannot open")) {
                            needsAdmin = true;
                        }
                    }

                    if (restarted) {
                        Dispatcher.Invoke((Action)(() => {
                            txtFeedback.Text = "[OK] Audio de Windows reiniciado!";
                            txtSpeech.Text = "He reiniciado los servicios de sonido de Windows (Audiosrv). Verifica en la barra de tareas que el dispositivo de salida correcto esté seleccionado (Altavoces o Auriculares) y que el volumen no esté en silencio.";
                            speechScroll.ScrollToTop();
                        }));
                    } else if (needsAdmin) {
                        try { Process.Start(new ProcessStartInfo("control.exe", "mmsys.cpl") { UseShellExecute = true }); } catch { }
                        Dispatcher.Invoke((Action)(() => {
                            txtFeedback.Text = "Se abrió configuración de sonido";
                            txtSpeech.Text = "Tu cuenta de dominio no tiene permisos de Administrador para reiniciar el servicio Audiosrv. Abrí el panel de Sonido de Windows para verificar tu dispositivo de salida; si persiste, pulsa 'Llamar a un técnico'.";
                            speechScroll.ScrollToTop();
                        }));
                    } else {
                        Dispatcher.Invoke((Action)(() => {
                            txtFeedback.Text = "Verifica salida de audio";
                            txtSpeech.Text = "No se pudo reiniciar el servicio de audio automáticamente. Revisa el volumen o pulsa 'Llamar a un técnico'.";
                            speechScroll.ScrollToTop();
                        }));
                    }
                } catch (Exception ex) {
                    Dispatcher.Invoke((Action)(() => {
                        txtFeedback.Text = "Error en audio: " + ex.Message;
                    }));
                }
            });
        }

        // 3. El equipo está lento (lentitud, cuelgues o páginas que tardan en cargar)
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        private class MEMORYSTATUSEX {
            public uint dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GlobalMemoryStatusEx([In, Out] MEMORYSTATUSEX lpBuffer);

        private void ExecutePerformanceTroubleshoot() {
            txtFeedback.Text = "Optimizando el equipo, espera unos segundos...";
            ThreadPool.QueueUserWorkItem((state) => {
                StringBuilder report = new StringBuilder();
                try {
                    // 1) Cerrar programas que no responden (colgados)
                    string[] protectedNames = { "explorer", "stivie", "dwm", "csrss", "winlogon", "system", "idle", "svchost", "lsass", "services" };
                    int myPid = Process.GetCurrentProcess().Id;
                    var closed = new System.Collections.Generic.List<string>();
                    foreach (Process p in Process.GetProcesses()) {
                        try {
                            if (p.Id == myPid || p.MainWindowHandle == IntPtr.Zero) continue;
                            if (Array.IndexOf(protectedNames, p.ProcessName.ToLowerInvariant()) >= 0) continue;
                            if (!p.Responding) {
                                string name = p.ProcessName;
                                p.Kill();
                                closed.Add(name);
                            }
                        } catch { }
                    }
                    report.Append(closed.Count > 0
                        ? "✔ Cerré programas colgados: " + string.Join(", ", closed.ToArray()) + ".\n"
                        : "✔ No hay programas colgados.\n");

                    // 2) Limpiar archivos temporales antiguos
                    long freed = 0;
                    try {
                        foreach (string f in Directory.GetFiles(Path.GetTempPath())) {
                            try {
                                FileInfo fi = new FileInfo(f);
                                if (fi.LastWriteTime < DateTime.Now.AddDays(-1)) {
                                    long len = fi.Length;
                                    fi.Delete();
                                    freed += len;
                                }
                            } catch { }
                        }
                    } catch { }
                    report.AppendFormat("✔ Temporales liberados: {0:0.0} MB.\n", freed / 1048576.0);

                    // 3) Renovar caché DNS (páginas que tardan en cargar)
                    try {
                        Process dns = Process.Start(new ProcessStartInfo {
                            FileName = "ipconfig.exe",
                            Arguments = "/flushdns",
                            UseShellExecute = false,
                            CreateNoWindow = true
                        });
                        if (dns != null) dns.WaitForExit(5000);
                        report.Append("✔ Caché DNS renovada.\n");
                    } catch { }

                    // 4) Verificar conexión a internet
                    bool online = false;
                    try {
                        using (System.Net.NetworkInformation.Ping ping = new System.Net.NetworkInformation.Ping()) {
                            online = ping.Send("8.8.8.8", 2500).Status == System.Net.NetworkInformation.IPStatus.Success;
                        }
                        if (online) Dns.GetHostEntry("www.google.com");
                    } catch { online = false; }
                    report.Append(online ? "✔ Internet funcionando correctamente.\n" : "✖ Sin conexión a internet: revisa el cable de red o el Wi-Fi.\n");

                    // 5) Uso de memoria RAM y programas más pesados
                    MEMORYSTATUSEX mem = new MEMORYSTATUSEX();
                    if (GlobalMemoryStatusEx(mem)) {
                        report.AppendFormat("• Memoria RAM en uso: {0}%.\n", mem.dwMemoryLoad);
                    }
                    var procs = new System.Collections.Generic.List<Process>(Process.GetProcesses());
                    procs.Sort((a, b) => { try { return b.WorkingSet64.CompareTo(a.WorkingSet64); } catch { return 0; } });
                    var top = new System.Collections.Generic.List<string>();
                    foreach (Process p in procs) {
                        try {
                            if (top.Count >= 3) break;
                            top.Add(string.Format("{0} ({1} MB)", p.ProcessName, p.WorkingSet64 / 1048576));
                        } catch { }
                    }
                    if (top.Count > 0) report.Append("• Programas que más consumen: " + string.Join(", ", top.ToArray()) + ".\n");

                    report.Append("\nSi el equipo sigue lento, cierra las pestañas del navegador que no uses o reinicia el equipo. Si persiste, pulsa 'Llamar a un técnico'.");

                    Dispatcher.Invoke((Action)(() => {
                        txtFeedback.Text = "[OK] Optimización completada";
                        txtSpeech.Text = report.ToString();
                        speechScroll.ScrollToTop();
                    }));
                } catch (Exception ex) {
                    Dispatcher.Invoke((Action)(() => {
                        txtFeedback.Text = "Error al optimizar: " + ex.Message;
                    }));
                }
            });
        }

        // ====================================================================
        // CHAT CON ASISTENTE TÉCNICO
        // ====================================================================
        private void SendChatMessage() {
            string q = txtInput.Text.Trim();
            if (string.IsNullOrEmpty(q)) return;

            // Modo ticket: el texto escrito se registra como ticket de atención
            if (ticketMode) {
                txtInput.Text = "";
                string category = pendingTicketCategory;
                ExitTicketMode();
                ShowDefaultOptions();
                CreateSupportTicket(category, q, "media");
                return;
            }

            // Solicitud explícita de ticket / técnico
            if (q.IndexOf("ticket", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("tecnico", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("técnico", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("incidencia", StringComparison.OrdinalIgnoreCase) >= 0) {
                txtInput.Text = "";
                if (q.Length >= 25) {
                    CreateSupportTicket("General", q, "media");
                } else {
                    StartTicketMode("General");
                }
                return;
            }

            txtInput.Text = "";
            txtFeedback.Text = "STIVIE está procesando tu consulta...";
            btnSend.IsEnabled = false;

            // Respuestas directas sobre quién es STIVIE en la realidad y quién lo desarrolló
            string qLowerNorm = q.ToLowerInvariant()
                .Replace("á", "a").Replace("é", "e").Replace("í", "i").Replace("ó", "o").Replace("ú", "u")
                .Replace("?", "").Replace("¿", "").Replace("!", "").Replace("¡", "").Replace(".", "").Replace(",", "").Trim();

            bool isRealStivieQuery =
                qLowerNorm.Contains("quien es stivie en la realidad") ||
                qLowerNorm.Contains("quien es stivie en realidad") ||
                qLowerNorm.Contains("quien es stivie realmente") ||
                qLowerNorm.Contains("quien es realmente stivie") ||
                qLowerNorm.Contains("quien eres realmente") ||
                qLowerNorm.Contains("quien eres en la realidad") ||
                qLowerNorm.Contains("quien eres en realidad") ||
                qLowerNorm.Contains("verdadero stivie") ||
                qLowerNorm.Contains("verdadera identidad") ||
                qLowerNorm.Contains("identidad real") ||
                qLowerNorm.Contains("nombre real de stivie") ||
                qLowerNorm.Contains("por que te llamas stivie") ||
                qLowerNorm.Contains("porque te llamas stivie") ||
                qLowerNorm.Contains("de donde viene el nombre stivie") ||
                qLowerNorm.Contains("de donde sale stivie") ||
                qLowerNorm.Contains("significado de stivie") ||
                qLowerNorm.Contains("quien es tayron") ||
                qLowerNorm.Contains("stiven") ||
                ((qLowerNorm.Contains("stivie") || qLowerNorm.Contains("quien eres")) &&
                 (qLowerNorm.Contains("realidad") || qLowerNorm.Contains("realmente") || qLowerNorm.Contains("de verdad")));

            if (isRealStivieQuery) {
                btnSend.IsEnabled = true;
                txtFeedback.Text = "";
                txtSpeech.Text = "Stivie es Tayron Salinas llamado Stivie por su Madre de cariño por su segundo nombre Stiven";
                speechScroll.ScrollToTop();
                return;
            }

            bool isDevQuery =
                qLowerNorm.Contains("quien te desarrollo") ||
                qLowerNorm.Contains("quien desarrollo") ||
                qLowerNorm.Contains("quien te creo") ||
                qLowerNorm.Contains("quien creo") ||
                qLowerNorm.Contains("quien te program") ||
                qLowerNorm.Contains("quien program") ||
                qLowerNorm.Contains("quien te disen") ||
                qLowerNorm.Contains("quien te hizo") ||
                qLowerNorm.Contains("quien hizo a stivie") ||
                qLowerNorm.Contains("quien es tu creador") ||
                qLowerNorm.Contains("quien es tu desarrollador") ||
                qLowerNorm.Contains("quien es tu autor") ||
                qLowerNorm.Contains("quien es tu padre") ||
                qLowerNorm.Contains("quien te invento") ||
                qLowerNorm.Contains("quien te construyo") ||
                qLowerNorm.Contains("quien te armo") ||
                qLowerNorm.Contains("quien te dio vida") ||
                qLowerNorm.Contains("por quien fuiste") ||
                qLowerNorm.Contains("desarrollador de stivie") ||
                qLowerNorm.Contains("creador de stivie") ||
                qLowerNorm.Contains("autor de stivie");

            if (isDevQuery) {
                btnSend.IsEnabled = true;
                txtFeedback.Text = "";
                txtSpeech.Text = "Fui desarrollado por Tayron Salinas para ustedes con mucho amor! <3";
                speechScroll.ScrollToTop();
                return;
            }

            // Atajos directos a las opciones predeterminadas
            if (q.IndexOf("proyect", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("pantalla", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("duplica", StringComparison.OrdinalIgnoreCase) >= 0) {
                btnSend.IsEnabled = true;
                ShowScreenOptions();
                return;
            }

            if (q.IndexOf("audio", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("sonido", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("volumen", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("escuch", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("pronlema", StringComparison.OrdinalIgnoreCase) >= 0) {
                btnSend.IsEnabled = true;
                ShowAudioOptions();
                return;
            }

            if (q.IndexOf("carga", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("lento", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("lenta", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("cuelga", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("colg", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("congel", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("no abre", StringComparison.OrdinalIgnoreCase) >= 0 ||
                q.IndexOf("no responde", StringComparison.OrdinalIgnoreCase) >= 0) {
                btnSend.IsEnabled = true;
                ShowPerformanceOptions();
                return;
            }

            ThreadPool.QueueUserWorkItem((state) => {
                string answerText = "";
                try {
                    string json = string.Format("{{\"query\":\"{0}\",\"userName\":\"{1}\",\"hostname\":\"{2}\"}}",
                        EscapeJson(q), EscapeJson(username), EscapeJson(hostname));
                    byte[] b = Encoding.UTF8.GetBytes(json);

                    HttpWebRequest req = CreateApiPostRequest("/api/stivie/chat", 20000);
                    using (Stream s = req.GetRequestStream()) {
                        s.Write(b, 0, b.Length);
                    }

                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                    using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) {
                        string respText = reader.ReadToEnd();
                        answerText = ExtractJsonStringField(respText, "answer");
                        if (string.IsNullOrEmpty(answerText)) {
                            answerText = ExtractJsonStringField(respText, "reply");
                        }
                    }
                } catch (Exception ex) {
                    answerText = string.Format("No pude conectar con la central ({0}). Si persiste, notifica al equipo de Soporte TI.", ex.Message);
                }

                Dispatcher.Invoke((Action)(() => {
                    btnSend.IsEnabled = true;
                    txtFeedback.Text = "";
                    if (string.IsNullOrEmpty(answerText)) {
                        txtSpeech.Text = string.Format("He registrado tu requerimiento: '{0}'. El equipo de Soporte TI te atenderá pronto.", q);
                    } else {
                        txtSpeech.Text = CleanMarkdown(answerText);
                        speechScroll.ScrollToTop();
                    }
                }));
            });
        }

        private static string EscapeJson(string s) {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", " ");
        }

        private static string ExtractJsonStringField(string json, string fieldName) {
            if (string.IsNullOrEmpty(json)) return "";
            string search = "\"" + fieldName + "\":";
            int idx = json.IndexOf(search);
            if (idx < 0) return "";
            int start = json.IndexOf('"', idx + search.Length);
            if (start < 0) return "";
            start++;

            StringBuilder sb = new StringBuilder();
            bool escaped = false;
            for (int i = start; i < json.Length; i++) {
                char c = json[i];
                if (escaped) {
                    if (c == '"') sb.Append('"');
                    else if (c == '\\') sb.Append('\\');
                    else if (c == 'n') sb.Append('\n');
                    else if (c == 'r') sb.Append('\r');
                    else if (c == 't') sb.Append('\t');
                    else if (c == 'u' && i + 4 < json.Length) {
                        string hex = json.Substring(i + 1, 4);
                        int code;
                        if (int.TryParse(hex, NumberStyles.HexNumber, null, out code)) {
                            sb.Append((char)code);
                            i += 4;
                        } else {
                            sb.Append(c);
                        }
                    } else {
                        sb.Append(c);
                    }
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    break;
                } else {
                    sb.Append(c);
                }
            }
            return sb.ToString();
        }

        private static string CleanMarkdown(string text) {
            if (string.IsNullOrEmpty(text)) return "";
            return text.Replace("**", "")
                       .Replace("### ", "")
                       .Replace("## ", "")
                       .Replace("# ", "")
                       .Replace("```powershell", "")
                       .Replace("```cmd", "")
                       .Replace("```", "")
                       .Trim();
        }

        private void SetupRemotePolling() {
            remotePollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(4) };
            remotePollTimer.Tick += (sender, args) => {
                ThreadPool.QueueUserWorkItem((state) => {
                    try {
                        string payload = string.Format("{{\"hostname\":\"{0}\",\"user\":\"{1}\"}}", EscapeJson(hostname), EscapeJson(username));
                        byte[] data = Encoding.UTF8.GetBytes(payload);

                        HttpWebRequest req = CreateApiPostRequest("/api/agent/ping", 6000);
                        using (Stream s = req.GetRequestStream()) {
                            s.Write(data, 0, data.Length);
                        }

                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) {
                            string text = reader.ReadToEnd();
                            double monUntilMs = ExtractJsonDouble(text, "monitorUntil");
                            if (monUntilMs > 0) {
                                long nowMs = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                                if (monUntilMs > nowMs) {
                                    long targetTicks = DateTime.UtcNow.AddMilliseconds(Math.Min(30000, monUntilMs - nowMs)).Ticks;
                                    Interlocked.Exchange(ref monitorUntilTicks, targetTicks);
                                    EnsureMonitorThumbnailLoop(hostname);
                                }
                            }
                            if (text.Contains("remote_assist_request")) {
                                string sessId = ExtractJsonStringField(text, "sessionId");
                                string reqBy = ExtractJsonStringField(text, "requestedBy");
                                if (string.IsNullOrEmpty(reqBy)) reqBy = "Soporte TI";
                                if (!string.IsNullOrEmpty(sessId) && sessId != lastPromptedSessionId && sessId != activeRemoteSessionId) {
                                    lastPromptedSessionId = sessId;
                                    Dispatcher.Invoke((Action)(() => {
                                        ShowRemoteAssistPrompt(sessId, reqBy);
                                    }));
                                }
                            }
                            if (text.Contains("display_clone") || text.Contains("screen_assist")) {
                                Dispatcher.Invoke((Action)(() => {
                                    ExecuteScreenTroubleshoot();
                                    txtSpeech.Text = "Soporte TI ha activado la duplicación de pantalla en tu proyector.";
                                }));
                            } else if (text.Contains("display_internal")) {
                                try { Process.Start(new ProcessStartInfo(@"C:\Windows\System32\DisplaySwitch.exe", "/internal") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            } else if (text.Contains("display_extend")) {
                                try { Process.Start(new ProcessStartInfo(@"C:\Windows\System32\DisplaySwitch.exe", "/extend") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            } else if (text.Contains("display_external")) {
                                try { Process.Start(new ProcessStartInfo(@"C:\Windows\System32\DisplaySwitch.exe", "/external") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            } else if (text.Contains("audio_fix") || text.Contains("audio_restart")) {
                                Dispatcher.Invoke((Action)(() => {
                                    ExecuteAudioTroubleshoot();
                                }));
                            } else if (text.Contains("performance_fix") || text.Contains("power_check")) {
                                Dispatcher.Invoke((Action)(() => {
                                    ExecutePerformanceTroubleshoot();
                                }));
                            } else if (text.Contains("\"restart\"")) {
                                try { Process.Start(new ProcessStartInfo("shutdown.exe", "/r /t 5 /f /c \"Reinicio corporativo Tay-Audit ejecutado desde la central\"") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            } else if (text.Contains("\"shutdown\"")) {
                                try { Process.Start(new ProcessStartInfo("shutdown.exe", "/s /t 5 /f /c \"Apagado corporativo Tay-Audit ejecutado desde la central\"") { CreateNoWindow = true, UseShellExecute = false }); } catch { }
                            } else if (text.Contains("update_stivie")) {
                                try {
                                    string exePath = Process.GetCurrentProcess().MainModule.FileName;
                                    string appDir = Path.GetDirectoryName(exePath);
                                    string newExe = Path.Combine(appDir, "STIVIE.exe.new");
                                    string oldExe = Path.Combine(appDir, "STIVIE.exe.old");
                                    using (WebClient wc = new WebClient()) {
                                        wc.Headers.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TayAudit-STIVIE/2.0");
                                        wc.DownloadFile(apiBase + "/STIVIE.exe", newExe);
                                    }
                                    FileInfo fi = new FileInfo(newExe);
                                    if (fi.Exists && fi.Length > 20000) {
                                        try { if (File.Exists(oldExe)) File.Delete(oldExe); } catch { }
                                        File.Move(exePath, oldExe);
                                        File.Move(newExe, exePath);
                                        Program.ReleaseSingleInstanceMutex();
                                        Process.Start(new ProcessStartInfo {
                                            FileName = exePath,
                                            Arguments = "\"" + apiBase + "\"",
                                            WorkingDirectory = appDir,
                                            UseShellExecute = false
                                        });
                                        Dispatcher.Invoke((Action)(() => {
                                            Application.Current.Shutdown();
                                        }));
                                    } else {
                                        try { if (File.Exists(newExe)) File.Delete(newExe); } catch { }
                                    }
                                } catch { }
                            }
                        }
                    } catch { }
                });
            };
            remotePollTimer.Start();
        }

        // ====================================================================
        // ASISTENCIA REMOTA EN NAVEGADOR (AUTORIZACIÓN + STREAMING + CONTROL)
        // ====================================================================
        private void ShowRemoteAssistPrompt(string sessionId, string requestedBy) {
            remotePromptPending = true;
            if (remoteEndHideTimer != null) remoteEndHideTimer.Stop();
            try { System.Media.SystemSounds.Exclamation.Play(); } catch { }
            if (!isExpanded) {
                isAnimating = false;
                Expand();
            }
            try {
                this.Topmost = false;
                this.Topmost = true;
                this.Activate();
            } catch { }

            txtFeedback.Text = "SOLICITUD DE ASISTENCIA REMOTA";
            txtSpeech.Text = string.Format(
                "{0} solicita conectarse remotamente a tu pantalla para brindarte soporte técnico.\n\n¿Autorizas el acceso remoto?",
                requestedBy
            );
            speechScroll.ScrollToTop();

            actionsPanel.Children.Clear();
            actionsPanel.Children.Add(CreateSectionHeader("AUTORIZAR ASISTENCIA REMOTA:"));

            Button btnAllow = CreateStyledActionButton(
                "✔ Autorizar Conexión",
                Color.FromRgb(16, 185, 129),
                Color.FromRgb(52, 211, 153),
                Color.FromRgb(9, 9, 11),
                Color.FromRgb(52, 211, 153),
                Color.FromRgb(110, 231, 183),
                () => AuthorizeRemoteSession(sessionId, requestedBy, true)
            );
            btnAllow.FontWeight = FontWeights.Bold;
            actionsPanel.Children.Add(btnAllow);

            Button btnDeny = CreateStyledActionButton(
                "✖ Rechazar",
                Color.FromRgb(127, 29, 29),
                Color.FromRgb(185, 28, 28),
                Colors.White,
                Color.FromRgb(239, 68, 68),
                Color.FromRgb(252, 165, 165),
                () => AuthorizeRemoteSession(sessionId, requestedBy, false)
            );
            btnDeny.FontWeight = FontWeights.Bold;
            actionsPanel.Children.Add(btnDeny);
        }

        private void AuthorizeRemoteSession(string sessionId, string requestedBy, bool allow) {
            remotePromptPending = false;
            GdiRectangle bounds = WinFormsScreen.PrimaryScreen.Bounds;

            ThreadPool.QueueUserWorkItem((state) => {
                try {
                    string bodyJson = string.Format(
                        "{{\"status\":\"{0}\",\"screenWidth\":{1},\"screenHeight\":{2}}}",
                        allow ? "authorized" : "rejected",
                        bounds.Width,
                        bounds.Height
                    );
                    HttpWebRequest req = CreateApiPostRequest("/api/remote/session/" + Uri.EscapeDataString(sessionId) + "/authorize", 8000);
                    byte[] data = Encoding.UTF8.GetBytes(bodyJson);
                    req.ContentLength = data.Length;
                    using (Stream s = req.GetRequestStream()) s.Write(data, 0, data.Length);
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { }
                } catch { }
            });

            if (!allow) {
                txtFeedback.Text = "Conexión remota rechazada";
                txtSpeech.Text = "Has rechazado la solicitud de asistencia remota.";
                ShowDefaultOptions();
                DockToSide();
                return;
            }

            activeRemoteSessionId = sessionId;
            remoteStreamActive = true;
            txtFeedback.Text = "🔴 SESIÓN REMOTA ACTIVA";
            txtSpeech.Text = string.Format("{0} está conectado a tu pantalla. Puedes finalizar la sesión en cualquier momento.", requestedBy);
            actionsPanel.Children.Clear();
            actionsPanel.Children.Add(CreateSectionHeader("SESIÓN REMOTA EN CURSO:"));
            Button btnStop = CreateStyledActionButton(
                "✖ Finalizar Sesión Remota",
                Color.FromRgb(220, 38, 38),
                Color.FromRgb(239, 68, 68),
                Colors.White,
                Color.FromRgb(248, 113, 113),
                Color.FromRgb(254, 202, 202),
                () => EndRemoteSessionFromClient()
            );
            btnStop.FontWeight = FontWeights.Bold;
            actionsPanel.Children.Add(btnStop);

            // Replegar suavemente al borde para no tapar la pantalla durante la asistencia
            DockToSide();
            StartRemoteStreaming(sessionId);
        }

        private void EndRemoteSessionFromClient() {
            string sid = activeRemoteSessionId;
            remoteStreamActive = false;
            activeRemoteSessionId = null;
            if (!string.IsNullOrEmpty(sid)) {
                ThreadPool.QueueUserWorkItem((state) => {
                    try {
                        HttpWebRequest req = CreateApiPostRequest("/api/remote/session/" + Uri.EscapeDataString(sid) + "/end", 6000);
                        req.ContentLength = 0;
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { }
                    } catch { }
                });
            }
            AnnounceRemoteSessionEnd(false);
        }

        private void EnsureMonitorThumbnailLoop(string host) {
            if (Interlocked.CompareExchange(ref monitorThreadRunning, 1, 0) != 0) return;
            Thread t = new Thread(() => {
                try {
                    GdiImageCodecInfo jpgCodec = GetJpegEncoder();
                    GdiEncoderParameters encThumb = new GdiEncoderParameters(1);
                    encThumb.Param[0] = new GdiEncoderParameter(GdiEncoder.Quality, 45L);
                    while (DateTime.UtcNow.Ticks < Interlocked.Read(ref monitorUntilTicks)) {
                        try {
                            if (!remoteStreamActive) {
                                GdiRectangle bounds = WinFormsScreen.PrimaryScreen.Bounds;
                                int tw = 320;
                                int th = Math.Max(180, (int)Math.Round(bounds.Height * (tw / (double)bounds.Width)));
                                byte[] thumbBytes = null;
                                using (GdiBitmap raw = new GdiBitmap(bounds.Width, bounds.Height, GdiPixelFormat.Format24bppRgb))
                                using (GdiGraphics g = GdiGraphics.FromImage(raw))
                                using (GdiBitmap scaled = new GdiBitmap(tw, th, GdiPixelFormat.Format24bppRgb))
                                using (GdiGraphics sg = GdiGraphics.FromImage(scaled)) {
                                    g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, GdiCopyPixelOp.SourceCopy);
                                    sg.InterpolationMode = GdiInterpolation.Bilinear;
                                    sg.DrawImage(raw, 0, 0, tw, th);
                                    using (MemoryStream ms = new MemoryStream()) {
                                        if (jpgCodec != null) scaled.Save(ms, jpgCodec, encThumb);
                                        else scaled.Save(ms, GdiImageFormat.Jpeg);
                                        thumbBytes = ms.ToArray();
                                    }
                                }
                                if (thumbBytes != null && thumbBytes.Length > 0) {
                                    HttpWebRequest wreq = (HttpWebRequest)WebRequest.Create(
                                        "https://tay-audit-relay.slipknot211.workers.dev/monitor/thumb?room=all&host=" + Uri.EscapeDataString(host.ToUpperInvariant())
                                    );
                                    wreq.Method = "POST";
                                    wreq.ContentType = "application/octet-stream";
                                    wreq.Timeout = 4000;
                                    wreq.ContentLength = thumbBytes.Length;
                                    using (Stream ws = wreq.GetRequestStream()) ws.Write(thumbBytes, 0, thumbBytes.Length);
                                    using (HttpWebResponse wresp = (HttpWebResponse)wreq.GetResponse()) { }
                                }
                            }
                        } catch { }
                        Thread.Sleep(2000);
                    }
                } finally {
                    Interlocked.Exchange(ref monitorThreadRunning, 0);
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private static GdiImageCodecInfo GetJpegEncoder() {
            foreach (GdiImageCodecInfo codec in GdiImageCodecInfo.GetImageEncoders()) {
                if (codec.FormatID == GdiImageFormat.Jpeg.Guid) return codec;
            }
            return null;
        }

        private sealed class SimpleWebSocketClient : IDisposable {
            private TcpClient tcp;
            private SslStream ssl;
            private readonly object writeLock = new object();
            private readonly Random rng = new Random();
            public volatile bool Connected = false;

            public bool Connect(string host, int port, string pathAndQuery) {
                try {
                    tcp = new TcpClient();
                    tcp.NoDelay = true;
                    tcp.SendTimeout = 5000;
                    tcp.ReceiveTimeout = 0;
                    tcp.Connect(host, port);

                    ssl = new SslStream(tcp.GetStream(), false);
                    try {
                        ssl.AuthenticateAsClient(host, null, (SslProtocols)3072, false);
                    } catch {
                        ssl.AuthenticateAsClient(host);
                    }

                    byte[] keyBytes = new byte[16];
                    rng.NextBytes(keyBytes);
                    string secKey = Convert.ToBase64String(keyBytes);

                    string req = string.Format(
                        "GET {0} HTTP/1.1\r\n" +
                        "Host: {1}\r\n" +
                        "Upgrade: websocket\r\n" +
                        "Connection: Upgrade\r\n" +
                        "Sec-WebSocket-Key: {2}\r\n" +
                        "Sec-WebSocket-Version: 13\r\n\r\n",
                        pathAndQuery, host, secKey
                    );
                    byte[] reqBytes = Encoding.ASCII.GetBytes(req);
                    ssl.Write(reqBytes, 0, reqBytes.Length);
                    ssl.Flush();

                    StringBuilder headerBuf = new StringBuilder();
                    int b;
                    while ((b = ssl.ReadByte()) != -1) {
                        headerBuf.Append((char)b);
                        if (headerBuf.Length >= 4 && headerBuf.ToString(headerBuf.Length - 4, 4) == "\r\n\r\n") {
                            break;
                        }
                        if (headerBuf.Length > 8192) return false;
                    }
                    string headers = headerBuf.ToString();
                    Connected = headers.StartsWith("HTTP/1.1 101", StringComparison.OrdinalIgnoreCase);
                    return Connected;
                } catch {
                    Dispose();
                    return false;
                }
            }

            public bool SendText(string text) {
                return SendFrame(0x81, Encoding.UTF8.GetBytes(text));
            }

            public bool SendBinary(byte[] data) {
                return SendFrame(0x82, data);
            }

            private bool SendFrame(byte firstByte, byte[] payload) {
                if (!Connected || ssl == null) return false;
                try {
                    lock (writeLock) {
                        int len = payload.Length;
                        int headerLen = 2 + (len <= 125 ? 0 : (len <= 65535 ? 2 : 8)) + 4;
                        byte[] frame = new byte[headerLen + len];
                        frame[0] = firstByte;
                        int pos = 2;
                        if (len <= 125) {
                            frame[1] = (byte)(0x80 | len);
                        } else if (len <= 65535) {
                            frame[1] = (byte)(0x80 | 126);
                            frame[2] = (byte)((len >> 8) & 0xFF);
                            frame[3] = (byte)(len & 0xFF);
                            pos = 4;
                        } else {
                            frame[1] = (byte)(0x80 | 127);
                            long l = len;
                            for (int i = 7; i >= 0; i--) {
                                frame[pos++] = (byte)((l >> (i * 8)) & 0xFF);
                            }
                        }

                        byte[] mask = new byte[4];
                        rng.NextBytes(mask);
                        Buffer.BlockCopy(mask, 0, frame, pos, 4);
                        pos += 4;

                        for (int i = 0; i < len; i++) {
                            frame[pos + i] = (byte)(payload[i] ^ mask[i & 3]);
                        }
                        ssl.Write(frame, 0, frame.Length);
                        ssl.Flush();
                        return true;
                    }
                } catch {
                    Connected = false;
                    return false;
                }
            }

            private bool ReadExact(byte[] buf, int count) {
                int offset = 0;
                while (offset < count) {
                    int n = ssl.Read(buf, offset, count - offset);
                    if (n <= 0) return false;
                    offset += n;
                }
                return true;
            }

            public string ReadTextMessage() {
                if (!Connected || ssl == null) return null;
                try {
                    MemoryStream msgBuf = null;
                    while (Connected) {
                        byte[] hdr = new byte[2];
                        if (!ReadExact(hdr, 2)) { Connected = false; return null; }

                        bool fin = (hdr[0] & 0x80) != 0;
                        int opcode = hdr[0] & 0x0F;
                        bool masked = (hdr[1] & 0x80) != 0;
                        long len = hdr[1] & 0x7F;

                        if (len == 126) {
                            byte[] ext = new byte[2];
                            if (!ReadExact(ext, 2)) { Connected = false; return null; }
                            len = (ext[0] << 8) | ext[1];
                        } else if (len == 127) {
                            byte[] ext = new byte[8];
                            if (!ReadExact(ext, 8)) { Connected = false; return null; }
                            len = 0;
                            for (int i = 0; i < 8; i++) len = (len << 8) | ext[i];
                        }

                        byte[] maskKey = null;
                        if (masked) {
                            maskKey = new byte[4];
                            if (!ReadExact(maskKey, 4)) { Connected = false; return null; }
                        }

                        if (len > 4 * 1024 * 1024) { Connected = false; return null; }
                        byte[] payload = new byte[(int)len];
                        if (len > 0 && !ReadExact(payload, (int)len)) { Connected = false; return null; }
                        if (masked && maskKey != null) {
                            for (int i = 0; i < payload.Length; i++) payload[i] ^= maskKey[i & 3];
                        }

                        if (opcode == 0x08) {
                            Connected = false;
                            return null;
                        }
                        if (opcode == 0x09) {
                            SendFrame(0x8A, payload);
                            continue;
                        }
                        if (opcode == 0x0A) {
                            continue;
                        }

                        if (opcode == 0x01 && fin) {
                            return Encoding.UTF8.GetString(payload);
                        }
                        if (msgBuf == null) msgBuf = new MemoryStream();
                        msgBuf.Write(payload, 0, payload.Length);
                        if (fin) {
                            return Encoding.UTF8.GetString(msgBuf.ToArray());
                        }
                    }
                } catch {
                    Connected = false;
                }
                return null;
            }

            public void Dispose() {
                Connected = false;
                try { if (ssl != null) ssl.Close(); } catch { }
                try { if (tcp != null) tcp.Close(); } catch { }
                ssl = null;
                tcp = null;
            }
        }

        private static long ComputeFastBitmapHash(GdiBitmap bmp) {
            try {
                System.Drawing.Imaging.BitmapData data = bmp.LockBits(
                    new GdiRectangle(0, 0, bmp.Width, bmp.Height),
                    System.Drawing.Imaging.ImageLockMode.ReadOnly,
                    GdiPixelFormat.Format24bppRgb
                );
                try {
                    int totalBytes = Math.Abs(data.Stride) * bmp.Height;
                    int step = Math.Max(32, totalBytes / 2048);
                    long hash = 17;
                    IntPtr ptr = data.Scan0;
                    for (int offset = 0; offset < totalBytes - 4; offset += step) {
                        int val = Marshal.ReadInt32(ptr, offset);
                        hash = hash * 31 + val;
                    }
                    return hash;
                } finally {
                    bmp.UnlockBits(data);
                }
            } catch {
                return DateTime.UtcNow.Ticks;
            }
        }

        private static void WriteUInt16LE(Stream s, int val) {
            s.WriteByte((byte)(val & 0xFF));
            s.WriteByte((byte)((val >> 8) & 0xFF));
        }

        private static void WriteUInt32LE(Stream s, int val) {
            s.WriteByte((byte)(val & 0xFF));
            s.WriteByte((byte)((val >> 8) & 0xFF));
            s.WriteByte((byte)((val >> 16) & 0xFF));
            s.WriteByte((byte)((val >> 24) & 0xFF));
        }

        private static byte[] CaptureDirtyOrFullPacket(
            GdiRectangle bounds,
            int maxWidth,
            GdiImageCodecInfo jpgCodec,
            GdiEncoderParameters encFast,
            GdiEncoderParameters encTile,
            ref GdiBitmap rawBmp,
            ref GdiGraphics rawGraphics,
            ref GdiBitmap scaledBmp,
            ref GdiGraphics scaledGraphics,
            ref int lastW,
            ref int lastH,
            ref long[] prevTileHashes,
            ref bool[] pendingCrispTiles,
            bool forceFull,
            bool needCrispRefine,
            out bool hadMotion
        ) {
            hadMotion = false;
            int targetW = bounds.Width > maxWidth ? maxWidth : bounds.Width;
            int targetH = (int)Math.Round(bounds.Height * (targetW / (double)bounds.Width));

            if (rawBmp == null || lastW != bounds.Width || lastH != bounds.Height) {
                if (rawGraphics != null) rawGraphics.Dispose();
                if (rawBmp != null) rawBmp.Dispose();
                if (scaledGraphics != null) scaledGraphics.Dispose();
                if (scaledBmp != null) scaledBmp.Dispose();
                rawBmp = new GdiBitmap(bounds.Width, bounds.Height, GdiPixelFormat.Format24bppRgb);
                rawGraphics = GdiGraphics.FromImage(rawBmp);
                if (targetW < bounds.Width) {
                    scaledBmp = new GdiBitmap(targetW, targetH, GdiPixelFormat.Format24bppRgb);
                    scaledGraphics = GdiGraphics.FromImage(scaledBmp);
                    scaledGraphics.InterpolationMode = GdiInterpolation.HighQualityBicubic;
                } else {
                    scaledBmp = null;
                    scaledGraphics = null;
                }
                lastW = bounds.Width;
                lastH = bounds.Height;
                prevTileHashes = null;
                pendingCrispTiles = null;
            }

            rawGraphics.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, GdiCopyPixelOp.SourceCopy);

            GdiBitmap activeBmp = rawBmp;
            int activeW = bounds.Width;
            int activeH = bounds.Height;
            if (scaledBmp != null && scaledGraphics != null) {
                scaledGraphics.DrawImage(rawBmp, 0, 0, targetW, targetH);
                activeBmp = scaledBmp;
                activeW = targetW;
                activeH = targetH;
            }

            const int tileSize = 96;
            int cols = (activeW + tileSize - 1) / tileSize;
            int rows = (activeH + tileSize - 1) / tileSize;
            int totalTiles = cols * rows;
            long[] curHashes = new long[totalTiles];

            System.Drawing.Imaging.BitmapData bdata = activeBmp.LockBits(
                new GdiRectangle(0, 0, activeW, activeH),
                System.Drawing.Imaging.ImageLockMode.ReadOnly,
                GdiPixelFormat.Format24bppRgb
            );
            try {
                int stride = bdata.Stride;
                IntPtr scan0 = bdata.Scan0;
                for (int r = 0; r < rows; r++) {
                    int ty = r * tileSize;
                    int th = Math.Min(tileSize, activeH - ty);
                    for (int c = 0; c < cols; c++) {
                        int tx = c * tileSize;
                        int tw = Math.Min(tileSize, activeW - tx);
                        long h = 17;
                        for (int y = ty; y < ty + th; y += 6) {
                            int rowBase = y * stride;
                            for (int x = tx; x < tx + tw - 1; x += 6) {
                                int off = rowBase + x * 3;
                                int val = Marshal.ReadInt32(scan0, off);
                                h = h * 31 + val;
                            }
                        }
                        curHashes[r * cols + c] = h;
                    }
                }
            } finally {
                activeBmp.UnlockBits(bdata);
            }

            bool fullReset = forceFull || prevTileHashes == null || prevTileHashes.Length != totalTiles || pendingCrispTiles == null || pendingCrispTiles.Length != totalTiles;
            System.Collections.Generic.List<int> dirtyIndices = new System.Collections.Generic.List<int>();

            if (!fullReset) {
                for (int i = 0; i < totalTiles; i++) {
                    if (curHashes[i] != prevTileHashes[i]) {
                        dirtyIndices.Add(i);
                    }
                }
            }

            if (dirtyIndices.Count > 0) {
                hadMotion = true;
            }

            // Si cambió más del 70% de la pantalla o es keyframe inicial: enviar cuadro completo nítido
            if (fullReset || dirtyIndices.Count > (totalTiles * 70) / 100) {
                prevTileHashes = curHashes;
                pendingCrispTiles = new bool[totalTiles];
                using (MemoryStream ms = new MemoryStream()) {
                    if (needCrispRefine) activeBmp.Save(ms, GdiImageFormat.Png);
                    else if (jpgCodec != null) activeBmp.Save(ms, jpgCodec, encFast);
                    else activeBmp.Save(ms, GdiImageFormat.Jpeg);
                    return ms.ToArray();
                }
            }

            // Determinar qué enviar: 1-4 bloques individuales en PNG; >4 bloques se fusionan en 1 rectángulo delimitador (1 solo decode en navegador = 0 caídas de FPS)
            System.Collections.Generic.List<GdiRectangle> sendRects = new System.Collections.Generic.List<GdiRectangle>();
            bool sendAsPng = false;

            if (dirtyIndices.Count > 0) {
                sendAsPng = dirtyIndices.Count <= 4;
                if (sendAsPng) {
                    for (int i = 0; i < dirtyIndices.Count; i++) {
                        int idx = dirtyIndices[i];
                        prevTileHashes[idx] = curHashes[idx];
                        pendingCrispTiles[idx] = false;
                        int r = idx / cols;
                        int c = idx % cols;
                        int tx = c * tileSize;
                        int ty = r * tileSize;
                        sendRects.Add(new GdiRectangle(tx, ty, Math.Min(tileSize, activeW - tx), Math.Min(tileSize, activeH - ty)));
                    }
                } else {
                    int minX = activeW, minY = activeH, maxR = 0, maxB = 0;
                    for (int i = 0; i < dirtyIndices.Count; i++) {
                        int idx = dirtyIndices[i];
                        prevTileHashes[idx] = curHashes[idx];
                        pendingCrispTiles[idx] = true;
                        int r = idx / cols;
                        int c = idx % cols;
                        int tx = c * tileSize;
                        int ty = r * tileSize;
                        int rx = Math.Min(activeW, tx + tileSize);
                        int by = Math.Min(activeH, ty + tileSize);
                        if (tx < minX) minX = tx;
                        if (ty < minY) minY = ty;
                        if (rx > maxR) maxR = rx;
                        if (by > maxB) maxB = by;
                    }
                    if (maxR > minX && maxB > minY) {
                        sendRects.Add(new GdiRectangle(minX, minY, maxR - minX, maxB - minY));
                    }
                }
            } else if (needCrispRefine) {
                int minX = activeW, minY = activeH, maxR = 0, maxB = 0;
                int crispCount = 0;
                for (int i = 0; i < totalTiles; i++) {
                    if (pendingCrispTiles[i]) {
                        pendingCrispTiles[i] = false;
                        crispCount++;
                        int r = i / cols;
                        int c = i % cols;
                        int tx = c * tileSize;
                        int ty = r * tileSize;
                        int rx = Math.Min(activeW, tx + tileSize);
                        int by = Math.Min(activeH, ty + tileSize);
                        if (tx < minX) minX = tx;
                        if (ty < minY) minY = ty;
                        if (rx > maxR) maxR = rx;
                        if (by > maxB) maxB = by;
                    }
                }
                if (crispCount == 0 || maxR <= minX || maxB <= minY) return null;
                sendRects.Add(new GdiRectangle(minX, minY, maxR - minX, maxB - minY));
                sendAsPng = true;
            } else {
                return null;
            }

            if (sendRects.Count == 0) return null;

            using (MemoryStream pkt = new MemoryStream()) {
                // Magic header: 'T','Y','T','1'
                pkt.WriteByte((byte)'T');
                pkt.WriteByte((byte)'Y');
                pkt.WriteByte((byte)'T');
                pkt.WriteByte((byte)'1');
                WriteUInt16LE(pkt, activeW);
                WriteUInt16LE(pkt, activeH);
                WriteUInt16LE(pkt, sendRects.Count);

                for (int k = 0; k < sendRects.Count; k++) {
                    GdiRectangle rect = sendRects[k];
                    byte[] tileBytes;
                    using (GdiBitmap sub = activeBmp.Clone(rect, GdiPixelFormat.Format24bppRgb))
                    using (MemoryStream tms = new MemoryStream()) {
                        if (sendAsPng) sub.Save(tms, GdiImageFormat.Png);
                        else if (jpgCodec != null) sub.Save(tms, jpgCodec, encTile);
                        else sub.Save(tms, GdiImageFormat.Jpeg);
                        tileBytes = tms.ToArray();
                    }

                    WriteUInt16LE(pkt, rect.X);
                    WriteUInt16LE(pkt, rect.Y);
                    WriteUInt16LE(pkt, rect.Width);
                    WriteUInt16LE(pkt, rect.Height);
                    WriteUInt32LE(pkt, tileBytes.Length);
                    pkt.Write(tileBytes, 0, tileBytes.Length);
                }
                return pkt.ToArray();
            }
        }

        private static byte[] CaptureScreenJpegBytes(
            GdiRectangle bounds,
            int maxWidth,
            GdiImageCodecInfo jpgCodec,
            GdiEncoderParameters encParams,
            ref GdiBitmap rawBmp,
            ref GdiGraphics rawGraphics,
            ref GdiBitmap scaledBmp,
            ref GdiGraphics scaledGraphics,
            ref int lastW,
            ref int lastH,
            ref long lastHash,
            bool forceCapture,
            bool usePng = false
        ) {
            int targetW = bounds.Width > maxWidth ? maxWidth : bounds.Width;
            int targetH = (int)Math.Round(bounds.Height * (targetW / (double)bounds.Width));

            if (rawBmp == null || lastW != bounds.Width || lastH != bounds.Height) {
                if (rawGraphics != null) rawGraphics.Dispose();
                if (rawBmp != null) rawBmp.Dispose();
                if (scaledGraphics != null) scaledGraphics.Dispose();
                if (scaledBmp != null) scaledBmp.Dispose();
                rawBmp = new GdiBitmap(bounds.Width, bounds.Height, GdiPixelFormat.Format24bppRgb);
                rawGraphics = GdiGraphics.FromImage(rawBmp);
                if (targetW < bounds.Width) {
                    scaledBmp = new GdiBitmap(targetW, targetH, GdiPixelFormat.Format24bppRgb);
                    scaledGraphics = GdiGraphics.FromImage(scaledBmp);
                    scaledGraphics.InterpolationMode = GdiInterpolation.HighQualityBicubic;
                } else {
                    scaledBmp = null;
                    scaledGraphics = null;
                }
                lastW = bounds.Width;
                lastH = bounds.Height;
            }

            rawGraphics.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size, GdiCopyPixelOp.SourceCopy);

            long h = ComputeFastBitmapHash(rawBmp);
            if (!forceCapture && h == lastHash) return null;
            lastHash = h;

            using (MemoryStream ms = new MemoryStream()) {
                if (scaledBmp != null && scaledGraphics != null) {
                    scaledGraphics.DrawImage(rawBmp, 0, 0, targetW, targetH);
                    if (usePng) scaledBmp.Save(ms, GdiImageFormat.Png);
                    else if (jpgCodec != null) scaledBmp.Save(ms, jpgCodec, encParams);
                    else scaledBmp.Save(ms, GdiImageFormat.Jpeg);
                } else {
                    if (usePng) rawBmp.Save(ms, GdiImageFormat.Png);
                    else if (jpgCodec != null) rawBmp.Save(ms, jpgCodec, encParams);
                    else rawBmp.Save(ms, GdiImageFormat.Jpeg);
                }
                return ms.ToArray();
            }
        }

        private void NotifyRemoteSessionEndedByTech() {
            remoteStreamActive = false;
            activeRemoteSessionId = null;
            Dispatcher.BeginInvoke(new Action(() => {
                AnnounceRemoteSessionEnd(true);
            }));
        }

        /// <summary>
        /// Anuncia al usuario que la sesión remota terminó con una frase ingeniosa,
        /// mantiene el panel visible unos segundos y luego lo vuelve a esconder al lateral.
        /// </summary>
        private void AnnounceRemoteSessionEnd(bool endedByTech) {
            // No interrumpir una nueva solicitud de asistencia que esté esperando autorización
            if (remotePromptPending) return;
            // Evita anuncios duplicados por mensajes repetidos del relay/sondeo
            if ((DateTime.UtcNow - lastRemoteEndAnnounceAt).TotalSeconds < 2) return;
            lastRemoteEndAnnounceAt = DateTime.UtcNow;
            remotePromptPending = false;

            string[] phrases = endedByTech ? TechDisconnectPhrases : ClientDisconnectPhrases;
            string phrase = phrases[announcementRng.Next(phrases.Length)];

            txtFeedback.Text = endedByTech ? "✅ EL TÉCNICO YA SE DESCONECTÓ" : "✅ SESIÓN REMOTA CERRADA";
            txtSpeech.Text = phrase;
            speechScroll.ScrollToTop();
            ShowDefaultOptions();

            // Mostrar el panel si estaba escondido en el lateral
            if (!isExpanded) {
                if (isAnimating) {
                    DispatcherTimer expandDelay = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(280) };
                    expandDelay.Tick += (s, e) => {
                        expandDelay.Stop();
                        if (!isExpanded && !remotePromptPending) Expand();
                    };
                    expandDelay.Start();
                } else {
                    Expand();
                }
            }
            try {
                this.Topmost = false;
                this.Topmost = true;
                this.Activate();
            } catch { }

            // Volver a esconder al lateral después de unos segundos
            if (remoteEndHideTimer != null) remoteEndHideTimer.Stop();
            remoteEndHideTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(6) };
            remoteEndHideTimer.Tick += (s, e) => {
                remoteEndHideTimer.Stop();
                if (!remotePromptPending && isExpanded && !isDragging) {
                    DockToSide();
                }
            };
            remoteEndHideTimer.Start();
        }

        private void StartRemoteStreaming(string sessionId) {
            Thread t = new Thread(() => {
                GdiImageCodecInfo jpgCodec = GetJpegEncoder();
                GdiEncoderParameters encFast = new GdiEncoderParameters(1);
                encFast.Param[0] = new GdiEncoderParameter(GdiEncoder.Quality, 86L);
                GdiEncoderParameters encTile = new GdiEncoderParameters(1);
                encTile.Param[0] = new GdiEncoderParameter(GdiEncoder.Quality, 86L);

                long lastHash = 0;
                long[] prevTileHashes = null;
                bool[] pendingCrispTiles = null;
                DateTime lastFrameSentAt = DateTime.MinValue;
                DateTime lastMotionAt = DateTime.UtcNow;
                DateTime lastStatusCheckAt = DateTime.UtcNow;
                bool crispSentForCurrentIdle = false;
                bool forceNextFrame = true;

                GdiBitmap rawBmp = null;
                GdiGraphics rawGraphics = null;
                GdiBitmap scaledBmp = null;
                GdiGraphics scaledGraphics = null;
                int lastW = 0, lastH = 0;

                try {
                    while (remoteStreamActive && activeRemoteSessionId == sessionId) {
                        using (SimpleWebSocketClient ws = new SimpleWebSocketClient()) {
                            bool wsOk = ws.Connect("tay-audit-relay.slipknot211.workers.dev", 443, "/?session=" + Uri.EscapeDataString(sessionId) + "&role=host");
                            if (wsOk) {
                                forceNextFrame = true;
                                crispSentForCurrentIdle = false;
                                int framesInFlight = 0;
                                int ackMode = 0;
                                long lastAckTicks = DateTime.UtcNow.Ticks;
                                try {
                                    GdiRectangle b0 = WinFormsScreen.PrimaryScreen.Bounds;
                                    ws.SendText(string.Format("{{\"type\":\"host_ready\",\"w\":{0},\"h\":{1},\"caps\":[\"kt\",\"scroll\",\"ack\"]}}", b0.Width, b0.Height));
                                } catch { }

                                Thread rxThread = new Thread(() => {
                                    while (remoteStreamActive && activeRemoteSessionId == sessionId && ws.Connected) {
                                        string msg = ws.ReadTextMessage();
                                        if (msg == null) break;
                                        if (msg.Contains("\"type\":\"viewer_connected\"")) {
                                            forceNextFrame = true;
                                            crispSentForCurrentIdle = false;
                                            try {
                                                GdiRectangle b0 = WinFormsScreen.PrimaryScreen.Bounds;
                                                ws.SendText(string.Format("{{\"type\":\"host_ready\",\"w\":{0},\"h\":{1},\"caps\":[\"kt\",\"scroll\",\"ack\"]}}", b0.Width, b0.Height));
                                            } catch { }
                                            continue;
                                        }
                                        if (msg.Contains("\"type\":\"end\"") || msg.Contains("\"status\":\"ended\"") || msg.Contains("\"status\":\"rejected\"")) {
                                            NotifyRemoteSessionEndedByTech();
                                            break;
                                        }
                                        // Confirmación del visor: activa el control de flujo para evitar acumular cuadros
                                        if (msg.Contains("\"type\":\"frame_ack\"")) {
                                            Interlocked.Exchange(ref ackMode, 1);
                                            lastAckTicks = DateTime.UtcNow.Ticks;
                                            if (Volatile.Read(ref framesInFlight) > 0) {
                                                Interlocked.Decrement(ref framesInFlight);
                                            }
                                            continue;
                                        }
                                        // Ping de latencia: el visor mide el RTT real de ida y vuelta
                                        if (msg.Contains("\"type\":\"ping\"")) {
                                            double pingTs = ExtractJsonDouble(msg, "t");
                                            try {
                                                ws.SendText("{\"type\":\"pong\",\"t\":" + ((long)pingTs).ToString(CultureInfo.InvariantCulture) + "}");
                                            } catch { }
                                            continue;
                                        }
                                        if (msg.Contains("\"inputs\":[{")) {
                                            ExecuteRemoteInputBatch(msg, WinFormsScreen.PrimaryScreen.Bounds);
                                        }
                                    }
                                });
                                rxThread.IsBackground = true;
                                try { rxThread.Priority = ThreadPriority.AboveNormal; } catch { }
                                rxThread.Start();

                                // Pipeline de envío asíncrono (profundidad 1: siempre envía el cuadro más reciente sin bloquear captura)
                                object frameLock = new object();
                                byte[] pendingFrame = null;
                                AutoResetEvent frameSignal = new AutoResetEvent(false);

                                Thread txThread = new Thread(() => {
                                    while (remoteStreamActive && activeRemoteSessionId == sessionId && ws.Connected) {
                                        frameSignal.WaitOne(100);
                                        byte[] toSend = null;
                                        lock (frameLock) {
                                            toSend = pendingFrame;
                                            pendingFrame = null;
                                        }
                                        if (toSend != null && toSend.Length > 0) {
                                            if (!ws.SendBinary(toSend)) break;
                                            lastFrameSentAt = DateTime.UtcNow;
                                        }
                                    }
                                });
                                txThread.IsBackground = true;
                                txThread.Start();

                                while (remoteStreamActive && activeRemoteSessionId == sessionId && ws.Connected) {
                                    try {
                                        bool txBusy;
                                        lock (frameLock) { txBusy = pendingFrame != null; }
                                        if (txBusy) {
                                            Thread.Sleep((DateTime.UtcNow - lastMotionAt).TotalMilliseconds < 150 ? 1 : 8);
                                            continue;
                                        }

                                        GdiRectangle bounds = WinFormsScreen.PrimaryScreen.Bounds;
                                        double idleMs = (DateTime.UtcNow - lastMotionAt).TotalMilliseconds;
                                        bool needCrispRefine = !crispSentForCurrentIdle && idleMs >= 110;
                                        bool forceKeepalive = crispSentForCurrentIdle && (DateTime.UtcNow - lastFrameSentAt).TotalMilliseconds >= 1500;
                                        bool force = forceNextFrame;

                                        bool hadMotion;
                                        byte[] pktBytes = CaptureDirtyOrFullPacket(
                                            bounds, 1920, jpgCodec, encFast, encTile,
                                            ref rawBmp, ref rawGraphics, ref scaledBmp, ref scaledGraphics,
                                            ref lastW, ref lastH, ref prevTileHashes, ref pendingCrispTiles,
                                            force, needCrispRefine, out hadMotion
                                        );
                                        if (pktBytes != null && pktBytes.Length > 0) {
                                            if (hadMotion) {
                                                lastMotionAt = DateTime.UtcNow;
                                                crispSentForCurrentIdle = false;
                                            } else if (needCrispRefine) {
                                                crispSentForCurrentIdle = true;
                                            }
                                            forceNextFrame = false;
                                            lock (frameLock) {
                                                pendingFrame = pktBytes;
                                            }
                                            frameSignal.Set();
                                        } else if (forceKeepalive) {
                                            lastFrameSentAt = DateTime.UtcNow;
                                            try { ws.SendText("{\"type\":\"hb\"}"); } catch { }
                                        }

                                        if ((DateTime.UtcNow - lastStatusCheckAt).TotalMilliseconds >= 3000) {
                                            lastStatusCheckAt = DateTime.UtcNow;
                                            ThreadPool.QueueUserWorkItem((state) => {
                                                try {
                                                    HttpWebRequest sreq = (HttpWebRequest)WebRequest.Create(apiBase + "/api/remote/session/" + Uri.EscapeDataString(sessionId) + "/frame");
                                                    sreq.Method = "GET";
                                                    sreq.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TayAudit-STIVIE/2.0";
                                                    sreq.Accept = "application/json";
                                                    sreq.Timeout = 3000;
                                                    using (HttpWebResponse sresp = (HttpWebResponse)sreq.GetResponse())
                                                    using (StreamReader ssr = new StreamReader(sresp.GetResponseStream(), Encoding.UTF8)) {
                                                        string sText = ssr.ReadToEnd();
                                                        if (sText.Contains("\"status\":\"ended\"") || sText.Contains("\"status\":\"rejected\"")) {
                                                            NotifyRemoteSessionEndedByTech();
                                                        }
                                                    }
                                                } catch { }
                                            });
                                        }
                                    } catch { }
                                    Thread.Sleep((DateTime.UtcNow - lastMotionAt).TotalMilliseconds < 150 ? 1 : 8);
                                }
                                frameSignal.Set();
                                ws.Dispose();
                                if (!remoteStreamActive || activeRemoteSessionId != sessionId) break;
                            }
                        }

                        // Fallback HTTP D1 si WebSocket no conecta o se corta temporalmente
                        int fallbackCycles = 0;
                        while (remoteStreamActive && activeRemoteSessionId == sessionId && fallbackCycles < 40) {
                            fallbackCycles++;
                            try {
                                GdiRectangle bounds = WinFormsScreen.PrimaryScreen.Bounds;
                                bool force = (DateTime.UtcNow - lastFrameSentAt).TotalMilliseconds >= 400;
                                byte[] jpgBytes = CaptureScreenJpegBytes(
                                    bounds, 1440, jpgCodec, encFast,
                                    ref rawBmp, ref rawGraphics, ref scaledBmp, ref scaledGraphics,
                                    ref lastW, ref lastH, ref lastHash, force
                                );
                                if (jpgBytes != null && jpgBytes.Length > 0) {
                                    lastFrameSentAt = DateTime.UtcNow;
                                    string b64Frame = "data:image/jpeg;base64," + Convert.ToBase64String(jpgBytes);
                                    string payload = string.Format(
                                        "{{\"frameData\":\"{0}\",\"screenWidth\":{1},\"screenHeight\":{2}}}",
                                        b64Frame, bounds.Width, bounds.Height
                                    );
                                    HttpWebRequest req = CreateApiPostRequest("/api/remote/session/" + Uri.EscapeDataString(sessionId) + "/frame", 6000);
                                    byte[] body = Encoding.UTF8.GetBytes(payload);
                                    req.ContentLength = body.Length;
                                    using (Stream s = req.GetRequestStream()) s.Write(body, 0, body.Length);

                                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8)) {
                                        string respText = sr.ReadToEnd();
                                        if (respText.Contains("\"status\":\"ended\"") || respText.Contains("\"status\":\"rejected\"")) {
                                            NotifyRemoteSessionEndedByTech();
                                            break;
                                        }
                                        if (respText.Contains("\"inputs\":[{")) {
                                            ExecuteRemoteInputBatch(respText, bounds);
                                        }
                                    }
                                }
                            } catch { }
                            Thread.Sleep(30);
                        }
                    }
                } finally {
                    if (rawGraphics != null) rawGraphics.Dispose();
                    if (rawBmp != null) rawBmp.Dispose();
                    if (scaledGraphics != null) scaledGraphics.Dispose();
                    if (scaledBmp != null) scaledBmp.Dispose();
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private static void ExecuteRemoteInputBatch(string json, GdiRectangle bounds) {
            try {
                int idx = json.IndexOf("\"inputs\":[", StringComparison.Ordinal);
                if (idx < 0) return;
                int start = json.IndexOf('[', idx);
                int end = json.IndexOf(']', start);
                if (start < 0 || end <= start) return;
                string arr = json.Substring(start + 1, end - start - 1);
                string[] items = arr.Split(new string[] { "},{" }, StringSplitOptions.RemoveEmptyEntries);
                foreach (string rawItem in items) {
                    string item = rawItem.Trim('{', '}');
                    string t = ExtractJsonStringField("{" + item + "}", "t");
                    if (t == "mm" || t == "md" || t == "mu") {
                        double nx = ExtractJsonDouble(item, "x");
                        double ny = ExtractJsonDouble(item, "y");
                        int px = bounds.Left + (int)Math.Round(nx * bounds.Width);
                        int py = bounds.Top + (int)Math.Round(ny * bounds.Height);
                        SetCursorPos(px, py);
                        if (t == "md" || t == "mu") {
                            string b = ExtractJsonStringField("{" + item + "}", "b");
                            uint flag = 0;
                            if (b == "r") flag = (t == "md") ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
                            else if (b == "m") flag = (t == "md") ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
                            else flag = (t == "md") ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
                            mouse_event(flag, 0, 0, 0, UIntPtr.Zero);
                        }
                    } else if (t == "wh") {
                        int d = (int)ExtractJsonDouble(item, "d");
                        mouse_event(MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)d), UIntPtr.Zero);
                    } else if (t == "kt") {
                        string b64 = ExtractJsonStringField("{" + item + "}", "b");
                        if (!string.IsNullOrEmpty(b64)) {
                            try {
                                byte[] data = Convert.FromBase64String(b64);
                                SendUnicodeText(Encoding.UTF8.GetString(data));
                            } catch { }
                        }
                    } else if (t == "kd" || t == "ku") {
                        int vk = (int)ExtractJsonDouble(item, "vk");
                        if (vk > 0 && vk < 256) {
                            keybd_event((byte)vk, 0, t == "ku" ? KEYEVENTF_KEYUP : 0, UIntPtr.Zero);
                        }
                    }
                }
            } catch { }
        }

        private static double ExtractJsonDouble(string objBody, string key) {
            try {
                string pat = "\"" + key + "\":";
                int i = objBody.IndexOf(pat, StringComparison.Ordinal);
                if (i < 0) return 0;
                int s = i + pat.Length;
                int e = s;
                while (e < objBody.Length && (char.IsDigit(objBody[e]) || objBody[e] == '.' || objBody[e] == '-')) e++;
                double val;
                if (double.TryParse(objBody.Substring(s, e - s), NumberStyles.Any, CultureInfo.InvariantCulture, out val)) return val;
            } catch { }
            return 0;
        }

        // ====================================================================
        // LEVANTAMIENTO NATIVO DE HARDWARE WMI (SIN POWERSHELL NI CMD)
        // ====================================================================
        private static string QueryWmiSingle(string scope, string wql, string prop) {
            try {
                using (ManagementObjectSearcher s = new ManagementObjectSearcher(scope, wql)) {
                    foreach (ManagementObject obj in s.Get()) {
                        object v = obj[prop];
                        if (v != null) {
                            string str = v.ToString().Trim();
                            if (!string.IsNullOrEmpty(str)) return str;
                        }
                    }
                }
            } catch { }
            return "";
        }

        private void ReportHardwareInventoryAsync() {
            ThreadPool.QueueUserWorkItem((state) => {
                try {
                    Thread.Sleep(1500);
                    string serialNumber = QueryWmiSingle("root\\cimv2", "SELECT SerialNumber FROM Win32_BIOS", "SerialNumber");
                    if (string.IsNullOrEmpty(serialNumber) || serialNumber.Equals("None", StringComparison.OrdinalIgnoreCase)) {
                        serialNumber = "SN-DESCONOCIDO";
                    }

                    string moboMfr = QueryWmiSingle("root\\cimv2", "SELECT Manufacturer FROM Win32_BaseBoard", "Manufacturer");
                    string moboProd = QueryWmiSingle("root\\cimv2", "SELECT Product FROM Win32_BaseBoard", "Product");
                    string mobo = (moboMfr + " " + moboProd).Trim();
                    if (string.IsNullOrEmpty(mobo)) mobo = "Placa Base Estándar";

                    string osCaption = QueryWmiSingle("root\\cimv2", "SELECT Caption FROM Win32_OperatingSystem", "Caption");
                    string osArch = QueryWmiSingle("root\\cimv2", "SELECT OSArchitecture FROM Win32_OperatingSystem", "OSArchitecture");
                    string prodTypeStr = QueryWmiSingle("root\\cimv2", "SELECT ProductType FROM Win32_OperatingSystem", "ProductType");
                    string osStr = !string.IsNullOrEmpty(osCaption)
                        ? (string.IsNullOrEmpty(osArch) ? osCaption : osCaption + " (" + osArch + ")")
                        : "Windows";

                    string sysMfg = QueryWmiSingle("root\\cimv2", "SELECT Manufacturer FROM Win32_ComputerSystem", "Manufacturer");
                    string sysModel = QueryWmiSingle("root\\cimv2", "SELECT Model FROM Win32_ComputerSystem", "Model");
                    string totalMemStr = QueryWmiSingle("root\\cimv2", "SELECT TotalPhysicalMemory FROM Win32_ComputerSystem", "TotalPhysicalMemory");
                    string pcSysTypeStr = QueryWmiSingle("root\\cimv2", "SELECT PCSystemType FROM Win32_ComputerSystem", "PCSystemType");
                    double ramGb = 0;
                    ulong memBytes;
                    if (ulong.TryParse(totalMemStr, out memBytes) && memBytes > 0) {
                        ramGb = Math.Round(memBytes / 1073741824.0, 1);
                    }
                    string ramStr = ramGb > 0 ? ramGb.ToString("0.0", CultureInfo.InvariantCulture) + " GB" : "No detectada";

                    string cpuStr = QueryWmiSingle("root\\cimv2", "SELECT Name FROM Win32_Processor", "Name");
                    if (string.IsNullOrEmpty(cpuStr)) cpuStr = "CPU Genérico";

                    var diskItems = new System.Collections.Generic.List<string>();
                    try {
                        using (ManagementObjectSearcher ds = new ManagementObjectSearcher("root\\cimv2", "SELECT DeviceID, Size, FreeSpace FROM Win32_LogicalDisk WHERE DriveType=3")) {
                            foreach (ManagementObject d in ds.Get()) {
                                string devId = d["DeviceID"] != null ? d["DeviceID"].ToString() : "";
                                ulong sz = d["Size"] != null ? Convert.ToUInt64(d["Size"]) : 0;
                                ulong fr = d["FreeSpace"] != null ? Convert.ToUInt64(d["FreeSpace"]) : 0;
                                if (!string.IsNullOrEmpty(devId) && sz > 0) {
                                    long szGb = (long)Math.Round(sz / 1073741824.0);
                                    long frGb = (long)Math.Round(fr / 1073741824.0);
                                    diskItems.Add(string.Format("{0} ({1} GB total, {2} GB libre)", devId, szGb, frGb));
                                }
                            }
                        }
                    } catch { }
                    string storageStr = diskItems.Count > 0 ? string.Join(" | ", diskItems.ToArray()) : "No detectado";

                    string ipStr = "127.0.0.1";
                    string macStr = "00:00:00:00:00:00";
                    string netDesc = "Adaptador de Red";
                    try {
                        using (ManagementObjectSearcher ns = new ManagementObjectSearcher("root\\cimv2", "SELECT IPAddress, MACAddress, Description, DefaultIPGateway FROM Win32_NetworkAdapterConfiguration WHERE IPEnabled=True")) {
                            bool foundGateway = false;
                            foreach (ManagementObject n in ns.Get()) {
                                bool hasGw = n["DefaultIPGateway"] != null;
                                if (foundGateway && !hasGw) continue;
                                string[] ips = n["IPAddress"] as string[];
                                string chosenIp = "";
                                if (ips != null) {
                                    foreach (string candidate in ips) {
                                        if (candidate.IndexOf('.') > 0 && candidate.IndexOf(':') < 0) { chosenIp = candidate; break; }
                                    }
                                }
                                if (!string.IsNullOrEmpty(chosenIp)) {
                                    ipStr = chosenIp;
                                    if (n["MACAddress"] != null) macStr = n["MACAddress"].ToString().ToUpperInvariant();
                                    if (n["Description"] != null) netDesc = n["Description"].ToString();
                                    if (hasGw) foundGateway = true;
                                }
                            }
                        }
                    } catch { }

                    bool hasBattery = !string.IsNullOrEmpty(QueryWmiSingle("root\\cimv2", "SELECT Name FROM Win32_Battery", "Name"));
                    bool isLaptop = hasBattery || pcSysTypeStr == "2" ||
                        System.Text.RegularExpressions.Regex.IsMatch(sysModel, "(Laptop|Notebook|Book|ThinkPad|EliteBook|ProBook|Latitude|Inspiron|IdeaPad|ZenBook|MacBook|Pavilion|Spectre|Envy)", System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                    bool isServer = prodTypeStr == "2" || prodTypeStr == "3" || pcSysTypeStr == "7" ||
                        hostname.StartsWith("SRV", StringComparison.OrdinalIgnoreCase) || hostname.StartsWith("SERVER", StringComparison.OrdinalIgnoreCase);

                    string deviceType = isServer ? "server" : (isLaptop ? "laptop" : "pc");
                    string brand = !string.IsNullOrEmpty(sysMfg) && !sysMfg.Contains("To Be Filled") ? sysMfg : (isLaptop ? "Laptop" : "Ensamblada");
                    string model = !string.IsNullOrEmpty(sysModel) && !sysModel.Contains("System Product") ? sysModel : (isLaptop ? "Portátil" : "Estación de Trabajo");
                    string comp = osStr.IndexOf("Windows 11", StringComparison.OrdinalIgnoreCase) >= 0 ? "Compatible" : "No Compatible";
                    if (comp != "Compatible") {
                        string tpmVer = QueryWmiSingle("root\\cimv2\\security\\microsofttpm", "SELECT SpecVersion FROM Win32_Tpm", "SpecVersion");
                        if (!string.IsNullOrEmpty(tpmVer)) comp = "Compatible";
                    }

                    string notes = string.Format("Agente Nativo STIVIE (C#/.NET sin PowerShell) • {0} {1} • MAC: {2} • Red: {3}", brand, model, macStr, netDesc);

                    string json = "{" +
                        "\"hostname\":\"" + EscapeJson(hostname) + "\"," +
                        "\"deviceType\":\"" + EscapeJson(deviceType) + "\"," +
                        "\"brand\":\"" + EscapeJson(brand) + "\"," +
                        "\"model\":\"" + EscapeJson(model) + "\"," +
                        "\"motherboard\":\"" + EscapeJson(mobo) + "\"," +
                        "\"os\":\"" + EscapeJson(osStr) + "\"," +
                        "\"ram\":\"" + EscapeJson(ramStr) + "\"," +
                        "\"cpu\":\"" + EscapeJson(cpuStr) + "\"," +
                        "\"storage\":\"" + EscapeJson(storageStr) + "\"," +
                        "\"ipAddress\":\"" + EscapeJson(ipStr) + "\"," +
                        "\"macAddress\":\"" + EscapeJson(macStr) + "\"," +
                        "\"serialNumber\":\"" + EscapeJson(serialNumber) + "\"," +
                        "\"compatibility\":\"" + EscapeJson(comp) + "\"," +
                        "\"assignedUser\":\"" + EscapeJson(username) + "\"," +
                        "\"notes\":\"" + EscapeJson(notes) + "\"" +
                        "}";

                    HttpWebRequest req = CreateApiPostRequest("/api/agent/report", 12000);
                    byte[] body = Encoding.UTF8.GetBytes(json);
                    req.ContentLength = body.Length;
                    using (Stream s = req.GetRequestStream()) s.Write(body, 0, body.Length);
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { }
                } catch { }
            });
        }
    }

    public static class Program {
        private static void CleanupDesktopShortcuts() {
            try {
                System.Collections.Generic.List<string> desktopFolders = new System.Collections.Generic.List<string> {
                    Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                    Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory)
                };
                string userProfile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                if (!string.IsNullOrEmpty(userProfile)) {
                    desktopFolders.Add(Path.Combine(userProfile, "Desktop"));
                    desktopFolders.Add(Path.Combine(userProfile, "Escritorio"));
                }
                string oneDrive = Environment.GetEnvironmentVariable("OneDrive");
                if (!string.IsNullOrEmpty(oneDrive)) {
                    desktopFolders.Add(Path.Combine(oneDrive, "Desktop"));
                    desktopFolders.Add(Path.Combine(oneDrive, "Escritorio"));
                }

                foreach (string dir in desktopFolders) {
                    if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) continue;
                    foreach (string pattern in new string[] { "*STIVIE*.lnk", "*STIVIE*.url", "*stivie-installer*.bat", "*Tay-Audit*.lnk", "*TayAudit*.lnk" }) {
                        try {
                            foreach (string file in Directory.GetFiles(dir, pattern)) {
                                try { File.Delete(file); } catch { }
                            }
                        } catch { }
                    }
                }

                // En Startup solo limpiar versiones antiguas u obsoletas de Tay-Audit
                try {
                    string startup = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                    if (Directory.Exists(startup)) {
                        foreach (string pattern in new string[] { "*Tay-Audit*.lnk", "*TayAudit*.lnk", "*STIVIE_Widget*.lnk" }) {
                            foreach (string file in Directory.GetFiles(startup, pattern)) {
                                try { File.Delete(file); } catch { }
                            }
                        }
                    }
                } catch { }
            } catch { }
        }

        private static void EnsureAutoStart(string serverUrl) {
            try {
                string exePath = Process.GetCurrentProcess().MainModule.FileName;
                if (string.IsNullOrEmpty(exePath) || !File.Exists(exePath)) return;
                string runValue = "\"" + exePath + "\" \"" + serverUrl + "\"";

                // 1. Registro Run en HKCU
                try {
                    using (Microsoft.Win32.RegistryKey key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true)) {
                        if (key != null) {
                            key.SetValue("STIVIE", runValue);
                        }
                    }
                } catch { }

                // 2. Acceso directo en carpeta de inicio de Windows (Startup)
                try {
                    string startupFolder = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                    if (Directory.Exists(startupFolder)) {
                        string lnkPath = Path.Combine(startupFolder, "STIVIE.lnk");
                        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                        if (shellType != null) {
                            dynamic shell = Activator.CreateInstance(shellType);
                            dynamic shortcut = shell.CreateShortcut(lnkPath);
                            shortcut.TargetPath = exePath;
                            shortcut.Arguments = "\"" + serverUrl + "\"";
                            shortcut.WorkingDirectory = Path.GetDirectoryName(exePath);
                            shortcut.WindowStyle = 7;
                            shortcut.Save();
                        }
                    }
                } catch { }
            } catch { }
        }

        private static bool EnsureSelfInstalled(string serverUrl) {
            try {
                string currentExe = Process.GetCurrentProcess().MainModule.FileName;
                if (string.IsNullOrEmpty(currentExe) || !File.Exists(currentExe)) return false;

                string localAppDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "STIVIE");
                string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string progFiles86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

                string curDir = Path.GetDirectoryName(currentExe).TrimEnd('\\');
                bool inInstalledFolder =
                    curDir.Equals(localAppDir.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) ||
                    (!string.IsNullOrEmpty(progFiles) && curDir.StartsWith(progFiles, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrEmpty(progFiles86) && curDir.StartsWith(progFiles86, StringComparison.OrdinalIgnoreCase));

                if (inInstalledFolder) return false;

                Directory.CreateDirectory(localAppDir);
                string targetExe = Path.Combine(localAppDir, "STIVIE.exe");
                try {
                    foreach (Process p in Process.GetProcessesByName("STIVIE")) {
                        if (p.Id != Process.GetCurrentProcess().Id) {
                            try { p.Kill(); p.WaitForExit(1500); } catch { }
                        }
                    }
                } catch { }

                File.Copy(currentExe, targetExe, true);
                if (appMutex != null) {
                    try { appMutex.ReleaseMutex(); } catch { }
                    appMutex.Dispose();
                    appMutex = null;
                }
                Process.Start(new ProcessStartInfo {
                    FileName = targetExe,
                    Arguments = "\"" + serverUrl + "\"",
                    WorkingDirectory = localAppDir,
                    UseShellExecute = false
                });
                return true;
            } catch {
                return false;
            }
        }

        private static Mutex appMutex;

        public static void ReleaseSingleInstanceMutex() {
            if (appMutex != null) {
                try { appMutex.ReleaseMutex(); } catch { }
                try { appMutex.Dispose(); } catch { }
                appMutex = null;
            }
        }

        [STAThread]
        public static void Main(string[] args) {
            try { StivieWindow.SetProcessDPIAware(); } catch { }
            try {
                string curExe = Process.GetCurrentProcess().MainModule.FileName;
                string oldExe = Path.Combine(Path.GetDirectoryName(curExe), "STIVIE.exe.old");
                if (File.Exists(oldExe)) { try { File.Delete(oldExe); } catch { } }
            } catch { }
            string serverUrl = args.Length > 0 ? args[0] : "https://tay-audit.pages.dev";
            bool isNewInstance = false;
            appMutex = new Mutex(true, @"Local\STIVIE_SingleInstance_Mutex", out isNewInstance);
            if (!isNewInstance) {
                // Instancia previa ya activa, salir silenciosamente
                return;
            }

            if (EnsureSelfInstalled(serverUrl)) {
                return;
            }

            string errLog = Path.Combine(Path.GetTempPath(), "stivie_error.log");
            try {
                try {
                    ServicePointManager.DefaultConnectionLimit = 12;
                    ServicePointManager.Expect100Continue = false;
                    ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | (SecurityProtocolType)768 | SecurityProtocolType.Tls;
                    try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)12288; } catch { }
                } catch { }

                CleanupDesktopShortcuts();
                EnsureAutoStart(serverUrl);

                File.WriteAllText(errLog, "Main start: " + DateTime.Now + "\n");
                AppDomain.CurrentDomain.UnhandledException += (s, e) => {
                    File.AppendAllText(errLog, "AppDomain unhandled: " + e.ExceptionObject + "\n");
                };

                Application app = new Application();
                app.ShutdownMode = ShutdownMode.OnExplicitShutdown;
                app.DispatcherUnhandledException += (s, e) => {
                    File.AppendAllText(errLog, "Dispatcher unhandled: " + e.Exception + "\n");
                    e.Handled = true;
                };

                StivieWindow win = new StivieWindow(serverUrl);
                win.Show();
                app.Run(win);
                File.AppendAllText(errLog, "app.Run returned: " + DateTime.Now + "\n");
            } catch (Exception ex) {
                File.AppendAllText(errLog, "Fatal catch: " + ex + "\n");
            } finally {
                if (appMutex != null) {
                    try { appMutex.ReleaseMutex(); } catch { }
                    appMutex.Dispose();
                }
            }
        }
    }
}
