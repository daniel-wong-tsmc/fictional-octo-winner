import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Drawer, DrawerHeader} from '@astryxdesign/core/Drawer';
import {Layout, LayoutContent} from '@astryxdesign/core/Layout';
import {ResizeHandle, useResizable} from '@astryxdesign/core/Resizable';
import {useMediaQuery} from '@astryxdesign/core/hooks';

/** The panel starts at three quarters of the window and can be dragged between the two limits. A dragged width is remembered as a share of the window. */
const DEFAULT_SHARE = 0.75;
const MIN_WIDTH = 420;
const SHARE_KEY = 'home-panel-share';
/** The share of the window the person last dragged the panel to, or 75%. */
function savedShare(): number {
  try {
    const v = Number(window.localStorage.getItem(SHARE_KEY));
    return v > 0.2 && v <= 1 ? v : DEFAULT_SHARE;
  } catch {
    return DEFAULT_SHARE;
  }
}
function saveShare(share: number) {
  try {
    window.localStorage.setItem(SHARE_KEY, String(share));
  } catch {
    // Storage can be blocked; the panel then just opens at 75%.
  }
}
/** How much of Home stays visible when the panel is dragged as wide as it goes. */
const HOME_REVEAL = 160;

/**
 * Home's side panel. Clicking a card on Home's board opens that card's page here, sliding in from the right,
 * so the board stays in view. The handle on its left edge drags it wider or narrower. The page's title is
 * plain text; its Copy link gives the full page.
 *
 * `route` is the page shown (such as "workflow-1"), or null when closed; `page` is that page, rendered with
 * isInPanel. The last page stays rendered while the panel slides out.
 */
export function HomePanel({route, title, page, onClose}: {route: string | null; title: string; page: ReactNode; onClose: () => void}) {
  const isSmall = useMediaQuery('(max-width: 640px)');
  // Keep the last page while the panel slides out, so it doesn't go blank mid-slide.
  const last = useRef<{route: string; title: string; page: ReactNode} | null>(null);
  if (route && page) last.current = {route, title, page};
  const shown = last.current;
  // The width is kept as a share of the window, and only once the person drags it, so a panel first opened in
  // a small window doesn't stay small in a big one.
  // The window's width now, not when the page loaded: the page can load in a small window (or a small pane)
  // that grows later, and the panel's size and limit follow it.
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const widthFor = (w: number) => Math.min(Math.max(MIN_WIDTH, Math.round(w * savedShare())), Math.max(MIN_WIDTH, w - HOME_REVEAL));
  const isAutoSizing = useRef(false);
  const resizable = useResizable({
    defaultSize: widthFor(windowWidth),
    minSize: MIN_WIDTH,
    maxSize: Math.max(MIN_WIDTH, windowWidth - HOME_REVEAL),
    // Only a drag (or a key step) by the person is remembered, not the resize() below.
    onSizeChange: size => {
      if (!isAutoSizing.current) saveShare(size / window.innerWidth);
    },
  });
  const isOpen = !!route && !!page;
  // Each time it opens, and whenever the window changes size, the panel takes its share of the window.
  const {resize} = resizable;
  useEffect(() => {
    if (!isOpen) return;
    isAutoSizing.current = true;
    resize(widthFor(windowWidth));
    isAutoSizing.current = false;
    // widthFor only reads the window width and the saved share.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, windowWidth, resize]);

  return (
    <Drawer
      isOpen={isOpen}
      onOpenChange={open => !open && onClose()}
      label={shown?.title ?? 'Details'}
      width={isSmall ? '100%' : resizable.size}
      hasScrim={false}
      padding={0}>
      <Layout
        height="fill"
        padding={4}
        // The handle runs down the panel's left edge; drag it left to widen the panel, right to narrow it.
        start={isSmall ? undefined : <ResizeHandle resizable={resizable} isReversed label="Drag to resize the panel" />}
        header={
          <DrawerHeader
            title={shown?.title ?? ''}
            onOpenChange={open => !open && onClose()}
            hasDivider={false}
          />
        }
        content={<LayoutContent padding={0}>{shown?.page}</LayoutContent>}
      />
    </Drawer>
  );
}
