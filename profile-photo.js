import { CONFIG } from './config.js';

const container = document.querySelector('#profile-pic');
const image = container?.querySelector('img');

async function loadProfilePhoto() {
  if (!image) return;
  const { projectId, apiKey } = CONFIG.firebase;
  const endpoint = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId)
    + '/databases/(default)/documents/site/settings?key=' + encodeURIComponent(apiKey);
  try {
    const response = await fetch(endpoint, { cache: 'no-store' });
    let photo;
    if (response.status === 404) {
      photo = null;
    } else {
      if (!response.ok) throw new Error('Photo settings unavailable');
      const document = await response.json();
      photo = document.fields?.photo?.stringValue;
    }
    const source = photo || 'assets/images/profile.jpg';
    const decoded = new Image();
    decoded.src = source;
    await decoded.decode();
    image.src = source;
    image.hidden = false;
  } catch (error) {
    console.warn('Could not load the saved profile photo', error);
    setTimeout(loadProfilePhoto, 5000);
  }
}

loadProfilePhoto();
