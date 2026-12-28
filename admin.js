const repo = 'sakthiece932008-dot/sakthiece932008-dot.github.io';
const api = 'https://api.github.com';
const $ = (selector) => document.querySelector(selector);
let token = '';

function status(message) {
  $('#status').textContent = message;
}

async function request(path, options = {}) {
  const response = await fetch(api + path, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...options.headers
    }
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || 'GitHub request failed (' + response.status + ')');
  }
  return response.json();
}

function encodeBytes(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

async function fileContent(file) {
  if (!file || file.size > 10 * 1024 * 1024) throw new Error('Choose a file under 10 MB.');
  return encodeBytes(new Uint8Array(await file.arrayBuffer()));
}

async function publishFiles(files, message, expectedHead) {
  const base = '/repos/' + repo;
  const head = await request(base + '/git/ref/heads/main');
  if (expectedHead && head.object.sha !== expectedHead) throw new Error('Repository changed. Please retry.');
  const commit = await request(base + '/git/commits/' + head.object.sha);
  const entries = [];
  for (const file of files) {
    const blob = await request(base + '/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: file.content, encoding: 'base64' })
    });
    entries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const tree = await request(base + '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: commit.tree.sha, tree: entries })
  });
  const next = await request(base + '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message, tree: tree.sha, parents: [head.object.sha] })
  });
  await request(base + '/git/refs/heads/main', {
    method: 'PATCH',
    body: JSON.stringify({ sha: next.sha, force: false })
  });
  return next.sha;
}

function bindForm(selector, action) {
  $(selector).addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const buttons = [...document.querySelectorAll('button')];
    buttons.forEach((button) => { button.disabled = true; });
    status('Working…');
    try {
      await action(form);
    } catch (error) {
      status(error.message);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
}

bindForm('#login', async () => {
  token = $('#token').value.trim();
  try {
    const user = await request('/user');
    const repository = await request('/repos/' + repo);
    if (user.login.toLowerCase() !== 'sakthiece932008-dot' || !repository.permissions?.push) {
      throw new Error('Sign in with Sakthi’s GitHub account and repository write access.');
    }
    $('#token').value = '';
    $('#login').hidden = true;
    $('#panel').hidden = false;
    status('Signed in as ' + user.login);
  } catch (error) {
    token = '';
    throw error;
  }
});

$('#logout').addEventListener('click', () => {
  token = '';
  $('#panel').hidden = true;
  $('#login').hidden = false;
  status('Signed out.');
});

bindForm('#photo', async (form) => {
  const file = form.querySelector('input').files[0];
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type)) throw new Error('Choose a supported image.');
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const content = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  await publishFiles([{ path: 'assets/images/profile.jpg', content }], 'Update portfolio profile photo');
  form.reset();
  status('Photo committed. GitHub Pages will redeploy automatically.');
});

bindForm('#certificate', async (form) => {
  const data = new FormData(form);
  const pdf = data.get('pdf');
  if (pdf.type !== 'application/pdf' && !pdf.name.toLowerCase().endsWith('.pdf')) throw new Error('Choose a PDF.');
  const id = crypto.randomUUID();
  const base = 'assets/certificates/';
  const entry = {
    title: data.get('title').trim(),
    issuer: data.get('issuer').trim(),
    date: data.get('date').trim(),
    category: data.get('category'),
    file: id + '.pdf'
  };
  const files = [{ path: base + entry.file, content: await fileContent(pdf) }];
  const thumb = data.get('thumb');
  if (thumb?.size) {
    if (!['image/jpeg', 'image/png'].includes(thumb.type)) throw new Error('Choose a JPEG or PNG preview.');
    entry.thumb = 'thumbs/' + id + (thumb.type === 'image/png' ? '.png' : '.jpg');
    files.push({ path: base + entry.thumb, content: await fileContent(thumb) });
  }
  const head = await request('/repos/' + repo + '/git/ref/heads/main');
  const catalog = await request('/repos/' + repo + '/contents/' + base + 'certificates.json?ref=' + head.object.sha);
  const bytes = Uint8Array.from(atob(catalog.content.replace(/\s/g, '')), (char) => char.charCodeAt(0));
  const entries = JSON.parse(new TextDecoder().decode(bytes));
  entries.unshift(entry);
  files.push({ path: base + 'certificates.json', content: encodeBytes(new TextEncoder().encode(JSON.stringify(entries, null, 2))) });
  await publishFiles(files, 'Add certificate: ' + entry.title, head.object.sha);
  form.reset();
  status('Certificate committed. GitHub Pages will redeploy automatically.');
});

bindForm('#upload', async (form) => {
  const file = form.querySelector('input[type=file]').files[0];
  const name = form.elements.name.value;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name)) throw new Error('Choose a valid file name.');
  await publishFiles([{ path: 'assets/uploads/' + name, content: await fileContent(file) }], 'Upload ' + name);
  form.reset();
  status('File committed to assets/uploads. GitHub Pages will redeploy automatically.');
});
