import { CONFIG } from './config.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FB_VER = '10.14.1';

const state = { repos: [], hidden: [...(CONFIG.hiddenRepos || [])], resumeUrl: CONFIG.resumeDriveUrl || '', staticCerts: [], dbCerts: [], certFilter: 'all', isAdmin: false, user: null, photo: '', hiddenProjects: [], skills: [] };
let fb = null; // { db, auth, m: {firestore fns, auth fns} }

/* ---------- Firebase (optional) ---------- */
async function initFirebase() {
  const c = CONFIG.firebase;
  if (!c || !c.apiKey || !c.projectId) return;
  try {
    const base = `https://www.gstatic.com/firebasejs/${FB_VER}`;
    const [app, fs, au] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-firestore.js`), import(`${base}/firebase-auth.js`)]);
    const a = app.initializeApp(c);
    fb = { db: fs.getFirestore(a), auth: au.getAuth(a), fs, au };
    fb.au.onAuthStateChanged(fb.auth, (u) => {
      state.user = u;
      state.isAdmin = !!u && u.emailVerified && u.email === CONFIG.adminEmail;
      $('#admin-pill').hidden = !state.isAdmin;
      if (!state.isAdmin && !$('#admin').hidden) $('#admin').hidden = true;
      if (!$('#admin').hidden) renderAdmin();
    });
  } catch (e) { console.warn('Firebase unavailable', e); fb = null; }
}

async function loadRemoteData() {
  if (!fb) return;
  try {
    const { doc, getDoc, collection, getDocs } = fb.fs;
    const s = await getDoc(doc(fb.db, 'site', 'settings'));
    if (s.exists()) {
      const d = s.data();
      if (Array.isArray(d.hiddenRepos)) state.hidden = d.hiddenRepos;
      if (d.resumeUrl) state.resumeUrl = d.resumeUrl;
      if (d.photo) state.photo = d.photo;
      if (Array.isArray(d.hiddenProjects)) state.hiddenProjects = d.hiddenProjects;
    }
    const cs = await getDocs(collection(fb.db, 'certificates'));
    const sk = await getDocs(collection(fb.db, 'skills'));
    state.skills = sk.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => (x.created || 0) - (y.created || 0));
    state.dbCerts = cs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.created || 0) - (a.created || 0));
  } catch (e) { console.warn('Could not read settings', e); }
}
const saveSettings = () => fb.fs.setDoc(fb.fs.doc(fb.db, 'site', 'settings'), { hiddenRepos: state.hidden, resumeUrl: state.resumeUrl, photo: state.photo, hiddenProjects: state.hiddenProjects });

/* ---------- Resume ---------- */
const driveId = (u) => (u.match(/\/d\/([\w-]+)/) || u.match(/[?&]id=([\w-]+)/) || [])[1];
async function renderResume() {
  const btn = $('#resume-btn'), sec = $('#resume-embed'), frame = $('#resume-frame');
  const id = driveId(state.resumeUrl);
  if (id) {
    btn.href = `https://drive.google.com/uc?export=download&id=${id}`;
    frame.src = `https://drive.google.com/file/d/${id}/preview`;
    sec.hidden = false;
    return;
  }
  sec.hidden = true;
  try {
    const r = await fetch('assets/resume/resume.pdf', { method: 'HEAD' });
    if (r.ok) { btn.href = 'assets/resume/resume.pdf'; btn.setAttribute('download', 'Sakthi_S_Resume.pdf'); }
  } catch (_) { /* keep resume.html */ }
}

/* ---------- Repos ---------- */
async function loadRepos() {
  const box = $('#repo-list');
  try {
    let list = JSON.parse(sessionStorage.getItem('repos') || 'null');
    if (!list) {
      const r = await fetch(`https://api.github.com/users/${CONFIG.githubUser}/repos?per_page=100&sort=updated`);
      if (!r.ok) throw new Error(r.status);
      list = await r.json();
      sessionStorage.setItem('repos', JSON.stringify(list));
    }
    state.repos = list;
    renderRepos();
  } catch (e) { box.textContent = 'Could not load repositories right now.'; }
}
function renderRepos() {
  const box = $('#repo-list');
  const vis = state.repos.filter((r) => !state.hidden.includes(r.name));
  if (!vis.length) { box.textContent = 'No repositories to show yet.'; return; }
  box.className = '';
  box.innerHTML = vis.map((r) => `<details class="repo" data-name="${esc(r.name)}"><summary><b>${esc(r.name)}</b>${r.language ? `<span class="tag">${esc(r.language)}</span>` : ''}<span class="tag">★ ${r.stargazers_count}</span><a class="link-light" href="${esc(r.html_url)}" target="_blank" rel="noopener">GitHub ↗</a><span class="desc">${esc(r.description || '')}</span></summary><div class="readme muted">Loading README…</div></details>`).join('');
  box.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => d.open && loadReadme(d), { once: true }));
}
async function loadReadme(d) {
  const el = d.querySelector('.readme'), name = d.dataset.name, key = 'readme:' + name;
  try {
    let html = sessionStorage.getItem(key);
    if (html === null) {
      const r = await fetch(`https://api.github.com/repos/${CONFIG.githubUser}/${name}/readme`, { headers: { Accept: 'application/vnd.github.html+json' } });
      html = r.ok ? await r.text() : '<p>No README in this repository.</p>';
      html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
      try { sessionStorage.setItem(key, html); } catch (_) {}
    }
    el.className = 'readme'; el.innerHTML = html;
    el.querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
  } catch (e) { el.textContent = 'Could not load README.'; }
}

/* ---------- Certificates ---------- */
async function loadStaticCerts() {
  try { const r = await fetch('assets/certificates/certificates.json', { cache: 'no-cache' }); if (r.ok) state.staticCerts = await r.json(); } catch (_) {}
}
function renderCerts() {
  const box = $('#cert-list') || $('#certificatesContainer');
  const all = [
    ...state.dbCerts.map((c) => ({ ...c, src: c.image, thumb: c.image, category: c.category || 'ai' })),
    ...state.staticCerts.map((c) => ({ ...c, src: 'assets/certificates/' + c.file, thumb: c.thumb ? 'assets/certificates/' + c.thumb : '' }))
  ];
  const cnt = $('#cert-count'); if (cnt) cnt.textContent = all.length;
  const list = state.certFilter === 'all' ? all : all.filter((c) => c.category === state.certFilter);
  if (!list.length) { box.innerHTML = '<p class="muted text-sm col-span-full text-center">No certificates here yet.</p>'; return; }
  box.innerHTML = list.map((c) => {
    const i = all.indexOf(c), pdf = /\.pdf$/i.test(c.src);
    return `<div class="cert rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-indigo-400 transition cursor-pointer flex flex-col" data-i="${i}">${c.thumb ? `<img src="${esc(c.thumb)}" alt="${esc(c.title)}" loading="lazy" class="w-full h-36 object-cover object-top bg-slate-100 dark:bg-slate-800">` : ''}<div class="p-4 flex-1 flex flex-col justify-between"><div><span class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono uppercase">${esc(c.category)}</span><h4 class="font-bold text-sm leading-snug mt-2">${esc(c.title)}</h4><p class="text-xs text-indigo-600 dark:text-indigo-400 font-mono mt-1">${esc([c.issuer, c.date].filter(Boolean).join(' • '))}</p></div><span class="text-xs font-semibold text-indigo-600 dark:text-indigo-400 mt-3">${pdf ? 'View certificate →' : 'View image →'}</span></div></div>`;
  }).join('');
  box.querySelectorAll('.cert').forEach((el) => el.addEventListener('click', () => {
    const c = all[el.dataset.i];
    if (/\.pdf$/i.test(c.src)) return window.open(c.src, '_blank', 'noopener');
    const lb = $('#lightbox'); lb.querySelector('img').src = c.src; lb.hidden = false;
  }));
}
window.filterCerts = (f) => {
  state.certFilter = f;
  document.querySelectorAll('.cert-btn').forEach((b) => {
    b.className = b.dataset.filter === f ? 'cert-btn px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-medium' : 'cert-btn px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-indigo-500 font-medium';
  });
  renderCerts();
};
$('#lightbox').addEventListener('click', () => ($('#lightbox').hidden = true));

/* ---------- Admin panel ---------- */
function openAdmin() { $('#admin').hidden = false; renderAdmin(); }
$('#admin-close').addEventListener('click', () => ($('#admin').hidden = true));
$('#admin-pill').addEventListener('click', openAdmin);
// Hidden owner entry: double-click / double-tap on the profile picture.
// GitHub enforces repository write access when the Firebase editor is unconfigured.
let entering = false;
async function ownerEntry() {
  if (!CONFIG.firebase?.projectId) {
    const owner = encodeURIComponent(CONFIG.githubUser);
    window.location.assign(`https://github.com/${owner}/${owner}.github.io/upload/main`);
    return;
  }
  if (!fb || entering) return;
  if (state.isAdmin) return openAdmin();
  entering = true;
  try {
    const r = await fb.au.signInWithPopup(fb.auth, new fb.au.GoogleAuthProvider());
    const ok = r.user.emailVerified && r.user.email === CONFIG.adminEmail;
    if (ok) { state.user = r.user; state.isAdmin = true; $('#admin-pill').hidden = false; openAdmin(); }
    else await fb.au.signOut(fb.auth); // not the owner: silently sign out, show nothing
  } catch (_) { /* popup closed or blocked: do nothing */ }
  entering = false;
}
$('#profile-pic').addEventListener('dblclick', ownerEntry);
(() => { // double-tap support for phones
  let last = 0;
  $('#profile-pic').addEventListener('touchend', (e) => { const n = Date.now(); if (n - last < 350) { e.preventDefault(); ownerEntry(); last = 0; } else last = n; });
})();

/* ---------- Owner-managed photo, skills, project visibility ---------- */
function applyPhoto() {
  if (!state.photo) return;
  const box = $('#profile-pic'); let img = box.querySelector('img');
  if (!img) { img = document.createElement('img'); img.alt = 'Sakthi S'; img.className = 'absolute inset-0 w-full h-full object-cover'; box.appendChild(img); }
  img.src = state.photo;
}
const SKILL_CARDS = ['Programming', 'Embedded & IoT', 'AI & Software', 'Tools'];
function renderSkills() {
  const cards = document.querySelectorAll('#skills .grid > div');
  document.querySelectorAll('.owner-skill').forEach((n) => n.remove());
  state.skills.forEach((s) => {
    const card = cards[Number(s.group)]; const chips = card && card.querySelector('.flex-wrap');
    if (!chips) return;
    const sp = document.createElement('span');
    sp.className = 'owner-skill px-2 py-0.5 text-[11px] rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono';
    sp.textContent = s.name; chips.appendChild(sp);
  });
}
const projectTitle = (el) => (el.querySelector('h3') || el.querySelector('h4') || el).textContent.trim().replace(/\s+/g, ' ').slice(0, 80);
function applyProjectVisibility() {
  document.querySelectorAll('#projectsContainer .project-card').forEach((el) => { el.style.display = state.hiddenProjects.includes(projectTitle(el)) ? 'none' : ''; });
}

function renderAdmin() {
  const b = $('#admin-body');
  if (!fb || !state.isAdmin) { $('#admin').hidden = true; return; } // visitors never see anything
  const repoRows = state.repos.map((r) => `<label class="row"><input type="checkbox" data-repo="${esc(r.name)}" ${state.hidden.includes(r.name) ? '' : 'checked'}> ${esc(r.name)}</label>`).join('') || '<p class="muted">No repositories loaded.</p>';
  const certRows = state.dbCerts.map((c) => `<label class="row">${esc(c.title)} <button class="btn del" data-del="${esc(c.id)}">Remove</button></label>`).join('') || '<p class="muted">None added from here yet.</p>';
  const projRows = [...document.querySelectorAll('#projectsContainer .project-card')].map((el) => { const t = projectTitle(el); return `<label class="row"><span>${esc(t)}</span><input type="checkbox" data-proj="${esc(t)}" ${state.hiddenProjects.includes(t) ? '' : 'checked'}></label>`; }).join('');
  const skillRows = state.skills.map((s) => `<label class="row">${esc(s.name)} <small class="muted">${esc(SKILL_CARDS[s.group] || '')}</small> <button class="btn del" data-delskill="${esc(s.id)}">Remove</button></label>`).join('') || '<p class="muted">None added from here yet.</p>';
  b.innerHTML = `<h3>Profile photo</h3><input type="file" id="p-file" accept="image/*"><button class="btn glow" id="p-save">Update photo</button><p id="p-msg" class="muted"></p>
  <h3>Add skill</h3><input type="text" id="s-name" placeholder="Skill name, e.g. FreeRTOS"><select id="s-group">${SKILL_CARDS.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select><button class="btn glow" id="s-add">Add skill</button>
  <h3>Added skills</h3>${skillRows}
  <h3>Review projects (tick = visible)</h3>${projRows}
  <h3>Resume (Google Drive link)</h3><input type="url" id="a-resume" placeholder="https://drive.google.com/file/d/…/view" value="${esc(state.resumeUrl)}"><button class="btn" id="a-resume-save">Save resume link</button>
  <h3>Visible repositories</h3>${repoRows}
  <h3>Add certificate</h3><input type="text" id="c-title" placeholder="Title"><input type="text" id="c-issuer" placeholder="Issuer (optional)"><input type="text" id="c-date" placeholder="Date, e.g. Oct 2026"><select id="c-cat"><option value="ai">AI &amp; Data</option><option value="programming">Programming</option><option value="embedded">Embedded &amp; Electronics</option><option value="cloud">Cloud, Security &amp; Tools</option></select><input type="file" id="c-file" accept="image/*"><button class="btn glow" id="c-add">Add certificate</button><p id="c-msg" class="muted"></p>
  <h3>Added certificates</h3>${certRows}
  <p><small class="muted">Signed in as ${esc(state.user.email)}</small> <button class="btn" id="g-out">Sign out</button></p>`;
  $('#g-out').onclick = () => fb.au.signOut(fb.auth);
  $('#p-save').onclick = async () => {
    const f = $('#p-file').files[0], msg = $('#p-msg'); if (!f) { msg.textContent = 'Choose a photo first.'; return; }
    try { state.photo = await shrink(f, 500, 0.8); await saveSettings(); applyPhoto(); msg.textContent = 'Photo updated ✓'; } catch (e) { msg.textContent = 'Failed: ' + e.message; }
  };
  $('#s-add').onclick = async () => {
    const name = $('#s-name').value.trim(); if (!name) return;
    const data = { name, group: Number($('#s-group').value), created: Date.now() };
    const ref = await fb.fs.addDoc(fb.fs.collection(fb.db, 'skills'), data);
    state.skills.push({ id: ref.id, ...data }); renderSkills(); renderAdmin();
  };
  b.querySelectorAll('[data-delskill]').forEach((x) => x.addEventListener('click', async (e) => {
    e.preventDefault(); await fb.fs.deleteDoc(fb.fs.doc(fb.db, 'skills', x.dataset.delskill));
    state.skills = state.skills.filter((s) => s.id !== x.dataset.delskill); renderSkills(); renderAdmin();
  }));
  b.querySelectorAll('[data-proj]').forEach((cb) => cb.addEventListener('change', async () => {
    const n = cb.dataset.proj;
    state.hiddenProjects = cb.checked ? state.hiddenProjects.filter((x) => x !== n) : [...new Set([...state.hiddenProjects, n])];
    await saveSettings(); applyProjectVisibility();
  }));
  $('#a-resume-save').onclick = async () => { state.resumeUrl = $('#a-resume').value.trim(); await saveSettings(); renderResume(); $('#a-resume-save').textContent = 'Saved ✓'; };
  b.querySelectorAll('[data-repo]').forEach((cb) => cb.addEventListener('change', async () => {
    const n = cb.dataset.repo;
    state.hidden = cb.checked ? state.hidden.filter((x) => x !== n) : [...new Set([...state.hidden, n])];
    await saveSettings(); renderRepos();
  }));
  b.querySelectorAll('[data-del]').forEach((x) => x.addEventListener('click', async (e) => {
    e.preventDefault();
    await fb.fs.deleteDoc(fb.fs.doc(fb.db, 'certificates', x.dataset.del));
    state.dbCerts = state.dbCerts.filter((c) => c.id !== x.dataset.del); renderCerts(); renderAdmin();
  }));
  $('#c-add').onclick = async () => {
    const msg = $('#c-msg'), title = $('#c-title').value.trim(), f = $('#c-file').files[0];
    if (!title || !f) { msg.textContent = 'Title and image are required.'; return; }
    msg.textContent = 'Uploading…';
    try {
      const image = await shrink(f);
      const data = { title, issuer: $('#c-issuer').value.trim(), date: $('#c-date').value.trim(), category: $('#c-cat').value, image, created: Date.now() };
      const ref = await fb.fs.addDoc(fb.fs.collection(fb.db, 'certificates'), data);
      state.dbCerts.unshift({ id: ref.id, ...data }); renderCerts(); renderAdmin();
    } catch (e) { msg.textContent = 'Failed: ' + e.message; }
  };
}
function shrink(file, max = 1000, q = 0.75) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      const out = c.toDataURL('image/jpeg', q);
      out.length < 900000 ? res(out) : rej(new Error('Image too large'));
    };
    img.onerror = () => rej(new Error('Not a valid image'));
    img.src = u;
  });
}

/* ---------- Boot ---------- */
(async () => {
  await Promise.all([initFirebase(), loadStaticCerts()]);
  renderCerts(); renderResume();
  await loadRemoteData();
  renderCerts(); renderResume(); applyPhoto(); renderSkills(); applyProjectVisibility();
  loadRepos();
})();
