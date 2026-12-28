// Touch joystick, dash button and keyboard controls.

const KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput({ joystick, knob, dashButton, onDash, isActive }) {
  const held = new Set();
  const stick = { x: 0, y: 0, pointer: null };

  function moveStick(event) {
    const box = joystick.getBoundingClientRect();
    const radius = 50;
    let x = event.clientX - (box.left + box.width / 2);
    let y = event.clientY - (box.top + box.height / 2);
    const length = Math.hypot(x, y);
    if (length > radius) {
      x = (x / length) * radius;
      y = (y / length) * radius;
    }
    knob.style.transform = `translate(${x}px, ${y}px)`;
    const dead = Math.hypot(x, y) < 8; // ignore tiny thumb wobbles
    stick.x = dead ? 0 : x / radius;
    stick.y = dead ? 0 : y / radius;
  }

  function resetStick() {
    stick.x = 0;
    stick.y = 0;
    stick.pointer = null;
    knob.style.transform = '';
  }

  // Pointer events track each finger separately, so you can move and dash at once.
  joystick.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    stick.pointer = e.pointerId;
    try { joystick.setPointerCapture(e.pointerId); } catch { /* already released */ }
    moveStick(e);
  });
  joystick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.pointer) moveStick(e);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    joystick.addEventListener(type, (e) => {
      if (e.pointerId === stick.pointer) resetStick();
    });
  }

  dashButton.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dashButton.classList.add('pressed');
    onDash();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    dashButton.addEventListener(type, () => dashButton.classList.remove('pressed'));
  }

  window.addEventListener('keydown', (e) => {
    if (!isActive() || e.target instanceof HTMLInputElement) return;
    if (KEYS[e.code]) {
      e.preventDefault();
      held.add(e.code);
    } else if (e.code === 'Space' || e.code === 'KeyJ') {
      e.preventDefault();
      if (!e.repeat) onDash();
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));

  function reset() {
    held.clear();
    resetStick();
  }
  window.addEventListener('blur', reset);

  // Stop the page from scrolling, zooming or showing menus while playing.
  for (const type of ['touchmove', 'gesturestart', 'dblclick', 'contextmenu']) {
    document.addEventListener(type, (e) => {
      if (isActive()) e.preventDefault();
    }, { passive: false });
  }

  return {
    reset,
    /** Current direction, each axis from -1 to 1. */
    read() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        x += KEYS[code][0];
        y += KEYS[code][1];
      }
      if (x || y) {
        const length = Math.hypot(x, y);
        return { x: x / length, y: y / length };
      }
      return { x: stick.x, y: stick.y };
    },
  };
}
