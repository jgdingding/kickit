export type ScrapedEvent = {
  source: string;
  sourceId: string;
  title: string;
  description?: string | null;
  url: string;
  imageUrl?: string | null;
  venue?: string | null;
  address?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  /** YYYY-MM-DD, Bay Area local */
  date: string;
  /** HH:mm, Bay Area local */
  startTime?: string | null;
  endTime?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  priceText?: string | null;
  isFree?: boolean | null;
  category?: string | null;
  tags?: string[];
};

export type ScrapeContext = {
  /** Dates to scrape (YYYY-MM-DD), starting today. */
  days: string[];
  log: (msg: string) => void;
};

export type Scraper = {
  name: string;
  /** Whether required config (API keys) is present. */
  enabled: () => boolean;
  scrape: (ctx: ScrapeContext) => Promise<ScrapedEvent[]>;
};
