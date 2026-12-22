import { sectionFromHash } from './sections.js';
import { renderNav, renderSection } from './shell.js';
import { startOffline } from './offline.js';
import { startViewportGuard } from './viewport.js';

const content = document.getElementById('content');
const nav = document.getElementById('nav');
let offline = { supported: true, version: null };

function render() {
  const section = sectionFromHash(location.hash);
  renderNav(document, nav, section.id);
  renderSection(document, content, section, { offline, onUpdate: () => location.reload() });
  document.title = `${section.title} — Iron Budget`;
}

window.addEventListener('hashchange', () => {
  render();
  content.scrollTop = 0;
  content.focus({ preventScroll: true });
});

render();
startViewportGuard(window);
startOffline(window, (state) => {
  if (state.supported === offline.supported && state.version === offline.version) return;
  offline = state;
  render();
});
