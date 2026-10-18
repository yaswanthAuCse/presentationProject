import { useState, useEffect } from "react";
import {
  BrowserRouter, Routes, Route, Navigate, Link, useNavigate,
} from "react-router-dom";

const API = "http://localhost:3000";

async function api(path, method = "GET", body) {
  const token = localStorage.getItem("token");
  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

function getUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

// ---------- Login page (used for both user and admin) ----------
function LoginForm({ adminMode, onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const navigate = useNavigate();

  async function login() {
    const data = await api("/login", "POST", { username, password });
    if (!data.token) return setMsg(data.error);
    if (adminMode && data.user.role !== "admin") {
      return setMsg("This account is not an admin.");
    }
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    onLogin(data.user);
    navigate(adminMode ? "/admin" : "/tasks");
  }

  async function register() {
    const data = await api("/register", "POST", { username, password });
    setMsg(data.message || data.error);
  }

  return (
    <div className="card narrow">
      <h2>{adminMode ? "Admin Login" : "TaskFlow Login"}</h2>
      <input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="row">
        <button onClick={login}>{adminMode ? "Login as Admin" : "Login"}</button>
        {!adminMode && <button className="ghost" onClick={register}>Register</button>}
      </div>
      <p className="msg">{msg}</p>
      <div className="divider">or</div>
      {adminMode ? (
        <Link to="/"><button className="ghost" style={{ width: "100%" }}>← Back to user login</button></Link>
      ) : (
        <Link to="/admin-login"><button className="ghost" style={{ width: "100%" }}>Admin Login →</button></Link>
      )}
    </div>
  );
}

// ---------- Navbar ----------
function Navbar({ user, onLogout }) {
  return (
    <div className="navbar">
      <span className="brand">TaskFlow</span>
      <Link to="/tasks">My Tasks</Link>
      {user.role === "admin" && <Link to="/admin">Admin</Link>}
      <span>{user.username}</span>
      <span className={"badge " + user.role}>{user.role}</span>
      <button className="ghost small" onClick={onLogout}>Logout</button>
    </div>
  );
}

// ---------- Tasks page ----------
function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  async function load() {
    const data = await api("/tasks?q=" + q);
    if (Array.isArray(data)) setTasks(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function addTask() {
    if (!title) return;
    await api("/tasks", "POST", { title, description });
    setTitle("");
    setDescription("");
    load();
  }

  async function toggleDone(t) {
    await api("/tasks/" + t.id, "PUT", { title: t.title, description: t.description, done: !t.done });
    load();
  }

  async function editTask(t) {
    const newTitle = prompt("New title:", t.title);
    if (!newTitle) return;
    await api("/tasks/" + t.id, "PUT", { title: newTitle, description: t.description, done: t.done });
    load();
  }

  async function removeTask(id) {
    await api("/tasks/" + id, "DELETE");
    load();
  }

  return (
    <div className="page">
      <div className="card">
        <h2>My Tasks</h2>
        <div className="row">
          <input placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} />
          <button onClick={load}>Search</button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Add a task</h3>
        <div className="stack">
          <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
          <button onClick={addTask}>Add Task</button>
        </div>

        {tasks.length === 0 && <p className="empty">No tasks yet.</p>}
        {tasks.map((t) => (
          <div key={t.id} className={"task " + (t.done ? "done" : "")}>
            <input type="checkbox" checked={!!t.done} onChange={() => toggleDone(t)} />
            <div className="info">
              <div className="title"><b>{t.title}</b></div>
              <div className="desc">{t.description}</div>
            </div>
            <button className="ghost small" onClick={() => editTask(t)}>Edit</button>
            <button className="danger small" onClick={() => removeTask(t.id)}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- Admin page ----------
function Admin() {
  const [users, setUsers] = useState([]);

  async function load() {
    const data = await api("/admin/users");
    if (Array.isArray(data)) setUsers(data);
  }

  useEffect(() => {
    load();
  }, []);

  async function removeUser(id) {
    await api("/admin/users/" + id, "DELETE");
    load();
  }

  return (
    <div className="page">
      <div className="card">
        <h2>Admin: Users</h2>
        <table>
          <thead>
            <tr><th>ID</th><th>Username</th><th>Role</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>{u.username}</td>
                <td><span className={"badge " + u.role}>{u.role}</span></td>
                <td><button className="danger small" onClick={() => removeUser(u.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- Route guard (frontend only) ----------
function Protected({ user, adminOnly, children }) {
  if (!user) return <Navigate to="/" replace />;
  if (adminOnly && user.role !== "admin") return <Navigate to="/tasks" replace />;
  return children;
}

// ---------- App ----------
function AppRoutes() {
  const [user, setUser] = useState(getUser());
  const navigate = useNavigate();

  async function logout() {
    await api("/logout", "POST");
    localStorage.clear();
    setUser(null);
    navigate("/");
  }

  return (
    <>
      {user && <Navbar user={user} onLogout={logout} />}
      <Routes>
        <Route path="/" element={user ? <Navigate to="/tasks" replace /> : <LoginForm onLogin={setUser} />} />
        <Route path="/admin-login" element={<LoginForm adminMode onLogin={setUser} />} />
        <Route path="/tasks" element={<Protected user={user}><Tasks /></Protected>} />
        <Route path="/admin" element={<Protected user={user} adminOnly><Admin /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}