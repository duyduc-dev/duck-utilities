/** The words on a tour's card. */
export interface TourTexts {
  next: string;
  previous: string;
  done: string;
  close: string;
  progress: string;
}

/** Takes the tour down. */
export type EndTour = () => void;
