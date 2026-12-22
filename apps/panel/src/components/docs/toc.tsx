"use client";

import { useEffect, useState } from "react";

/** "On this page": follows the heading being read. */
export function Toc({ items }: Readonly<{ items: ReadonlyArray<Readonly<{ id: string; title: string }>> }>) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      let last = 0;
      items.forEach((item, i) => {
        const heading = document.getElementById(item.id);
        if (heading && heading.getBoundingClientRect().top < 140) last = i;
      });
      setCurrent(last);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [items]);

  return (
    <aside className="toc">
      <b>On this page</b>
      {items.map((item, i) => (
        <a key={item.id} href={`#${item.id}`} aria-current={i === current} onClick={() => setCurrent(i)}>
          {item.title}
        </a>
      ))}
    </aside>
  );
}
