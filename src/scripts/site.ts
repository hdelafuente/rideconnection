import Lenis from 'lenis';

const root = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

type ScrollHandler = (y: number) => void;
const scrollHandlers: ScrollHandler[] = [];
const onScroll = (fn: ScrollHandler) => scrollHandlers.push(fn);

let lenis: Lenis | null = null;

function initSmoothScroll() {
  if (!reduceMotion) {
    lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.9 });
    const raf = (time: number) => {
      lenis?.raf(time);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    lenis.on('scroll', () => runScroll());
  }

  window.addEventListener('scroll', () => runScroll(), { passive: true });
  window.addEventListener('resize', () => runScroll());

  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const id = link.getAttribute('href')!.slice(1);
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      event.preventDefault();
      closeMenu();
      const top = id === 'inicio' ? 0 : target;
      if (lenis) {
        lenis.scrollTo(top, { duration: 1.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
      } else {
        const y = typeof top === 'number' ? top : top.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
      }
      history.replaceState(null, '', id === 'inicio' ? location.pathname : `#${id}`);
    });
  });
}

let ticking = false;
function runScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = window.scrollY;
    scrollHandlers.forEach((fn) => fn(y));
  });
}

/* Revelados */

function observeOnce(selector: string, className: string, rootMargin = '0px 0px -12% 0px') {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add(className);
        io.unobserve(entry.target);
      });
    },
    { rootMargin },
  );
  document.querySelectorAll<Element>(selector).forEach((el) => io.observe(el));
}

function initReveals() {
  observeOnce('[data-reveal]', 'is-in');
  observeOnce('[data-contours]', 'is-in', '0px 0px -20% 0px');
  observeOnce('[data-highlight]', 'is-on', '0px 0px -25% 0px');
}

/* Sendero: une los hitos de cada sección y se dibuja con el scroll */

function initTrail() {
  const rootEl = document.querySelector<HTMLElement>('[data-trail-root]');
  const svg = rootEl?.querySelector<SVGSVGElement>('[data-trail]');
  const path = svg?.querySelector<SVGPathElement>('[data-trail-path]');
  const ghost = svg?.querySelector<SVGPathElement>('[data-trail-ghost]');
  if (!rootEl || !svg || !path || !ghost) return;

  let length = 0;
  let lookup: { y: number; l: number }[] = [];

  const build = () => {
    const box = rootEl.getBoundingClientRect();
    const pins = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-waypoint] .waypoint__pin'));
    if (!pins.length) return;
    const pts = pins.map((pin) => {
      const r = pin.getBoundingClientRect();
      return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
    });
    const amp = Math.min(22, Math.max(8, pts[0].x * 0.45));
    pts.unshift({ x: pts[0].x, y: 0 });

    let d = `M${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const span = b.y - a.y;
      const waves = Math.max(1, Math.round(span / 420));
      for (let w = 0; w < waves; w++) {
        const y0 = a.y + (span * w) / waves;
        const y1 = a.y + (span * (w + 1)) / waves;
        const x1 = a.x + ((b.x - a.x) * (w + 1)) / waves;
        const dir = (i + w) % 2 === 0 ? 1 : -1;
        const h = (y1 - y0) / 3;
        d += ` C${(a.x + dir * amp).toFixed(1)} ${(y0 + h).toFixed(1)} ${(x1 - dir * amp).toFixed(1)} ${(y1 - h).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      }
    }

    svg.setAttribute('height', String(rootEl.scrollHeight));
    svg.setAttribute('viewBox', `0 0 ${box.width} ${rootEl.scrollHeight}`);
    path.setAttribute('d', d);
    ghost.setAttribute('d', d);
    length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    lookup = [];
    const steps = 300;
    for (let s = 0; s <= steps; s++) {
      const l = (length * s) / steps;
      lookup.push({ y: path.getPointAtLength(l).y, l });
    }
    update();
  };

  const update = () => {
    if (!length) return;
    if (reduceMotion) {
      path.style.strokeDashoffset = '0';
      return;
    }
    const top = rootEl.getBoundingClientRect().top;
    const target = window.innerHeight * 0.7 - top;
    let drawn = 0;
    for (const p of lookup) {
      if (p.y <= target) drawn = p.l;
      else break;
    }
    path.style.strokeDashoffset = `${length - drawn}`;
  };

  build();
  onScroll(update);
  let t = 0;
  const rebuild = () => {
    window.clearTimeout(t);
    t = window.setTimeout(build, 150);
  };
  window.addEventListener('resize', rebuild);
  window.addEventListener('load', rebuild);
  document.fonts?.ready.then(rebuild);
  new ResizeObserver(rebuild).observe(rootEl);
}

/* Header y menú */

let menuOpen = false;
const menu = document.querySelector<HTMLElement>('[data-menu]');
const toggle = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
const toggleLabel = document.querySelector<HTMLElement>('[data-menu-label]');

function setMenu(open: boolean) {
  if (!menu || !toggle) return;
  menuOpen = open;
  root.classList.toggle('menu-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-hidden', String(!open));
  if (toggleLabel) toggleLabel.textContent = (open ? toggleLabel.dataset.close : toggleLabel.dataset.open) ?? '';
  if (open) lenis?.stop();
  else lenis?.start();
}

function closeMenu() {
  if (menuOpen) setMenu(false);
}

function initHeader() {
  const header = document.querySelector<HTMLElement>('[data-header]');
  if (!header) return;
  let lastY = window.scrollY;

  onScroll((y) => {
    const delta = y - lastY;
    if (Math.abs(delta) > 4) {
      header.classList.toggle('is-hidden', delta > 0 && y > window.innerHeight * 0.5 && !menuOpen);
      lastY = y;
    }
    header.classList.toggle('is-solid', y > window.innerHeight * 0.6);
  });

  toggle?.addEventListener('click', () => setMenu(!menuOpen));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMenu();
  });

  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-nav]'));
  const sections = links
    .map((link) => document.getElementById(link.dataset.nav!))
    .filter((s): s is HTMLElement => Boolean(s));
  onScroll(() => {
    const mid = window.innerHeight * 0.4;
    let current = '';
    sections.forEach((s) => {
      const r = s.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) current = s.id;
    });
    links.forEach((link) => link.classList.toggle('is-active', link.dataset.nav === current));
  });
}

/* Hero */

function initHero() {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  const stage = document.querySelector<HTMLElement>('[data-hero-stage]');
  if (!hero || !stage) return;

  const firstImg = hero.querySelector('img');
  const start = () => requestAnimationFrame(() => hero.classList.add('is-ready'));
  if (!firstImg || firstImg.complete) start();
  else {
    const timer = window.setTimeout(start, 900);
    firstImg.addEventListener(
      'load',
      () => {
        window.clearTimeout(timer);
        start();
      },
      { once: true },
    );
  }

  const panels = Array.from(hero.querySelectorAll<HTMLElement>('[data-hero-panel]'));
  const bars = Array.from(hero.querySelectorAll<HTMLElement>('.hero__progress span'));
  const mobile = window.matchMedia('(max-width: 899px)');
  const cycle = 5000;
  hero.style.setProperty('--cycle', `${cycle}ms`);
  let current = 0;
  let timer = 0;

  const show = (index: number) => {
    current = index;
    panels.forEach((p, i) => p.classList.toggle('is-current', i === index));
    bars.forEach((b, i) => {
      b.classList.remove('is-current');
      b.classList.toggle('is-done', i < index);
    });
    void bars[index]?.offsetWidth;
    bars[index]?.classList.add('is-current');
  };

  const schedule = () => {
    window.clearInterval(timer);
    if (!mobile.matches || reduceMotion) return;
    show(current);
    timer = window.setInterval(() => show((current + 1) % panels.length), cycle);
  };
  schedule();
  mobile.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearInterval(timer);
    else schedule();
  });

  if (reduceMotion) return;
  onScroll((y) => {
    const p = clamp(y / window.innerHeight);
    stage.style.transform = `translateY(${p * 12}vh) scale(${1 - p * 0.08})`;
    stage.style.opacity = String(1 - p * 0.65);
  });
}

/* Parallax, contadores y showcase */

function initParallax() {
  if (reduceMotion) return;
  const items = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax]'));
  onScroll(() => {
    const vh = window.innerHeight;
    items.forEach((el) => {
      const box = (el.parentElement ?? el).getBoundingClientRect();
      if (box.bottom < -vh * 0.2 || box.top > vh * 1.2) return;
      const amount = parseFloat(el.dataset.parallax ?? '0.1');
      const progress = (box.top + box.height / 2 - vh / 2) / (vh + box.height);
      el.style.translate = `0 ${(-progress * amount * box.height * 2).toFixed(1)}px`;
      el.style.scale = String(1 + amount * 1.2);
    });
  });
}

function initCounters() {
  const formatter = new Intl.NumberFormat('es-CL');
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        const el = entry.target as HTMLElement;
        const target = Number(el.dataset.count);
        if (reduceMotion) return;
        const duration = 1600;
        const t0 = performance.now();
        const tick = (now: number) => {
          const t = clamp((now - t0) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          el.textContent = formatter.format(Math.round(target * eased));
          if (t < 1) requestAnimationFrame(tick);
        };
        el.textContent = '0';
        requestAnimationFrame(tick);
      });
    },
    { threshold: 0.6 },
  );
  document.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => io.observe(el));
}

function initShowcase() {
  document.querySelectorAll<HTMLElement>('[data-showcase]').forEach((section) => {
    const slides = Array.from(section.querySelectorAll<HTMLElement>('[data-slide]'));
    const dots = Array.from(section.querySelectorAll<HTMLElement>('.showcase__dots span'));
    if (slides.length < 2 || reduceMotion) return;
    let current = 0;
    let timer = 0;
    const show = (index: number) => {
      current = index;
      slides.forEach((s, i) => s.classList.toggle('is-current', i === index));
      dots.forEach((d, i) => d.classList.toggle('is-current', i === index));
    };
    new IntersectionObserver(([entry]) => {
      window.clearInterval(timer);
      if (entry.isIntersecting) {
        timer = window.setInterval(() => show((current + 1) % slides.length), 4200);
      }
    }).observe(section);
  });
}

/* Galería horizontal fijada */

function initHScroll() {
  const section = document.querySelector<HTMLElement>('[data-hscroll]');
  const track = section?.querySelector<HTMLElement>('[data-hscroll-track]');
  const words = section?.querySelector<SVGElement>('.contours');
  if (!section || !track) return;
  const desktop = window.matchMedia('(min-width: 768px)');
  let distance = 0;

  const measure = () => {
    if (!desktop.matches) {
      section.style.height = '';
      distance = 0;
      return;
    }
    distance = Math.max(0, track.scrollWidth - window.innerWidth);
    section.style.height = `${window.innerHeight + distance}px`;
  };
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);

  onScroll(() => {
    if (!desktop.matches) {
      if (words) words.style.transform = '';
      return;
    }
    const rect = section.getBoundingClientRect();
    const p = distance ? clamp(-rect.top / distance) : 0;
    track.style.transform = `translate3d(${-p * distance}px,0,0)`;
    if (words) {
      words.style.transform = `translate3d(${-p * window.innerWidth * 0.25}px,0,0)`;
    }
  });
}

/* Formulario: arma un correo con los datos */

function initForms() {
  document.querySelectorAll<HTMLFormElement>('form[data-mailto]').forEach((form) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const body = `${data.get('message')}\n\n— ${data.get('name')} (${data.get('email')})`;
      const subject = form.dataset.subject ?? '';
      window.location.href = `mailto:${form.dataset.mailto}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    });
  });
}

initSmoothScroll();
initReveals();
initTrail();
initHeader();
initHero();
initParallax();
initCounters();
initShowcase();
initHScroll();
initForms();
runScroll();
