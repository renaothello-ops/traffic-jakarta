import { getCurrentAppLanguage } from "../../../i18n/languagePreference";
import type { Post } from "../../../types";
import {
  attachSafeSourceUrls,
  communityPostsToLiveReports,
  dedupeLiveReports,
  sortLiveReports,
} from "./mergeReports";
import type {
  LiveTrafficApiResponse,
  LiveTrafficReport,
  LiveTrafficSortMode,
} from "./types";

function unavailableResponse(): LiveTrafficApiResponse {
  return {
    status: "unavailable",
    fetchedAt: null,
    providerTrafficModelId: null,
    cacheAgeMs: null,
    nextRefreshMs: 240_000,
    incidents: [],
    messageKey: "liveTraffic.fetchUnavailable",
  };
}

/**
 * Never throws. A network error, an HTML page (e.g. Vercel login / SPA fallback)
 * or a malformed body becomes an explicit "unavailable" response, which the
 * sheet shows as a banner. This is distinct from "no incidents".
 */
export async function fetchLiveTrafficReports(): Promise<LiveTrafficApiResponse> {
  const lang = getCurrentAppLanguage();
  let res: Response;
  try {
    res = await fetch(`/api/live-traffic-reports?lang=${encodeURIComponent(lang)}`, {
      headers: { Accept: "application/json" },
    });
  } catch {
    return unavailableResponse();
  }
  const data = (await res.json().catch(() => null)) as Partial<LiveTrafficApiResponse> | null;
  if (!res.ok || !data || typeof data !== "object" || !Array.isArray(data.incidents)) {
    return unavailableResponse();
  }
  const incidents = data.incidents.filter(
    (r) =>
      r != null &&
      typeof r === "object" &&
      typeof r.id === "string" &&
      Number.isFinite(r.lat) &&
      Number.isFinite(r.lng)
  );
  return { ...unavailableResponse(), ...data, incidents } as LiveTrafficApiResponse;
}

export function mergeLiveTrafficWithCommunity(
  api: LiveTrafficApiResponse,
  posts: Post[],
  options: {
    sort: LiveTrafficSortMode;
    refLat?: number | null;
    refLng?: number | null;
    communityMaxAgeMs?: number;
  }
): LiveTrafficReport[] {
  const community = communityPostsToLiveReports(
    posts,
    options.communityMaxAgeMs ?? 6 * 60 * 60 * 1000
  );
  const merged = dedupeLiveReports([
    ...attachSafeSourceUrls(api.incidents),
    ...community,
  ]);
  return sortLiveReports(merged, options.sort, options.refLat, options.refLng);
}
