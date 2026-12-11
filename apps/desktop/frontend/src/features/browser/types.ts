export type BrowserTab = {
  id: string;
  projectId: string;
  url: string;
  title: string;
  openedAt: number;
  updatedAt: number;
  focused?: boolean;
  inApp?: boolean;
};

export type BrowserHistoryEntry = {
  url: string;
  title: string;
  visits: number;
  lastVisitAt: number;
};

export type BrowserAnnotation = {
  id: string;
  ref?: string;
  selector?: string;
  label: string;
  color?: string;
};
