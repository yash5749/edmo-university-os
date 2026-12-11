'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { gsap } from 'gsap';
import { WorkspaceChrome } from '@/components/workspace-chrome';

type MotionShellProps = { children: ReactNode };

const MOTION_ITEMS = [
  '.edmo-workspace-brand',
  '.edmo-workspace-tenant',
  '.edmo-workspace-nav-link',
  '.welcome-row',
  '.mk-title-row',
  '.ad-title-row',
  '.en-title-row',
  '.se-staff-title',
  '.metric-card',
  '.ui-card',
  '.panel',
  '.mk-stat',
  '.mk-panel',
  '.mk-campaign-card',
  '.ad-stat-grid article',
  '.ad-panel',
  '.ad-application-row',
  '.en-stat-grid article',
  '.en-panel',
  '.en-record-row',
  '.se-staff-panel',
  '.se-chat-card',
  '.home-workflow-card',
].join(', ');

const INTERACTIVE_SELECTOR = [
  '.edmo-workspace-nav-link',
  '.nav-item',
  '.mk-nav-item',
  '.ad-nav',
  '.en-nav',
  '.se-staff-nav',
  '.ui-button',
  '.mk-primary-button',
  '.mk-small-button',
  '.mk-text-button',
  '.mk-action-grid button',
  '.mk-review-actions button',
  '.ad-tabs button',
  '.en-tabs button',
  '.home-workflow-card',
  '.mk-campaign-card',
  '.mk-list-row.clickable',
].join(', ');

export function MotionShell({ children }: MotionShellProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const context = gsap.context(() => {
      const sidebar = root.querySelector<HTMLElement>('.edmo-workspace-sidebar');
      const localTopbar = root.querySelector<HTMLElement>(
        '.home-topbar, .mk-topbar, .ad-topbar, .en-topbar, .se-staff-topbar',
      );
      const motionItems = Array.from(root.querySelectorAll<HTMLElement>(MOTION_ITEMS)).slice(0, 32);
      const icons = Array.from(root.querySelectorAll<SVGElement>(
        '.edmo-workspace-nav-link svg, .nav-item svg, .mk-nav-item svg, .home-metric-icon svg, .home-workflow-icon svg, .mk-row-icon svg',
      )).slice(0, 48);

      if (sidebar) {
        gsap.fromTo(sidebar, { autoAlpha: 0, x: -12 }, {
          autoAlpha: 1, x: 0, duration: 0.42, ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        });
      }

      if (localTopbar) {
        gsap.fromTo(localTopbar, { autoAlpha: 0, y: -7 }, {
          autoAlpha: 1, y: 0, duration: 0.34, delay: 0.05, ease: 'power2.out',
          clearProps: 'transform,opacity,visibility',
        });
      }

      if (motionItems.length) {
        gsap.fromTo(motionItems, { autoAlpha: 0, y: 13 }, {
          autoAlpha: 1,
          y: 0,
          duration: 0.44,
          stagger: 0.035,
          delay: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity,visibility',
        });
      }

      if (icons.length) {
        gsap.fromTo(icons, { autoAlpha: 0, scale: 0.78, rotate: -7 }, {
          autoAlpha: 1,
          scale: 1,
          rotate: 0,
          duration: 0.36,
          stagger: 0.009,
          delay: 0.14,
          ease: 'back.out(1.5)',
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
      gsap.to(icon, {
        scale: entering ? 1.1 : 1,
        y: entering ? -1 : 0,
        rotate: entering && target.classList.contains('edmo-workspace-nav-link') ? -5 : 0,
        duration: entering ? 0.19 : 0.23,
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

  return (
    <div ref={rootRef} className="ui-motion-root">
      <WorkspaceChrome pathname={pathname} >{children}</WorkspaceChrome>
    </div>
  );
}
