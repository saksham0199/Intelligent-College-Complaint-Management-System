const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const app = $("#app");

let state = {
  page: "landing",
  theme: localStorage.getItem("campuscare-theme") || "dark",
  user: null,
  options: null,
  dashboard: null,
  authError: null,
};

function icon(name) {
  return ({home:"⌂",dashboard:"▦",complaints:"▤",submit:"+",track:"◎",ai:"✦",
    notifications:"♢",profile:"◉",admin:"⌘",analytics:"◔",students:"♙",
    announcements:"◆",logout:"↗",search:"⌕",download:"↓"})[name] || "•";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char =>
    ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" })[char]);
}

function toast(message, type = "") {
  const el = $("#toast");
  el.textContent = message;
  el.className = `toast show ${type}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.className = "toast", 2800);
}

async function api(path, options = {}) {
  const config = { credentials: "same-origin", ...options };
  if (config.body && !(config.body instanceof FormData) && !config.headers) {
    config.headers = { "Content-Type": "application/json" };
  }
  const response = await fetch(path, config);
  const data = await response.json().catch(() => ({ error: "The server returned an invalid response." }));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function requireAuthUser(data, flow) {
  const user = data && data.user;
  if (!user || typeof user !== "object" || user.id == null ||
      typeof user.name !== "string" || !user.name.trim()) {
    const action = flow === "register" ? "created" : "authenticated";
    throw new Error(
      `The account was ${action}, but the authentication service returned no user profile. Please sign in again or contact support.`
    );
  }
  if (user.role !== "student" && user.role !== "admin") {
    throw new Error("The account profile has an invalid role. Access was not granted.");
  }
  if (flow === "register" && user.role !== "student") {
    throw new Error("Student registration returned a non-student role. Access was not granted.");
  }
  return user;
}

function statusClass(status) {
  return ({Pending:"pending","In Review":"review","Assigned":"assigned","In Progress":"progress",
    Resolved:"resolved",Rejected:"rejected"})[status] || "pending";
}

function render() {
  document.body.className = state.theme === "light" ? "light" : "";
  if (state.page === "landing") return renderLanding();
  if (state.page === "login" || state.page === "register" || state.page === "forgot") return renderAuth();
  if (!state.user) {
    state.page = "login";
    return render();
  }
  renderShell();
}

function renderLanding() {
  app.innerHTML = `<div class="landing">
    <nav class="landing-nav">
      <button class="brand" id="landingLogo"><span class="brand-mark">CC</span><span>Campus<span>Care</span></span></button>
      <div class="nav-links"><a href="#features">Features</a><a href="#workflow">How it works</a><a href="#about">About</a></div>
      <div class="landing-actions"><button class="btn ghost" id="adminLogin">Admin login</button><button class="btn ghost" id="studentLogin">Student sign in</button><button class="btn primary" id="registerBtn">Register</button></div>
    </nav>
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">INTELLIGENT CAMPUS SUPPORT</div>
        <h1>Your Voice Matters.<br><span>We Make Campus Better.</span></h1>
        <p>Connect students with college administration to resolve campus issues faster, smarter and more transparently.</p>
        <div class="hero-actions"><button class="btn primary large" id="getStarted">Get started <b>→</b></button><button class="btn ghost large" id="exploreBtn">Explore features</button></div>
        <div class="trust"><span>✓ Secure authentication</span><span>✓ Real-time tracking</span><span>✓ AI guidance</span></div>
      </div>
      <div class="hero-visual">
        <div class="preview-card">
          <div class="preview-head"><span class="window-dots">● ● ●</span><span>Complaint overview</span><span>•••</span></div>
          <div class="preview-kpis"><div><small>Total</small><strong>248</strong></div><div><small>Resolved</small><strong>184</strong></div><div><small>Avg. time</small><strong>1.8d</strong></div></div>
          <div class="preview-chart"><span style="height:38%"></span><span style="height:52%"></span><span style="height:44%"></span><span style="height:68%"></span><span style="height:76%"></span><span style="height:59%"></span><span style="height:88%"></span></div>
          <div class="preview-list"><div><i></i><span>Wi-Fi outage in Lab 3</span><b class="mini-status progress">In Progress</b></div><div><i></i><span>Hostel water supply</span><b class="mini-status resolved">Resolved</b></div></div>
        </div>
      </div>
    </section>
    <section class="stats-row"><div><strong>Fast</strong><span>Complaint intake</span></div><div><strong>Clear</strong><span>Status timeline</span></div><div><strong>Secure</strong><span>Student records</span></div><div><strong>Smart</strong><span>Campus assistance</span></div></section>
    <section class="landing-section" id="features"><div class="section-head"><div><small>PLATFORM FEATURES</small><h2>Everything needed to resolve campus concerns</h2></div></div><div class="feature-grid">
      ${[
        ["◎","Smart tracking","Follow every complaint from submission to resolution with a transparent timeline."],
        ["✦","Campus AI","Get guided help with categories, priorities, status explanations and complaint writing."],
        ["⌘","Admin command centre","Review, assign, update and report on all complaints from one secure workspace."],
        ["♢","Instant notifications","Stay informed whenever an assigned officer records progress or changes status."]
      ].map(f => `<article><span class="feature-icon">${f[0]}</span><h3>${f[1]}</h3><p>${f[2]}</p></article>`).join("")}
    </div></section>
    <section class="landing-section workflow" id="workflow"><div class="section-head"><div><small>HOW IT WORKS</small><h2>A clear path from concern to resolution</h2></div></div><div class="steps">
      ${["Submit","Track","Resolve","Rate"].map((step,i)=>`<div><b>0${i+1}</b><strong>${step}</strong><p>${["Describe the issue and receive a tracking ID.","Follow progress and read administrator comments.","The assigned department investigates and updates the complaint.","Share feedback after a resolved complaint."][i]}</p></div>`).join("")}
    </div></section>
    <footer id="about"><div><strong>CampusCare</strong><p>Intelligent College Complaint Management System</p></div><p>Developed by <strong>Sanyam P T</strong></p></footer>
  </div>`;
  $("#landingLogo").onclick = () => scrollTo(0, 0);
  $("#studentLogin").onclick = () => { state.page = "login"; render(); };
  $("#adminLogin").onclick = () => { state.page = "login"; render(); setTimeout(() => $("#authRole").value = "admin", 0); };
  $("#registerBtn").onclick = () => { state.page = "register"; render(); };
  $("#getStarted").onclick = () => { state.page = "register"; render(); };
  $("#exploreBtn").onclick = () => document.querySelector("#features").scrollIntoView({ behavior:"smooth" });
}

function renderAuth() {
  const isRegister = state.page === "register";
  const isForgot = state.page === "forgot";
  app.innerHTML = `<div class="auth-layout">
    <aside class="auth-art"><button class="back-link" id="authBack">← Back to CampusCare</button><div><div class="eyebrow">COLLEGE SUPPORT PLATFORM</div><h1>Make campus issues <span>visible.</span></h1><p>Submit, track and resolve concerns through one secure, transparent workspace.</p></div><div class="auth-art-foot">INTELLIGENT COLLEGE COMPLAINT MANAGEMENT SYSTEM</div></aside>
    <main class="auth-panel"><div class="auth-card">
      ${isForgot ? `
        <div class="auth-kicker">ACCOUNT RECOVERY</div><h2>Reset your password</h2><p>Enter your college email to prepare a reset link.</p>
        <form id="forgotForm"><label>College email<input class="input" id="forgotEmail" type="email" required></label><div class="error" id="forgotError"></div><button class="btn primary full" type="submit">Continue</button></form>
        <button class="text-btn" id="backLogin">Back to sign in</button>` :
      `
        <div class="auth-kicker">${isRegister ? "CREATE STUDENT ACCOUNT" : "WELCOME BACK"}</div>
        <h2>${isRegister ? "Join CampusCare" : "Sign in to CampusCare"}</h2>
        <p>${isRegister ? "Create a secure student profile." : "Enter your college credentials."}</p>
        <form id="authForm">
          ${isRegister ? `<div class="form-grid">
            <label>Full name<input class="input" id="name" required></label>
            <label>Student ID<input class="input" id="studentId" required></label>
            <label>College email<input class="input" id="email" type="email" required></label>
            <label>Department<input class="input" id="department" placeholder="Computer Science"></label>
            <label>Academic year<select class="input" id="academicYear"><option>First Year</option><option>Second Year</option><option>Third Year</option><option>Fourth Year</option></select></label>
          </div>` : `<div class="form-grid single">
            <input type="hidden" id="authRole" value="student">
            <label>Email or Student ID<input class="input" id="identifier" required></label>
          </div>`}
          <label>Password<div class="password"><input class="input" id="password" type="password" minlength="8" required><button type="button" id="togglePassword">◉</button></div></label>
          ${isRegister ? `<label>Confirm password<input class="input" id="confirmPassword" type="password" minlength="8" required></label>` :
          `<div class="auth-options"><label><input type="checkbox" id="remember" checked> Remember me</label><button type="button" id="forgotBtn">Forgot password?</button></div>`}
          <div class="error" id="authError"></div>
          <button class="btn primary full" type="submit">${isRegister ? "Create account" : "Sign in"}</button>
        </form>
        <p class="auth-switch">${isRegister ? "Already registered?" : "New to CampusCare?"} <button class="text-btn" id="switchAuth">${isRegister ? "Sign in" : "Create account"}</button></p>`}
    </div></main>
  </div>`;
  $("#authBack").onclick = () => { state.page = "landing"; render(); };
  if (isForgot) bindForgot();
  else bindAuth(isRegister);
  if (state.authError && $("#authError")) {
    $("#authError").textContent = state.authError;
    state.authError = null;
  }
}

function bindAuth(register) {
  $("#togglePassword").onclick = () => {
    $("#password").type = $("#password").type === "password" ? "text" : "password";
  };
  $("#switchAuth").onclick = () => { state.page = register ? "login" : "register"; render(); };
  if ($("#forgotBtn")) $("#forgotBtn").onclick = () => { state.page = "forgot"; render(); };
  $("#authForm").onsubmit = async event => {
    event.preventDefault();
    $("#authError").textContent = "";
    try {
      if (register) {
        const data = await api("/api/auth/register", { method:"POST", body:JSON.stringify({
          name:$("#name").value, studentId:$("#studentId").value, email:$("#email").value,
          department:$("#department").value, academicYear:$("#academicYear").value,
          password:$("#password").value, confirmPassword:$("#confirmPassword").value
        })});
        state.user = requireAuthUser(data, "register");
      } else {
        const data = await api("/api/auth/login", { method:"POST", body:JSON.stringify({
          identifier:$("#identifier").value, password:$("#password").value,
          remember:$("#remember").checked
        })});
        state.user = requireAuthUser(data, "login");
      }
      state.page = state.user.role === "admin" ? "admin" : "student";
      toast(register ? "Account created successfully" : "Signed in successfully");
      await loadOptions();
      render();
    } catch (error) {
      $("#authError").textContent = error.message;
    }
  };
}

function bindForgot() {
  $("#backLogin").onclick = () => { state.page = "login"; render(); };
  $("#forgotForm").onsubmit = async event => {
    event.preventDefault();
    try {
      const data = await api("/api/auth/forgot", { method:"POST", body:JSON.stringify({
        email:$("#forgotEmail").value
      })});
      $("#forgotError").textContent = data.message;
      if (data.demo_reset_token) {
        $("#forgotError").insertAdjacentHTML("afterend",
          `<button class="text-btn" id="openReset">Open local reset link</button>`);
        $("#openReset").onclick = () => openResetModal(data.demo_reset_token);
      }
    } catch (error) {
      $("#forgotError").textContent = error.message;
    }
  };
}

function openResetModal(token) {
  app.insertAdjacentHTML("beforeend", `<div class="modal-backdrop" id="resetModal"><div class="modal"><div class="modal-head"><h2>Set new password</h2><button id="closeReset">×</button></div><form id="resetForm"><label>New password<input class="input" id="resetPassword" type="password" minlength="8" required></label><label>Confirm password<input class="input" id="resetConfirm" type="password" minlength="8" required></label><div class="error" id="resetError"></div><button class="btn primary full" type="submit">Reset password</button></form></div></div>`);
  $("#closeReset").onclick = () => $("#resetModal").remove();
  $("#resetForm").onsubmit = async event => {
    event.preventDefault();
    try {
      await api("/api/auth/reset", { method:"POST", body:JSON.stringify({
        token, password:$("#resetPassword").value, confirmPassword:$("#resetConfirm").value
      })});
      $("#resetModal").remove();
      state.page = "login";
      toast("Password reset successfully");
      render();
    } catch (error) {
      $("#resetError").textContent = error.message;
    }
  };
}

async function loadOptions() {
  state.options = await api("/api/options");
}

function navItems() {
  if (state.user.role === "admin") {
    return [["admin","dashboard"],["complaints","all complaints"],["analytics","analytics"],
      ["students","students"],["notifications","notifications"],["profile","settings"]];
  }
  return [["student","dashboard"],["submit","submit complaint"],["complaints","my complaints"],
    ["track","track complaint"],["ai","campus AI"],["notifications","notifications"],["profile","profile"]];
}

function renderShell() {
  const title = {
    student:"Dashboard", admin:"Admin Dashboard", submit:"Submit Complaint",
    complaints:"Complaints", track:"Track Complaint", ai:"Campus AI Assistant",
    notifications:"Notifications", profile:"Profile Settings", analytics:"Analytics",
    students:"Manage Students"
  }[state.page] || "CampusCare";
  app.innerHTML = `<div class="app-shell">
    <aside class="sidebar"><button class="brand sidebar-brand" id="brandHome"><span class="brand-mark">CC</span><span class="brand-name">Campus<span>Care</span></span></button>
      <nav>${navItems().map(([key,label]) =>
        `<button class="nav-item ${state.page===key?"active":""}" data-page="${key}"><span>${icon(key)}</span><b>${label}</b></button>`
      ).join("")}</nav>
      <button class="signout" id="signout"><span>${icon("logout")}</span><b>Sign out</b></button>
    </aside>
    <main><header class="topbar"><button class="mobile-menu" id="mobileMenu">☰</button><h1>${title}</h1><div class="top-actions"><button class="icon-action" id="themeToggle">${state.theme==="dark"?"☀":"◐"}</button><button class="icon-action notification-action" id="topNotifications">${icon("notifications")}<i id="notificationDot"></i></button><button class="profile-button" id="profileMenu"><span>${escapeHtml(state.user.name).split(" ").map(x=>x[0]).join("").slice(0,2)}</span><div><strong>${escapeHtml(state.user.name)}</strong><small>${state.user.role==="admin"?"Administrator":"Student"}</small></div></button></div></header><div class="content" id="pageContent"></div></main>
  </div><div class="toast" id="toast"></div>`;
  $$(".nav-item").forEach(button => button.onclick = () => { state.page = button.dataset.page; render(); });
  $("#brandHome").onclick = () => { state.page = state.user.role==="admin"?"admin":"student"; render(); };
  $("#signout").onclick = signOut;
  $("#themeToggle").onclick = () => { state.theme = state.theme==="dark"?"light":"dark"; localStorage.setItem("campuscare-theme", state.theme); render(); };
  $("#topNotifications").onclick = () => { state.page = "notifications"; render(); };
  $("#profileMenu").onclick = () => { state.page = "profile"; render(); };
  $("#mobileMenu").onclick = () => $(".sidebar").classList.toggle("open");
  const pageRender = {
    student:renderStudent, admin:renderAdmin, submit:renderSubmit,
    complaints:renderComplaints, track:renderTrack, ai:renderAI,
    notifications:renderNotifications, profile:renderProfile,
    analytics:renderAnalytics, students:renderStudents
  }[state.page];
  if (pageRender) pageRender($("#pageContent"));
  loadNotificationBadge();
}

async function signOut() {
  await api("/api/auth/logout", { method:"POST" }).catch(() => {});
  state.user = null;
  state.dashboard = null;
  state.page = "login";
  render();
  toast("Signed out securely");
}

async function loadNotificationBadge() {
  try {
    const data = await api("/api/notifications");
    const dot = $("#notificationDot");
    if (dot) dot.classList.toggle("show", data.unread > 0);
  } catch (_) {}
}

function pageHead(title, subtitle, action = "") {
  return `<div class="page-head"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}

function kpi(title, value, detail, tone = "") {
  return `<article class="kpi ${tone}"><div><span>${title}</span><strong>${value}</strong></div><small>${detail}</small></article>`;
}

async function renderStudent(root) {
  root.innerHTML = `<div class="loading-card">Loading dashboard…</div>`;
  try {
    state.dashboard = await api("/api/dashboard");
    const d = state.dashboard;
    root.innerHTML = `<div class="page-enter">${pageHead(`Welcome back, ${escapeHtml(state.user.name)}!`, "Here's the latest activity across your complaints.",
      `<button class="btn primary" id="quickSubmit">${icon("submit")} Submit complaint</button>`)}
      <div class="kpi-grid">
        ${kpi("Total complaints",d.total,"All submitted","blue")}
        ${kpi("Pending",d.statuses.Pending||0,"Awaiting review","amber")}
        ${kpi("In progress",d.statuses["In Progress"]||0,"Under investigation","cyan")}
        ${kpi("Resolved",d.statuses.Resolved||0,"Successfully closed","green")}
      </div>
      <div class="dashboard-grid">
        <section class="card"><div class="card-head"><h2>Recent complaints</h2><button class="text-btn" id="viewAll">View all</button></div>
          ${d.recent.length ? `<div class="complaint-list">${d.recent.map(c=>complaintRow(c)).join("")}</div>` : `<div class="empty"><span>▤</span><h3>No complaints yet</h3><p>Submit your first concern to begin tracking.</p></div>`}
        </section>
        <section class="card"><div class="card-head"><h2>Complaint status</h2></div><div class="status-bars">
          ${Object.entries(d.statuses).map(([status,count])=>`<div><div><span>${status}</span><strong>${count}</strong></div><div class="track"><i style="width:${d.total?count/d.total*100:0}%"></i></div></div>`).join("")}
        </div></section>
      </div>
      <div class="dashboard-grid lower">
        <section class="card"><div class="card-head"><h2>Important announcements</h2></div>${d.announcements.map(a=>`<div class="announcement"><b>${escapeHtml(a.title)}</b><p>${escapeHtml(a.message)}</p></div>`).join("")}</section>
        <section class="card ai-widget"><div><span class="feature-icon">✦</span><div><h2>Campus AI Assistant</h2><p>Get help with categories, tracking and complaint guidance.</p></div></div><button class="btn soft" id="openAI">Ask Campus AI</button></section>
      </div>
    </div>`;
    $("#quickSubmit").onclick = () => { state.page="submit"; render(); };
    $("#viewAll").onclick = () => { state.page="complaints"; render(); };
    $("#openAI").onclick = () => { state.page="ai"; render(); };
    $$(".complaint-row").forEach(row => row.onclick = () => openComplaint(row.dataset.id));
  } catch (error) {
    root.innerHTML = `<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}

async function openComplaint(trackingId) {
  try {
    const data = await api(`/api/complaints/${encodeURIComponent(trackingId)}`);
    const c = data.complaint;
    const isAdmin = state.user.role==="admin";
    const modal = `<div class="modal-backdrop" id="complaintModal"><div class="modal complaint-modal"><div class="modal-head"><div><small>COMPLAINT DETAILS</small><h2>${escapeHtml(c.tracking_id)}</h2></div><button class="modal-close" id="closeComplaint">×</button></div>
      <div class="detail-grid"><div><small>Title</small><strong>${escapeHtml(c.title)}</strong></div><div><small>Status</small><b class="mini-status ${statusClass(c.status)}">${escapeHtml(c.status)}</b></div><div><small>Category</small><strong>${escapeHtml(c.category)}</strong></div><div><small>Department</small><strong>${escapeHtml(c.department||"Unassigned")}</strong></div><div><small>Priority</small><strong>${escapeHtml(c.priority)}</strong></div><div><small>Submitted</small><strong>${new Date(c.created_at).toLocaleString()}</strong></div></div>
      <section class="detail-description"><h3>Description</h3><p>${escapeHtml(c.description)}</p></section>
      ${c.resolution_notes?`<section class="detail-description"><h3>Resolution notes</h3><p>${escapeHtml(c.resolution_notes)}</p></section>`:""}
      <section><h3>Activity timeline</h3><div class="timeline">${c.updates.map((u,i)=>`<div class="timeline-item ${i===c.updates.length-1?"latest":""}"><i></i><div><strong>${escapeHtml(u.status||"Update")}</strong><p>${escapeHtml(u.comment||"")}</p><small>${new Date(u.created_at).toLocaleString()}</small></div></div>`).join("")}</div></section>
      ${isAdmin?`<section class="admin-tools"><h3>Manage complaint</h3><div class="form-grid"><label>Status<select class="input" id="adminStatus">${["Pending","In Review","Assigned","In Progress","Resolved","Rejected"].map(s=>`<option ${c.status===s?"selected":""}>${s}</option>`).join("")}</select></label><label>Department<select class="input" id="adminDepartment"><option value="">Unassigned</option>${state.options?.departments?.map(d=>`<option ${c.department===d?"selected":""}>${escapeHtml(d)}</option>`).join("")||""}</select></label><label>Assigned officer<input class="input" id="adminOfficer" value="${escapeHtml(c.assigned_officer||"")}"></label><label>Student-visible comment<input class="input" id="adminComment" placeholder="Update for student"></label></div><label>Resolution notes<textarea class="input textarea" id="resolutionNotes">${escapeHtml(c.resolution_notes||"")}</textarea></label><label>Rejection reason<textarea class="input textarea" id="rejectionReason">${escapeHtml(c.rejection_reason||"")}</textarea></label><div class="error" id="adminUpdateError"></div><button class="btn primary" id="saveAdminUpdate">Save update</button></section>`:
      c.status==="Resolved"?`<section class="feedback-box"><h3>Rate this resolution</h3><div id="starRating">${[1,2,3,4,5].map(n=>`<button data-rating="${n}">★</button>`).join("")}</div><textarea class="input textarea" id="feedbackText" placeholder="Write feedback"></textarea><button class="btn primary" id="submitFeedback">Submit feedback</button></section>`:""}
    </div></div>`;
    app.insertAdjacentHTML("beforeend",modal);
    $("#closeComplaint").onclick = () => $("#complaintModal").remove();
    if (isAdmin) {
      $("#saveAdminUpdate").onclick = async () => {
        try {
          await api(`/api/admin/complaints/${encodeURIComponent(c.tracking_id)}`,{method:"PUT",body:JSON.stringify({
            status:$("#adminStatus").value, department:$("#adminDepartment").value,
            assignedOfficer:$("#adminOfficer").value, comment:$("#adminComment").value,
            resolutionNotes:$("#resolutionNotes").value, rejectionReason:$("#rejectionReason").value
          })});
          $("#complaintModal").remove(); toast("Complaint updated and student notified"); render();
        } catch (error) { $("#adminUpdateError").textContent=error.message; }
      };
    } else if (c.status==="Resolved") {
      let rating = c.feedback ? c.feedback.rating : 0;
      if (c.feedback) {
        $("#starRating").dataset.disabled="true";
        $("#feedbackText").value=c.feedback.comments||"";
        $("#feedbackText").disabled=true;
        $("#submitFeedback").disabled=true;
      }
      $$("[data-rating]").forEach(star => {
        star.classList.toggle("selected",Number(star.dataset.rating)<=rating);
        star.onclick=()=>{rating=Number(star.dataset.rating);$$("[data-rating]").forEach(s=>s.classList.toggle("selected",Number(s.dataset.rating)<=rating));};
      });
      $("#submitFeedback").onclick=async()=>{
        try {
          await api(`/api/complaints/${encodeURIComponent(c.tracking_id)}/feedback`,{method:"POST",body:JSON.stringify({rating,comments:$("#feedbackText").value})});
          $("#complaintModal").remove();toast("Feedback submitted");render();
        } catch(error){toast(error.message,"error");}
      };
    }
  } catch (error) {
    toast(error.message,"error");
  }
}

async function renderProfile(root) {
  try {
    const data = await api("/api/profile");
    const u = requireAuthUser(data, "profile");
    root.innerHTML = `<div class="page-enter">${pageHead("Profile settings","Manage your account details and security")}
      <div class="profile-layout"><section class="card profile-card"><div class="profile-avatar">${escapeHtml(u.name).split(" ").map(x=>x[0]).join("").slice(0,2)}</div><h2>${escapeHtml(u.name)}</h2><p>${escapeHtml(u.email||u.student_id||"")}</p><form id="profileForm"><div class="form-grid"><label>Full name<input class="input" id="profileName" value="${escapeHtml(u.name)}"></label><label>Department<input class="input" id="profileDepartment" value="${escapeHtml(u.department||"")}"></label><label>Academic year<select class="input" id="profileYear">${["First Year","Second Year","Third Year","Fourth Year"].map(y=>`<option ${u.academic_year===y?"selected":""}>${y}</option>`).join("")}</select></label></div><div class="error" id="profileError"></div><button class="btn primary" type="submit">Save profile</button></form></section><section class="card account-card"><h2>Account</h2><div><span>Role</span><strong>${u.role==="admin"?"Administrator":"Student"}</strong></div><div><span>Student ID</span><strong>${escapeHtml(u.student_id||"N/A")}</strong></div><button class="btn danger" id="profileSignout">Sign out</button></section></div>
    </div>`;
    $("#profileForm").onsubmit=async event=>{event.preventDefault();try{await api("/api/profile",{method:"PUT",body:JSON.stringify({name:$("#profileName").value,department:$("#profileDepartment").value,academicYear:$("#profileYear").value})});toast("Profile updated");render();}catch(error){$("#profileError").textContent=error.message;}};
    $("#profileSignout").onclick=signOut;
  } catch (error) {
    root.innerHTML=`<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAnalytics(root) {
  root.innerHTML=`<div class="loading-card">Loading analytics…</div>`;
  try {
    const d=await api("/api/admin/analytics");
    root.innerHTML=`<div class="page-enter">${pageHead("Analytics and reports","Actual database insights for complaint trends and resolution performance.",
      `<button class="btn primary" id="analyticsExport">Export CSV</button>`)}
      <div class="kpi-grid"><div class="kpi"><span>Feedback rating</span><strong>${d.satisfaction||"—"} / 5</strong><small>${d.feedbackCount} feedback records</small></div></div>
      <div class="dashboard-grid"><section class="card"><div class="card-head"><h2>Complaints by category</h2></div><div class="mini-bars">${d.categories.map(c=>`<div><span>${escapeHtml(c.category)}</span><b>${c.count}</b></div>`).join("")}</div></section><section class="card"><div class="card-head"><h2>Complaints by department</h2></div><div class="mini-bars">${d.departments.map(c=>`<div><span>${escapeHtml(c.department)}</span><b>${c.count}</b></div>`).join("")}</div></section></div>
      <div class="dashboard-grid lower"><section class="card"><div class="card-head"><h2>Monthly trend</h2></div><div class="bar-chart">${d.monthly.map(m=>`<div><i style="height:${Math.max(12,m.count*18)}px"></i><span>${escapeHtml(m.month)}</span><b>${m.count}</b></div>`).join("")}</div></section><section class="card"><div class="card-head"><h2>Status distribution</h2></div><div class="mini-bars">${d.statuses.map(s=>`<div><span>${escapeHtml(s.status)}</span><b>${s.count}</b></div>`).join("")}</div></section></div>
    </div>`;
    $("#analyticsExport").onclick=()=>location.href="/api/admin/reports/csv";
  } catch(error){root.innerHTML=`<div class="error-card">${escapeHtml(error.message)}</div>`;}
}

async function renderStudents(root) {
  root.innerHTML=`<div class="loading-card">Loading students…</div>`;
  try {
    const d=await api("/api/admin/students");
    root.innerHTML=`<div class="page-enter">${pageHead("Manage students","View registered accounts and update account status")}
      <section class="card student-table"><div class="student-row student-head"><b>Name</b><b>Student ID</b><b>Department</b><b>Status</b><b>Action</b></div>${d.students.map(s=>`<div class="student-row"><span><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.email)}</small></span><span>${escapeHtml(s.student_id||"—")}</span><span>${escapeHtml(s.department||"—")}</span><span><b class="mini-status ${s.status==="active"?"resolved":"rejected"}">${escapeHtml(s.status)}</b></span><button class="btn soft small" data-student="${s.id}" data-status="${s.status==="active"?"inactive":"active"}">${s.status==="active"?"Deactivate":"Activate"}</button></div>`).join("")}</section>
    </div>`;
    $$("[data-student]").forEach(button=>button.onclick=async()=>{try{await api(`/api/admin/students/${button.dataset.student}`,{method:"PUT",body:JSON.stringify({status:button.dataset.status})});toast("Student status updated");render();}catch(error){toast(error.message,"error");}});
  }catch(error){root.innerHTML=`<div class="error-card">${escapeHtml(error.message)}</div>`;}
}

async function bootstrapSession() {
  try {
    const response=await fetch("/api/auth/session",{credentials:"same-origin"});
    if (response.ok) {
      const data=await response.json();
      state.user=requireAuthUser(data,"session");
      state.page=state.user.role==="admin"?"admin":"student";
      await loadOptions();
    } else {
      const data=await response.json().catch(()=>({}));
      state.user=null;
      state.page=data.error?"login":"landing";
      state.authError=data.error||null;
    }
  } catch (_) {
    state.user=null;
    state.page="login";
    state.authError="Unable to verify your session. Check your connection and sign in again.";
  }
  render();
}

bootstrapSession();

function renderTrack(root) {
  root.innerHTML = `<div class="page-enter">${pageHead("Track a complaint","Enter a complaint tracking ID to view its complete timeline")}
    <section class="card track-search"><label>Complaint ID<div class="track-input"><input class="input" id="trackingId" placeholder="CMP-20261218-XXXXXX"><button class="btn primary" id="trackButton">Track</button></div></label><div id="trackResult"></div></section>
  </div>`;
  $("#trackButton").onclick = trackComplaint;
  $("#trackingId").onkeydown = event => { if (event.key==="Enter") trackComplaint(); };
}

async function trackComplaint() {
  const id = $("#trackingId").value.trim();
  if (!id) { toast("Enter a complaint ID"); return; }
  try {
    const data = await api(`/api/complaints/${encodeURIComponent(id)}`);
    const c = data.complaint;
    $("#trackResult").innerHTML = `<div class="track-result"><div class="track-summary"><div><small>Tracking ID</small><strong>${escapeHtml(c.tracking_id)}</strong></div><div><small>Status</small><b class="mini-status ${statusClass(c.status)}">${escapeHtml(c.status)}</b></div></div><h2>${escapeHtml(c.title)}</h2><div class="track-meta"><span><b>Department</b>${escapeHtml(c.department||"Unassigned")}</span><span><b>Submitted</b>${new Date(c.created_at).toLocaleString()}</span><span><b>Priority</b>${escapeHtml(c.priority)}</span><span><b>Officer</b>${escapeHtml(c.assigned_officer||"Not assigned")}</span></div><div class="timeline">${c.updates.map((u,i)=>`<div class="timeline-item ${i===c.updates.length-1?"latest":""}"><i></i><div><strong>${escapeHtml(u.status||"Update")}</strong><p>${escapeHtml(u.comment||"")}</p><small>${new Date(u.created_at).toLocaleString()}</small></div></div>`).join("")}</div></div>`;
  } catch (error) {
    $("#trackResult").innerHTML = `<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}

function renderAI(root) {
  root.innerHTML = `<div class="page-enter">${pageHead("Campus AI Assistant","Guidance for complaints, tracking and campus procedures")}
    <div class="ai-layout"><section class="card chat-card"><div class="chat-head"><div><i></i><strong>Campus AI Assistant</strong><small id="chatMode">Rule-based demo assistant</small></div><button class="text-btn" id="clearChat">Clear</button></div><div class="chat-messages" id="chatMessages"><div class="bubble assistant">Hello! I can help you submit a complaint, select a category, understand status updates or write a clear description.</div></div><div class="prompt-row">${["How do I submit a complaint?","Where is my complaint?","Which category should I select?","Help me write a complaint.","What does In Progress mean?"].map(p=>`<button data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join("")}</div><div class="chat-input"><input class="input" id="chatQuestion" placeholder="Ask Campus AI…"><button class="btn primary" id="sendChat">Send</button></div></section><aside class="card ai-info"><h2>What I can help with</h2>${["Submission guidance","Tracking instructions","Category and department suggestions","Status explanations","Complaint-writing tips","Urgent issue escalation"].map(x=>`<div>✓ ${x}</div>`).join("")}<p><b>Safety note:</b> This assistant does not submit or resolve complaints. For immediate danger, contact campus emergency services.</p></aside></div>
  </div>`;
  const send = async (prompt) => {
    const input = $("#chatQuestion");
    const question = (prompt || input.value).trim();
    if (!question) return;
    $("#chatMessages").insertAdjacentHTML("beforeend",`<div class="bubble user">${escapeHtml(question)}</div>`);
    input.value = "";
    $("#chatMessages").insertAdjacentHTML("beforeend",`<div class="bubble assistant typing">Thinking…</div>`);
    $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight;
    try {
      const data = await api("/api/ai/chat",{method:"POST",body:JSON.stringify({message:question})});
      $(".typing")?.remove();
      $("#chatMode").textContent = data.mode==="provider"?"AI provider connected":"Rule-based demo assistant";
      $("#chatMessages").insertAdjacentHTML("beforeend",`<div class="bubble assistant">${escapeHtml(data.answer)}</div>`);
    } catch (error) {
      $(".typing")?.remove();
      $("#chatMessages").insertAdjacentHTML("beforeend",`<div class="bubble assistant">${escapeHtml(error.message)}</div>`);
    }
    $("#chatMessages").scrollTop = $("#chatMessages").scrollHeight;
  };
  $("#sendChat").onclick = () => send();
  $("#chatQuestion").onkeydown = event => { if (event.key==="Enter") send(); };
  $$("[data-prompt]").forEach(button => button.onclick = () => send(button.dataset.prompt));
  $("#clearChat").onclick = () => { $("#chatMessages").innerHTML=`<div class="bubble assistant">Conversation cleared. How can I help?</div>`; };
}

async function renderNotifications(root) {
  root.innerHTML = `<div class="loading-card">Loading notifications…</div>`;
  try {
    const data = await api("/api/notifications");
    root.innerHTML = `<div class="page-enter">${pageHead("Notifications","Updates on submissions, assignments and status changes.",
      `<button class="btn soft" id="markAll">Mark all as read</button>`)}
      <section class="card notification-list">${data.notifications.length?data.notifications.map(n=>`<button class="notification-row ${n.is_read?"":"unread"}" data-id="${n.id}"><span>${icon("notifications")}</span><div><strong>${escapeHtml(n.title)}</strong><p>${escapeHtml(n.message)}</p><small>${new Date(n.created_at).toLocaleString()}</small></div></button>`).join(""):`<div class="empty"><span>♢</span><h3>No notifications</h3><p>Complaint updates will appear here.</p></div>`}</section>
    </div>`;
    $("#markAll").onclick = async () => { await api("/api/notifications/read",{method:"POST",body:"{}"}); render(); toast("All notifications marked as read"); };
  } catch (error) {
    root.innerHTML = `<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAdmin(root) {
  root.innerHTML = `<div class="loading-card">Loading administration…</div>`;
  try {
    const d = await api("/api/dashboard");
    root.innerHTML = `<div class="page-enter">${pageHead("Administration overview","Live data across the college complaint system.",
      `<button class="btn primary" id="exportCsv">${icon("download")} Export CSV</button>`)}
      <div class="kpi-grid admin-kpis">
        ${kpi("Total complaints",d.total,"All records","blue")}
        ${kpi("New / pending",(d.statuses.Pending||0)+(d.statuses["In Review"]||0),"Needs attention","amber")}
        ${kpi("In progress",d.statuses["In Progress"]||0,"Active cases","cyan")}
        ${kpi("Resolved",d.statuses.Resolved||0,"Closed cases","green")}
      </div>
      <div class="dashboard-grid">
        <section class="card"><div class="card-head"><h2>Recent complaints</h2><button class="text-btn" id="manageAll">Manage all</button></div>
          ${d.recent.length ? `<div class="complaint-list">${d.recent.map(c=>complaintRow(c,true)).join("")}</div>` : `<div class="empty">No complaints found.</div>`}
        </section>
        <section class="card"><div class="card-head"><h2>Resolution insights</h2></div>
          <div class="insight-metrics"><div><small>Average resolution</small><strong>${d.averageResolutionDays} days</strong></div><div><small>Student satisfaction</small><strong>${d.satisfaction || "—"} / 5</strong></div></div>
          <h3>Top categories</h3><div class="mini-bars">${d.categories.slice(0,5).map(c=>`<div><span>${escapeHtml(c.category)}</span><b>${c.count}</b></div>`).join("")}</div>
        </section>
      </div>
    </div>`;
    $("#exportCsv").onclick = () => location.href="/api/admin/reports/csv";
    $("#manageAll").onclick = () => { state.page="complaints"; render(); };
    $$(".complaint-row").forEach(row => row.onclick = () => openComplaint(row.dataset.id));
  } catch (error) {
    root.innerHTML = `<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}

function complaintRow(c, admin = false) {
  return `<button class="complaint-row" data-id="${escapeHtml(c.tracking_id)}">
    <span class="complaint-icon">${icon("complaints")}</span>
    <span class="complaint-main"><strong>${escapeHtml(c.title)}</strong><small>${escapeHtml(c.tracking_id)} · ${escapeHtml(c.category)}</small></span>
    ${admin ? `<span class="complaint-dept">${escapeHtml(c.department||"Unassigned")}</span>` : ""}
    <b class="mini-status ${statusClass(c.status)}">${escapeHtml(c.status)}</b>
  </button>`;
}

async function renderSubmit(root) {
  if (!state.options) await loadOptions();
  root.innerHTML = `<div class="page-enter">${pageHead("Submit a complaint","Provide clear details so the right department can investigate quickly.",
    `<span class="secure-label">✓ Secure submission</span>`)}
    <form class="submit-layout" id="complaintForm">
      <section class="card form-card">
        <h2>Complaint details</h2>
        <label>Complaint title<input class="input" id="complaintTitle" placeholder="Brief summary of the issue" minlength="5" required></label>
        <label>Detailed description<textarea class="input textarea" id="complaintDescription" placeholder="What happened, where, and what impact did it have?" minlength="20" required></textarea></label>
        <div class="form-grid">
          <label>Category<select class="input" id="complaintCategory" required><option value="">Select category</option>${state.options.categories.map(c=>`<option>${escapeHtml(c)}</option>`).join("")}</select></label>
          <label>Department<select class="input" id="complaintDepartment"><option value="">Auto-recommend</option>${state.options.departments.map(d=>`<option>${escapeHtml(d)}</option>`).join("")}</select></label>
          <label>Location / Building<input class="input" id="complaintLocation" placeholder="Building or room"></label>
          <label>Priority<select class="input" id="complaintPriority"><option>Medium</option><option>Low</option><option>High</option><option>Urgent</option></select></label>
        </div>
        <label>Image or document<input class="input file-input" id="complaintFile" type="file" accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"></label>
        <label class="check-label"><input type="checkbox" id="anonymous"> Submit anonymously</label>
        <div class="error" id="complaintError"></div>
        <button class="btn primary" type="submit">Submit complaint</button>
      </section>
      <aside class="card ai-suggestions"><div class="card-head"><h2>Smart assistance</h2><span id="aiMode">RULE-BASED</span></div><div id="suggestionEmpty"><span class="feature-icon">✦</span><p>Enter a title and description to receive category, department and priority suggestions.</p></div><div id="suggestions"></div></aside>
    </form>
  </div>`;
  $("#complaintDescription").oninput = async () => {
    const title = $("#complaintTitle").value.trim();
    const description = $("#complaintDescription").value.trim();
    if (description.length < 12) return;
    try {
      const data = await api("/api/ai/analyze", { method:"POST", body:JSON.stringify({title,description,category:$("#complaintCategory").value}) });
      $("#suggestionEmpty").style.display = "none";
      $("#suggestions").innerHTML = `<div class="suggestion"><span>Suggested category</span><strong>${escapeHtml(data.category)}</strong></div><div class="suggestion"><span>Recommended department</span><strong>${escapeHtml(data.department)}</strong></div><div class="suggestion"><span>Priority suggestion</span><strong>${escapeHtml(data.priority)}</strong></div><div class="quality"><span>Description quality</span><div class="track"><i style="width:${data.qualityScore}%"></i></div><b>${data.qualityScore}%</b></div>`;
    } catch (_) {}
  };
  $("#complaintForm").onsubmit = async event => {
    event.preventDefault();
    $("#complaintError").textContent = "";
    const form = new FormData();
    form.append("title", $("#complaintTitle").value);
    form.append("description", $("#complaintDescription").value);
    form.append("category", $("#complaintCategory").value);
    form.append("department", $("#complaintDepartment").value);
    form.append("location", $("#complaintLocation").value);
    form.append("priority", $("#complaintPriority").value);
    form.append("anonymous", $("#anonymous").checked ? "true" : "false");
    if ($("#complaintFile").files[0]) form.append("attachment", $("#complaintFile").files[0]);
    try {
      const data = await api("/api/complaints", { method:"POST", body:form });
      state.page = "complaints";
      toast(`Complaint submitted · ${data.complaint.tracking_id}`);
      render();
    } catch (error) {
      $("#complaintError").textContent = error.message;
    }
  };
}

async function renderComplaints(root) {
  root.innerHTML = `<div class="loading-card">Loading complaints…</div>`;
  try {
    const status = state.complaintFilter || "All";
    const data = await api(`/api/complaints?status=${encodeURIComponent(status)}&search=${encodeURIComponent(state.complaintSearch||"")}`);
    root.innerHTML = `<div class="page-enter">${pageHead(state.user.role==="admin"?"All complaints":"My complaints","Search, filter and open complaint records.",
      state.user.role==="student"?`<button class="btn primary" id="newComplaint">+ New complaint</button>`:"")}
      <section class="card table-card"><div class="toolbar"><div class="filter-tabs">${["All","Pending","In Progress","Resolved","Rejected"].map(s=>`<button class="${status===s?"active":""}" data-filter="${s}">${s}</button>`).join("")}</div><label class="search-box"><span>${icon("search")}</span><input id="complaintSearch" placeholder="Search ID, title or category" value="${escapeHtml(state.complaintSearch||"")}"></label></div>
      ${data.complaints.length ? `<div class="complaint-list full">${data.complaints.map(c=>complaintRow(c,state.user.role==="admin")).join("")}</div>` : `<div class="empty"><span>▤</span><h3>No complaints found</h3><p>Try another filter or submit a new complaint.</p></div>`}
      </section>
    </div>`;
    if ($("#newComplaint")) $("#newComplaint").onclick = () => { state.page="submit"; render(); };
    $$(".filter-tabs button").forEach(button => button.onclick = () => { state.complaintFilter=button.dataset.filter; render(); });
    $("#complaintSearch").oninput = event => { state.complaintSearch=event.target.value; clearTimeout(renderComplaints.timer); renderComplaints.timer=setTimeout(()=>render(),250); };
    $$(".complaint-row").forEach(row => row.onclick = () => openComplaint(row.dataset.id));
  } catch (error) {
    root.innerHTML = `<div class="error-card">${escapeHtml(error.message)}</div>`;
  }
}
