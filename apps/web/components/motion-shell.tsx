'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { gsap } from 'gsap';

type MotionShellProps = { children: ReactNode };

const PAGE_SELECTORS = [
  '.home-shell',
  '.app-shell',
  '.mk-shell',
  '.ad-shell',
  '.en-shell',
  '.se-staff-shell',
  '.se-student-shell',
].join(', ');

const SURFACE_SELECTORS = [
  '.metric-card',
  '.ui-card',
  '.panel',
  '.mk-stat',
  '.mk-panel',
  '.mk-campaign-card',
  '.ad-stat',
  '.ad-panel',
  '.en-stat',
  '.en-panel',
  '.se-staff-panel',
  '.se-chat-card',
  '.home-workflow-card',
].join(', ');

const INTERACTIVE_SELECTOR = [
  '.nav-item',
  '.mk-nav-item',
  '.ad-nav-item',
  '.en-nav-item',
  '.se-staff-nav-item',
  '.ui-button',
  '.mk-primary-button',
  '.mk-small-button',
  '.mk-text-button',
  '.mk-action-grid button',
  '.mk-review-actions button',
  '.home-workflow-card',
  '.mk-campaign-card',
  '.mk-list-row.clickable',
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
      const sidebar = page.querySelector<HTMLElement>(
        '.sidebar, .mk-sidebar, .ad-sidebar, .en-sidebar, .se-staff-sidebar',
      );
      const topbar = page.querySelector<HTMLElement>(
        '.topbar, .mk-topbar, .ad-topbar, .en-topbar, .se-staff-topbar',
      );
      const heading = page.querySelector<HTMLElement>(
        '.welcome-row, .mk-title-row, .ad-title-row, .en-title-row, .se-staff-title, .se-chat-layout',
      );
      const surfaces = Array.from(page.querySelectorAll<HTMLElement>(SURFACE_SELECTORS)).slice(0, 16);
      const icons = Array.from(page.querySelectorAll<SVGElement>(
        '.nav-item svg, .mk-nav-item svg, .ad-nav-item svg, .en-nav-item svg, .se-staff-nav-item svg, .home-metric-icon svg, .home-workflow-icon svg, .mk-row-icon svg',
      )).slice(0, 36);

      if (sidebar) {
        gsap.fromTo(sidebar, { autoAlpha: 0, x: -10 }, {
          autoAlpha: 1, x: 0, duration: 0.42, ease: 'power2.out', clearProps: 'transform,opacity,visibility',
        });
      }

      if (topbar) {
        gsap.fromTo(topbar, { autoAlpha: 0, y: -7 }, {
          autoAlpha: 1, y: 0, duration: 0.36, delay: 0.04, ease: 'power2.out', clearProps: 'transform,opacity,visibility',
        });
      }

      if (heading) {
        gsap.fromTo(heading, { autoAlpha: 0, y: 13 }, {
          autoAlpha: 1, y: 0, duration: 0.48, delay: 0.08, ease: 'power3.out', clearProps: 'transform,opacity,visibility',
        });
      }

      if (surfaces.length) {
        gsap.fromTo(surfaces, { autoAlpha: 0, y: 15 }, {
          autoAlpha: 1,
          y: 0,
          duration: 0.46,
          stagger: 0.045,
          delay: 0.13,
          ease: 'power3.out',
          clearProps: 'transform,opacity,visibility',
        });
      }

      if (icons.length) {
        gsap.fromTo(icons, { autoAlpha: 0, scale: 0.72, rotate: -8 }, {
          autoAlpha: 1,
          scale: 1,
          rotate: 0,
          duration: 0.38,
          stagger: 0.012,
          delay: 0.18,
          ease: 'back.out(1.6)',
          clearProps: 'transform,opacity,visibility',
        });
      }
    }, root);

    const animateIcon = (event: PointerEvent, entering: boolean) => {
      const eventTarget = event.target;
      if (!(eventTarget instanceof Element)) return;
      const target = eventTarget.closest<HTMLElement>(INTERACTIVE_SELECTOR);
      if (!target || !root.contains(target)) return;

      const related = event.relatedTarget;
      if (related instanceof Node && target.contains(related)) return;

      const icon = target.querySelector<SVGElement>('svg');
      if (!icon) return;

      const isNavigation = target.matches('.nav-item, .mk-nav-item, .ad-nav-item, .en-nav-item, .se-staff-nav-item');
      gsap.to(icon, {
        scale: entering ? 1.12 : 1,
        rotate: entering && isNavigation ? -5 : 0,
        y: entering ? -1 : 0,
        duration: entering ? 0.2 : 0.24,
        ease: entering ? 'power2.out' : 'power2.inOut',
        overwrite: 'auto',
      });
    };

    const handlePointerOver = (event: Event) => animateIcon(event as PointerEvent, true);
    const handlePointerOut = (event: Event) => animateIcon(event as PointerEvent, false);

    root.addEventListener('pointerover', handlePointerOver);
    root.addEventListener('pointerout', handlePointerOut);

    return () => {
      root.removeEventListener('pointerover', handlePointerOver);
      root.removeEventListener('pointerout', handlePointerOut);
      context.revert();
    };
  }, [pathname]);

  return <div ref={rootRef} className="ui-motion-root">{children}</div>;
}
