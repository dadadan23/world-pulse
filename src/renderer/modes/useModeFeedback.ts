import { create } from 'zustand';
import type { ModeId } from './registry';

/** How long a message about a mode or scene stays up. */
export const FEEDBACK_MS = 2000;

export interface Feedback {
  /** Shown on screen, for example `ENGAGED // GRID`. */
  text: string;
  /** Turning something off is quieter than turning it on. */
  tone: 'on' | 'off' | 'peek';
  /** Read out by screen readers; leave out for changes that nobody asked for. */
  spoken?: string;
  /** Mode that was just turned on, whose chip and globe react. */
  engaged?: ModeId;
}

interface FeedbackStore {
  feedback: Feedback | null;
  /** Shows a message. It replaces the previous one, so rapid changes never queue. */
  show: (feedback: Feedback) => void;
  clear: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useModeFeedback = create<FeedbackStore>((set) => ({
  feedback: null,
  show: (feedback) => {
    clearTimeout(timer);
    set({ feedback });
    timer = setTimeout(() => set({ feedback: null }), FEEDBACK_MS);
  },
  clear: () => {
    clearTimeout(timer);
    set({ feedback: null });
  },
}));
