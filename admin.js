import { setupEditor } from './portfolio-tools.js?v=experience-1';
import { CONFIG } from './config.js';

const $ = (selector) => document.querySelector(selector);
const status = (message) => { $('#status').textContent = message; };
const version = '10.14.1';
let auth, db, firebaseAuth, firestore;

function isOwner(user) {
  return user?.emailVerified && user.email?.toLowerCase() === CONFIG.adminEmail.toLowerCase()
    && user.providerData.some((provider) => provider.providerId === 'google.com');
}

async function initialize() {
  if (!CONFIG.firebase?.apiKey || !CONFIG.firebase?.projectId) {
    status('Google sign-in is awaiting Firebase configuration. See SETUP.md.');
    return;
  }
  const base = 'https://www.gstatic.com/firebasejs/' + version;
  const [app, au, fs] = await Promise.all([
    import(base + '/firebase-app.js'),
    import(base + '/firebase-auth.js'),
    import(base + '/firebase-firestore.js')
  ]);
  firebaseAuth = au;
  firestore = fs;
  const instance = app.initializeApp(CONFIG.firebase);
  auth = au.getAuth(instance);
  await au.setPersistence(auth, au.inMemoryPersistence);
  db = fs.getFirestore(instance);
  au.onAuthStateChanged(auth, async (user) => {
    $('#panel').hidden = true;
    $('#login').hidden = false;
    if (!user) return;
    if (!isOwner(user)) {
      await au.signOut(auth);
      status('This Google account does not have owner access.');
      return;
    }
    setupEditor(db, firestore, () => isOwner(auth.currentUser));
    $('#identity').textContent = 'Signed in as ' + user.email;
    $('#panel').hidden = false;
    $('#login').hidden = true;
    try {
      const settings = await fs.getDoc(fs.doc(db, 'site', 'settings'));
      $('#preview').src = settings.data()?.photo || 'assets/images/profile.jpg';
      $('#preview').hidden = false;
      if (settings.data()?.resumeUrl) $('#resume').elements.url.value = settings.data().resumeUrl;
    } catch (error) { status(error.message); }
  });
  $('#google').disabled = false;
}

$('#google').onclick = async () => {
  try {
    const provider = new firebaseAuth.GoogleAuthProvider();
    provider.setCustomParameters({ login_hint: CONFIG.adminEmail });
    await firebaseAuth.signInWithPopup(auth, provider);
    status('');
  } catch (error) { status(error.message); }
};

$('#logout').onclick = async () => {
  await firebaseAuth.signOut(auth);
  $('#preview').src = 'assets/images/profile.jpg';
  status('Signed out.');
};

async function shrink(file, maximum) {
  if (!file || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP image.');
  }
  const image = await createImageBitmap(file);
  const scale = Math.min(1, maximum / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const result = canvas.toDataURL('image/jpeg', 0.8);
  if (result.length > 800000) throw new Error('Image is too large. Choose a smaller image.');
  return result;
}

function bindForm(selector, save) {
  $(selector).onsubmit = async (event) => {
    event.preventDefault();
    if (!isOwner(auth?.currentUser)) { status('Sign in as the owner first.'); return; }
    const form = event.currentTarget;
    const button = form.querySelector('button');
    button.disabled = true;
    status('Saving…');
    try {
      await save(form);
      status('Saved. The portfolio will display the updated content on refresh.');
    } catch (error) { status('Could not save: ' + error.message); }
    finally { button.disabled = false; }
  };
}

bindForm('#photo', async (form) => {
  const photo = await shrink(form.querySelector('input').files[0], 1200);
  await firestore.setDoc(firestore.doc(db, 'site', 'settings'), { photo }, { merge: true });
  $('#preview').src = photo;
  form.reset();
});

bindForm('#certificate', async (form) => {
  const data = new FormData(form);
  const image = await shrink(data.get('image'), 1000);
  await firestore.addDoc(firestore.collection(db, 'certificates'), {
    title: data.get('title').trim(), issuer: data.get('issuer').trim(),
    date: data.get('date').trim(), category: data.get('category'), image, created: Date.now()
  });
  form.reset();
});

bindForm('#resume', async (form) => {
  const url = new URL(form.elements.url.value);
  if (url.protocol !== 'https:' || url.hostname !== 'drive.google.com') throw new Error('Enter a Google Drive HTTPS link.');
  await firestore.setDoc(firestore.doc(db, 'site', 'settings'), { resumeUrl: url.href }, { merge: true });
});

initialize().catch((error) => status('Could not initialize sign-in: ' + error.message));
