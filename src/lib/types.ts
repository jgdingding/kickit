import type { OptionMetadata } from "@/db/schema";
import type { HangoutModule, MealType } from "@/lib/modules";

/** Shapes returned by the API and consumed by client components. */

export type VoteValue = 2 | 1 | -2;
export const VOTE_LABELS: Record<VoteValue, { label: string; emoji: string }> = {
  2: { label: "Love", emoji: "😍" },
  1: { label: "OK", emoji: "👍" },
  [-2]: { label: "Nope", emoji: "🙅" },
} as Record<VoteValue, { label: string; emoji: string }>;

export type OptionType = "library" | "event" | "link" | "custom" | "movie" | "restaurant";

export type OptionDTO = {
  id: string;
  type: OptionType;
  module: HangoutModule;
  title: string;
  emoji: string | null;
  description: string | null;
  url: string | null;
  imageUrl: string | null;
  location: string | null;
  priceText: string | null;
  isFree: boolean | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  hasGear: boolean;
  ownerId: string | null;
  ownerName: string | null;
  eventId: string | null;
  metadata: OptionMetadata | null;
  addedBy: string | null;
  addedByName: string | null;
  votes: { userId: string; value: number }[];
};

export type ParticipantDTO = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  availability: string[];
  respondedAt: string | null;
  isHost: boolean;
  /** True for passwordless guest accounts (eligible for hangout-scoped reclaim); false for Google accounts. */
  isGuest: boolean;
};

export type HangoutCore = {
  id: string;
  title: string;
  description: string | null;
  hostId: string;
  startDate: string;
  endDate: string;
  dayStartMin: number;
  dayEndMin: number;
  minDurationMin: number;
  status: "open" | "locked";
  modules: HangoutModule[];
  preferredTheaters: string[];
  mealType: MealType | null;
  lockedOptionId: string | null;
  lockedOptionIds: string[];
  lockedDate: string | null;
  lockedStartMin: number | null;
  lockedEndMin: number | null;
};

export type UserRestaurantDTO = {
  id: string;
  name: string;
  cuisine: string | null;
  neighborhood: string | null;
  city: string | null;
  address: string | null;
  priceTier: string | null;
  rating: number | null;
  listType: "been" | "want_to_try";
  notes: string | null;
  url: string | null;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
  source: "beli_csv" | "google_places" | "manual";
};

export type FeatureFlagsDTO = {
  tmdbEnabled: boolean;
  googlePlacesEnabled: boolean;
};

export type BoardGameDTO = {
  id: string;
  bggId: number | null;
  title: string;
  year: number | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  playingTime: number | null;
  rating: number | null;
  thumbnailUrl: string | null;
  url: string | null;
  source: "bgg" | "csv" | "manual";
};

export type HangoutDTO = {
  hangout: HangoutCore;
  participants: ParticipantDTO[];
  options: OptionDTO[];
  /** Every participant's saved activities (only sent to participants). */
  groupLibrary: { userId: string; name: string; items: LibraryItemDTO[] }[];
  /** Every participant's board games sub-table (only sent to participants). */
  groupBoardGames: { userId: string; name: string; games: BoardGameDTO[] }[];
  /** Every participant's saved/Beli restaurants (only sent to participants). */
  groupRestaurants: { userId: string; name: string; restaurants: UserRestaurantDTO[] }[];
  googleEnabled: boolean;
  features: FeatureFlagsDTO;
  me: { id: string; name: string; avatarUrl: string | null; isParticipant: boolean; isHost: boolean } | null;
};

export type HangoutSummary = {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  lockedDate: string | null;
  status: "open" | "locked";
  modules: HangoutModule[];
  isHost: boolean;
  participantCount: number;
  respondedCount: number;
};

export type EventDTO = {
  id: string;
  source: string;
  title: string;
  description: string | null;
  url: string;
  imageUrl: string | null;
  venue: string | null;
  address: string | null;
  city: string | null;
  neighborhood: string | null;
  area: string | null;
  lat: number | null;
  lng: number | null;
  coordsApproximate: boolean;
  date: string;
  startTime: string | null;
  endTime: string | null;
  priceMin: number | null;
  priceMax: number | null;
  priceText: string | null;
  isFree: boolean | null;
  category: string | null;
};

export type LibraryItemDTO = {
  id: string;
  title: string;
  emoji: string | null;
  category: string | null;
  kind: "own" | "love";
  notes: string | null;
};

export type MeUserDTO = {
  id: string;
  name: string;
  email: string | null;
  avatarUrl: string | null;
  hasGoogle: boolean;
};

export type MeDTO = {
  user: MeUserDTO | null;
  library: LibraryItemDTO[];
  boardGames: BoardGameDTO[];
  restaurants: UserRestaurantDTO[];
  googleEnabled: boolean;
  bggApiEnabled: boolean;
  isAdmin: boolean;
};

export type UnfurlResult = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  location: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  priceText: string | null;
  isFree: boolean | null;
  siteName: string | null;
  /** Optional movie metadata when enriched via TMDB. */
  runtimeMin?: number | null;
  tmdbId?: number | null;
  rating?: number | null;
  year?: number | null;
};

export const SOURCE_LABELS: Record<string, string> = {
  funcheap: "Funcheap SF",
  eventbrite: "Eventbrite",
  dothebay: "DoTheBay",
  sfstation: "SF Station",
  ticketmaster: "Ticketmaster",
  edmtrain: "EDMTrain",
};

export function formatPrice(e: {
  isFree?: boolean | null;
  priceMin?: number | null;
  priceMax?: number | null;
  priceText?: string | null;
}): string | null {
  if (e.isFree) return "Free";
  if (e.priceMin != null && e.priceMax != null && e.priceMax > e.priceMin)
    return `$${Math.round(e.priceMin)}–$${Math.round(e.priceMax)}`;
  if (e.priceMin != null) return e.priceMin === 0 ? "Free" : `$${Math.round(e.priceMin)}`;
  return e.priceText ?? null;
}
