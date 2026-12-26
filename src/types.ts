export interface Podcast {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl600: string;
  feedUrl: string;
  genreIds?: string[];
}

export interface Chapter {
  title: string;
  startTime: number; // in seconds
  endTime?: number;  // in seconds
  url?: string;
  img?: string;
}

export interface Episode {
  id: string;
  title: string;
  pubDate: string;
  description: string;
  audioUrl: string;
  duration?: string;
  podcastId: number;
  podcastName: string;
  podcastArtwork: string;
  episodeArtwork?: string;
  chapters?: Chapter[];
  chaptersUrl?: string; // Podcasting 2.0 JSON chapters URL
  feedUrl?: string;
}

export interface DownloadedEpisode extends Episode {
  downloadedAt: number;
  size?: number;
}

export interface SharedClip {
  v: 1;
  s: number;        // start time in seconds (int >= 0)
  e: number;        // end time in seconds (int > s, 5 <= e - s <= 600)
  a: string;        // audioUrl (http/https)
  t: string;        // episode title (<= 160 chars)
  p: string;        // podcast name (<= 100 chars)
  img?: string;     // artwork URL (http/https)
  n?: string;       // optional sender note (<= 160 chars)
  pid?: number;     // optional podcastId
  eid?: string;     // optional episode id
  f?: string;       // optional feedUrl (http/https)
  d?: number;       // optional total episode duration in seconds
}

export interface PodcastListeningStat {
  podcastId: number;
  podcastName: string;
  podcastArtwork: string;
  realSeconds: number;
  mediaSeconds: number;
  episodesFinished: number;
}

export interface ListeningStats {
  totalRealSeconds: number;
  totalMediaSeconds: number;
  totalTimeSavedSeconds: number;
  episodesCompleted: number;
  dailySeconds: Record<string, number>; // 'YYYY-MM-DD' -> realSeconds
  byPodcast: Record<number, PodcastListeningStat>;
}
