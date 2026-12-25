/** Songs that come with the app, in music/. All are CC0; music/README.md says where each one comes from. */
import type { Music } from './model';

export interface Song { id: string; style: string; title: string; author: string; seconds: number }

export const SONGS: readonly Song[] = [
  { id: 'generic-trailer-music', style: 'Epic', title: 'Generic Trailer Music', author: 'Emma_MA', seconds: 161.19 },
  { id: 'determined-pursuit', style: 'Orchestra', title: 'Determined Pursuit', author: 'Emma_MA', seconds: 108.01 },
  { id: 'brute-force', style: 'Action', title: 'Brute Force', author: 'vitalezzz', seconds: 157.16 },
  { id: 'epic-rock-battle', style: 'Rock', title: 'JRPG Epic Rock Battle Theme #1', author: 'HydroGene', seconds: 115.3 },
  { id: 'electronic-outlaw', style: 'Electronic', title: 'Electronic Outlaw', author: 'Zane Little Music', seconds: 159.19 },
  { id: 'signal-pursuit', style: 'Suspense', title: 'Signal Pursuit', author: 'vitalezzz', seconds: 174.58 },
  { id: 'funky-house', style: 'Funk', title: 'Funky House', author: 'Of Far Different Nature', seconds: 68.72 },
  { id: 'still-life', style: 'Lo-fi', title: 'Still Life', author: 'HoliznaCC0', seconds: 134.84 },
  { id: 'pondering-the-cosmos', style: 'Space', title: 'Pondering the Cosmos', author: 'Ruskerdax', seconds: 307.76 },
];

export const songFile = (id: string) => `${id}.ogg`;
export const isSongFile = (file: string) => SONGS.some((s) => songFile(s.id) === file);

/** Under the game and the voice, not over them. */
export const DEFAULT_VOLUME = 0.6;

export const musicOf = (song: Song): Music => ({ file: songFile(song.id), own: false, title: song.title, seconds: song.seconds, volume: DEFAULT_VOLUME });

/** The end of the video lowers the music, so it does not stop dead. */
export const FADE_SECONDS = 1.5;
