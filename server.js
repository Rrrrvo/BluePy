// Локальный сервер визуального редактора для Ren'Py. Без внешних зависимостей.
// Запуск: node server.js  →  http://localhost:4317

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawn } = require("child_process");
const { generate, OUT_FILE } = require("./gen");

const PORT = Number(process.env.PORT) || 4317;
// Версия программы. Новую версию выкладывают в GitHub Releases с тегом vX.Y.Z и файлом BluePy.exe —
// при запуске редактор сам её найдёт и предложит обновиться.
const APP_VERSION = "1.9.30";
const UPDATE_API = process.env.VNE_UPDATE_API || "https://api.github.com/repos/Rrrrvo/BluePy/releases/latest";
// Запуск из собранного BluePy.exe: интерфейс лежит внутри exe, настройки и данные — рядом с ним
let SEA = null;
try { const sea = require("node:sea"); if (sea.isSea()) SEA = sea; } catch {}
const ROOT = SEA ? path.dirname(process.execPath) : __dirname;
const PUBLIC = path.join(ROOT, "public");
// файл интерфейса: из exe или с диска; null — нет такого
function staticFile(rel) {
  if (SEA) { try { return Buffer.from(SEA.getRawAsset(rel)); } catch { return null; } }
  const file = path.join(rel === "gen.js" ? ROOT : PUBLIC, rel === "gen.js" ? "gen.js" : rel.replace(/^public\//, ""));
  return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
}
const SETTINGS_FILE = path.join(ROOT, "settings.json");
const LOCAL_PROJECT = path.join(ROOT, "data", "project.json");
const PROJECT_FILE_NAME = "vne_project.json";

const IMG_EXT = [".png", ".jpg", ".jpeg", ".webp", ".avif", ".svg"];
const AUDIO_EXT = [".ogg", ".mp3", ".wav", ".opus", ".flac"];
const VIDEO_EXT = [".webm", ".mkv", ".ogv", ".avi", ".mpg", ".mpeg", ".mp4", ".m4v", ".mov"];
const FONT_EXT = [".ttf", ".otf", ".ttc"];
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".avif": "image/avif",
  ".ttf": "font/ttf", ".otf": "font/otf", ".ttc": "font/collection",
  ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".opus": "audio/ogg", ".flac": "audio/flac",
  ".webm": "video/webm", ".mkv": "video/x-matroska", ".ogv": "video/ogg", ".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".avi": "video/x-msvideo", ".mpg": "video/mpeg", ".mpeg": "video/mpeg",
};

// ---------- настройки ----------
function loadSettings() {
  try { return { renpyPath: "", projectDir: "", ...JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8")) }; }
  catch { return { renpyPath: "", projectDir: "" }; }
}
function saveSettings(s) { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2)); }

function checkSettings(s) {
  const r = { renpyOk: false, projectOk: false, gameDir: null, notes: [] };
  if (s.renpyPath) {
    if (fs.existsSync(s.renpyPath) && fs.statSync(s.renpyPath).isFile()) r.renpyOk = true;
    else r.notes.push("Файл Ren'Py не найден. Укажите renpy.exe (Windows) или renpy.sh (macOS/Linux) из папки Ren'Py SDK.");
  } else r.notes.push("Не указан путь к Ren'Py.");
  if (s.projectDir) {
    const game = path.join(s.projectDir, "game");
    if (fs.existsSync(game) && fs.statSync(game).isDirectory()) {
      r.projectOk = true; r.gameDir = game;
      // разрешение игры — из gui.init(W, H) в gui.rpy
      try {
        const m = fs.readFileSync(path.join(game, "gui.rpy"), "utf8").match(/gui\.init\(\s*(\d+)\s*,\s*(\d+)\s*\)/);
        if (m) r.screen = { w: Number(m[1]), h: Number(m[2]) };
      } catch {}
    }
    else r.notes.push("В папке проекта нет подпапки game. Создайте проект через лаунчер Ren'Py и укажите его корневую папку.");
  } else r.notes.push("Не указана папка проекта Ren'Py — проект редактора хранится локально.");
  return r;
}

// ---------- проект ----------
function projectPath(s) {
  const st = checkSettings(s);
  return st.projectOk ? path.join(s.projectDir, PROJECT_FILE_NAME) : LOCAL_PROJECT;
}
function defaultProject() {
  const say = (char, text, expr = "") => ({ type: "say", char, expr, text });
  return {
    name: "Новая новелла",
    startScene: "s1",
    characters: [{ id: "c1", var: "e", name: "Эйлин", color: "#c8ffc8", image: "eileen" }],
    variables: [],
    stats: [
      { id: "st1", var: "e_love", name: "Симпатия: Эйлин", min: 0, max: 10, value: 0, hud: "bar", color: "#ff9fc8", owner: "c1" },
      { id: "st2", var: "money", name: "Деньги", min: 0, max: "", value: 50, hud: "number", color: "#ffd27a" },
    ],
    calendar: { enabled: true, periods: ["Утро", "День", "Вечер", "Ночь"], weekdays: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
      startWeekday: 0, startDay: 1, startPeriod: 0, showDate: true },
    scenes: [
      { id: "s1", label: "intro", title: "Знакомство", x: 60, y: 120, lines: [
        { type: "bg", image: "bg room", transition: "dissolve" },
        { type: "show", image: "eileen happy", at: "", transition: "dissolve" },
        say("c1", "Привет! Я Эйлин. Погуляем по городу?"),
        { type: "choice", prompt: "", options: [
          { text: "Конечно!", target: "s2", cond: "", code: "e_love += 1" },
          { text: "Может, позже.", target: "s3", cond: "", code: "" },
        ] },
      ] },
      { id: "s2", label: "agree", title: "Согласие", x: 380, y: 30, lines: [
        say("c1", "Отлично! Найди меня вечером в парке.", "happy"),
        { type: "map", map: "m1" },
      ] },
      { id: "s3", label: "later", title: "Позже", x: 380, y: 230, lines: [
        say("c1", "Ну… ладно. Я буду в парке по вечерам."),
        { type: "map", map: "m1" },
      ] },
      { id: "s4", label: "park_walk", title: "Прогулка по парку", x: 1000, y: 20, lines: [
        say("", "Ты гуляешь по парку. Свежо и спокойно."),
        { type: "map", map: "m1" },
      ] },
      { id: "s5", label: "home_rest", title: "Отдых дома", x: 1000, y: 160, lines: [
        say("", "Ты отдыхаешь дома и ложишься спать."),
        { type: "time", mode: "nextday", period: 0 },
        { type: "map", map: "m1" },
      ] },
      { id: "s6", label: "work", title: "Подработка", x: 1000, y: 300, lines: [
        say("", "Пара часов в кафе — и немного денег в кармане."),
        { type: "stat", stat: "st2", op: "+", value: "20" },
        { type: "map", map: "m1" },
      ] },
      { id: "s7", label: "date", title: "Встреча в парке", x: 1000, y: 440, lines: [
        { type: "show", image: "eileen happy", at: "", transition: "dissolve" },
        say("c1", "Ты пришёл! Симпатия: [e_love]."),
        { type: "end" },
      ] },
    ],
    maps: [
      { id: "m1", name: "Город", label: "town", bg: "", showTitle: true, x: 680, y: 160, events: [], locations: [
        { id: "l1", name: "Парк", x: 8, y: 20, w: 28, h: 30, target: "s4", time: 1, periods: [], cond: "", empty: "", events: [
          { id: "ev1", name: "Свидание с Эйлин", target: "s7", periods: [2], weekdays: [], dayFrom: "", dayTo: "", cond: "", once: true },
        ] },
        { id: "l2", name: "Дом", x: 62, y: 22, w: 28, h: 28, target: "s5", time: 0, periods: [], cond: "", empty: "", events: [] },
        { id: "l3", name: "Кафе", x: 35, y: 62, w: 30, h: 26, target: "s6", time: 1, periods: [0, 1], cond: "", empty: "", events: [] },
      ] },
    ],
  };
}
// чистый проект: одна стартовая сцена, без чужих персонажей и картинок, модули выключены
function blankProject(name) {
  return {
    name: name || "Новая новелла", startScene: "s1",
    characters: [], variables: [], stats: [], maps: [], items: [], shops: [], recipes: [], quests: [], notes: [],
    modules: { maps: false, sim: false, items: false, quests: false },
    calendar: { enabled: false, periods: ["Утро", "День", "Вечер", "Ночь"], weekdays: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
      startWeekday: 0, startDay: 1, startPeriod: 0, showDate: true },
    scenes: [{ id: "s1", label: "intro", title: "Начало", x: 80, y: 120, lines: [
      { type: "bg", image: "black", transition: "" },
      { type: "say", char: "", expr: "", text: "Здесь начинается ваша история." },
    ] }],
  };
}
// запись без риска: сначала во временный файл, потом подмена — выключение света не оставит половину файла
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try { fs.writeFileSync(fd, text, "utf8"); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  // антивирус или OneDrive могут на миг держать файл — пробуем несколько раз
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, file); return; }
    catch (e) {
      if (i >= 8 || !["EPERM", "EACCES", "EBUSY"].includes(e.code)) { try { fs.unlinkSync(tmp); } catch {} throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}
// содержимое файла проекта; null — файла нет. Другие ошибки чтения не прячем: иначе проект показался бы пустым
function readProjectText(file) {
  try { return fs.readFileSync(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
}
const revOf = text => text == null ? "" : crypto.createHash("sha1").update(text).digest("hex");
const isProject = p => !!p && typeof p === "object" && !Array.isArray(p) && Array.isArray(p.scenes);
function parseProject(text) {
  try { const p = JSON.parse(String(text).replace(/^\ufeff/, "")); return isProject(p) ? p : null; } catch { return null; }
}

// ---------- снимки проекта (окно «История») ----------
// <проект>/vne_backup/history/2026-12-21_14-05-33-120~auto~подпись.json
const SNAP_EVERY = 10 * 60 * 1000;
const SNAP_RE = /^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)-(\d{3})~([a-z]+)~([^~]*)\.json$/;
const historyDir = file => path.join(path.dirname(file), "vne_backup", "history");
function listSnaps(file) {
  let names = [];
  try { names = fs.readdirSync(historyDir(file)); } catch {}
  return names.map(id => {
    const m = SNAP_RE.exec(id);
    return m && { id, time: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]).getTime(), kind: m[8], note: m[9] };
  }).filter(Boolean).sort((a, b) => b.time - a.time || (a.id < b.id ? 1 : -1));
}
function addSnap(file, text, kind, note = "") {
  if (text == null || !parseProject(text)) return null;
  const dir = historyDir(file), last = listSnaps(file)[0];
  if (last && kind !== "manual") { try { if (fs.readFileSync(path.join(dir, last.id), "utf8") === text) return last.id; } catch {} }
  const p2 = (n, k = 2) => String(n).padStart(k, "0");
  const name = t => { const d = new Date(t); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}-${p2(d.getMilliseconds(), 3)}`; };
  const clean = String(note || "").replace(/[<>:"/\\|?*~\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
  let t = Date.now(), id;
  do id = `${name(t++)}~${kind}~${clean}.json`; while (fs.existsSync(path.join(dir, id)));
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, id), text);
  pruneSnaps(file);
  return id;
}
// автоматические: 40 последних + по одному за каждый из 30 дней; сделанные вручную не удаляются
function pruneSnaps(file) {
  const auto = listSnaps(file).filter(x => x.kind !== "manual");
  const days = new Set();
  auto.forEach((x, i) => {
    const day = x.id.slice(0, 10), first = !days.has(day);
    days.add(day);
    if (i < 40 || (first && days.size <= 30)) return;
    try { fs.unlinkSync(path.join(historyDir(file), x.id)); } catch {}
  });
}
const snapText = (file, id) => { if (!SNAP_RE.test(String(id || ""))) return null; try { return fs.readFileSync(path.join(historyDir(file), id), "utf8"); } catch { return null; } };

function loadProject(s) {
  const file = projectPath(s), text = readProjectText(file);
  // в папке Ren'Py-проекта ещё нет данных редактора — чистый проект; без проекта — демо для знакомства
  const fresh = () => checkSettings(s).projectOk ? blankProject(path.basename(s.projectDir)) : defaultProject();
  if (text == null) return { project: fresh(), exists: false, rev: "" };
  const project = parseProject(text);
  if (project) return { project, exists: true, rev: revOf(text) };
  // файл есть, но не читается: откладываем его в сторону и открываем последний целый снимок
  const dir = path.join(path.dirname(file), "vne_backup");
  const saved = path.join(dir, `damaged_${revOf(text).slice(0, 10)}.json`);
  if (!fs.existsSync(saved)) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, saved); }
  for (const x of listSnaps(file)) {
    const p = parseProject(snapText(file, x.id) || "");
    if (p) return { project: p, exists: true, rev: revOf(text), damaged: { saved, snapshot: x.time } };
  }
  return { project: fresh(), exists: true, rev: revOf(text), damaged: { saved, snapshot: null } };
}
class SaveConflict extends Error { constructor(kind, file) { super(kind === "other" ? "В другой вкладке открыт другой проект." : "Проект изменён в другой вкладке или программе."); this.kind = kind; this.file = file; } }
function sameFile(b, file) {
  if (b.file && path.resolve(String(b.file)).toLowerCase() !== path.resolve(file).toLowerCase()) throw new SaveConflict("other", file);
}
// b: { project, file, rev, force } — file и rev говорят, какой файл и какую его версию видела вкладка
function saveProject(s, b, snap = "") {
  const file = projectPath(s), proj = b && b.project;
  if (!isProject(proj)) throw new Error("Пришёл не проект — файл не тронут.");
  sameFile(b, file);
  const old = readProjectText(file);
  if (typeof b.rev === "string" && b.rev !== revOf(old) && !b.force) throw new SaveConflict("changed", file);
  const text = JSON.stringify(proj, null, 2);
  // история — подстраховка: если её не удалось записать, сам проект всё равно сохраняем
  const keep = (t, kind) => { try { addSnap(file, t, kind); } catch (e) { console.error("История:", e.message); } };
  if (old !== text) {
    const was = old == null ? null : parseProject(old);
    if (was) {
      const ids = new Set(proj.scenes.map(x => x.id)), last = listSnaps(file)[0];
      if (b.force) keep(old, "other");
      else if (was.scenes.some(x => !ids.has(x.id))) keep(old, "del");
      else if (!last || Date.now() - last.time > SNAP_EVERY) keep(old, "auto");
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeAtomic(file, text);
  }
  if (snap) keep(text, snap);
  return { file, rev: revOf(text) };
}

// ---------- окно выбора пути (PowerShell + WinForms) ----------
function pickPath(kind, title, start) {
  const q = v => "'" + String(v).replace(/'/g, "''") + "'";
  let startDir = start;
  try { if (startDir && fs.existsSync(startDir) && fs.statSync(startDir).isFile()) startDir = path.dirname(startDir); } catch {}
  if (!startDir || !fs.existsSync(startDir)) startDir = "";
  const ps = [
    "[Console]::OutputEncoding = [Text.Encoding]::UTF8",
    "Add-Type -AssemblyName System.Windows.Forms",
    "[Windows.Forms.Application]::EnableVisualStyles()",
    // невидимое окно-хозяин поверх всех: иначе диалог открывается за браузером
    "$o = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; StartPosition = 'CenterScreen'; Width = 1; Height = 1; Opacity = 0 }",
    "$o.Show(); $o.Activate()",
    kind === "file"
      ? `$d = New-Object Windows.Forms.OpenFileDialog -Property @{ Title = ${q(title || "Выберите файл")}; Filter = 'renpy.exe|renpy.exe;renpy.sh;renpy.app|Программы (*.exe)|*.exe|Все файлы|*.*' }` +
        (startDir ? `; $d.InitialDirectory = ${q(startDir)}` : "")
      : `$d = New-Object Windows.Forms.FolderBrowserDialog -Property @{ Description = ${q(title || "Выберите папку")}; ShowNewFolderButton = $true }` +
        (startDir ? `; $d.SelectedPath = ${q(startDir)}` : ""),
    "$r = $d.ShowDialog($o); $o.Close()",
    `if ($r -eq 'OK') { [Console]::Out.Write(${kind === "file" ? "$d.FileName" : "$d.SelectedPath"}) }`,
  ].join("; ");
  return new Promise(resolve => {
    const pr = spawn("powershell.exe", ["-NoProfile", "-STA", "-NonInteractive", "-Command", ps], { windowsHide: true });
    let out = "", err = "";
    pr.stdout.on("data", d => out += d);
    pr.stderr.on("data", d => err += d);
    pr.on("error", e => resolve({ error: "Не удалось открыть окно выбора: " + e.message }));
    pr.on("close", () => {
      const picked = out.trim();
      if (!picked) return resolve(err.trim() ? { error: "Окно выбора: " + err.trim().split("\n")[0] } : { cancelled: true });
      resolve({ path: picked, hasGame: kind === "folder" && fs.existsSync(path.join(picked, "game")) });
    });
  });
}

// ---------- ресурсы проекта ----------
function walk(dir, base = dir, acc = []) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, base, acc);
    else acc.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return acc;
}
const sizeOf = f => { try { return fs.statSync(f).size; } catch { return 0; } };
function listAssets(gameDir) {
  if (!gameDir) return { images: [], audio: [], fonts: [], video: [] };
  const images = walk(path.join(gameDir, "images"))
    .filter(f => IMG_EXT.includes(path.extname(f).toLowerCase()) && !/^vne_(puzzle|pipes)[\\/]/.test(f)) // куски порванного пазла — служебные
    .map(f => ({
      // Ren'Py автоматически объявляет картинки из game/images: имя файла без папок и расширения, в нижнем регистре
      name: path.basename(f, path.extname(f)).toLowerCase(),
      rel: "images/" + f, size: sizeOf(path.join(gameDir, "images", f)),
    }));
  const audio = walk(gameDir)
    .filter(f => AUDIO_EXT.includes(path.extname(f).toLowerCase()))
    .map(f => ({ rel: f, size: sizeOf(path.join(gameDir, f)) }));
  const fonts = walk(gameDir)
    .filter(f => FONT_EXT.includes(path.extname(f).toLowerCase()))
    .map(f => ({ rel: f }));
  const video = walk(gameDir)
    .filter(f => VIDEO_EXT.includes(path.extname(f).toLowerCase()))
    .map(f => ({ rel: f, size: sizeOf(path.join(gameDir, f)) }));
  return { images, audio, fonts, video };
}

function safeGamePath(gameDir, rel) {
  if (!rel) return null;
  const full = path.resolve(gameDir, String(rel));
  return full.startsWith(path.resolve(gameDir) + path.sep) ? full : null;
}

// Ищем чужие «label start», которые конфликтуют со сгенерированным файлом
function findStartConflicts(gameDir) {
  return walk(gameDir)
    .filter(f => f.endsWith(".rpy") && path.basename(f) !== OUT_FILE)
    .filter(f => /^label\s+start\s*:/m.test(fs.readFileSync(path.join(gameDir, f), "utf8")));
}

// ---------- запуск Ren'Py ----------
let lastRunAt = 0;
function renpySpawn(s, args, opts = {}) {
  const cwd = path.dirname(s.renpyPath);
  return spawn(s.renpyPath, args, { cwd, windowsHide: false, ...opts });
}

// ---------- сборка игры (Ren'Py launcher distribute) ----------
const launcherDir = s => path.join(path.dirname(s.renpyPath), "launcher");
const distsDir = s => s.projectDir.replace(/[\\/]+$/, "") + "-dists";
const BUILD_PACKAGES = { pc: "Windows и Linux", mac: "macOS", market: "Windows, Linux и macOS одним архивом", android: "Android (APK)" };
// Android: Ren'Py берёт настройки из android.json в корне проекта и подписывает APK ключами android.keystore / bundle.keystore
const raptDir = s => path.join(path.dirname(s.renpyPath), "rapt");
function androidReady(s) {
  const r = raptDir(s);
  if (!fs.existsSync(path.join(r, "android.py"))) return "В Ren'Py не установлена поддержка Android (RAPT). Откройте лаунчер Ren'Py → «Android» → «Установить SDK».";
  if (!fs.existsSync(path.join(r, "Sdk"))) return "Android SDK ещё не скачан. Откройте лаунчер Ren'Py → «Android» → «Установить SDK».";
  return null;
}
function keytoolPath() {
  const jh = process.env.JAVA_HOME;
  if (jh && fs.existsSync(path.join(jh, "bin", "keytool.exe"))) return path.join(jh, "bin", "keytool.exe");
  return "keytool";
}
function prepareAndroid(s, game) {
  const notes = [];
  const jf = path.join(s.projectDir, "android.json");
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(jf, "utf8")); } catch {}
  const title = String(game.title || "").trim() || path.basename(s.projectDir);
  const pkg = String(game.androidPackage || "").trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(pkg)) throw new Error("Укажите имя пакета Android латиницей через точки, например com.myname.mynovel.");
  cfg = {
    version: "1.0", numeric_version: 0, orientation: "sensorLandscape", permissions: ["VIBRATE"], include_pil: false, include_sqlite: false,
    layout: null, source: false, expansion: false, google_play_key: null, google_play_salt: null, store: "none",
    update_icons: true, update_always: true, heap_size: null, update_keystores: true,
    ...cfg,
    package: pkg, name: title, icon_name: title,
  };
  cfg.version = String(game.version || cfg.version || "1.0");
  // каждая сборка — новый номер версии, иначе телефон не даст обновить игру поверх старой
  cfg.numeric_version = (parseInt(cfg.numeric_version, 10) || 0) + 1;
  fs.writeFileSync(jf, JSON.stringify(cfg, null, 4));
  const ks = path.join(s.projectDir, "android.keystore"), bks = path.join(s.projectDir, "bundle.keystore");
  if (!fs.existsSync(ks)) {
    const r = require("child_process").spawnSync(keytoolPath(), ["-genkey", "-keystore", ks, "-alias", "android", "-keyalg", "RSA", "-keysize", "2048",
      "-keypass", "android", "-storepass", "android", "-dname", "CN=" + title.replace(/[,=+<>#;"\\]/g, " "), "-validity", "20000"], { encoding: "utf8", windowsHide: true });
    if (!fs.existsSync(ks)) throw new Error("Не удалось создать ключ подписи (keytool из Java): " + ((r.stderr || "") + (r.error ? r.error.message : "")).trim().slice(-300));
    notes.push("keys");
  }
  if (!fs.existsSync(bks)) fs.copyFileSync(ks, bks);
  return { notes, version: cfg.version, numeric: cfg.numeric_version };
}

// шаги сборки выполняются по очереди: сначала ПК-архивы (distribute), потом Android
let build = { running: false };
function startBuild(s, pkgs, game) {
  const dest = distsDir(s);
  fs.mkdirSync(dest, { recursive: true });
  const startedAt = Date.now();
  const steps = [];
  const desk = pkgs.filter(p => p !== "android");
  if (desk.length) steps.push({ name: "ПК", args: [launcherDir(s), "distribute", s.projectDir, "--destination", dest, ...desk.flatMap(p => ["--package", p])],
    ok: log => /All packages have been built/.test(log) });
  if (pkgs.includes("android")) steps.push({ name: "Android", prepare: () => prepareAndroid(s, game),
    args: [launcherDir(s), "android_build", s.projectDir, "--destination", dest], ok: () => true });
  build = { running: true, startedAt, dest, pkgs, step: "Подготовка…", stage: "", done: 0, total: 0, log: "", files: [], error: null, notes: [] };
  const listNew = () => fs.readdirSync(dest).filter(f => fs.statSync(path.join(dest, f)).mtimeMs >= startedAt - 1000)
    .map(f => ({ name: f, size: fs.statSync(path.join(dest, f)).size }));
  const finish = err => { build.running = false; build.files = listNew(); if (err) build.error = err;
    if (!err && pkgs.includes("android") && !build.files.some(f => /\.(apk|aab)$/i.test(f.name))) build.error = "Ren'Py не создал APK.\n" + tailLog(); };
  const tailLog = () => build.log.replace(/[^\n]*? - \d+ of \d+/g, "").trim().split(/\r?\n/).filter(l => l.trim()).slice(-14).join("\n");
  const run = i => {
    if (i >= steps.length) return finish(null);
    const st = steps[i];
    build.stage = st.name + (steps.length > 1 ? ` (${i + 1} из ${steps.length})` : ""); build.done = build.total = 0;
    build.step = st.name === "Android" ? "Готовлю Android-сборку… (первый раз может занять несколько минут)" : "Подготовка…";
    try { if (st.prepare) { const r = st.prepare(); build.notes.push(...r.notes); build.android = r; } }
    catch (e) { return finish(e.message); }
    const logStart = build.log.length;
    const child = renpySpawn(s, st.args, { windowsHide: true });
    const onData = d => {
      const t = d.toString();
      build.log = (build.log + t).slice(-40000);
      // «Writing the pc zip package. - 15 of 1608»
      const all = [...t.matchAll(/([A-Z][^\n\r]*?)\s*-\s*(\d+) of (\d+)/g)];
      if (all.length) { const m = all[all.length - 1]; build.step = m[1].trim(); build.done = +m[2]; build.total = +m[3]; }
      else if (/Scanning/.test(t)) build.step = "Сканирую файлы проекта…";
      else { const line = t.split(/\r?\n/).map(x => x.trim()).filter(x => x && !/ of \d+$/.test(x)).pop(); if (line && line.length < 120) { build.step = line; build.total = 0; } }
    };
    child.stdout.on("data", onData); child.stderr.on("data", onData);
    child.on("error", e => finish(e.message));
    child.on("close", code => {
      if (code !== 0 || !st.ok(build.log.slice(logStart))) return finish(tailLog() || `Ren'Py завершился с кодом ${code}`);
      run(i + 1);
    });
  };
  run(0);
}

// .ico из PNG-картинок разных размеров (Windows понимает PNG внутри ico)
function makeIco(list) {
  const head = Buffer.alloc(6 + 16 * list.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(list.length, 4);
  let off = head.length;
  list.forEach(([size, buf], i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += buf.length;
  });
  return Buffer.concat([head, ...list.map(x => x[1])]);
}

// ---------- смена разрешения: Ren'Py сам пересоздаёт gui.rpy, screens.rpy и картинки gui ----------
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(from)) {
    const a = path.join(from, f), b = path.join(to, f);
    if (fs.statSync(a).isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
}
// вызов генератора интерфейса из лаунчера Ren'Py (то же, что «Создать проект» / «Изменить GUI» в лаунчере)
function runGenerateGui(s, projectDir, w, h, extra) {
  const args = [launcherDir(s), "generate_gui", projectDir, "--width", String(w), "--height", String(h),
    "--template", path.join(path.dirname(s.renpyPath), "gui"), ...extra];
  return require("child_process").spawnSync(s.renpyPath, args, { cwd: path.dirname(s.renpyPath), windowsHide: true, encoding: "utf8", timeout: 120000 });
}
// guisupport.rpy — служебный файл «сырого» шаблона SDK: он подключает генератор из лаунчера
// и в собранной игре падает с «No module named 'gui7'». Он был у проектов, созданных старой версией редактора.
const hasGuiSupport = gameDir => fs.existsSync(path.join(gameDir, "guisupport.rpy"));
function removeGuiSupport(gameDir) {
  for (const f of ["guisupport.rpy", "guisupport.rpyc"]) fs.rmSync(path.join(gameDir, f), { force: true });
}

// Картинки галочек, переключателей, ползунков и полос прокрутки Ren'Py рисует отдельной командой
// gui_images — лаунчер вызывает её после создания проекта, а generate_gui из командной строки нет.
// Без них экран настроек в телефонной версии (Android) падает: «could not find image check_foreground».
function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(f, out); else out.push(f);
  }
  return out;
}
function ensureGuiImages(s, projectDir) {
  const gameDir = path.join(projectDir, "game"), gui = path.join(gameDir, "gui");
  const variants = [];
  if (!fs.existsSync(path.join(gui, "button", "check_foreground.png"))) variants.push("");
  if (!fs.existsSync(path.join(gui, "phone", "button", "check_foreground.png"))) variants.push("small phone");
  if (!variants.length) return false;
  const oldBak = new Set(walkFiles(gui).filter(f => f.endsWith(".bak")));
  let last;
  for (const v of variants) {
    const env = { ...process.env };
    if (v) env.RENPY_VARIANT = v; else delete env.RENPY_VARIANT;
    last = require("child_process").spawnSync(s.renpyPath, [projectDir, "gui_images"],
      { cwd: path.dirname(s.renpyPath), env, windowsHide: true, encoding: "utf8", timeout: 120000 });
  }
  // Ren'Py переименовывает перезаписанные картинки в .N.bak — новые копии не нужны
  for (const f of walkFiles(gui)) if (f.endsWith(".bak") && !oldBak.has(f)) fs.rmSync(f, { force: true });
  if (!fs.existsSync(path.join(gui, "phone", "button", "check_foreground.png")))
    throw new Error("Ren'Py не смог нарисовать картинки интерфейса: " + ((last.stderr || last.stdout || "").trim().slice(-600) || "код " + last.status));
  return true;
}
// Проекты, созданные лаунчером на английском: экраны настроек и сохранений тоже на английском
const englishScreens = gameDir => {
  const f = path.join(gameDir, "screens.rpy");
  return fs.existsSync(f) && /textbutton _\("Preferences"\) action ShowMenu\("preferences"\)/.test(fs.readFileSync(f, "utf8"));
};
// Перед запуском и сборкой: чиним то, что ломает игру (guisupport, картинки для телефона) и переводим стандартные экраны
function prepareProject(s) {
  const st = checkSettings(s), done = [];
  if (hasGuiSupport(st.gameDir) || englishScreens(st.gameDir)) {
    const sc = st.screen || { w: 1280, h: 720 };
    const r = changeResolution(s, sc.w, sc.h, { images: hasGuiSupport(st.gameDir) });
    done.push("Стандартные экраны (настройки, сохранения) пересозданы на русском, старые — в " + path.relative(s.projectDir, r.backup));
  }
  if (ensureGuiImages(s, s.projectDir)) done.push("Нарисованы картинки галочек и ползунков (для телефона и ПК).");
  return done;
}

function changeResolution(s, w, h, opts = {}) {
  const st = checkSettings(s);
  if (!st.renpyOk || !st.projectOk) throw new Error(st.notes.join(" "));
  const game = st.gameDir, guiRpy = path.join(game, "gui.rpy");
  const src = fs.existsSync(guiRpy) ? fs.readFileSync(guiRpy, "utf8") : "";
  // резервная копия всего, что Ren'Py перезапишет
  const backup = path.join(s.projectDir, "vne_backup", "gui_" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
  for (const f of ["gui.rpy", "screens.rpy"]) if (fs.existsSync(path.join(game, f))) { fs.mkdirSync(backup, { recursive: true }); fs.copyFileSync(path.join(game, f), path.join(backup, f)); }
  if (fs.existsSync(path.join(game, "gui"))) copyDir(path.join(game, "gui"), path.join(backup, "gui"));
  const hadScript = fs.existsSync(path.join(game, "script.rpy"));
  const accent = (src.match(/define\s+gui\.accent_color\s*=\s*['"](#[0-9a-fA-F]{6})['"]/) || [])[1] || "#0099cc";
  const extra = ["--replace-code", "--update-code", ...(opts.images === false ? [] : ["--replace-images"]), "--accent", accent, "--language", "russian"];
  const oldBak = new Set(walkFiles(path.join(game, "gui")).filter(f => f.endsWith(".bak")));
  const r = runGenerateGui(s, s.projectDir, w, h, extra);
  for (const f of walkFiles(path.join(game, "gui"))) if (f.endsWith(".bak") && !oldBak.has(f)) fs.rmSync(f, { force: true });
  // Ren'Py кладёт шаблонный script.rpy (с label start — он бы конфликтовал) и свои .bak — убираем
  if (!hadScript) fs.rmSync(path.join(game, "script.rpy"), { force: true });
  for (const f of fs.readdirSync(game)) if (/\.rpy\.\d+\.bak$/.test(f)) fs.rmSync(path.join(game, f), { force: true });
  const now = checkSettings(s).screen;
  // новый gui.rpy уже без gui.scale(...), так что guisupport.rpy больше не нужен
  if (now && now.w === w && now.h === h) removeGuiSupport(game);
  if (!now || now.w !== w || now.h !== h) throw new Error("Ren'Py не смог пересоздать интерфейс: " + ((r.stderr || r.stdout || "").trim().slice(-600) || "код " + r.status));
  ensureGuiImages(s, s.projectDir);
  return { screen: now, backup };
}

function writeScript(s, proj) {
  const st = checkSettings(s);
  if (!st.projectOk) throw new Error(st.notes.join(" "));
  const gen = generate(proj);
  fs.writeFileSync(path.join(st.gameDir, OUT_FILE), gen.code, "utf8");
  for (const hz of gen.blips || []) {
    const f = path.join(st.gameDir, "audio", `vne_blip_${hz}.wav`);
    if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, blipWav(hz)); }
  }
  for (const k of gen.sounds || []) {
    const f = path.join(st.gameDir, "audio", `vne_mg_${k}.wav`);
    if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, mgWav(k)); }
  }
  // рисованная графика мини-игр: только те картинки, что нужны сюжету
  for (const k of gen.mgArt || []) {
    const f = path.join(st.gameDir, "gui", "bluepy", k + ".webp"), b = staticFile(`public/mgart/${k}.webp`);
    if (b && !(fs.existsSync(f) && fs.statSync(f).size === b.length)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); }
  }
  return { gen, conflicts: findStartConflicts(st.gameDir), gameDir: st.gameDir };
}

// звуки мини-игр (взлом, поиск волны, кликер): считаем сами, чтобы не тащить чужие файлы
function mgWav(kind) {
  const rate = 22050, TAU = Math.PI * 2;
  let seed = 12345; // одинаковый файл при каждой генерации
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
  const tone = (t, f, at, len, vol) => t < at || t > at + len ? 0 : Math.sin(TAU * f * (t - at)) * Math.exp(-(t - at) * 5 / len) * Math.min(1, (t - at) / 0.002) * vol;
  const hit = (t, at, len, vol) => t < at || t > at + len ? 0 : rnd() * Math.exp(-(t - at) * 7 / len) * vol;
  let low = 0;
  const S = {
    pin: [0.09, t => tone(t, 2300, 0, 0.08, 0.3) + tone(t, 3450, 0, 0.05, 0.12)],
    click: [0.12, t => hit(t, 0, 0.02, 0.5) + tone(t, 1500, 0.004, 0.09, 0.4)],
    snap: [0.22, t => hit(t, 0, 0.06, 0.8) + tone(t, 900, 0, 0.1, 0.3) + hit(t, 0.07, 0.12, 0.2)],
    open: [0.45, t => hit(t, 0, 0.05, 0.6) + tone(t, 300, 0, 0.12, 0.5) + hit(t, 0.17, 0.08, 0.7) + tone(t, 190, 0.17, 0.25, 0.6)],
    step: [0.12, t => tone(t, 85, 0, 0.11, 0.55) + hit(t, 0, 0.03, 0.12)],
    key: [0.05, t => tone(t, 750, 0, 0.045, 0.3)],
    deny: [0.3, t => (tone(t, 190, 0, 0.13, 0.5) + tone(t, 170, 0.15, 0.14, 0.5))],
    ok: [0.36, t => tone(t, 660, 0, 0.16, 0.35) + tone(t, 990, 0.13, 0.22, 0.35)],
    noise: [2, () => { const w = rnd(); low = low * 0.82 + w * 0.18; return low * 0.9 + w * 0.12; }],
  }[kind];
  const n = Math.round(rate * S[0]), data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, S[1](i / rate))) * 32000), i * 2);
  return wavOf(data, rate);
}
// звук печати: короткий мягкий «бип» + тишина (ритм при зацикливании ~12 раз в секунду)
function blipWav(hz) {
  const rate = 22050, on = Math.round(rate * 0.035), total = Math.round(rate * 0.08);
  const data = Buffer.alloc(total * 2);
  for (let i = 0; i < on; i++) {
    const t = i / rate, env = Math.min(1, i / (rate * 0.003)) * Math.min(1, (on - i) / (rate * 0.012));
    const v = (Math.sin(2 * Math.PI * hz * t) * 0.75 + Math.sin(4 * Math.PI * hz * t) * 0.2 + Math.sin(6 * Math.PI * hz * t) * 0.05) * env * 0.55;
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  return wavOf(data, rate);
}
function wavOf(data, rate) {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + data.length, 4); head.write("WAVE", 8); head.write("fmt ", 12);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

function runLint(s) {
  return new Promise((resolve) => {
    const out = path.join(require("os").tmpdir(), `vne_lint_${Date.now()}.txt`);
    const p = renpySpawn(s, [s.projectDir, "lint", out]);
    let stdout = "";
    p.stdout?.on("data", d => stdout += d);
    p.stderr?.on("data", d => stdout += d);
    const timer = setTimeout(() => { try { p.kill(); } catch {} }, 120000);
    p.on("error", e => { clearTimeout(timer); resolve({ ok: false, text: "Не удалось запустить Ren'Py: " + e.message }); });
    p.on("close", code => {
      clearTimeout(timer);
      let text = "";
      try { text = fs.readFileSync(out, "utf8"); fs.unlinkSync(out); } catch {}
      resolve({ ok: code === 0, text: (text || stdout || `Ren'Py завершился с кодом ${code}, отчёт не получен.`).trim() });
    });
  });
}

function readErrors(s) {
  const res = [];
  for (const f of ["traceback.txt", "errors.txt"]) {
    const p = path.join(s.projectDir, f);
    try {
      const st = fs.statSync(p);
      if (st.mtimeMs >= lastRunAt - 1000) res.push({ file: f, text: fs.readFileSync(p, "utf8") });
    } catch {}
  }
  return res;
}

// ---------- HTTP ----------
function send(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
// видео отдаём кусками: ролик бывает большим, и браузеру нужна перемотка
function sendVideo(req, res, full, type) {
  const size = fs.statSync(full).size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  let a = 0, b = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { a = Number(m[1]); if (m[2]) b = Math.min(b, Number(m[2])); } else a = Math.max(0, size - Number(m[2]));
    if (a > b) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
  }
  const head = { "Content-Type": type, "Cache-Control": "no-store", "Accept-Ranges": "bytes", "Content-Length": Math.max(0, b - a + 1) };
  if (m) head["Content-Range"] = `bytes ${a}-${b}/${size}`;
  res.writeHead(m ? 206 : 200, head);
  if (!size) return res.end();
  const st = fs.createReadStream(full, { start: a, end: b });
  st.on("error", () => res.destroy()); res.on("close", () => st.destroy());
  st.pipe(res);
}
// большой файл пишем на диск по мере прихода, под временным именем: оборванная загрузка не испортит старый файл
function saveStream(req, full) {
  return new Promise((ok, bad) => {
    fs.mkdirSync(path.dirname(full), { recursive: true });
    const tmp = full + ".part", out = fs.createWriteStream(tmp);
    const fail = e => { out.destroy(); try { fs.rmSync(tmp, { force: true }); } catch {} bad(e); };
    req.on("aborted", () => fail(new Error("Загрузка прервана."))); req.on("error", fail); out.on("error", fail);
    out.on("finish", () => { try { fs.renameSync(tmp, full); ok(); } catch (e) { fail(e); } });
    req.pipe(out);
  });
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    // куски собираем как байты: русская буква — 2 байта, и её может разрезать граница куска
    const parts = []; let size = 0;
    req.on("data", c => { size += c.length; if (size <= 200e6) parts.push(c); else parts.length = 0; });
    req.on("error", reject);
    req.on("end", () => {
      if (size > 200e6) return reject(new Error("Слишком большой файл (больше 200 МБ)."));
      try { const d = Buffer.concat(parts).toString("utf8"); resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(e); }
    });
  });
}
// команды принимаем только от страницы самого редактора: чужой сайт в соседней вкладке не должен менять проект
function foreign(req) {
  const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  if (!hosts.includes(String(req.headers.host || "").toLowerCase())) return true;
  const o = req.headers.origin;
  if (o && !hosts.some(x => o.toLowerCase() === "http://" + x)) return true;
  const site = req.headers["sec-fetch-site"];
  return site === "cross-site" || site === "same-site";
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  try {
    if (p.startsWith("/api/") && foreign(req)) return send(res, 403, { error: "Запрос не от редактора BluePy." });
    if (p === "/api/update-check") {
      const r = await checkUpdate(url.searchParams.get("force") === "1");
      return send(res, 200, r);
    }
    if (p === "/api/update-apply" && req.method === "POST") {
      if (!SEA) return send(res, 400, { error: "Обновление работает только в собранном BluePy.exe." });
      const b = await readBody(req).catch(() => ({}));
      const u = await checkUpdate(true);
      // force — переустановить последнюю версию, даже если она такая же
      if (!(u.update || (b && b.force && u.url))) return send(res, 400, { error: u.error || "Новой версии нет." });
      try { await applyUpdate(u); }
      catch (e) { return send(res, 500, { error: "Не удалось скачать обновление: " + e.message }); }
      send(res, 200, { ok: true, version: u.latest });
      setTimeout(() => process.exit(0), 400);   // скрипт дождётся выхода, заменит exe и запустит новый
      return;
    }
    if (p === "/api/settings" && req.method === "GET") {
      const s = loadSettings();
      return send(res, 200, { settings: s, status: checkSettings(s) });
    }
    if (p === "/api/settings" && req.method === "POST") {
      const b = await readBody(req);
      const s = { renpyPath: String(b.renpyPath || "").trim().replace(/^"|"$/g, ""), projectDir: String(b.projectDir || "").trim().replace(/^"|"$/g, "") };
      saveSettings(s);
      return send(res, 200, { settings: s, status: checkSettings(s) });
    }
    if (p === "/api/project" && req.method === "GET") {
      const s = loadSettings();
      return send(res, 200, { ...loadProject(s), file: projectPath(s) });
    }
    if (p === "/api/project" && req.method === "POST") {
      const b = await readBody(req);
      return send(res, 200, saveProject(loadSettings(), b));
    }
    // ---- история проекта ----
    if (p === "/api/history" && req.method === "GET") {
      const file = projectPath(loadSettings());
      return send(res, 200, { dir: historyDir(file), items: listSnaps(file).map(x => {
        const pr = parseProject(snapText(file, x.id) || "");
        return pr && { ...x, scenes: pr.scenes.length, lines: pr.scenes.reduce((n, q) => n + (q.lines || []).length, 0) };
      }).filter(Boolean) });
    }
    if (p === "/api/history-get") {
      const pr = parseProject(snapText(projectPath(loadSettings()), url.searchParams.get("id")) || "");
      return pr ? send(res, 200, { project: pr }) : send(res, 404, { error: "Снимок не найден или не читается." });
    }
    if (p === "/api/history-add" && req.method === "POST") {
      const b = await readBody(req), s = loadSettings();
      if (b.only) { // только положить в историю, сам проект не трогаем (версия из другой вкладки)
        const file = projectPath(s);
        sameFile(b, file);
        return isProject(b.project) ? send(res, 200, { id: addSnap(file, JSON.stringify(b.project, null, 2), "other") }) : send(res, 400, { error: "Пришёл не проект." });
      }
      const r = saveProject(s, b);
      const id = addSnap(r.file, readProjectText(r.file), b.kind === "restore" ? "restore" : "manual", b.note);
      return send(res, 200, { ...r, id });
    }
    if (p === "/api/history-delete" && req.method === "POST") {
      const b = await readBody(req), file = projectPath(loadSettings());
      if (!SNAP_RE.test(String(b.id || ""))) return send(res, 400, { error: "Снимок не найден." });
      fs.rmSync(path.join(historyDir(file), b.id), { force: true });
      return send(res, 200, { ok: true });
    }
    if (p === "/api/assets") {
      return send(res, 200, listAssets(checkSettings(loadSettings()).gameDir));
    }
    if (p === "/api/asset") {
      const gameDir = checkSettings(loadSettings()).gameDir;
      if (!gameDir) return send(res, 404, "no project", "text/plain");
      const full = path.resolve(gameDir, url.searchParams.get("rel") || "");
      if (!full.startsWith(path.resolve(gameDir) + path.sep)) return send(res, 403, "forbidden", "text/plain");
      if (!fs.existsSync(full)) return send(res, 404, "not found", "text/plain");
      const type = MIME[path.extname(full).toLowerCase()] || "application/octet-stream";
      if (VIDEO_EXT.includes(path.extname(full).toLowerCase())) return sendVideo(req, res, full, type);
      return send(res, 200, fs.readFileSync(full), type);
    }
    if (p === "/api/preview" && req.method === "POST") {
      const b = await readBody(req);
      return send(res, 200, generate(b.project));
    }
    if (p === "/api/generate" && req.method === "POST") {
      const b = await readBody(req);
      const s = loadSettings();
      const saved = saveProject(s, b);
      const { gen, conflicts } = writeScript(s, b.project);
      return send(res, 200, { ...gen, conflicts, rev: saved.rev });
    }
    if (p === "/api/run" && req.method === "POST") {
      const b = await readBody(req);
      const s = loadSettings();
      const st = checkSettings(s);
      if (!st.renpyOk || !st.projectOk) return send(res, 400, { error: st.notes.join(" ") });
      const { rev } = saveProject(s, b, "run");
      let prepared = [];
      try { prepared = prepareProject(s); } catch (e) { console.error("Подготовка проекта:", e.message); }
      // тестовый запуск: в скрипт попадают свои стартовые значения и отладочная панель (только в этот запуск)
      const { gen, conflicts } = writeScript(s, b.test ? { ...b.project, _test: b.test } : b.project);
      if (conflicts.length) return send(res, 409, { error: "conflict", conflicts, warnings: gen.warnings, rev });
      const args = [s.projectDir];
      if (b.test && gen.sceneLine.__test) args.push("--warp", `${OUT_FILE}:${gen.sceneLine.__test}`);
      else if (b.sceneId && gen.sceneLine[b.sceneId]) args.push("--warp", `${OUT_FILE}:${gen.sceneLine[b.sceneId]}`);
      lastRunAt = Date.now();
      const child = renpySpawn(s, args, { detached: true, stdio: "ignore" });
      child.on("error", e => console.error("Ren'Py:", e.message));
      child.unref();
      return send(res, 200, { ok: true, args, warnings: gen.warnings, prepared, rev });
    }
    if (p === "/api/build" && req.method === "POST") {
      const b = await readBody(req);
      const s = loadSettings(), st = checkSettings(s);
      if (!st.renpyOk || !st.projectOk) return send(res, 400, { error: st.notes.join(" ") });
      if (build.running) return send(res, 409, { error: "Сборка уже идёт." });
      const pkgs = (b.packages || ["pc"]).filter(x => BUILD_PACKAGES[x]);
      if (pkgs.includes("android")) { const why = androidReady(s); if (why) return send(res, 400, { error: why }); }
      if (!pkgs.length) return send(res, 400, { error: "Не выбрано, для чего собирать." });
      if (!fs.existsSync(path.join(launcherDir(s), "game"))) return send(res, 400, { error: "Рядом с renpy.exe нет папки launcher — сборка возможна только из полного Ren'Py SDK." });
      const { rev } = saveProject(s, b, "build");
      let prepared = [];
      try { prepared = prepareProject(s); }
      catch (e) { return send(res, 500, { error: "Не удалось подготовить проект к сборке: " + e.message }); }
      const { conflicts } = writeScript(s, b.project);
      if (conflicts.length) return send(res, 409, { error: "conflict", conflicts, rev });
      startBuild(s, pkgs, (b.project || {}).game || {});
      return send(res, 200, { ok: true, dest: build.dest, prepared, rev });
    }
    if (p === "/api/build-status") {
      const { log, ...rest } = build;
      const s0 = loadSettings();
      return send(res, 200, { ...rest, dest: build.dest || distsDir(s0), androidMissing: s0.renpyPath ? androidReady(s0) : null });
    }
    if (p === "/api/open-folder" && req.method === "POST") {
      // только папка сборок или папка проекта — не произвольный путь
      const b = await readBody(req), s = loadSettings();
      const dir = b.which === "dists" ? distsDir(s) : s.projectDir;
      if (!dir || !fs.existsSync(dir)) return send(res, 404, { error: "Папка не найдена." });
      spawn("explorer.exe", [dir], { detached: true, stdio: "ignore" }).unref();
      return send(res, 200, { ok: true });
    }
    if (p === "/api/launcher" && req.method === "POST") {
      const s = loadSettings(), st = checkSettings(s);
      if (!st.renpyOk) return send(res, 400, { error: st.notes.join(" ") });
      const child = renpySpawn(s, [], { detached: true, stdio: "ignore" }); child.on("error", () => {}); child.unref();
      return send(res, 200, { ok: true });
    }
    if (p === "/api/resolution" && req.method === "POST") {
      const b = await readBody(req);
      const w = Math.round(+b.w), hh = Math.round(+b.h);
      if (!(w >= 320 && w <= 7680 && hh >= 240 && hh <= 4320)) return send(res, 400, { error: "Недопустимое разрешение." });
      try { return send(res, 200, changeResolution(loadSettings(), w, hh)); }
      catch (e) { return send(res, 500, { error: e.message }); }
    }
    if (p === "/api/game-icon" && req.method === "POST") {
      // одна картинка → иконка окна (game/gui/window_icon.png), значок exe собранной игры (icon.ico в корне проекта)
      // и иконка Android (android-icon_foreground/background.png в корне проекта — так их ищет Ren'Py)
      const b = await readBody(req);
      const s = loadSettings(), st = checkSettings(s);
      if (!st.projectOk) return send(res, 400, { error: "Сначала укажите проект Ren'Py в настройках." });
      const png = d => Buffer.from(String(d || "").replace(/^data:[^,]*,/, ""), "base64");
      const sizes = Object.entries(b.sizes || {}).map(([k, v]) => [+k, png(v)]).filter(([k, buf]) => k >= 16 && k <= 256 && buf.length).sort((a, c) => a[0] - c[0]);
      if (!sizes.length || !b.window) return send(res, 400, { error: "Нет картинки иконки." });
      const files = { [path.join(st.gameDir, "gui", "window_icon.png")]: png(b.window), [path.join(s.projectDir, "icon.ico")]: makeIco(sizes) };
      if (b.androidFg) files[path.join(s.projectDir, "android-icon_foreground.png")] = png(b.androidFg);
      if (b.androidBg) files[path.join(s.projectDir, "android-icon_background.png")] = png(b.androidBg);
      const backup = path.join(s.projectDir, "vne_backup", "icons_" + new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
      for (const [f, buf] of Object.entries(files)) {
        if (fs.existsSync(f)) { fs.mkdirSync(backup, { recursive: true }); fs.copyFileSync(f, path.join(backup, path.basename(f))); }
        fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf);
      }
      return send(res, 200, { ok: true, window: "gui/window_icon.png" });
    }
    if (p === "/api/errors") {
      return send(res, 200, { errors: readErrors(loadSettings()) });
    }
    if (p === "/api/lint" && req.method === "POST") {
      const b = await readBody(req);
      const s = loadSettings();
      const st = checkSettings(s);
      if (!st.renpyOk || !st.projectOk) return send(res, 400, { error: st.notes.join(" ") });
      sameFile(b, projectPath(s)); // страница уже сохранила проект — здесь только скрипт и проверка
      writeScript(s, b.project);
      return send(res, 200, await runLint(s));
    }
    if (p === "/api/fix-conflicts" && req.method === "POST") {
      const b = await readBody(req);
      const gameDir = checkSettings(loadSettings()).gameDir;
      if (!gameDir) return send(res, 400, { error: "Нет проекта." });
      const done = [];
      for (const rel of findStartConflicts(gameDir)) {
        if (!(b.files || []).includes(rel)) continue;
        const full = path.join(gameDir, rel);
        fs.renameSync(full, full + ".bak");
        try { fs.unlinkSync(full + "c"); } catch {} // устаревший .rpyc
        done.push(rel);
      }
      return send(res, 200, { renamed: done });
    }

    // ---- работа с картинками проекта (конструктор персонажа и карт) ----
    if (p === "/api/upload" && req.method === "POST") {
      const b = await readBody(req);
      const gameDir = checkSettings(loadSettings()).gameDir;
      if (!gameDir) return send(res, 400, { error: "Сначала укажите проект Ren'Py в настройках." });
      const full = safeGamePath(gameDir, b.rel);
      const ext = full && path.extname(full).toLowerCase();
      if (!full || ![...IMG_EXT, ...AUDIO_EXT, ...FONT_EXT].includes(ext))
        return send(res, 400, { error: "Недопустимый путь или тип файла." });
      if (fs.existsSync(full) && !b.overwrite) return send(res, 409, { error: "Файл уже существует: " + b.rel });
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, Buffer.from(String(b.data || "").replace(/^data:[^,]*,/, ""), "base64"));
      return send(res, 200, { rel: b.rel });
    }
    if (p === "/api/upload-video" && req.method === "POST") {
      const gameDir = checkSettings(loadSettings()).gameDir;
      if (!gameDir) return send(res, 400, { error: "Сначала укажите проект Ren'Py в настройках." });
      const rel = url.searchParams.get("rel") || "", full = safeGamePath(gameDir, rel);
      if (!full || !VIDEO_EXT.includes(path.extname(full).toLowerCase())) return send(res, 400, { error: "Недопустимый путь или тип файла." });
      if (fs.existsSync(full) && url.searchParams.get("overwrite") !== "1") return send(res, 409, { error: "Файл уже существует: " + rel });
      await saveStream(req, full);
      return send(res, 200, { rel });
    }
    if (p === "/api/rename-asset" && req.method === "POST") {
      const b = await readBody(req);
      const gameDir = checkSettings(loadSettings()).gameDir;
      const from = gameDir && safeGamePath(gameDir, b.from), to = gameDir && safeGamePath(gameDir, b.to);
      if (!from || !to || !fs.existsSync(from)) return send(res, 400, { error: "Файл не найден." });
      if (fs.existsSync(to)) return send(res, 409, { error: "Файл уже существует: " + b.to });
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.renameSync(from, to);
      return send(res, 200, { rel: b.to });
    }
    if (p === "/api/copy-asset" && req.method === "POST") {
      const b = await readBody(req);
      const gameDir = checkSettings(loadSettings()).gameDir;
      const from = gameDir && safeGamePath(gameDir, b.from), to = gameDir && safeGamePath(gameDir, b.to);
      if (!from || !to || !fs.existsSync(from)) return send(res, 400, { error: "Файл не найден." });
      if (fs.existsSync(to)) return send(res, 409, { error: "Файл уже существует: " + b.to });
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
      return send(res, 200, { rel: b.to });
    }
    if (p === "/api/trash-asset" && req.method === "POST") {
      // не удаляем, а переносим из game/ в <проект>/vne_trash — Ren'Py туда не смотрит
      const b = await readBody(req);
      const s = loadSettings(), gameDir = checkSettings(s).gameDir;
      const from = gameDir && safeGamePath(gameDir, b.rel);
      if (!from || !fs.existsSync(from)) return send(res, 400, { error: "Файл не найден." });
      const trash = path.join(s.projectDir, "vne_trash");
      fs.mkdirSync(trash, { recursive: true });
      const to = path.join(trash, Date.now() + "_" + path.basename(from));
      fs.renameSync(from, to);
      return send(res, 200, { trashed: to });
    }

    // ---- системное окно выбора файла или папки (Windows) ----
    if (p === "/api/pick" && req.method === "POST") {
      const b = await readBody(req);
      if (process.platform !== "win32") return send(res, 400, { error: "Окно выбора есть только в Windows — впишите путь вручную." });
      return send(res, 200, await pickPath(b.kind === "file" ? "file" : "folder", String(b.title || ""), String(b.start || "")));
    }

    // ---- новый проект Ren'Py из шаблона SDK (как «Создать проект» в лаунчере) ----
    if (p === "/api/create-project" && req.method === "POST") {
      const b = await readBody(req);
      const s = loadSettings();
      if (!checkSettings(s).renpyOk) return send(res, 400, { error: "Сначала укажите путь к Ren'Py." });
      const name = String(b.name || "").trim();
      if (!name || /[<>:"/\\|?*]/.test(name)) return send(res, 400, { error: "Недопустимое имя проекта." });
      const sdk = path.dirname(s.renpyPath);
      if (!fs.existsSync(path.join(launcherDir(s), "game"))) return send(res, 400, { error: "Рядом с renpy.exe нет папки launcher — нужен полный Ren'Py SDK." });
      const parent = String(b.parentDir || "").trim() || sdk;
      const dest = path.join(parent, name);
      if (fs.existsSync(dest)) return send(res, 409, { error: "Папка уже существует: " + dest });
      const W = Math.round(+b.w) || 1920, H = Math.round(+b.h) || 1080;
      const r = runGenerateGui(s, dest, W, H, ["--start", "--language", "russian"]);
      if (!fs.existsSync(path.join(dest, "game", "gui.rpy")))
        return send(res, 500, { error: "Ren'Py не смог создать проект: " + ((r.stderr || r.stdout || "").trim().slice(-600) || "код " + r.status) });
      // шаблонный script.rpy объявляет label start — сюжет пишет редактор
      fs.rmSync(path.join(dest, "game", "script.rpy"), { force: true });
      const opt = path.join(dest, "game", "options.rpy");
      if (fs.existsSync(opt)) {
        const TR = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"h",ц:"ts",ч:"ch",ш:"sh",щ:"sch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
        const ascii = name.replace(/[А-ЯЁа-яё]/g, c => { const t = TR[c.toLowerCase()]; return c === c.toLowerCase() ? t : t.charAt(0).toUpperCase() + t.slice(1); })
          .replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "game";
        let t = fs.readFileSync(opt, "utf8");
        t = t.replace(/^define config\.name = .*$/m, `define config.name = _(${JSON.stringify(name)})`)
             .replace(/^define build\.name = .*$/m, `define build.name = ${JSON.stringify(ascii)}`)
             .replace(/^define config\.save_directory = .*$/m, `define config.save_directory = ${JSON.stringify(ascii + "-" + Date.now())}`);
        fs.writeFileSync(opt, t, "utf8");
      }
      fs.mkdirSync(path.join(dest, "game", "images"), { recursive: true });
      fs.mkdirSync(path.join(dest, "game", "audio"), { recursive: true });
      try { ensureGuiImages(s, dest); } catch (e) { console.error(e.message); }
      // без галочки «перенести текущие сцены» — сразу кладём чистый проект редактора
      if (!b.carry) fs.writeFileSync(path.join(dest, PROJECT_FILE_NAME), JSON.stringify(blankProject(name), null, 2));
      return send(res, 200, { projectDir: dest });
    }

    if (p === "/gen.js") return send(res, 200, staticFile("gen.js"), MIME[".js"]);

    // статика
    const rel = path.posix.normalize(p === "/" ? "/index.html" : p).replace(/^\/+/, "");
    if (rel.startsWith("..") || rel.includes("\0")) return send(res, 403, "forbidden", "text/plain");
    const body = staticFile("public/" + rel);
    if (!body) return send(res, 404, "not found", "text/plain");
    send(res, 200, body, MIME[path.extname(rel)] || "application/octet-stream");
  } catch (e) {
    if (e instanceof SaveConflict) return send(res, 409, { error: e.message, saveConflict: e.kind, file: e.file });
    console.error(e);
    send(res, 500, { error: e.message });
  }
});

// ---------- обновления через GitHub Releases ----------
const verNum = v => String(v || "").replace(/^v/i, "").split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
let updateCache = null;
async function checkUpdate(force) {
  if (updateCache && !force && Date.now() - updateCache.at < 600e3) return updateCache.data;
  let data;
  try {
    const r = await fetch(UPDATE_API, { headers: { "User-Agent": "BluePy-updater", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(6000) });
    if (r.status === 404) data = { current: APP_VERSION, update: false, note: "Релизов пока нет." };
    else if (!r.ok) throw new Error("GitHub ответил " + r.status);
    else {
      const rel = await r.json();
      const asset = (rel.assets || []).find(a => /\.exe$/i.test(a.name));
      data = { current: APP_VERSION, latest: String(rel.tag_name || "").replace(/^v/i, ""), notes: String(rel.body || "").slice(0, 2000),
        page: rel.html_url, update: !!asset && newer(rel.tag_name, APP_VERSION), url: asset && asset.browser_download_url, size: asset && asset.size, canApply: !!SEA };
    }
  } catch (e) { data = { current: APP_VERSION, update: false, error: "Не удалось проверить обновления: " + e.message }; }
  updateCache = { at: Date.now(), data };
  return data;
}
async function applyUpdate(u) {
  const exe = process.execPath, dir = path.dirname(exe), name = path.basename(exe);
  const tmp = path.join(dir, name.replace(/\.exe$/i, "") + ".new.exe");
  const r = await fetch(u.url, { headers: { "User-Agent": "BluePy-updater" }, redirect: "follow", signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error("GitHub ответил " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (u.size && buf.length !== u.size) throw new Error("файл скачался не полностью");
  if (buf.slice(0, 2).toString() !== "MZ") throw new Error("скачанный файл — не программа Windows");
  fs.writeFileSync(tmp, buf);
  // Скрипт PowerShell: ждёт, пока этот процесс закроется, меняет exe и запускает новую версию.
  // Старую оставляет рядом как .old.exe; если замена не удалась — возвращает её на место.
  const q = v => "'" + String(v).replace(/'/g, "''") + "'";
  const base = name.replace(/\.exe$/i, ""), ps1 = path.join(dir, "bluepy-update.ps1");
  fs.writeFileSync(ps1, "\ufeff" + [
    `Set-Location -LiteralPath ${q(dir)}`,
    `try { Wait-Process -Id ${process.pid} -Timeout 60 -ErrorAction Stop } catch {}`,
    "Start-Sleep -Milliseconds 500",
    "try {",
    `  Remove-Item -LiteralPath ${q(base + ".old.exe")} -Force -ErrorAction SilentlyContinue`,
    `  Move-Item -LiteralPath ${q(name)} -Destination ${q(base + ".old.exe")} -Force -ErrorAction Stop`,
    `  Move-Item -LiteralPath ${q(path.basename(tmp))} -Destination ${q(name)} -Force -ErrorAction Stop`,
    "} catch {",
    `  if (-not (Test-Path -LiteralPath ${q(name)})) { Move-Item -LiteralPath ${q(base + ".old.exe")} -Destination ${q(name)} -Force }`,
    "}",
    `Start-Process -FilePath ${q(path.join(dir, name))} -WorkingDirectory ${q(dir)}`,
    "Remove-Item -LiteralPath $PSCommandPath -Force",
  ].join("\r\n"), "utf8");
  // через start: PowerShell получает свою (свёрнутую и сразу скрытую) консоль — без неё он не запускается
  spawn("cmd.exe", ["/c", "start", "", "/min", "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", ps1],
    { detached: true, stdio: "ignore", windowsHide: true, env: { ...process.env, VNE_NO_BROWSER: "1" } }).unref();
}

const URL_ = `http://localhost:${PORT}`;
const openBrowser = () => { if (SEA && !process.env.VNE_NO_BROWSER) spawn("cmd", ["/c", "start", "", URL_], { detached: true, stdio: "ignore", windowsHide: true }).unref(); };
server.on("error", e => {
  // редактор уже запущен (второй двойной клик по exe) — просто открываем его в браузере
  if (e.code === "EADDRINUSE") { console.log(`Редактор уже запущен: ${URL_}`); openBrowser(); setTimeout(() => process.exit(0), 1500); }
  else { console.error(e); }
});
server.listen(PORT, "127.0.0.1", () => {
  console.log(`BluePy — визуальный редактор Ren'Py: ${URL_}`);
  if (SEA) console.log("Не закрывайте это окно, пока работаете в редакторе. Закрыли окно — редактор выключился.");
  openBrowser();
  listenKeys();
});
// закрыли вкладку — Enter в этом окне откроет редактор снова
function listenKeys() {
  if (!SEA || !process.stdin.isTTY) return;
  console.log("");
  console.log("Закрыли вкладку браузера? Нажмите Enter в этом окне — редактор откроется снова.");
  try { process.stdin.setRawMode(true); } catch { return; }
  process.stdin.resume();
  process.stdin.on("data", d => {
    const k = d.toString();
    if (k.includes("\u0003")) process.exit(0); // Ctrl+C
    if (/[\r\n ]/.test(k) || /^[oOщЩ]$/.test(k)) {
      console.log(`Открываю ${URL_} …`);
      if (!process.env.VNE_NO_BROWSER) spawn("cmd", ["/c", "start", "", URL_], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    }
  });
}
