export type BrowserTab = {
  id: string;
  projectId: string;
  url: string;
  title: string;
  openedAt: number;
  updatedAt: number;
  focused?: boolean;
};

export type BrowserHistoryEntry = {
  url: string;
  title: string;
  visits: number;
  lastVisitAt: number;
};
