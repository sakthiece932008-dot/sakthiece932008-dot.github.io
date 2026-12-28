import { CONFIG } from './config.js';

const base = 'https://www.gstatic.com/firebasejs/10.14.1';
const $ = (selector) => document.querySelector(selector);
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};

async function storeFile(db, fs, file) {
  if (!file || file.size > 5 * 1024 * 1024) throw new Error('Choose a file up to 5 MB.');
  const id = crypto.randomUUID();
  const data = new Uint8Array(await file.arrayBuffer());
  const batch = fs.writeBatch(db);
  const count = Math.ceil(data.length / 48000);
  for (let index = 0; index < count; index++) {
    const chunk = data.subarray(index * 48000, (index + 1) * 48000);
    const encoded = btoa(String.fromCharCode(...chunk));
    batch.set(fs.doc(db, 'portfolioFiles', id, 'chunks', String(index)), { encoded });
  }
  const metadata = { id, name: file.name, type: file.type || 'application/octet-stream', count };
  batch.set(fs.doc(db, 'portfolioFiles', id), metadata);
  await batch.commit();
  return metadata;
}

async function downloadFile(db, fs, file) {
  const parts = await Promise.all(Array.from({ length: file.count }, async (_, index) => {
    const chunk = await fs.getDoc(fs.doc(db, 'portfolioFiles', file.id, 'chunks', String(index)));
    if (!chunk.exists()) throw new Error('File is unavailable.');
    return Uint8Array.from(atob(chunk.data().encoded), (char) => char.charCodeAt(0));
  }));
  const url = URL.createObjectURL(new Blob(parts, { type: file.type }));
  const link = element('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function setupEditor(db, fs, isOwner) {
  const panel = $('#panel');
  if ($('#project-editor')) return;
  window.saveCroppedPhoto = (photo) => fs.setDoc(fs.doc(db, 'site', 'settings'), { photo }, { merge: true });
  const section = element('section');
  section.className = 'card';
  section.id = 'project-editor';
  section.innerHTML = `<h2>Projects</h2>
    <label>Select project<select id="project-select"></select></label>
    <label>Title<input id="project-title" maxlength="100"></label>
    <label>Description<input id="project-description" maxlength="1000"></label>
    <label>Status<input id="project-status" maxlength="60"></label>
    <label>Category<select id="project-category"><option value="embedded">Embedded &amp; IoT</option><option value="ai">AI &amp; Defence</option><option value="systems">OS &amp; Servers</option></select></label>
    <label>Technologies (comma separated)<input id="project-tags"></label>
    <label>Project file (up to 5 MB, optional)<input id="project-file" type="file"></label>
    <button id="project-save" type="button">Save project</button>`;
  panel.append(section);
  const projects = new Map();
  const select = $('#project-select');
  const addOption = (id, title) => {
    const option = element('option', title);
    option.value = id;
    select.append(option);
  };
  addOption('new', 'New project');
  const fill = () => {
    const project = projects.get(select.value) || {};
    $('#project-title').value = project.title || '';
    $('#project-description').value = project.description || '';
    $('#project-status').value = project.status || '';
    $('#project-category').value = project.category || 'embedded';
    $('#project-tags').value = (project.tags || []).join(', ');
    $('#project-file').value = '';
  };
  select.onchange = fill;
  async function load() {
    const page = await fetch('./index.html', { cache: 'no-cache' });
    const doc = new DOMParser().parseFromString(await page.text(), 'text/html');
    doc.querySelectorAll('.project-card').forEach((card, index) => {
      const project = {
        title: card.querySelector('h3')?.textContent.trim() || 'Project',
        description: card.querySelector('p')?.textContent.trim() || '',
        status: card.lastElementChild?.querySelector('span')?.textContent.trim() || '',
        category: card.dataset.category,
        tags: [...card.querySelectorAll('.flex-wrap span')].map((tag) => tag.textContent.trim())
      };
      const id = 'existing-' + index;
      projects.set(id, project);
      addOption(id, project.title);
    });
    const saved = await fs.getDocs(fs.collection(db, 'projects'));
    saved.docs.forEach((doc) => {
      const existed = projects.has(doc.id);
      projects.set(doc.id, doc.data());
      if (!existed) addOption(doc.id, doc.data().title);
    });
    [...select.options].forEach((option) => {
      if (projects.has(option.value)) option.textContent = projects.get(option.value).title;
    });
  }
  load().catch((error) => { $('#status').textContent = error.message; });
  $('#project-save').onclick = async () => {
    if (!isOwner()) return;
    const button = $('#project-save');
    button.disabled = true;
    try {
      const title = $('#project-title').value.trim();
      if (!title) throw new Error('Enter a project title.');
      const id = select.value === 'new' ? crypto.randomUUID() : select.value;
      const project = {
        ...projects.get(id), title,
        description: $('#project-description').value.trim(),
        status: $('#project-status').value.trim(),
        category: $('#project-category').value,
        tags: $('#project-tags').value.split(',').map((tag) => tag.trim()).filter(Boolean)
      };
      const file = $('#project-file').files[0];
      if (file) project.files = [...(project.files || []), await storeFile(db, fs, file)];
      await fs.setDoc(fs.doc(db, 'projects', id), project);
      if (!projects.has(id)) addOption(id, title);
      projects.set(id, project);
      select.value = id;
      fill();
      $('#status').textContent = 'Project saved.';
    } catch (error) { $('#status').textContent = error.message; }
    finally { button.disabled = false; }
  };
  setupCrop(isOwner);
  const resume = element('section');
  resume.className = 'card';
  resume.innerHTML = '<h2>Upload résumé PDF</h2><input id="resume-file" type="file" accept="application/pdf"><button id="resume-upload" type="button">Publish résumé</button>';
  panel.append(resume);
  $('#resume-upload').onclick = async () => {
    if (!isOwner()) return;
    try {
      const file = $('#resume-file').files[0];
      if (!file || !file.name.toLowerCase().endsWith('.pdf')) throw new Error('Choose a PDF.');
      const metadata = await storeFile(db, fs, file);
      await fs.setDoc(fs.doc(db, 'site', 'settings'), { resumeFile: metadata }, { merge: true });
      $('#status').textContent = 'Résumé published.';
    } catch (error) { $('#status').textContent = error.message; }
  };
}

function setupCrop(isOwner) {
  const form = $('#photo');
  const canvas = element('canvas');
  canvas.width = canvas.height = 600;
  canvas.style.cssText = 'width:240px;height:240px;border-radius:50%;display:block';
  const controls = element('div');
  controls.innerHTML = `<label>Zoom<input id="zoom" type="range" min="1" max="4" step=".01" value="1"></label>
    <label>Horizontal position<input id="crop-x" type="range" min="-100" max="100" value="0"></label>
    <label>Vertical position<input id="crop-y" type="range" min="-100" max="100" value="0"></label>
    <button id="rotate" type="button">Rotate 90°</button>`;
  form.querySelector('#preview').after(canvas, controls);
  let image, angle = 0;
  const draw = () => {
    if (!image) return;
    const context = canvas.getContext('2d');
    const rotated = angle % 180 !== 0;
    const width = rotated ? image.height : image.width;
    const height = rotated ? image.width : image.height;
    const scale = Math.max(600 / width, 600 / height) * Number($('#zoom').value);
    const dx = (width * scale - 600) / 2 * Number($('#crop-x').value) / 100;
    const dy = (height * scale - 600) / 2 * Number($('#crop-y').value) / 100;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, 600, 600);
    context.translate(300 - dx, 300 - dy);
    context.rotate(angle * Math.PI / 180);
    context.drawImage(image, -image.width * scale / 2, -image.height * scale / 2, image.width * scale, image.height * scale);
  };
  form.querySelector('input[type=file]').addEventListener('change', async (event) => {
    if (!event.target.files[0]) return;
    image?.close();
    image = await createImageBitmap(event.target.files[0]);
    $('#preview').hidden = true;
    angle = 0;
    $('#zoom').value = 1;
    $('#crop-x').value = $('#crop-y').value = 0;
    draw();
  });
  controls.oninput = draw;
  $('#rotate').onclick = () => { angle = (angle + 90) % 360; draw(); };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!image || !isOwner()) return;
    try {
      await window.saveCroppedPhoto(canvas.toDataURL('image/jpeg', .85));
      $('#preview').src = canvas.toDataURL('image/jpeg', .85);
      $('#preview').hidden = false;
      $('#status').textContent = 'Profile photo saved.';
      image.close();
      image = null;
      form.reset();
    } catch (error) { $('#status').textContent = error.message; }
  }, true);
}

export async function renderPortfolioTools() {
  if (!CONFIG.firebase?.projectId) return;
  const [app, fs] = await Promise.all([
    import(base + '/firebase-app.js'), import(base + '/firebase-firestore.js')
  ]);
  const instance = app.getApps().length ? app.getApp() : app.initializeApp(CONFIG.firebase);
  const db = fs.getFirestore(instance);
  const cards = [...document.querySelectorAll('#projectsContainer .project-card')];
  const projects = await fs.getDocs(fs.collection(db, 'projects'));
  projects.docs.forEach((doc) => {
    const project = doc.data();
    let card;
    if (doc.id.startsWith('existing-')) {
      card = cards[Number(doc.id.slice(9))];
      if (!card) return;
      card.querySelector('h3').textContent = project.title;
      card.querySelector('p').textContent = project.description;
      const status = card.lastElementChild?.querySelector('span');
      if (status) status.textContent = project.status;
      const tags = card.querySelector('.flex-wrap');
      if (tags) {
        const template = tags.querySelector('span')?.cloneNode(false) || element('span');
        tags.replaceChildren(...project.tags.map((tag) => {
          const node = template.cloneNode(false);
          node.textContent = tag;
          return node;
        }));
      }
    } else {
      card = element('div');
      card.className = 'project-card rounded-2xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 p-6 flex flex-col gap-3';
      card.append(element('h3', project.title), element('p', project.description), element('p', project.tags.join(' · ')));
      $('#projectsContainer').append(card);
    }
    card.dataset.category = project.category;
    const button = card.querySelector('button') || element('button', 'View Specifications →');
    button.onclick = () => window.openModal(project.title, project.description);
    if (!button.parentNode) card.append(button);
    if (!doc.id.startsWith('existing-')) card.append(element('p', project.status));
    if (project.files?.length) {
      const files = element('div');
      files.append(element('strong', 'Project files'));
      project.files.forEach((file) => {
        const link = element('button', 'Download ' + file.name);
        link.className = 'text-indigo-600 dark:text-indigo-400 block underline';
        link.onclick = () => downloadFile(db, fs, file).catch((error) => alert(error.message));
        files.append(link);
      });
      card.append(files);
    }
  });
  const settings = await fs.getDoc(fs.doc(db, 'site', 'settings'));
  const file = settings.data()?.resumeFile;
  if (file) {
    const link = $('#resume-btn');
    link.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      downloadFile(db, fs, file).catch((error) => alert(error.message));
    }, true);
  }
}
