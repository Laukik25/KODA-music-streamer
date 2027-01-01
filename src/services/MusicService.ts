import { parseTimedLines } from '../utils/words';
import type {SearchMode} from '../utils/search';
import {discover,songSearch,artistProfile,latestAlbums,moreSongs,albumTracks,tracks,type Artist} from '../utils/catalog';
import axios from 'axios';
import CryptoJS from 'crypto-js';

export interface Song {
  id: string;
  url: string;
  title: string;
  artist: string;
  artwork: string;
  duration: number;
  language?: string;
  explicit?: boolean;
}

export interface LyricLine {
  time: number;
  text: string;
}

const LRCLIB_HEADERS = {
  headers: { 'User-Agent': 'React-Native-Music-App/1.0 (music@example.com)' }
};

class MusicService {
  private static decryptAudioUrl(encryptedUrl: any): string {
    if (!encryptedUrl || typeof encryptedUrl !== 'string') return '';
    try {
      const key = CryptoJS.enc.Utf8.parse('38346591');
      const decrypted = CryptoJS.DES.decrypt(
        { ciphertext: CryptoJS.enc.Base64.parse(encryptedUrl) } as any,
        key,
        { mode: CryptoJS.mode.ECB, padding: CryptoJS.pad.Pkcs7 }
      );
      let finalUrl = decrypted.toString(CryptoJS.enc.Utf8);
      if (!finalUrl) return '';
      return finalUrl.replace('_96.mp4', '_320.mp4').replace('_160.mp4', '_320.mp4');
    } catch (error) {
      return '';
    }
  }

  private static async fetchJSON(url: string,signal?:AbortSignal) {
    try {
      const response = await axios.get(url,{timeout:9000,signal});
      let data = response.data;
      if (typeof data === 'string') {
        const firstBrace = data.indexOf('{');
        const firstBracket = data.indexOf('[');
        const startIdx = (firstBrace !== -1 && firstBracket !== -1) ? Math.min(firstBrace, firstBracket) : Math.max(firstBrace, firstBracket);
        if (startIdx !== -1) data = JSON.parse(data.substring(startIdx));
        else data = JSON.parse(data);
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  static async getSyncedLyrics(title: string, artist: string, songId: string): Promise<LyricLine[]> {
    const safeTitle = String(title || '');
    const safeArtist = String(artist || '');
    
    const cleanTitle = safeTitle.replace(/\[.*?\]|\(.*?\)|- .*/g, '').trim();
    const cleanArtist = safeArtist.split(',')[0].split('&')[0].trim();
    
    try {
      let res = await axios.get(`https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`, LRCLIB_HEADERS);
      if (res.data?.syncedLyrics) return this.parseLRC(res.data.syncedLyrics);
      if (res.data?.plainLyrics) return [{ time: -1, text: res.data.plainLyrics }];
    } catch (error) {}

    try {
      const res = await axios.get(`https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}`, LRCLIB_HEADERS);
      if (res.data && Array.isArray(res.data) && res.data.length > 0) {
        const synced = res.data.find((track: any) => track.syncedLyrics);
        if (synced) return this.parseLRC(synced.syncedLyrics);
        
        const plain = res.data.find((track: any) => track.plainLyrics);
        if (plain) return [{ time: -1, text: plain.plainLyrics }];
      }
    } catch (error) {}

    try {
      const saavnDev = await axios.get(`https://saavn.dev/api/songs/${songId}/lyrics`);
      if (saavnDev.data?.data?.lyrics) {
         return [{ time: -1, text: String(saavnDev.data.data.lyrics).replace(/<br\s*\/?>/gi, '\n') }];
      }
    } catch (e) {}

    try {
      const jioLyrics = await this.fetchJSON(`https://www.jiosaavn.com/api.php?__call=lyrics.get&lyrics_id=${songId}&ctx=web6dot0&_format=json`);
      if (jioLyrics && jioLyrics.lyrics) {
         return [{ time: -1, text: String(jioLyrics.lyrics).replace(/<br\s*\/?>/gi, '\n').replace(/&quot;/g, '"') }];
      }
    } catch(e) {}

    return [];
  }

  private static parseLRC(lrc: string): LyricLine[] {
    if (!lrc || typeof lrc !== 'string') return [];
    return parseTimedLines(lrc);
  }

  static async lookup(query:string,mode:SearchMode='All',signal?:AbortSignal,onArtists?:(rows:Artist[])=>void) {
    let received=false,attempted=false;
    const result=await discover(async url=>{
      if(signal?.aborted)return null;
      attempted=true;
      const body=await this.fetchJSON(url,signal);
      if(body&&typeof body==='object'&&!body.error)received=true;
      return body;
    },query,mode,onArtists);
    return {...result,unavailable:attempted&&!received};
  }
  static async search(query:string,mode:SearchMode='All'):Promise<Song[]> {
    return (await this.lookup(query,mode)).songs;
  }
  static searchTracks(query:string):Promise<Song[]> {
    return songSearch(url=>this.fetchJSON(url),query);
  }
  static profile(artist:Artist){
    return artistProfile(url=>this.fetchJSON(url),artist);
  }
  static releases(artist:Artist){
    return latestAlbums(url=>this.fetchJSON(url),artist);
  }
  static artistPage(artist:Artist,page:number){
    return moreSongs(url=>this.fetchJSON(url),artist,page);
  }
  static album(id:string){
    return albumTracks(url=>this.fetchJSON(url),id);
  }
  private static formatSongs(rawList: any[]): Song[] {
    return tracks(rawList);
  }

  static async getSongDetails(songId: string): Promise<Song | null> {
    try {
      const data = await this.fetchJSON(`https://www.jiosaavn.com/api.php?__call=song.getDetails&pids=${songId}&_format=json&ctx=web6dot0`);
      if (!data) return null;
      const songData = data[songId] || data.songs?.[0];
      if (!songData) return null;
      const encryptedUrl = songData.encrypted_media_url || songData.more_info?.encrypted_media_url || '';
      const rawDuration = songData.duration || songData.more_info?.duration || 0;

      return {
        id: String(songData.id || songId),
        title: MusicService.cleanText(songData.song || songData.title || 'Unknown Title'),
        artist: MusicService.cleanText(songData.primary_artists || songData.subtitle || songData.singers || 'Unknown Artist'),
        language: String(songData.language || ''),
        explicit: /^(true|1)$/i.test(String(songData.explicit_content ?? songData.explicitContent ?? false)),
        artwork: String(songData.image || 'https://via.placeholder.com/150').replace('150x150', '500x500'),
        url: this.decryptAudioUrl(encryptedUrl),
        duration: Number(rawDuration) || 0,
      };
    } catch (error) {
      return null;
    }
  }

  public static async getRecommendations(songId: string): Promise<Song[]> {
    try {
      const data = await this.fetchJSON(`https://www.jiosaavn.com/api.php?__call=reco.getreco&pid=${songId}&_format=json&ctx=web6dot0`);
      if (!data || !Array.isArray(data)) return [];
      return data.map((songData: any) => ({
        id: String(songData.id || ''),
        title: MusicService.cleanText(songData.song || songData.title || 'Unknown Title'),
        artist: MusicService.cleanText(songData.primary_artists || songData.subtitle || songData.singers || 'Unknown Artist'),
        language: String(songData.language || ''),
        explicit: /^(true|1)$/i.test(String(songData.explicit_content ?? songData.explicitContent ?? false)),
        artwork: String(songData.image || 'https://via.placeholder.com/150').replace('150x150', '500x500'),
        url: '', 
        duration: Number(songData.duration || 0)
      }));
    } catch (error) {
      return [];
    }
  }

  private static cleanText(text: any): string {
    if (!text || typeof text !== 'string') return String(text || '');
    return text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
  }

  static async importWebPlaylist(url:string):Promise<Song[]> {
    const match = url.trim().match(/^https:\/\/(?:www\.)?jiosaavn\.com\/(?:list|playlist|featured)\/[^?#]+\/([\w,-]+)\/?(?:[?#].*)?$/i);
    if(!match)return [];
    const data = await this.fetchJSON('https://www.jiosaavn.com/api.php?__call=webapi.get&token='+encodeURIComponent(match[1])+'&type=playlist&_format=json&ctx=web6dot0');
    return this.formatSongs(data?.list || data?.songs);
  }
}

export default MusicService;
export { MusicService };