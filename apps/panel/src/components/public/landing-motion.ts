import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

export const isStill = () =>
  document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isNarrow = () => window.matchMedia("(max-width: 860px)").matches;

/** Entrance and scroll motion of the landing page, as drawn in the mockup. Returns the clean-up. */
export function startMotion(root: HTMLElement): () => void {
  if (isStill()) return () => {};
  gsap.registerPlugin(ScrollTrigger, SplitText);
  let context: gsap.Context | undefined;
  let cancelled = false;
  const off: (() => void)[] = [];
  void document.fonts.ready.then(() => {
    if (!cancelled) context = gsap.context(() => motion(root, off), root);
  });

  return () => {
    cancelled = true;
    context?.revert();
    for (const stop of off) stop();
  };
}

function motion(root: HTMLElement, off: (() => void)[]) {
  const $ = (query: string) => root.querySelector<HTMLElement>(query);
  const $$ = (query: string) => Array.from(root.querySelectorAll<HTMLElement>(query));
  const narrow = isNarrow();
  const enter = (el: Element | null, start = "top 86%") => ({ trigger: el, start, once: true });

  // Hero: words rise out of a mask, then the rest follows.
  const words = SplitText.create($$(".hero h1 span"), { type: "words", mask: "words" }).words;
  gsap
    .timeline({ defaults: { ease: "expo.out" } })
    .from($(".nav"), { y: -24, autoAlpha: 0, duration: 0.9 }, 0)
    .from(words, { yPercent: 115, rotation: 5, transformOrigin: "0 100%", duration: 1.25, stagger: 0.07 }, 0.1)
    .from($(".lead"), { y: 28, autoAlpha: 0, duration: 1 }, 0.55)
    .from($$(".hero .cta > *"), { y: 24, autoAlpha: 0, duration: 0.9, stagger: 0.08, clearProps: "all" }, 0.68)
    .from($(".demo"), { y: 90, autoAlpha: 0, scale: 0.94, duration: 1.4 }, 0.75);

  // Section titles: line by line.
  for (const el of $$(".sec-b h2, .end h2")) {
    const split = SplitText.create(el, { type: "lines", mask: "lines" });
    gsap.from(split.lines, {
      yPercent: 110,
      duration: 1.1,
      stagger: 0.12,
      ease: "expo.out",
      scrollTrigger: enter(el),
      onComplete: () => split.revert(),
    });
  }
  for (const el of $$(".h2s, .end p")) {
    gsap.from(el, { y: 20, autoAlpha: 0, duration: 0.9, delay: 0.2, ease: "expo.out", scrollTrigger: enter(el) });
  }

  const tri = $(".tri");
  const card = { ease: "expo.out", clearProps: "all" };
  gsap.from($$(".tri .viz"), {
    ...card,
    clipPath: "inset(100% 0% 0% 0% round 14px)",
    y: 40,
    duration: 1.2,
    stagger: 0.14,
    scrollTrigger: enter(tri),
  });
  gsap.from($$(".tri h3, .tri .cell > p"), {
    ...card,
    y: 22,
    autoAlpha: 0,
    duration: 0.9,
    stagger: 0.07,
    delay: 0.35,
    scrollTrigger: enter(tri),
  });
  gsap.from($$(".joins i"), {
    scaleY: 0,
    transformOrigin: "50% 100%",
    duration: 0.9,
    stagger: 0.04,
    delay: 0.5,
    ease: "back.out(1.8)",
    scrollTrigger: enter(tri),
  });

  // Automation: nodes drop in, wires draw between them.
  const flow = gsap.timeline({ scrollTrigger: enter($(".flow"), "top 80%") });
  $$(".flow > *").forEach((el, i) => {
    if (el.classList.contains("wire")) {
      const axis = narrow ? { scaleY: 0, transformOrigin: "50% 0" } : { scaleX: 0, transformOrigin: "0 50%" };
      flow.from(el, { ...axis, duration: 0.35, ease: "power2.inOut" }, "-=.25");
    } else {
      flow.from(el, { y: 26, autoAlpha: 0, scale: 0.9, duration: 0.6, ease: "back.out(1.7)", clearProps: "all" }, i ? "-=.15" : 0);
    }
  });

  const play = $(".play");
  gsap.from($$(".pt"), {
    ...card,
    x: narrow ? 0 : -36,
    y: narrow ? 20 : 0,
    autoAlpha: 0,
    duration: 0.9,
    stagger: 0.07,
    scrollTrigger: enter(play),
  });
  gsap.from($(".stage"), {
    ...card,
    clipPath: "inset(8% 8% 8% 8% round 40px)",
    autoAlpha: 0,
    duration: 1.3,
    scrollTrigger: enter(play),
  });

  // Scroll-linked motion.
  gsap.fromTo(
    $(".demo"),
    { rotationX: narrow ? 0 : 12, transformPerspective: 1400, transformOrigin: "50% 0" },
    {
      rotationX: 0,
      ease: "none",
      immediateRender: true,
      scrollTrigger: { trigger: $(".demo"), start: "clamp(top 85%)", end: "top 25%", scrub: 0.6 },
    },
  );
  gsap.to($(".hero h1"), {
    y: -50,
    ease: "none",
    scrollTrigger: { trigger: $(".hero"), start: "clamp(top top)", end: "+=600", scrub: true },
  });
  gsap.fromTo(
    $(".end"),
    { clipPath: "inset(0% 9% 0% 9% round 48px)" },
    {
      clipPath: "inset(0% 0% 0% 0% round 20px)",
      ease: "none",
      scrollTrigger: { trigger: $(".end"), start: "top bottom", end: "clamp(top 45%)", scrub: 0.5 },
    },
  );
  gsap.to($(".sprog"), { scaleX: 1, ease: "none", scrollTrigger: { start: 0, end: "max", scrub: 0.3 } });

  // Magnetic main buttons, mouse only.
  if (window.matchMedia("(pointer: fine)").matches) {
    for (const button of $$(".btn.lg")) {
      button.style.transition = "background-color .16s, box-shadow .16s";
      const x = gsap.quickTo(button, "x", { duration: 0.5, ease: "power3" });
      const y = gsap.quickTo(button, "y", { duration: 0.5, ease: "power3" });
      const move = (event: PointerEvent) => {
        const box = button.getBoundingClientRect();
        x((event.clientX - box.left - box.width / 2) * 0.22);
        y((event.clientY - box.top - box.height / 2) * 0.35);
      };
      const leave = () => {
        x(0);
        y(0);
      };
      button.addEventListener("pointermove", move);
      button.addEventListener("pointerleave", leave);
      off.push(() => {
        button.removeEventListener("pointermove", move);
        button.removeEventListener("pointerleave", leave);
      });
    }
  }
  ScrollTrigger.refresh();
}

/** Lights up the node of the flow that just ran and sends the spark along the wire. */
export function animateStep(root: HTMLElement, step: number) {
  if (isStill()) return;
  const node = root.querySelectorAll(".node")[step];
  if (node) gsap.fromTo(node, { scale: 0.93 }, { scale: 1, duration: 0.6, ease: "back.out(2.4)", clearProps: "transform" });
  const wire = root.querySelectorAll<HTMLElement>(".wire")[step];
  const spark = wire?.querySelector(".spark");
  if (!wire || !spark) return;
  const narrow = isNarrow();
  gsap.fromTo(
    spark,
    { x: 0, y: 0, autoAlpha: 1 },
    {
      x: narrow ? 0 : wire.offsetWidth,
      y: narrow ? wire.offsetHeight : 0,
      duration: 0.75,
      ease: "power2.inOut",
      onComplete: () => void gsap.set(spark, { autoAlpha: 0 }),
    },
  );
}

export function animatePane(root: HTMLElement) {
  if (isStill()) return;
  gsap.fromTo(
    root.querySelectorAll(".pane > *"),
    { y: 22, autoAlpha: 0 },
    { y: 0, autoAlpha: 1, duration: 0.55, stagger: 0.06, ease: "expo.out", overwrite: true, clearProps: "all" },
  );
}

export function animateDice(root: HTMLElement) {
  if (isStill()) return;
  gsap.fromTo(
    root.querySelectorAll(".dice > span"),
    { rotation: -200, y: -34, scale: 0.7 },
    { rotation: 0, y: 0, scale: 1, duration: 0.8, stagger: 0.09, ease: "back.out(1.6)", clearProps: "transform" },
  );
}
