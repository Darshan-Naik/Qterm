export type PasswordAccount = {
  id: string;
  origin: string;
  username: string;
  updatedAt: number;
};

export type PasswordList = {
  available: boolean;
  offerToSave: boolean;
  accounts: PasswordAccount[];
  neverSites: string[];
};

export type PasswordOffer = {
  id: string;
  tabId: string;
  origin: string;
  username: string;
  update: boolean;
};

export type PasswordAnswer = "save" | "never" | "dismiss";

export type PasswordImportResult = {
  ok: boolean;
  imported?: number;
  undecryptable?: number;
  error?: string;
};
