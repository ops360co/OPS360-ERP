const { app, BrowserWindow } = require("electron");
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");
const { autoUpdater } = require("electron-updater");

const BACKUP_URL =
  "https://vaggfdjaawhlckasekct.supabase.co/functions/v1/ops360-full-backup";

const BACKUP_DIR = "D:\\OPS360-ERP-New-Backups";
const TOKEN_FILE = path.join(
  process.env.APPDATA,
  "OPS360-ERP",
  "backup-token.dpapi"
);

const BACKUP_INTERVAL = 60 * 1000;
let backupRunning = false;

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#f3f6fb",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  win.loadFile(path.join(__dirname, "index.html"));
}

function getBackupToken() {
  if (!fs.existsSync(TOKEN_FILE)) {
    throw new Error("ملف مفتاح النسخ الاحتياطي غير موجود.");
  }

  const escapedPath = TOKEN_FILE.replace(/'/g, "''");

  const script = `
    $p = Get-Content -Raw -LiteralPath '${escapedPath}'
    $s = ConvertTo-SecureString $p
    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try {
      [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)
    }
    finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b)
    }
  `;

  const token = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", script],
    { encoding: "utf8", windowsHide: true }
  ).trim();

  if (!token) throw new Error("تعذر قراءة مفتاح النسخ الاحتياطي.");

  return token;
}

function saveAtomically(filePath, content) {
  const tempPath = filePath + "." + process.pid + ".tmp";

  fs.writeFileSync(tempPath, content, {
    encoding: "utf8",
    flag: "w"
  });

  fs.renameSync(tempPath, filePath);
}

function cleanupOldBackups() {
  const now = Date.now();

  const rules = [
    { prefix: "OPS360-Minute-Backup-", age: 24 * 60 * 60 * 1000 },
    { prefix: "OPS360-Full-Backup-", age: 30 * 24 * 60 * 60 * 1000 }
  ];

  for (const rule of rules) {
    for (const file of fs.readdirSync(BACKUP_DIR)) {
      if (!file.startsWith(rule.prefix) || !file.endsWith(".json")) continue;

      const fullPath = path.join(BACKUP_DIR, file);

      try {
        const age = now - fs.statSync(fullPath).mtimeMs;
        if (age > rule.age) fs.unlinkSync(fullPath);
      } catch (error) {
        console.error("تعذر تنظيف نسخة قديمة:", file, error.message);
      }
    }
  }
}

async function createFullBackup() {
  if (backupRunning) return;

  backupRunning = true;

  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    const token = getBackupToken();

    const response = await fetch(BACKUP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-ops360-backup-token": token
      },
      body: "{}",
      signal: AbortSignal.timeout(120000)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error("خدمة النسخ: " + response.status + " - " + errorText);
    }

    const backup = await response.json();

    if (
      backup.backup_status !== "complete" ||
      backup.backup_scope !== "all_companies" ||
      backup.table_count !== 27 ||
      !backup.tables ||
      !backup.tables.companies
    ) {
      throw new Error("النسخة غير مكتملة أو لا تشمل جميع الشركات.");
    }

    const content = JSON.stringify(backup, null, 2);

    const latestFile = path.join(
      BACKUP_DIR,
      "Latest-Full-Backup.json"
    );

    const dailyFile = path.join(
      BACKUP_DIR,
      "OPS360-Full-Backup-" +
        new Date().toISOString().slice(0, 10) +
        ".json"
    );

    const minuteStamp = new Date()
      .toISOString()
      .replace(/:/g, "-")
      .replace(/\./g, "-");

    const minuteFile = path.join(
      BACKUP_DIR,
      "OPS360-Minute-Backup-" + minuteStamp + ".json"
    );

    saveAtomically(latestFile, content);
    saveAtomically(minuteFile, content);

    if (!fs.existsSync(dailyFile)) {
      saveAtomically(dailyFile, content);
    }

    cleanupOldBackups();

    console.log(
      "نجح النسخ الشامل:",
      new Date().toLocaleString(),
      "الشركات:",
      backup.row_counts.companies,
      "إجمالي السجلات:",
      backup.total_rows
    );

  } catch (error) {
    console.error(
      "فشل النسخ الاحتياطي. النسخة السابقة لم يتم استبدالها:",
      error.message
    );
  } finally {
    backupRunning = false;
  }
}

app.whenReady().then(() => {
  createWindow();

  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = console;

    autoUpdater.on("error", error => {
      console.error("??? ?? ???????:", error.message);
    });

    setTimeout(() => {
      autoUpdater.checkForUpdatesAndNotify().catch(error => {
        console.error("???? ??? ?????????:", error.message);
      });
    }, 10000);
  }

  createFullBackup();
  setInterval(createFullBackup, BACKUP_INTERVAL);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});