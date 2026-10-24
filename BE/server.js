require("dotenv").config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");
const app = express();

app.use(helmet());
app.disable("x-powered-by");
app.use(cors());
app.use(express.json());

const db = new Database("taskflow.db");
const SECRET = process.env.JWT_SECRET;

// ---------- Create tables ----------
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'user'
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    done INTEGER DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`);

const adminExists = db
  .prepare("SELECT * FROM users WHERE role = 'admin'")
  .get();
if (!adminExists) {
  db.prepare(
    "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
  ).run("admin", "admin123", "admin");
}

// ---------- Middleware ----------
function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: "No token" });
  const token = header.split(" ")[1];
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid token" });
  }
}

function adminOnly(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admins only" });
  }
  next();
}

// ---------- Auth routes ----------
app.post("/register", (req, res) => {
  const { username, password, role } = req.body;
  try {
    db.prepare(
      "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
    ).run(username, password, role || "user");
    res.json({ message: "Registered" });
  } catch (err) {
    res.status(400).json({ error: "Username already taken" });
  }
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;
  // FIXED: parameterized query instead of string concatenation
  const query = "SELECT * FROM users WHERE username = ? AND password = ?";
  try {
    const user = db.prepare(query).get(username, password);
    if (!user)
      return res.status(401).json({ error: "Wrong username or password" });
    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      SECRET,
    );
    res.json({
      token,
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (err) {
    res.status(500).json({ error: "Login failed" });
  }
});

app.post("/logout", (req, res) => {
  res.json({ message: "Logged out" });
});

// ---------- Task routes ----------
app.get("/tasks", auth, (req, res) => {
  const q = req.query.q || "";
  // FIXED: parameterized query
  const query = "SELECT * FROM tasks WHERE user_id = ? AND title LIKE ?";
  try {
    res.json(db.prepare(query).all(req.user.id, `%${q}%`));
  } catch (err) {
    res.status(500).json({ error: "Could not fetch tasks" });
  }
});

app.post("/tasks", auth, (req, res) => {
  const { title, description } = req.body;
  const result = db
    .prepare("INSERT INTO tasks (user_id, title, description) VALUES (?, ?, ?)")
    .run(req.user.id, title, description);
  res.json({ id: result.lastInsertRowid, title, description, done: 0 });
});

app.put("/tasks/:id", auth, (req, res) => {
  const { title, description, done } = req.body;
  // FIXED: ownership check (IDOR fix)
  const task = db
    .prepare("SELECT * FROM tasks WHERE id = ?")
    .get(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.user_id !== req.user.id) {
    return res.status(403).json({ error: "Not your task" });
  }
  db.prepare(
    "UPDATE tasks SET title = ?, description = ?, done = ? WHERE id = ?",
  ).run(title, description, done ? 1 : 0, req.params.id);
  res.json({ message: "Updated" });
});

app.delete("/tasks/:id", auth, (req, res) => {
  // FIXED: ownership check (IDOR fix)
  const task = db
    .prepare("SELECT * FROM tasks WHERE id = ?")
    .get(req.params.id);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (task.user_id !== req.user.id) {
    return res.status(403).json({ error: "Not your task" });
  }
  db.prepare("DELETE FROM tasks WHERE id = ?").run(req.params.id);
  res.json({ message: "Deleted" });
});

// ---------- Admin routes ----------
app.get("/admin/users", auth, adminOnly, (req, res) => {
  res.json(db.prepare("SELECT * FROM users").all());
});

app.delete("/admin/users/:id", auth, adminOnly, (req, res) => {
  db.prepare("DELETE FROM tasks WHERE user_id = ?").run(req.params.id);
  db.prepare("DELETE FROM users WHERE id = ?").run(req.params.id);
  res.json({ message: "User deleted" });
});

app.listen(3000, () => console.log("Server running on http://localhost:3000"));
