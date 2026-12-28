const $ = (selector) => document.querySelector(selector);
const make = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text || '';
  return node;
};

async function existing() {
  const response = await fetch('./index.html', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Could not load existing experience.');
  const page = new DOMParser().parseFromString(await response.text(), 'text/html');
  return [...page.querySelectorAll('#experience h3')].map((heading, index) => {
    const card = heading.closest('.relative.group');
    return {
      id: 'existing-' + index,
      title: heading.textContent.trim(),
      date: heading.parentElement.querySelector('span')?.textContent.trim() || '',
      company: card.querySelector('p')?.textContent.trim() || '',
      description: card.querySelectorAll('p')[1]?.textContent.trim() || ''
    };
  });
}

export function setupExperience(db, fs, isOwner) {
  if ($('#experience-editor')) return;
  const section = make('section');
  section.id = 'experience-editor';
  section.className = 'card';
  section.innerHTML = `<h2>Internships &amp; Experience</h2>
    <label>Entry<select id="experience-select"></select></label>
    <label>Role / title<input id="experience-title" maxlength="150"></label>
    <label>Company and location<input id="experience-company" maxlength="200"></label>
    <label>Dates / duration<input id="experience-date" maxlength="80"></label>
    <label>Description<textarea id="experience-description" maxlength="2000" rows="5" style="width:100%;padding:12px;border-radius:12px"></textarea></label>
    <button type="button" id="experience-save">Save experience</button>`;
  $('#panel').append(section);
  const entries = new Map();
  const select = $('#experience-select');
  const add = (id, title) => {
    const option = make('option', title);
    option.value = id;
    select.append(option);
  };
  add('new', 'New internship / experience');
  const fill = () => {
    const entry = entries.get(select.value) || {};
    for (const key of ['title', 'company', 'date', 'description']) {
      $('#experience-' + key).value = entry[key] || '';
    }
  };
  select.onchange = fill;
  Promise.all([existing(), fs.getDocs(fs.collection(db, 'experience'))]).then(([initial, snapshot]) => {
    initial.forEach((entry) => { entries.set(entry.id, entry); add(entry.id, entry.title); });
    snapshot.docs.forEach((doc) => {
      const entry = { ...doc.data(), id: doc.id };
      const option = [...select.options].find((item) => item.value === doc.id);
      entries.set(doc.id, entry);
      if (option) option.textContent = entry.title;
      else add(doc.id, entry.title);
    });
    fill();
  }).catch((error) => { $('#status').textContent = error.message; });
  $('#experience-save').onclick = async () => {
    if (!isOwner()) return;
    const button = $('#experience-save');
    button.disabled = true;
    try {
      const id = select.value === 'new' ? crypto.randomUUID() : select.value;
      const entry = {};
      for (const key of ['title', 'company', 'date', 'description']) {
        entry[key] = $('#experience-' + key).value.trim();
      }
      if (!entry.title || !entry.company) throw new Error('Enter a role and company.');
      await fs.setDoc(fs.doc(db, 'experience', id), entry);
      if (!entries.has(id)) add(id, entry.title);
      entries.set(id, entry);
      [...select.options].find((option) => option.value === id).textContent = entry.title;
      select.value = id;
      $('#status').textContent = 'Experience saved.';
    } catch (error) { $('#status').textContent = error.message; }
    finally { button.disabled = false; }
  };
}

export async function loadExperience() {
  const { CONFIG } = await import('./config.js');
  const base = 'https://www.gstatic.com/firebasejs/10.14.1';
  const [app, fs] = await Promise.all([import(base + '/firebase-app.js'), import(base + '/firebase-firestore.js')]);
  const instance = app.getApps().length ? app.getApp() : app.initializeApp(CONFIG.firebase);
  await renderExperience(fs.getFirestore(instance), fs);
}

export async function renderExperience(db, fs) {
  const snapshot = await fs.getDocs(fs.collection(db, 'experience'));
  const cards = [...document.querySelectorAll('#experience .relative.group')];
  const timeline = $('#experience .border-l-2');
  snapshot.docs.forEach((doc) => {
    const entry = doc.data();
    const card = doc.id.startsWith('existing-') ? cards[Number(doc.id.slice(9))] : make('div');
    if (!card) return;
    if (doc.id.startsWith('existing-')) {
      card.querySelector('h3').textContent = entry.title;
      card.querySelector('h3').parentElement.querySelector('span').textContent = entry.date;
      const paragraphs = card.querySelectorAll('p');
      paragraphs[0].textContent = entry.company;
      paragraphs[1].textContent = entry.description;
    } else {
      card.className = 'p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm';
      card.append(make('h3', entry.title), make('p', entry.date), make('p', entry.company), make('p', entry.description));
      timeline.append(card);
    }
  });
}
