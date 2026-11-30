// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RevealOnScroll } from "./reveal-on-scroll";

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;
let observerCallback: Callback;
const animations: { el: Element; play: ReturnType<typeof vi.fn> }[] = [];

function setup(reducedMotion: boolean) {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: Callback) {
        observerCallback = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  window.matchMedia = vi.fn().mockReturnValue({ matches: reducedMotion }) as never;
  Element.prototype.animate = vi.fn(function (this: Element) {
    const animation = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), onfinish: null };
    animations.push({ el: this, play: animation.play });
    return animation;
  }) as never;
}

function card(top: number) {
  const el = document.createElement("li");
  el.className = "reveal";
  el.getBoundingClientRect = () => ({ top }) as DOMRect;
  document.body.append(el);
  return el;
}

describe("RevealOnScroll", () => {
  beforeEach(() => {
    animations.length = 0;
    document.body.innerHTML = "";
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("n'anime que ce qui est sous la ligne de flottaison, à son entrée à l'écran", () => {
    setup(false);
    card(100); // déjà visible : laissé tel quel
    const below = card(5000);
    render(<RevealOnScroll />);
    expect(animations.map((a) => a.el)).toEqual([below]);
    expect(animations[0].play).not.toHaveBeenCalled();

    act(() => observerCallback([{ target: below, isIntersecting: true }]));
    expect(animations[0].play).toHaveBeenCalledOnce();
    // Le HTML rendu par le serveur n'est jamais modifié (pas de conflit d'hydratation)
    expect(below.getAttributeNames()).toEqual(["class"]);
  });

  it("ne masque rien quand l'utilisateur préfère réduire les animations", () => {
    setup(true);
    card(5000);
    render(<RevealOnScroll />);
    expect(Element.prototype.animate).not.toHaveBeenCalled();
  });
});
