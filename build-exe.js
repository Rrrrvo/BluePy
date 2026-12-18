// Сборка редактора в один файл dist/BluePy.exe (Node.js Single Executable Application).
// Запуск: node build-exe.js   (нужен Node 20+ и интернет один раз — для утилиты postject из npm)
// В exe попадают: сам Node, server.js + gen.js и всё из public/. Настройки и проекты лежат рядом с exe.
const fs = require("fs"), path = require("path");
const { execFileSync } = require("child_process");

const ROOT = __dirname, DIST = path.join(ROOT, "dist");
// версия берётся из server.js (APP_VERSION) — она же тег релиза на GitHub: v1.0.0
const VERSION = (fs.readFileSync(path.join(ROOT, "server.js"), "utf8").match(/const APP_VERSION = "([\d.]+)"/) || [])[1] || "0.0.0";
// BLUEPY_OUT — другая папка для exe (если dist/BluePy.exe сейчас запущен и его нельзя перезаписать)
const OUT = process.env.BLUEPY_OUT ? path.resolve(process.env.BLUEPY_OUT) : DIST;
fs.mkdirSync(OUT, { recursive: true });
const EXE = path.join(OUT, process.platform === "win32" ? "BluePy.exe" : "bluepy");
fs.mkdirSync(DIST, { recursive: true });

// 1. один js-файл: gen.js встраивается вместо require("./gen")
const gen = fs.readFileSync(path.join(ROOT, "gen.js"), "utf8");
let server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");
const marker = 'require("./gen")';
if (!server.includes(marker)) throw new Error("В server.js не найден " + marker);
server = server.replace(marker, () => `(function () { const module = { exports: {} }; const exports = module.exports;\n${gen}\nreturn module.exports; })()`);
fs.writeFileSync(path.join(DIST, "sea-main.js"), server);

// 2. интерфейс — как ресурсы внутри exe
const assets = { "gen.js": path.join(ROOT, "gen.js") };
(function walk(dir, rel) {
  for (const f of fs.readdirSync(dir)) {
    const full = path.join(dir, f), r = rel + "/" + f;
    if (fs.statSync(full).isDirectory()) walk(full, r); else assets[r] = full;
  }
})(path.join(ROOT, "public"), "public");
fs.writeFileSync(path.join(DIST, "sea-config.json"), JSON.stringify({
  main: path.join(DIST, "sea-main.js"), output: path.join(DIST, "sea-prep.blob"),
  disableExperimentalSEAWarning: true, useCodeCache: false, assets,
}, null, 2));
console.log(`Ресурсов интерфейса: ${Object.keys(assets).length}`);

// 3. утилиты сборки (один раз, в .build-tools): postject — внедрение, rcedit — иконка и описание exe
const TOOLS = path.join(ROOT, ".build-tools");
const need = ["postject", "rcedit"].filter(m => !fs.existsSync(path.join(TOOLS, "node_modules", m)));
if (need.length) {
  console.log("Скачиваю утилиты сборки: " + need.join(", "));
  fs.mkdirSync(TOOLS, { recursive: true });
  require("child_process").execSync(`npm install --prefix "${TOOLS}" --no-save --no-audit --no-fund postject rcedit`, { stdio: "inherit" });
}
const tool = m => require(require.resolve(m, { paths: [path.join(TOOLS, "node_modules")] }));

// 4. blob → копия node.exe → иконка → внедрение
execFileSync(process.execPath, ["--experimental-sea-config", path.join(DIST, "sea-config.json")], { stdio: "inherit" });
try { fs.copyFileSync(process.execPath, EXE); }
catch (e) {
  if (e.code === "EBUSY" || e.code === "EPERM") { console.error(`\n${EXE} сейчас запущен. Закройте окно редактора и запустите сборку ещё раз.`); process.exit(1); }
  throw e;
}
(async () => {
  const ICON = path.join(ROOT, "assets", "icon.ico");
  if (process.platform === "win32") {
    const rcedit = tool("rcedit"); const fn = rcedit.rcedit || rcedit.default || rcedit;
    await fn(EXE, {
      icon: fs.existsSync(ICON) ? ICON : undefined,
      "version-string": { ProductName: "BluePy", FileDescription: "BluePy — визуальный редактор Ren'Py", CompanyName: "", OriginalFilename: "BluePy.exe", InternalName: "BluePy" },
      "file-version": VERSION, "product-version": VERSION,
    });
    console.log("Иконка и описание exe установлены");
  }
  const postject = tool("postject");
  await postject.inject(EXE, "NODE_SEA_BLOB", fs.readFileSync(path.join(DIST, "sea-prep.blob")),
    { sentinelFuse: "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2" });
// инструкция — ещё и отдельным файлом рядом с exe
// (иконка встраивается прямо в файл, чтобы он открывался сам по себе)
const ico = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "public", "favicon.png")).toString("base64");
fs.writeFileSync(path.join(OUT, "Инструкция.html"),
  fs.readFileSync(path.join(ROOT, "public", "help.html"), "utf8").replace(/(href|src)="(?:favicon|icon)\.png"/g, `$1="${ico}"`));
for (const f of ["sea-main.js", "sea-config.json", "sea-prep.blob"]) fs.rmSync(path.join(DIST, f), { force: true });
console.log(`\nГотово (версия ${VERSION}): ${EXE} (${(fs.statSync(EXE).size / 1048576).toFixed(0)} МБ)`);
})().catch(e => { console.error(e); process.exit(1); });
