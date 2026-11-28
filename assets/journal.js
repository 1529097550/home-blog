const outline = document.querySelector('.journal-outline');
if (outline) {
  const entries = [...outline.querySelectorAll('a[href^="#"]')].map(link => ({
    link,
    heading: document.getElementById(link.hash.slice(1)),
  })).filter(entry => entry.heading);
  const header = document.querySelector('.site-header');
  let current;
  let frame;

  function updateOutline() {
    frame = undefined;
    const threshold = header.getBoundingClientRect().bottom + 48;
    let active = entries[0];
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
    if (frame === undefined) frame = requestAnimationFrame(updateOutline);
  }

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);
  window.addEventListener('load', scheduleUpdate, { once: true });
  updateOutline();
}
