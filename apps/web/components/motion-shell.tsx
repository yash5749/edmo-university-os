'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { gsap } from 'gsap';

type MotionShellProps = { children: ReactNode };

const PAGE_SELECTORS = [
  '.app-shell',
  '.mk-shell',
  '.ad-shell',
  '.en-shell',
  '.se-staff-shell',
  '.se-student-shell',
].join(', ');

const SURFACE_SELECTORS = [
  '.metric-card',
  '.panel',
  '.mk-stat',
  '.mk-panel',
  '.ad-panel',
  '.en-panel',
  '.se-staff-panel',
  '.se-chat-card',
].join(', ');

export function MotionShell({ children }: MotionShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const root = rootRef.current;
    const page = root?.querySelector<HTMLElement>(PAGE_SELECTORS);
    if (!root || !page) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const context = gsap.context(() => {
      gsap.fromTo(
        page,
        { autoAlpha: 0, y: 8 },
        { autoAlpha: 1, y: 0, duration: 0.34, ease: 'power2.out', clearProps: 'opacity,visibility,transform' },
      );

      const surfaces = Array.from(page.querySelectorAll<HTMLElement>(SURFACE_SELECTORS)).slice(0, 10);
      if (surfaces.length) {
        gsap.fromTo(
          surfaces,
          { autoAlpha: 0, y: 10 },
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.38,
            stagger: 0.045,
            delay: 0.06,
            ease: 'power2.out',
            clearProps: 'opacity,visibility,transform',
          },
        );
      }
    }, root);

    return () => context.revert();
  }, [pathname]);

  return <div ref={rootRef} className="ui-motion-root">{children}</div>;
}
