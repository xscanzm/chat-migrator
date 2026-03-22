using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;

namespace AIDialogMigrationInstaller
{
    internal enum InstallerStep
    {
        Welcome,
        Browser,
        EnableExtension,
        StartUsing
    }

    internal enum BrowserChoice
    {
        None,
        Edge,
        Chrome
    }

    internal sealed class MainForm : Form
    {
        private const string AppName = "皮皮未来 · AI 对话迁移助手";
        private const string DefaultInstallDir = @"C:\AI对话迁移助手";
        private const string PayloadResourceName = "AIDialogMigrationInstaller.Resources.extension-payload.zip";
        private const string LogoResourceName = "AIDialogMigrationInstaller.Resources.logo.png";
        private const string AppIconResourceName = "AIDialogMigrationInstaller.Resources.app.ico";

        private readonly Panel contentPanel;
        private readonly Label stepLabel;
        private readonly Label statusLabel;
        private readonly Button backButton;
        private readonly Button nextButton;
        private readonly Button secondaryButton;

        private InstallerStep currentStep = InstallerStep.Welcome;
        private BrowserChoice browserChoice = BrowserChoice.None;
        private string installDirectory = DefaultInstallDir;
        private bool payloadInstalled;

        public MainForm()
        {
            Text = AppName;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(900, 700);
            Size = new Size(980, 760);
            BackColor = Color.FromArgb(244, 247, 250);
            Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            Icon = LoadIconFromResources();
            AutoScaleMode = AutoScaleMode.Dpi;

            var root = new TableLayoutPanel();
            root.Dock = DockStyle.Fill;
            root.ColumnCount = 1;
            root.RowCount = 4;
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 148F));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 40F));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 84F));
            Controls.Add(root);

            root.Controls.Add(BuildHeader(), 0, 0);

            stepLabel = new Label();
            stepLabel.Dock = DockStyle.Fill;
            stepLabel.Padding = new Padding(28, 0, 0, 0);
            stepLabel.Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Bold, GraphicsUnit.Point);
            stepLabel.ForeColor = Color.FromArgb(70, 97, 122);
            root.Controls.Add(stepLabel, 0, 1);

            contentPanel = new Panel();
            contentPanel.Dock = DockStyle.Fill;
            contentPanel.Padding = new Padding(24, 0, 24, 0);
            root.Controls.Add(contentPanel, 0, 2);

            var footer = new TableLayoutPanel();
            footer.Dock = DockStyle.Fill;
            footer.ColumnCount = 2;
            footer.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            footer.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            footer.Padding = new Padding(24, 0, 24, 20);
            root.Controls.Add(footer, 0, 3);

            statusLabel = new Label();
            statusLabel.Dock = DockStyle.Fill;
            statusLabel.TextAlign = ContentAlignment.MiddleLeft;
            statusLabel.ForeColor = Color.FromArgb(88, 102, 117);
            footer.Controls.Add(statusLabel, 0, 0);

            var buttonPanel = new FlowLayoutPanel();
            buttonPanel.FlowDirection = FlowDirection.RightToLeft;
            buttonPanel.Dock = DockStyle.Fill;
            buttonPanel.WrapContents = false;
            buttonPanel.AutoSize = true;
            footer.Controls.Add(buttonPanel, 1, 0);

            nextButton = CreateActionButton("下一步", PrimaryButton_Click, true);
            secondaryButton = CreateActionButton("查看说明", SecondaryButton_Click, false);
            backButton = CreateActionButton("上一步", BackButton_Click, false);

            buttonPanel.Controls.Add(nextButton);
            buttonPanel.Controls.Add(secondaryButton);
            buttonPanel.Controls.Add(backButton);

            RenderStep();
        }

        private Control BuildHeader()
        {
            var card = new TableLayoutPanel();
            card.Dock = DockStyle.Fill;
            card.Padding = new Padding(24, 18, 24, 18);
            card.Margin = new Padding(24, 24, 24, 12);
            card.BackColor = Color.White;
            card.ColumnCount = 2;
            card.RowCount = 1;
            card.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 96F));
            card.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
            card.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));

            var picture = new PictureBox();
            picture.Size = new Size(72, 72);
            picture.SizeMode = PictureBoxSizeMode.Zoom;
            picture.Image = LoadLogoFromResources();
            picture.Dock = DockStyle.Fill;
            picture.Margin = new Padding(0, 0, 10, 0);
            card.Controls.Add(picture, 0, 0);

            var textWrap = new TableLayoutPanel();
            textWrap.Dock = DockStyle.Fill;
            textWrap.Padding = new Padding(6, 4, 0, 0);
            textWrap.Margin = new Padding(0);
            ((TableLayoutPanel)textWrap).ColumnCount = 1;
            ((TableLayoutPanel)textWrap).RowCount = 4;
            ((TableLayoutPanel)textWrap).RowStyles.Add(new RowStyle(SizeType.AutoSize));
            ((TableLayoutPanel)textWrap).RowStyles.Add(new RowStyle(SizeType.AutoSize));
            ((TableLayoutPanel)textWrap).RowStyles.Add(new RowStyle(SizeType.AutoSize));
            ((TableLayoutPanel)textWrap).RowStyles.Add(new RowStyle(SizeType.AutoSize));
            card.Controls.Add(textWrap, 1, 0);

            var brand = new Label();
            brand.Text = "皮皮未来";
            brand.AutoSize = true;
            brand.Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Bold, GraphicsUnit.Point);
            brand.ForeColor = Color.FromArgb(72, 125, 179);
            textWrap.Controls.Add(brand);

            var title = new Label();
            title.Text = "AI 对话迁移助手";
            title.AutoSize = false;
            title.Size = new Size(760, 40);
            title.Margin = new Padding(0, 4, 0, 0);
            title.Font = new Font("Microsoft YaHei UI", 18F, FontStyle.Bold, GraphicsUnit.Point);
            title.ForeColor = Color.FromArgb(24, 45, 66);
            title.AutoEllipsis = true;
            textWrap.Controls.Add(title);

            var subtitle = new Label();
            subtitle.Text = "将 Kimi、豆包、DeepSeek、智谱清言、千问中的历史对话导出为 Markdown 或 CSV。";
            subtitle.AutoSize = true;
            subtitle.MaximumSize = new Size(760, 0);
            subtitle.Margin = new Padding(2, 8, 0, 0);
            subtitle.Font = new Font("Microsoft YaHei UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            subtitle.ForeColor = Color.FromArgb(100, 117, 133);
            textWrap.Controls.Add(subtitle);

            var author = new Label();
            author.Text = "作者：周一";
            author.AutoSize = true;
            author.Margin = new Padding(2, 8, 0, 0);
            author.Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            author.ForeColor = Color.FromArgb(120, 132, 144);
            textWrap.Controls.Add(author);

            return card;
        }

        private Button CreateActionButton(string text, EventHandler onClick, bool primary)
        {
            var button = new Button();
            button.Text = text;
            button.AutoSize = true;
            button.Padding = new Padding(18, 10, 18, 10);
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderSize = primary ? 0 : 1;
            button.BackColor = primary ? Color.FromArgb(29, 78, 137) : Color.White;
            button.ForeColor = primary ? Color.White : Color.FromArgb(47, 67, 88);
            button.Margin = new Padding(10, 12, 0, 0);
            button.Cursor = Cursors.Hand;
            button.Click += onClick;
            return button;
        }

        private void RenderStep()
        {
            contentPanel.Controls.Clear();
            stepLabel.Text = GetStepText(currentStep);
            backButton.Visible = currentStep != InstallerStep.Welcome;

            switch (currentStep)
            {
                case InstallerStep.Welcome:
                    RenderWelcomeStep();
                    break;
                case InstallerStep.Browser:
                    RenderBrowserStep();
                    break;
                case InstallerStep.EnableExtension:
                    RenderEnableExtensionStep();
                    break;
                case InstallerStep.StartUsing:
                    RenderStartUsingStep();
                    break;
            }
        }

        private void RenderWelcomeStep()
        {
            secondaryButton.Visible = true;
            secondaryButton.Text = "查看说明";
            nextButton.Text = "开始安装";
            nextButton.Enabled = true;
            SetStatus("准备开始安装。");

            var card = BuildBodyCard();
            contentPanel.Controls.Add(card);

            AddSectionTitle(card, "这是什么");
            AddParagraph(card, "这是一个轻量安装引导器。它会把扩展释放到本地目录，并指导你在 Edge 或 Chrome 中启用“AI 对话迁移助手”。");

            AddSectionTitle(card, "你将完成的事情");
            AddBulletList(card, new[]
            {
                "选择你常用的浏览器",
                "将扩展安装到 C:\\AI对话迁移助手",
                "打开浏览器扩展管理页并启用扩展",
                "打开支持平台后开始迁移历史对话"
            });

            AddSectionTitle(card, "支持平台");
            AddBulletList(card, new[]
            {
                "Kimi",
                "豆包",
                "DeepSeek",
                "智谱清言",
                "千问"
            });
        }

        private void RenderBrowserStep()
        {
            secondaryButton.Visible = false;
            nextButton.Text = "下一步";
            nextButton.Enabled = browserChoice != BrowserChoice.None;
            SetStatus("请选择你常用的浏览器。");

            var card = BuildBodyCard();
            contentPanel.Controls.Add(card);

            AddSectionTitle(card, "选择你常用的浏览器");
            AddParagraph(card, "请选择你平时打开 Kimi、豆包、DeepSeek、智谱清言或千问时使用的浏览器。");

            var browserPanel = new TableLayoutPanel();
            browserPanel.Dock = DockStyle.Top;
            browserPanel.AutoSize = true;
            browserPanel.ColumnCount = 2;
            browserPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
            browserPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
            browserPanel.Padding = new Padding(0, 12, 0, 0);
            card.Controls.Add(browserPanel);
            browserPanel.BringToFront();

            browserPanel.Controls.Add(BuildBrowserCard("Microsoft Edge", BrowserChoice.Edge, DetectBrowserPath(BrowserChoice.Edge)), 0, 0);
            browserPanel.Controls.Add(BuildBrowserCard("Google Chrome", BrowserChoice.Chrome, DetectBrowserPath(BrowserChoice.Chrome)), 1, 0);

            AddMutedText(card, "如果两个都装了，请选择你平时使用 AI 对话网页的那个。");
        }

        private Control BuildBrowserCard(string title, BrowserChoice choice, string browserPath)
        {
            var card = new Panel();
            card.Dock = DockStyle.Top;
            card.Margin = new Padding(0, 0, 12, 0);
            card.Padding = new Padding(18);
            card.Height = 180;
            card.BackColor = browserChoice == choice ? Color.FromArgb(232, 242, 255) : Color.White;
            card.BorderStyle = BorderStyle.FixedSingle;
            card.Cursor = Cursors.Hand;

            var titleLabel = new Label();
            titleLabel.Text = title;
            titleLabel.AutoSize = true;
            titleLabel.Font = new Font("Microsoft YaHei UI", 14F, FontStyle.Bold, GraphicsUnit.Point);
            titleLabel.ForeColor = Color.FromArgb(30, 52, 73);
            titleLabel.Location = new Point(16, 18);
            titleLabel.Cursor = Cursors.Hand;
            card.Controls.Add(titleLabel);

            var status = new Label();
            status.Text = string.IsNullOrWhiteSpace(browserPath) ? "未检测到本机安装" : "已检测到本机安装";
            status.AutoSize = true;
            status.Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            status.ForeColor = string.IsNullOrWhiteSpace(browserPath) ? Color.FromArgb(176, 83, 71) : Color.FromArgb(54, 129, 88);
            status.Location = new Point(16, 58);
            status.Cursor = Cursors.Hand;
            card.Controls.Add(status);

            var desc = new Label();
            desc.Text = string.IsNullOrWhiteSpace(browserPath)
                ? "你仍然可以继续选择，但后面需要先安装此浏览器。"
                : "将使用这个浏览器打开扩展管理页和各平台入口。";
            desc.AutoSize = false;
            desc.Size = new Size(340, 54);
            desc.Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            desc.ForeColor = Color.FromArgb(96, 111, 126);
            desc.Location = new Point(16, 90);
            desc.Cursor = Cursors.Hand;
            card.Controls.Add(desc);

            EventHandler handler = delegate
            {
                browserChoice = choice;
                RenderStep();
            };

            card.Click += handler;
            titleLabel.Click += handler;
            status.Click += handler;
            desc.Click += handler;

            return card;
        }

        private void RenderEnableExtensionStep()
        {
            secondaryButton.Visible = true;
            secondaryButton.Text = "打开扩展管理页";
            nextButton.Text = "我已完成，下一步";
            nextButton.Enabled = payloadInstalled || Directory.Exists(Path.Combine(installDirectory, "manifest.json"));
            SetStatus(payloadInstalled
                ? "扩展文件已准备好。请在浏览器中启用扩展。"
                : "先安装扩展文件，再打开浏览器扩展管理页。");

            var card = BuildBodyCard();
            contentPanel.Controls.Add(card);

            AddSectionTitle(card, "安装位置");
            var pathPanel = new Panel();
            pathPanel.Dock = DockStyle.Top;
            pathPanel.Height = 80;
            card.Controls.Add(pathPanel);
            pathPanel.BringToFront();

            var pathBox = new TextBox();
            pathBox.ReadOnly = true;
            pathBox.Text = installDirectory;
            pathBox.Location = new Point(0, 8);
            pathBox.Size = new Size(560, 34);
            pathBox.Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Regular, GraphicsUnit.Point);
            pathPanel.Controls.Add(pathBox);

            pathPanel.Controls.Add(BuildInlineButton("更改安装位置", delegate { ChooseInstallDirectory(); }, 572, 6, 150));
            pathPanel.Controls.Add(BuildInlineButton("安装扩展文件", delegate { InstallPayload(); }, 0, 46, 150));
            pathPanel.Controls.Add(BuildInlineButton("打开扩展文件夹", delegate { OpenInstallDirectory(); }, 162, 46, 160));

            AddSectionTitle(card, "启用扩展");
            AddBulletList(card, new[]
            {
                "1. 打开开发者模式",
                "2. 点击“加载已解压的扩展程序”",
                "3. 选择“AI 对话迁移助手”扩展文件夹"
            });

            AddParagraph(card, "建议顺序：先点击“安装扩展文件”，再点击右下角“打开扩展管理页”，最后用“打开扩展文件夹”快速定位目录。");
        }

        private void RenderStartUsingStep()
        {
            secondaryButton.Visible = true;
            secondaryButton.Text = "重新打开扩展管理页";
            nextButton.Text = "完成";
            nextButton.Enabled = true;
            SetStatus("安装流程已完成，可以开始迁移历史对话。");

            var card = BuildBodyCard();
            contentPanel.Controls.Add(card);

            AddSectionTitle(card, "安装完成");
            AddParagraph(card, "打开任一支持平台后，点击浏览器右上角扩展图标，即可打开“AI 对话迁移助手”侧边栏开始迁移。");

            var platformPanel = new FlowLayoutPanel();
            platformPanel.Dock = DockStyle.Top;
            platformPanel.AutoSize = true;
            platformPanel.WrapContents = true;
            platformPanel.Padding = new Padding(0, 12, 0, 0);
            card.Controls.Add(platformPanel);
            platformPanel.BringToFront();

            foreach (var item in GetPlatformLinks())
            {
                var button = new Button();
                button.Text = item.Key;
                button.AutoSize = true;
                button.Padding = new Padding(14, 10, 14, 10);
                button.FlatStyle = FlatStyle.Flat;
                button.BackColor = Color.White;
                button.ForeColor = Color.FromArgb(37, 63, 88);
                button.Margin = new Padding(0, 0, 12, 12);
                button.Cursor = Cursors.Hand;
                button.Click += delegate { OpenUrlInSelectedBrowser(item.Value); };
                platformPanel.Controls.Add(button);
            }

            var folderButton = new Button();
            folderButton.Text = "打开扩展文件夹";
            folderButton.AutoSize = true;
            folderButton.Padding = new Padding(14, 10, 14, 10);
            folderButton.FlatStyle = FlatStyle.Flat;
            folderButton.BackColor = Color.White;
            folderButton.ForeColor = Color.FromArgb(37, 63, 88);
            folderButton.Cursor = Cursors.Hand;
            folderButton.Click += delegate { OpenInstallDirectory(); };
            platformPanel.Controls.Add(folderButton);

            AddMutedText(card, "如果扩展图标没有固定在工具栏，请先在浏览器扩展菜单中将它固定。");
        }

        private Panel BuildBodyCard()
        {
            var card = new Panel();
            card.Dock = DockStyle.Fill;
            card.Padding = new Padding(28, 26, 28, 24);
            card.BackColor = Color.White;
            card.AutoScroll = true;
            return card;
        }

        private void AddSectionTitle(Control parent, string text)
        {
            var label = new Label();
            label.Text = text;
            label.Dock = DockStyle.Top;
            label.AutoSize = true;
            label.Font = new Font("Microsoft YaHei UI", 15F, FontStyle.Bold, GraphicsUnit.Point);
            label.ForeColor = Color.FromArgb(31, 52, 72);
            label.Padding = new Padding(0, 0, 0, 8);
            parent.Controls.Add(label);
            label.BringToFront();
        }

        private void AddParagraph(Control parent, string text)
        {
            var label = new Label();
            label.Text = text;
            label.Dock = DockStyle.Top;
            label.AutoSize = true;
            label.MaximumSize = new Size(820, 0);
            label.Font = new Font("Microsoft YaHei UI", 10.5F, FontStyle.Regular, GraphicsUnit.Point);
            label.ForeColor = Color.FromArgb(92, 108, 124);
            label.Padding = new Padding(0, 0, 0, 18);
            parent.Controls.Add(label);
            label.BringToFront();
        }

        private void AddMutedText(Control parent, string text)
        {
            var label = new Label();
            label.Text = text;
            label.Dock = DockStyle.Top;
            label.AutoSize = true;
            label.MaximumSize = new Size(820, 0);
            label.Font = new Font("Microsoft YaHei UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            label.ForeColor = Color.FromArgb(117, 128, 139);
            label.Padding = new Padding(0, 10, 0, 0);
            parent.Controls.Add(label);
            label.BringToFront();
        }

        private void AddBulletList(Control parent, IEnumerable<string> items)
        {
            foreach (var item in items.Reverse())
            {
                var label = new Label();
                label.Text = "• " + item;
                label.Dock = DockStyle.Top;
                label.AutoSize = true;
                label.MaximumSize = new Size(820, 0);
                label.Font = new Font("Microsoft YaHei UI", 10.5F, FontStyle.Regular, GraphicsUnit.Point);
                label.ForeColor = Color.FromArgb(74, 93, 112);
                label.Padding = new Padding(0, 0, 0, 8);
                parent.Controls.Add(label);
                label.BringToFront();
            }

            var spacer = new Panel();
            spacer.Dock = DockStyle.Top;
            spacer.Height = 10;
            parent.Controls.Add(spacer);
            spacer.BringToFront();
        }

        private Button BuildInlineButton(string text, EventHandler onClick, int x, int y, int width)
        {
            var button = new Button();
            button.Text = text;
            button.Location = new Point(x, y);
            button.Size = new Size(width, 32);
            button.FlatStyle = FlatStyle.Flat;
            button.BackColor = Color.White;
            button.ForeColor = Color.FromArgb(37, 63, 88);
            button.Cursor = Cursors.Hand;
            button.Click += onClick;
            return button;
        }

        private Image LoadLogoFromResources()
        {
            try
            {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(LogoResourceName))
                {
                    return stream == null ? null : Image.FromStream(stream);
                }
            }
            catch
            {
                return null;
            }
        }

        private Icon LoadIconFromResources()
        {
            try
            {
                using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(AppIconResourceName))
                {
                    return stream == null ? null : new Icon(stream);
                }
            }
            catch
            {
                return null;
            }
        }

        private void BackButton_Click(object sender, EventArgs e)
        {
            if (currentStep == InstallerStep.Welcome)
            {
                return;
            }

            currentStep = (InstallerStep)((int)currentStep - 1);
            RenderStep();
        }

        private void PrimaryButton_Click(object sender, EventArgs e)
        {
            if (currentStep == InstallerStep.StartUsing)
            {
                Close();
                return;
            }

            if (currentStep == InstallerStep.EnableExtension && !payloadInstalled && !Directory.Exists(Path.Combine(installDirectory, "manifest.json")))
            {
                var result = MessageBox.Show("扩展文件还没有安装到本地目录。是否现在先安装？", AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (result == DialogResult.Yes)
                {
                    InstallPayload();
                }
                else
                {
                    return;
                }
            }

            currentStep = (InstallerStep)((int)currentStep + 1);
            RenderStep();
        }

        private void SecondaryButton_Click(object sender, EventArgs e)
        {
            if (currentStep == InstallerStep.Welcome)
            {
                ShowInstructions();
                return;
            }

            OpenExtensionsPage();
        }

        private void ShowInstructions()
        {
            MessageBox.Show(
                "使用步骤：\n\n" +
                "1. 选择你常用的浏览器\n" +
                "2. 安装扩展文件到本地目录\n" +
                "3. 打开扩展管理页并启用开发者模式\n" +
                "4. 点击“加载已解压的扩展程序”，选择安装目录\n" +
                "5. 打开支持平台后，点击浏览器右上角扩展图标开始迁移",
                "使用说明",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
        }

        private void ChooseInstallDirectory()
        {
            using (var dialog = new FolderBrowserDialog())
            {
                dialog.Description = "请选择 AI 对话迁移助手 的安装目录";
                dialog.SelectedPath = installDirectory;
                dialog.ShowNewFolderButton = true;

                if (dialog.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(dialog.SelectedPath))
                {
                    installDirectory = dialog.SelectedPath;
                    payloadInstalled = File.Exists(Path.Combine(installDirectory, "manifest.json"));
                    RenderStep();
                }
            }
        }

        private void InstallPayload()
        {
            try
            {
                var targetDir = new DirectoryInfo(installDirectory);
                if (targetDir.Exists && targetDir.EnumerateFileSystemInfos().Any())
                {
                    var overwrite = MessageBox.Show(
                        "目标目录已经存在文件。继续安装将覆盖同名扩展文件，是否继续？",
                        AppName,
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Warning);
                    if (overwrite != DialogResult.Yes)
                    {
                        return;
                    }
                }

                Directory.CreateDirectory(installDirectory);
                ExtractPayloadZip(installDirectory);
                payloadInstalled = File.Exists(Path.Combine(installDirectory, "manifest.json"));
                SetStatus("扩展文件安装完成。现在可以打开扩展管理页继续启用。");
                nextButton.Enabled = true;
                MessageBox.Show("扩展文件已安装完成。\n\n安装位置：\n" + installDirectory, "安装完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                RenderStep();
            }
            catch (Exception ex)
            {
                MessageBox.Show("安装扩展文件失败：\n" + ex.Message, "安装失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                SetStatus("安装扩展文件失败。");
            }
        }

        private void ExtractPayloadZip(string targetDirectory)
        {
            using (var resourceStream = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadResourceName))
            {
                if (resourceStream == null)
                {
                    throw new FileNotFoundException("未找到内置扩展载荷资源。");
                }

                using (var archive = new ZipArchive(resourceStream, ZipArchiveMode.Read))
                {
                    foreach (var entry in archive.Entries)
                    {
                        var destinationPath = Path.GetFullPath(Path.Combine(targetDirectory, entry.FullName));
                        if (!destinationPath.StartsWith(Path.GetFullPath(targetDirectory), StringComparison.OrdinalIgnoreCase))
                        {
                            throw new IOException("检测到非法压缩路径。");
                        }

                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destinationPath);
                            continue;
                        }

                        Directory.CreateDirectory(Path.GetDirectoryName(destinationPath));
                        entry.ExtractToFile(destinationPath, true);
                    }
                }
            }
        }

        private void OpenInstallDirectory()
        {
            try
            {
                Directory.CreateDirectory(installDirectory);
                Process.Start("explorer.exe", installDirectory);
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex.Message, "无法打开目录", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void OpenExtensionsPage()
        {
            var targetUrl = browserChoice == BrowserChoice.Edge ? "edge://extensions/" : "chrome://extensions/";

            try
            {
                OpenUrlInSelectedBrowser(targetUrl);
                TrySetClipboardText(targetUrl);
                SetStatus("已打开扩展管理页。");
                MessageBox.Show(
                    "已尝试打开扩展管理页。\n\n如果浏览器没有直接进入扩展管理页，请点击地址栏，粘贴下面的地址后按回车：\n\n" + targetUrl,
                    "打开扩展管理页",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex.Message, "无法打开扩展管理页", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void OpenUrlInSelectedBrowser(string url)
        {
            try
            {
                var browserPath = DetectBrowserPath(browserChoice);
                if (!string.IsNullOrWhiteSpace(browserPath) && File.Exists(browserPath))
                {
                    if (browserChoice == BrowserChoice.Edge && url.StartsWith("edge://", StringComparison.OrdinalIgnoreCase))
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = "microsoft-edge:" + url.Substring("edge://".Length),
                            UseShellExecute = true
                        });
                        return;
                    }

                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browserPath,
                        Arguments = "--new-window \"" + url + "\"",
                        UseShellExecute = true
                    });
                }
                else
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = url,
                        UseShellExecute = true
                    });
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(ex.Message, "无法打开页面", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void TrySetClipboardText(string text)
        {
            try
            {
                Clipboard.SetText(text);
            }
            catch
            {
                // ignore clipboard failures
            }
        }

        private string DetectBrowserPath(BrowserChoice choice)
        {
            var candidates = new List<string>();
            if (choice == BrowserChoice.Edge)
            {
                candidates.Add(@"C:\Program Files\Microsoft\Edge\Application\msedge.exe");
                candidates.Add(@"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe");
            }
            else if (choice == BrowserChoice.Chrome)
            {
                candidates.Add(@"C:\Program Files\Google\Chrome\Application\chrome.exe");
                candidates.Add(@"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe");
            }

            return candidates.FirstOrDefault(File.Exists) ?? string.Empty;
        }

        private Dictionary<string, string> GetPlatformLinks()
        {
            return new Dictionary<string, string>
            {
                { "打开 Kimi", "https://www.kimi.com/" },
                { "打开 豆包", "https://www.doubao.com/" },
                { "打开 DeepSeek", "https://chat.deepseek.com/" },
                { "打开 智谱清言", "https://chatglm.cn/main/alltoolsdetail?lang=zh" },
                { "打开 千问", "https://www.qianwen.com/" }
            };
        }

        private string GetStepText(InstallerStep step)
        {
            switch (step)
            {
                case InstallerStep.Welcome:
                    return "步骤 1 / 4 · 欢迎";
                case InstallerStep.Browser:
                    return "步骤 2 / 4 · 选择浏览器";
                case InstallerStep.EnableExtension:
                    return "步骤 3 / 4 · 启用扩展";
                case InstallerStep.StartUsing:
                    return "步骤 4 / 4 · 开始使用";
                default:
                    return string.Empty;
            }
        }

        private void SetStatus(string text)
        {
            statusLabel.Text = text;
        }
    }
}
