"use client";

import { useEffect } from "react";

const KEYFRAMES: Keyframe[] = [
  { opacity: 0, translate: "0 16px" },
  { opacity: 1, translate: "0 0" },
];

/**
 * Fait apparaître en douceur les éléments `.reveal` quand ils entrent à l'écran.
 *
 * - Ce qui est déjà visible au chargement n'est pas animé (pas de clignotement).
 * - Passe par l'API Web Animations : aucun attribut n'est ajouté au HTML rendu par
 *   le serveur, donc aucun conflit avec l'hydratation de React.
 * - Rien n'est masqué sans JavaScript ni quand l'utilisateur préfère réduire les animations.
 */
export function RevealOnScroll() {
  useEffect(() => {
    if (
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const waiting = new Map<Element, Animation>();
    const seen = new WeakSet<Element>();

    const prepare = (el: Element) => {
      const delay = parseFloat(getComputedStyle(el).getPropertyValue("--reveal-delay")) || 0;
      // Animation figée sur sa première image : l'élément reste masqué jusqu'à son tour
      const animation = el.animate(KEYFRAMES, {
        duration: 600,
        delay,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        fill: "backwards",
      });
      animation.pause();
      animation.onfinish = () => animation.cancel();
      return animation;
    };

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          waiting.get(entry.target)?.play();
          waiting.delete(entry.target);
          io.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );

    const track = (el: Element, animateIfVisible: boolean) => {
      if (seen.has(el)) return;
      seen.add(el);
      const visible = el.getBoundingClientRect().top < window.innerHeight;
      if (visible && !animateIfVisible) return;
      waiting.set(el, prepare(el));
      io.observe(el);
    };

    // Au chargement : seuls les éléments sous la ligne de flottaison attendront leur tour
    document.querySelectorAll(".reveal").forEach((el) => track(el, false));

    // Éléments ajoutés ensuite (listes chargées, navigation) : ils apparaissent en fondu
    const mo = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(".reveal")) track(node, true);
          node.querySelectorAll(".reveal").forEach((el) => track(el, true));
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      mo.disconnect();
      io.disconnect();
      waiting.forEach((animation) => animation.cancel());
    };
  }, []);
  return null;
}
