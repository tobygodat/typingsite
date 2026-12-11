import { flushSync } from 'react-dom';
import { createStore } from './store.js';
import { DEFAULT_KEYBINDINGS } from './keybindings.js';
import type { Keybindings } from './keybindings.js';
import { SIDE_BAR_MEDIA } from './side-bar.js';

export type AppView = 'practice' | 'results' | 'train' | 'progress' | 'compete' | 'learn';

export type NavigationPlacement = 'side' | 'top';

interface NavigationView { screen: AppView; keys: Keybindings; mac: boolean; placement: NavigationPlacement; sideHidden: boolean; wide: boolean }

interface NavigationPorts { go(view: AppView, keep: boolean): void; skip(): void; restart(): void; exitFocus(): void; toggleSideBar(): void }

export function createNavigation() {
  const view = createStore<NavigationView>({ screen: 'practice', keys: { ...DEFAULT_KEYBINDINGS }, mac: false, placement: 'top', sideHidden: false,
    wide: typeof matchMedia === 'function' ? matchMedia(SIDE_BAR_MEDIA).matches : true });

  let ports: NavigationPorts | null = null;

  return {
    view,
    configure(next: NavigationPorts) { ports = next; },
    show(screen: AppView) {
      if (view.getSnapshot().screen === screen && document.body.dataset.view === screen) return;
      document.body.dataset.view = screen;
      flushSync(() => view.publish({ ...view.getSnapshot(), screen }));
    },
    bindings(keys: Keybindings) { flushSync(() => view.publish({ ...view.getSnapshot(), keys })); },
    // The preference, as html[data-navigation]. CSS decides the layout from it and the width: a top bar by default, a
    // side bar from 960px when it is 'side', and a bottom bar on phones. Returns whether it changed.
    placement(placement: NavigationPlacement) {
      document.documentElement.dataset.navigation = placement;

      if (view.getSnapshot().placement === placement) return false;
      flushSync(() => view.publish({ ...view.getSnapshot(), placement }));

      return true;
    },
    // Hidden or shown, as html[data-side-bar]. It means something only in the side bar layout; elsewhere CSS ignores it.
    sideBar(sideHidden: boolean) {
      document.documentElement.dataset.sideBar = sideHidden ? 'hidden' : 'shown';

      if (view.getSnapshot().sideHidden === sideHidden) return;
      flushSync(() => view.publish({ ...view.getSnapshot(), sideHidden }));
    },
    // Whether the window is wide enough for the side bar. Only the footer reads it, to sit where the layout shows it so
    // the tab order follows the eye; CSS owns the rest of the layout.
    wide(wide: boolean) {
      if (view.getSnapshot().wide !== wide) flushSync(() => view.publish({ ...view.getSnapshot(), wide }));
    },
    platform(mac: boolean) { flushSync(() => view.publish({ ...view.getSnapshot(), mac })); },
    go(screen: AppView) { ports?.go(screen, true); },
    skip() { ports?.skip(); },
    restart() { ports?.restart(); },
    exitFocus() { ports?.exitFocus(); },
    toggleSideBar() { ports?.toggleSideBar(); },
  };
}

export type Navigation = ReturnType<typeof createNavigation>;
