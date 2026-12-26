// loaded when a tour starts: the library is no part of any page
import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import type { EndTour, TourTexts } from "./models";
import { isTourRunning } from "./service";

/** Shows the steps; null, and nothing shown, while another tour is on screen. */
export function runTour(steps: DriveStep[], texts: TourTexts, onEnd: () => void): EndTour | null {
  if (isTourRunning()) return null;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tour = driver({
    steps,
    animate: !still,
    smoothScroll: !still,
    overlayColor: "#000",
    overlayOpacity: 0.6,
    stagePadding: 4,
    stageRadius: 8,
    popoverClass: "duck-tour",
    showProgress: true,
    progressText: texts.progress,
    nextBtnText: texts.next,
    prevBtnText: texts.previous,
    doneBtnText: texts.done,
    closeBtnLabel: texts.close,
    // the tour shows the tools; using one would change the mode or the document
    disableActiveInteraction: true,
    // the ribbon scrolls sideways when narrow
    onHighlightStarted: (element) =>
      element?.scrollIntoView({ block: "nearest", inline: "nearest" }),
    onDestroyed: () => {
      window.removeEventListener("keydown", handleEscape, true);
      onEnd();
    },
  });

  // Esc is for the tour alone: a panel or sheet under it must not close with it
  function handleEscape(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    tour.destroy();
  }

  window.addEventListener("keydown", handleEscape, true);
  tour.drive();
  return () => tour.destroy();
}
