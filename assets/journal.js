const outline = document.querySelector('.journal-outline');
const entries = outline ? [...outline.querySelectorAll('a[href^="#"]')].map(link => ({
  link,
  heading: document.getElementById(link.hash.slice(1)),
})).filter(entry => entry.heading) : [];
const header = document.querySelector('.site-header');
const articleBody = document.querySelector('.article-body');
const progressBar = document.querySelector('.journal-progress');
let current;
let frame;

function updateReadingPosition() {
  frame = undefined;
  const headerBottom = header.getBoundingClientRect().bottom;
  const body = articleBody.getBoundingClientRect();
  const availableHeight = window.innerHeight - headerBottom;
  const distance = Math.max(1, body.height - availableHeight);
  const progress = Math.min(1, Math.max(0, (headerBottom - body.top) / distance));
  progressBar.style.transform = `scaleX(${progress})`;

  const threshold = headerBottom + 48;
  let active;
  for (const entry of entries) {
    if (entry.heading.getBoundingClientRect().top > threshold) break;
    active = entry;
  }
  if (active === current) return;
  current?.link.removeAttribute('aria-current');
  active?.link.setAttribute('aria-current', 'location');
  current = active;
}

function scheduleUpdate() {
  if (frame === undefined) frame = requestAnimationFrame(updateReadingPosition);
}

if (header && articleBody && progressBar) {
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('load', scheduleUpdate, { once: true });
  if ('ResizeObserver' in window) new ResizeObserver(scheduleUpdate).observe(articleBody);
  updateReadingPosition();
}
