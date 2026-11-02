import { useState, useCallback, useEffect } from "react";
import { Hero } from "@/components/Hero";
import { Manifesto } from "@/components/Manifesto";
import { PageFlipIndicator } from "@/components/PageFlipIndicator";

interface BookFlipContainerProps {
  onStart: () => void;
}

export function BookFlipContainer({ onStart }: BookFlipContainerProps) {
  const [showManifesto, setShowManifesto] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Check for reduced motion preference
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);

    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  const handleFlipToManifesto = useCallback(() => {
    if (isAnimating) return;

    if (prefersReducedMotion) {
      setShowManifesto(true);
      return;
    }

    setIsAnimating(true);
    // Start flip animation
    setTimeout(() => {
      setShowManifesto(true);
      setTimeout(() => {
        setIsAnimating(false);
      }, 100);
    }, 400); // Half of animation duration
  }, [isAnimating, prefersReducedMotion]);

  const handleFlipBack = useCallback(() => {
    if (isAnimating) return;

    if (prefersReducedMotion) {
      setShowManifesto(false);
      return;
    }

    setIsAnimating(true);
    setTimeout(() => {
      setShowManifesto(false);
      setTimeout(() => {
        setIsAnimating(false);
      }, 100);
    }, 400);
  }, [isAnimating, prefersReducedMotion]);

  return (
    <div
      className="relative w-full h-full min-h-0 flex-1"
      style={{ perspective: "var(--perspective-book)" }}
    >
      {/* Hero Page (Screen 1) */}
      <div
        className={`w-full h-full overflow-hidden transition-[opacity,transform] duration-book-flip motion-reduce:transition-none ${
          prefersReducedMotion ? "duration-fast" : "duration-slow"
        } ${
          prefersReducedMotion
            ? showManifesto
              ? "opacity-0 pointer-events-none absolute inset-0"
              : "opacity-100"
            : ""
        }`}
        style={
          prefersReducedMotion
            ? {}
            : {
                transformStyle: "preserve-3d",
                transform: showManifesto
                  ? "rotateY(-180deg)"
                  : isAnimating
                    ? "rotateY(-90deg)"
                    : "rotateY(0deg)",
                transformOrigin: "left center",
                backfaceVisibility: "hidden",
                transition: "transform var(--duration-book-flip) var(--ease-book-flip)",
                position: showManifesto ? "absolute" : "relative",
                inset: showManifesto ? 0 : undefined,
                pointerEvents: showManifesto ? "none" : "auto",
              }
        }
      >
        <Hero onStart={onStart} />
      </div>

      {/* Manifesto Page (Screen 2) */}
      <div
        className={`w-full h-full overflow-hidden ${
          prefersReducedMotion
            ? `transition-opacity duration-fast ${showManifesto ? "opacity-100" : "opacity-0 pointer-events-none absolute inset-0"}`
            : ""
        }`}
        style={
          prefersReducedMotion
            ? {}
            : {
                transformStyle: "preserve-3d",
                transform: showManifesto
                  ? "rotateY(0deg)"
                  : isAnimating
                    ? "rotateY(90deg)"
                    : "rotateY(180deg)",
                transformOrigin: "left center",
                backfaceVisibility: "hidden",
                transition: "transform var(--duration-book-flip) var(--ease-book-flip)",
                position: !showManifesto ? "absolute" : "relative",
                inset: !showManifesto ? 0 : undefined,
                pointerEvents: !showManifesto ? "none" : "auto",
              }
        }
      >
        {(showManifesto || isAnimating) && <Manifesto onClose={handleFlipBack} />}
      </div>

      {/* Page-flip indicator lifted outside the 3D-transformed subtree so its
          fixed/absolute positioning and hover bloom are not clipped. */}
      {!showManifesto && !isAnimating && <PageFlipIndicator onClick={handleFlipToManifesto} />}
    </div>
  );
}
