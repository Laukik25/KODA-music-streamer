export type Song = {
  id: string;
  url: string;
  title: string;
  artist: string;
  artwork: string;
  duration?: number;
  language?: string;
  album?: string;
  year?: string;
  composer?: string;
  profileFor?: string;
  explicit?: boolean;
  source?: 'spotify';
  catalogId?: string;
};

export type Playlist = {
  id: string;
  name: string;
  songs: Song[];
  pinned?: boolean;
};
