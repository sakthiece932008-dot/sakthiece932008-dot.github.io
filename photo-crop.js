export function setupPhotoCrop(isOwner) {
  const form = document.querySelector('#photo');
  const input = form.querySelector('input[type=file]');
  const dialog = document.createElement('dialog');
  dialog.className = 'crop-dialog';
  dialog.innerHTML = `<style>
    .crop-dialog { width:min(92vw,520px); max-height:90vh; border:1px solid #475569; border-radius:24px; padding:22px; background:#172235; color:#e2e8f0; box-shadow:0 24px 80px #0008 }
    .crop-dialog::backdrop { background:#080e1dcc; backdrop-filter:blur(5px) }
    .crop-stage { position:relative; overflow:hidden; margin:16px auto; touch-action:none; user-select:none; line-height:0 }
    .crop-stage img { display:block; width:100%; pointer-events:none }
    .crop-box { position:absolute; border:2px solid #a5f3fc; box-shadow:0 0 0 999px #0008; cursor:move; touch-action:none }
    .crop-handle { position:absolute; width:20px; height:20px; border:2px solid #164e63; border-radius:50%; background:#a5f3fc; touch-action:none }
    .crop-handle[data-corner=tl] { top:-10px; left:-10px; cursor:nwse-resize }
    .crop-handle[data-corner=tr] { top:-10px; right:-10px; cursor:nesw-resize }
    .crop-handle[data-corner=bl] { bottom:-10px; left:-10px; cursor:nesw-resize }
    .crop-handle[data-corner=br] { bottom:-10px; right:-10px; cursor:nwse-resize }
    .crop-actions { display:flex; flex-wrap:wrap; gap:8px }
    .crop-actions button { font-size:14px }
  </style><h2>Frame your photo</h2><p>Drag the selection to move it. Drag a corner to resize.</p>
  <div class="crop-stage"><img alt="Photo to crop"><div class="crop-box">
  <i class="crop-handle" data-corner="tl"></i><i class="crop-handle" data-corner="tr"></i>
  <i class="crop-handle" data-corner="bl"></i><i class="crop-handle" data-corner="br"></i>
  </div></div><div class="crop-actions"><button type="button" data-action="rotate">Rotate</button>
  <button type="button" data-action="cancel">Cancel</button><button type="button" data-action="apply">Use crop</button></div>`;
  document.body.append(dialog);
  const stage = dialog.querySelector('.crop-stage');
  const display = stage.querySelector('img');
  const box = stage.querySelector('.crop-box');
  let source, selection, drag, cropped = '';
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  function paint() {
    const { x, y, size } = selection;
    Object.assign(box.style, { left: x + 'px', top: y + 'px', width: size + 'px', height: size + 'px' });
  }
  function resetFrame() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const size = Math.min(width, height) * .85;
    selection = { x: (width - size) / 2, y: (height - size) / 2, size };
    paint();
  }
  async function showSource() {
    display.src = source.toDataURL('image/jpeg', .95);
    await display.decode();
    stage.style.width = Math.min(420, window.innerWidth * .75, 380 * source.width / source.height) + 'px';
    resetFrame();
  }
  input.addEventListener('change', async () => {
    cropped = '';
    const file = input.files[0];
    if (!file) return;
    try {
      const image = await createImageBitmap(file);
      source = document.createElement('canvas');
      const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
      source.width = Math.round(image.width * scale);
      source.height = Math.round(image.height * scale);
      source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
      image.close();
      dialog.showModal();
      await showSource();
    } catch (error) { document.querySelector('#status').textContent = error.message; }
  });
  box.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    drag = { pointer: event.pointerId, corner: event.target.dataset.corner, x: event.clientX, y: event.clientY, start: { ...selection } };
    box.setPointerCapture(event.pointerId);
  });
  box.addEventListener('pointermove', (event) => {
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const start = drag.start, width = stage.clientWidth, height = stage.clientHeight;
    if (!drag.corner) {
      selection.x = clamp(start.x + dx, 0, width - start.size);
      selection.y = clamp(start.y + dy, 0, height - start.size);
    } else {
      const left = drag.corner.includes('l'), top = drag.corner.includes('t');
      const anchorX = left ? start.x + start.size : start.x;
      const anchorY = top ? start.y + start.size : start.y;
      const limit = Math.min(left ? anchorX : width - anchorX, top ? anchorY : height - anchorY);
      const change = Math.abs(dx) > Math.abs(dy) ? (left ? -dx : dx) : (top ? -dy : dy);
      const size = clamp(start.size + change, Math.min(32, limit), limit);
      selection = { x: left ? anchorX - size : anchorX, y: top ? anchorY - size : anchorY, size };
    }
    paint();
  });
  const endDrag = () => { drag = null; };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);
  dialog.querySelector('[data-action=rotate]').onclick = async () => {
    const rotated = document.createElement('canvas');
    rotated.width = source.height;
    rotated.height = source.width;
    const context = rotated.getContext('2d');
    context.translate(rotated.width, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(source, 0, 0);
    source = rotated;
    await showSource();
  };
  dialog.querySelector('[data-action=cancel]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!cropped) input.value = '';
  });
  dialog.querySelector('[data-action=apply]').onclick = () => {
    const scale = source.width / stage.clientWidth;
    const output = document.createElement('canvas');
    output.width = output.height = 600;
    output.getContext('2d').drawImage(source, selection.x * scale, selection.y * scale,
      selection.size * scale, selection.size * scale, 0, 0, 600, 600);
    cropped = output.toDataURL('image/jpeg', .85);
    document.querySelector('#preview').src = cropped;
    document.querySelector('#preview').hidden = false;
    dialog.close();
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!cropped || !isOwner()) return;
    try {
      await window.saveCroppedPhoto(cropped);
      document.querySelector('#status').textContent = 'Profile photo saved.';
      cropped = '';
      form.reset();
    } catch (error) { document.querySelector('#status').textContent = error.message; }
  }, true);
}
