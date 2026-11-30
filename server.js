const express = require("express");
const session = require("express-session");
const multer = require("multer");
const fs = require("fs");
const path = require("path");

const app = express();
app.set("trust proxy", 1);

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "change-this-password";
const DATA_DIR = process.env.DATA_DIR || __dirname;
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DATA_FILE = path.join(DATA_DIR, "data.json");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) {
  fs.writeFileSync(DATA_FILE, JSON.stringify({ media: [], posts: [] }, null, 2));
}
const readData = () => JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
const writeData = data => fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));

app.use(express.json({ limit: "1mb" }));
app.use(session({
  secret: process.env.SESSION_SECRET || "replace-this-session-secret",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use("/uploads", express.static(UPLOAD_DIR));
app.use(express.static(path.join(__dirname, "public")));

const allowed = (req, file, cb) => {
  const ok = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(file.mimetype);
  cb(ok ? null : new Error("Разрешены изображения JPG/PNG/WEBP/GIF и видео MP4/WEBM/MOV"), ok);
};
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOAD_DIR),
  filename: (_, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, "");
    cb(null, Date.now() + "-" + Math.random().toString(36).slice(2, 9) + ext);
  }
});
const upload = multer({ storage, fileFilter: allowed, limits: { fileSize: 200 * 1024 * 1024 } });
const adminOnly = (req, res, next) => req.session.isAdmin ? next() : res.status(401).json({ error: "Нужен вход администратора" });

app.get("/api/data", (_, res) => {
  const d = readData();
  res.json({ media: d.media, posts: d.posts });
});
app.get("/api/session", (req, res) => res.json({ isAdmin: !!req.session.isAdmin }));
app.post("/api/login", (req, res) => {
  if (req.body.password !== ADMIN_PASSWORD) return res.status(401).json({ error: "Неверный пароль" });
  req.session.isAdmin = true;
  res.json({ ok: true });
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.post("/api/posts", adminOnly, (req, res) => {
  const { type, title, body } = req.body || {};
  if (!["plan", "news"].includes(type) || !String(title || "").trim() || !String(body || "").trim())
    return res.status(400).json({ error: "Заполните заголовок и текст" });
  const d = readData();
  const post = { id: Date.now().toString(), type, title: String(title).trim().slice(0, 120), body: String(body).trim().slice(0, 5000), createdAt: new Date().toISOString() };
  d.posts.unshift(post); writeData(d); res.json(post);
});
app.delete("/api/posts/:id", adminOnly, (req, res) => {
  const d = readData(); d.posts = d.posts.filter(p => p.id !== req.params.id); writeData(d); res.json({ ok: true });
});
app.post("/api/media", adminOnly, upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Выберите файл" });
  const d = readData();
  const item = { id: Date.now().toString(), kind: req.file.mimetype.startsWith("video/") ? "video" : "image",
    title: String(req.body.title || "").trim().slice(0, 120), url: "/uploads/" + req.file.filename, createdAt: new Date().toISOString() };
  d.media.unshift(item); writeData(d); res.json(item);
});
app.delete("/api/media/:id", adminOnly, (req, res) => {
  const d = readData(); const item = d.media.find(x => x.id === req.params.id);
  if (item) { const filename = path.basename(item.url); const p = path.join(UPLOAD_DIR, filename); if (fs.existsSync(p)) fs.unlinkSync(p); }
  d.media = d.media.filter(x => x.id !== req.params.id); writeData(d); res.json({ ok: true });
});
app.use((err, req, res, next) => res.status(400).json({ error: err.message || "Ошибка загрузки" }));
app.listen(PORT, () => console.log(`GORKIERO запущен на порту ${PORT}`));
