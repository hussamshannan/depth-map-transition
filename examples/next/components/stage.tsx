'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import type { Scene } from 'depth-map-transition';
import { DepthStage, useDepthStage } from 'depth-map-transition/react';

/** One scene per route. */
const scenes: Record<string, Scene> = {
  '/': { image: '/scenes/coast.jpg', depth: '/scenes/coast.depth.jpg', focus: [0.72, 0.5] },
  '/about': { image: '/scenes/curve.jpg', depth: '/scenes/curve.depth.jpg', focus: [0.6, 0.5] },
};

export function Stage({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const first = useRef(pathname in scenes ? pathname : '/').current;
  return (
    <DepthStage scenes={scenes} initial={first}>
      <FollowRoute />
      {children}
    </DepthStage>
  );
}

/** Back, forward and plain links change the route by themselves; this brings the picture along. */
function FollowRoute() {
  const pathname = usePathname();
  const { go, scene } = useDepthStage();
  const latest = useRef({ go, scene });
  latest.current = { go, scene };
  useEffect(() => {
    const { go, scene } = latest.current;
    if (pathname in scenes && pathname !== scene) void go(pathname);
  }, [pathname]);
  return null;
}

/** A link that plays the effect and changes the route at the cut, while the picture is covered. */
export function DepthLink({ href, onClick, onPointerEnter, ...rest }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const { go, preload } = useDepthStage();

  function click(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
    if (event.defaultPrevented || newTab || href === pathname || !(href in scenes)) return;
    event.preventDefault();
    void go(href, { onCut: () => router.push(href) });
  }

  return (
    <Link
      href={href}
      onClick={click}
      onPointerEnter={(event) => { onPointerEnter?.(event); if (href in scenes) preload(href).catch(() => {}); }}
      {...rest}
    />
  );
}
