"use client";
import { useEffect, useRef, useState } from "react";
import { Song, Artist, Reason } from "@/lib/types";
import { useUser } from "@/lib/useUser";
import { useAudio } from "@/lib/useAudio";
import { getLiked, addLike } from "@/lib/likes";
import { getSkippedIds, addSkip } from "@/lib/skips";
import { getPreferences } from "@/lib/preferences";
import { getSavedQueue, saveQueue } from "@/lib/savedQueue";
import { spotifyUrl } from "@/lib/links";
import { shuffle } from "@/lib/shuffle";
import { DiscoveryStyle } from "@/lib/queue";
import Header from "@/components/header";
import AlbumStage, { SwipeDirection } from "@/components/albumStage";
import RelatedArtists from "@/components/relatedArtists";
import ReasonLabel from "@/components/reasonLabel";
import MarqueeTitle from "@/components/marqueeTitle";
import Player from "@/components/player";
import ActionButton from "@/components/actionButton";
import { HeartIcon, XIcon, ReplayIcon, OpenIcon } from "@/components/icons";

type Mode = "mix" | "radio";

export default function Home() {
  //whos logged in, undefined while checking, null for guests
  const user = useUser();
  const userId = user === undefined ? undefined : (user?.id ?? null);
  const [liked, setLiked] = useState<Song[]>([]);
  //their favorite artists and discovery setting from preferences
  const [favorites, setFavorites] = useState<string[]>([]);
  const [style, setStyle] = useState<DiscoveryStyle>("close");

  //song queue
  const [songs, setSongs] = useState<Song[]>([]);
  const [index, setIndex] = useState(0);
  //the artist the queue is built from, empty when it's built from popular songs
  const [query, setQuery] = useState("");
  //"mix" rotates through their favorites and likes, "radio" sticks to one artist they chose
  const [mode, setMode] = useState<Mode>("mix");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [related, setRelated] = useState<Artist[]>([]);
  //which way the last card left so it flies off the correct side
  const [direction, setDirection] = useState<SwipeDirection>("right");
  const currentSong = songs[index];
  const artistId = currentSong?.artistId;
  const artistName = currentSong?.artist;
  const audio = useAudio(currentSong?.previewUrl);

  //stops us from loading more songs twice at the same time
  const loadingMore = useRef(false);
  const indexRef = useRef(0);
  //the last artist we reacted to
  const lastReactedArtist = useRef<number | null>(null);
  //every song they've liked or skipped, so they never come back
  const heard = useRef(new Set<number>());
  //goes up every time a new queue starts so answers from an old one get ignored
  const queueRun = useRef(0);
  //songs we already tried to get a fresh preview for, so we don't keep retrying
  const refreshed = useRef(new Set<number>());

  //asks api for a mixed batch of songs starting from one artist
  async function fetchQueue(seed: string, discovery: DiscoveryStyle = style): Promise<Song[]> {
    const res = await fetch(`/api/queue?seed=${encodeURIComponent(seed)}&style=${discovery}`);
    if (!res.ok) throw new Error("request failed");
    return res.json();
  }
  //the top songs right now, for people with no favorites or likes yet
  async function fetchPopular(): Promise<Song[]> {
    const res = await fetch("/api/popular");
    if (!res.ok) throw new Error("request failed");
    return withReason(shuffle(await res.json()), { kind: "popular" });
  }
  //removes songs already liked, skipped, or waiting in the queue
  function freshOnly(newSongs: Song[], existing: Song[]) {
    const seen = new Set([...heard.current, ...existing.map((s) => s.id)]);
    return newSongs.filter((song) => {
      if (seen.has(song.id)) return false;
      seen.add(song.id);
      return true;
    });
  }
  //stamps every song in a batch with why it's there
  function withReason(batch: Song[], reason: Reason) {
    return batch.map((song) => ({ ...song, because: reason }));
  }
  //mixes new songs into the ones they haven't reached yet, without touching the song playing now
  function mixInAhead(current: Song[], newSongs: Song[]) {
    const keep = current.slice(0, indexRef.current + 1);
    const ahead = current.slice(indexRef.current + 1);
    return [...keep, ...shuffle([...ahead, ...freshOnly(newSongs, current)])];
  }
  //picks what to build the next batch from so the queue keeps going
  function pickNextSeed(): { name: string; reason: Reason } | null {
    if (mode === "radio") return { name: query, reason: { kind: "radio", artist: query } };
    //most of the time build from a recent like, leaning toward the newest ones
    const recentLikes = liked.slice(-10);
    //with no favorites their likes are all we have to go on
    const likeChance = favorites.length > 0 ? 0.6 : 1;
    if (recentLikes.length > 0 && Math.random() < likeChance) {
      //squaring a random number makes small numbers more likely, so newer likes win more often
      const back = Math.floor(Math.random() ** 2 * recentLikes.length);
      const pick = recentLikes[recentLikes.length - 1 - back];
      return { name: pick.artist, reason: { kind: "liked", artist: pick.artist, title: pick.title } };
    }
    if (favorites.length > 0) {
      const name = favorites[Math.floor(Math.random() * favorites.length)];
      return { name, reason: { kind: "favorite", artist: name } };
    }
    //nothing to go on yet, so branch out from a popular artist in the queue
    const popularArtists = songs.filter((s) => s.because?.kind === "popular").map((s) => s.artist);
    if (popularArtists.length === 0) return null;
    const name = popularArtists[Math.floor(Math.random() * popularArtists.length)];
    return { name, reason: { kind: "popular" } };
  }

  //building the queue
  //starts a brand new queue, radio is one artist, a mix blends every favorite, no favorites means popular songs
  function startQueue(newMode: Mode, seed: string, favs: string[], discovery: DiscoveryStyle) {
    const run = ++queueRun.current;
    setMode(newMode);
    setQuery(seed);
    setSongs([]);
    setIndex(0);
    indexRef.current = 0;
    lastReactedArtist.current = null;
    setLoading(true);
    setError("");
    //each source is loaded at the same time and shows up as soon as it's ready
    let sources: Promise<Song[]>[];
    if (newMode === "radio") {
      sources = [fetchQueue(seed, discovery).then((batch) => withReason(batch, { kind: "radio", artist: seed }))];
    } else if (favs.length > 0) {
      const perSeed = favs.length > 1 ? 6 : 15;
      sources = favs.map((name) =>
        fetchQueue(name, discovery).then((batch) => withReason(batch.slice(0, perSeed), { kind: "favorite", artist: name }))
      );
    } else {
      sources = [fetchPopular()];
    }
    let waiting = sources.length;
    let found = 0;
    sources.forEach((source) => {
      source
        .then((batch) => {
          //they started something else while this was loading
          if (run !== queueRun.current) return;
          found += batch.length;
          setSongs((current) => mixInAhead(current, batch));
          //the first songs are in so they can start listening while the rest load
          if (batch.length > 0) setLoading(false);
        })
        .catch((err) => console.error(err))
        .finally(() => {
          waiting--;
          if (waiting > 0 || run !== queueRun.current) return;
          setLoading(false);
          if (found === 0) setError("Couldn't load songs, try refreshing");
        });
    });
  }
  //quietly loads more songs when they're getting close to the end
  useEffect(() => {
    const remaining = songs.length - index;
    if (loading || songs.length === 0 || remaining > 4 || loadingMore.current) return;
    const run = queueRun.current;
    async function refill() {
      loadingMore.current = true;
      try {
        //tries a few starting points in case one only has songs they've already heard
        for (let attempt = 0; attempt < 3; attempt++) {
          const seed = pickNextSeed();
          const batch = seed ? withReason(await fetchQueue(seed.name), seed.reason) : await fetchPopular();
          if (run !== queueRun.current) return;
          const fresh = freshOnly(batch, songs);
          if (fresh.length > 0) {
            setSongs((current) => [...current, ...freshOnly(fresh, current)]);
            break;
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        loadingMore.current = false;
      }
    }
    refill();
  }, [index, songs.length, loading]);
  //keeps the ref in sync with the real index
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  //loading their data
  //gets their likes, skips, and preferences, then picks up where they left off or starts fresh
  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    async function start() {
      const [likedSongs, skips, prefs, saved] = await Promise.all([
        getLiked(userId ?? null).catch(() => [] as Song[]),
        getSkippedIds(userId ?? null).catch(() => [] as number[]),
        userId ? getPreferences(userId).catch(() => null) : null,
        getSavedQueue(userId ?? null).catch(() => null),
      ]);
      if (cancelled) return;
      setLiked(likedSongs);
      heard.current = new Set([...likedSongs.map((s) => s.id), ...skips]);
      const favs = prefs?.favoriteArtists ?? [];
      const discovery = prefs?.discoveryStyle ?? "close";
      setFavorites(favs);
      setStyle(discovery);
      //a link from the map asking for an artist's radio wins over everything
      const radio = new URLSearchParams(window.location.search).get("radio");
      if (radio) {
        window.history.replaceState(null, "", "/");
        startQueue("radio", radio, favs, discovery);
        return;
      }
      //picks up right where they left off, minus anything they liked or skipped on another device
      const savedSongs = saved ? freshOnly(saved.songs, []) : [];
      if (saved && savedSongs.length > 0) {
        setMode(saved.mode);
        setQuery(saved.query);
        setSongs(savedSongs);
        setIndex(0);
        setLoading(false);
        return;
      }
      const first = favs[Math.floor(Math.random() * favs.length)] ?? "";
      startQueue("mix", first, favs, discovery);
    }
    start();
    return () => {
      cancelled = true;
    };
  }, [userId]);
  //saves their spot every time the queue moves, starting from the song playing now
  useEffect(() => {
    if (userId === undefined || loading || songs.length === 0) return;
    saveQueue(userId, { songs: songs.slice(index), mode, query }).catch((err) => console.error(err));
  }, [userId, songs, index, mode, query, loading]);
  //right after they like a song, slip a few similar songs in so the queue reacts right away
  async function queueFromLike(song: Song) {
    //radio mode stays on the artist they chose
    if (mode === "radio") return;
    //don't react to the same artist twice in a row
    if (lastReactedArtist.current === song.artistId) return;
    lastReactedArtist.current = song.artistId;
    const run = queueRun.current;
    try {
      const batch = await fetchQueue(song.artist);
      if (run !== queueRun.current) return;
      //just a few, from similar artists instead of more of the same one
      const picks = batch.filter((s) => s.artistId !== song.artistId).slice(0, 3);
      const reason: Reason = { kind: "liked", artist: song.artist, title: song.title };
      setSongs((current) => {
        const fresh = freshOnly(withReason(picks, reason), current);
        //puts them a couple of songs ahead so they show up soon but not instantly
        const insertAt = Math.min(indexRef.current + 2, current.length);
        return [...current.slice(0, insertAt), ...fresh, ...current.slice(insertAt)];
      });
    } catch (err) {
      console.error(err);
    }
  }
  //saved songs can have old preview links that stopped working, so this grabs a new one once
  async function refreshPreview() {
    const song = currentSong;
    if (!song || refreshed.current.has(song.id)) return;
    refreshed.current.add(song.id);
    try {
      const res = await fetch(`/api/track?id=${song.id}`);
      if (!res.ok) return;
      const fresh: Song = await res.json();
      setSongs((current) => current.map((s) => (s.id === song.id ? { ...s, previewUrl: fresh.previewUrl } : s)));
    } catch (err) {
      console.error(err);
    }
  }

  //gets similar artists whenever the song is by a different artist
  useEffect(() => {
    if (!artistId) return;
    //if they skip to a new artist before this finishes, we ignore the old answer
    let cancelled = false;
    setRelated([]);
    fetch(`/api/related?artistId=${artistId}&name=${encodeURIComponent(artistName ?? "")}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((artists) => {
        if (!cancelled) setRelated(artists);
      })
      .catch(() => {
        if (!cancelled) setRelated([]);
      });
    return () => {
      cancelled = true;
    };
  }, [artistId]);

  //saves the current song then moves to the next one
  function handleLike() {
    const song = songs[index];
    if (!song) return;
    setDirection("right");
    if (!liked.some((s) => s.id === song.id)) {
      //updates the screen right away instead of waiting on the database
      setLiked([...liked, song]);
      heard.current.add(song.id);
      addLike(userId ?? null, song).catch((err) => {
        console.error(err);
        //saving failed so take it back off the list
        setLiked((current) => current.filter((s) => s.id !== song.id));
      });
      queueFromLike(song);
    }
    setIndex(index + 1);
  }
  //moves on and remembers the skip so this song never comes back
  function handleSkip() {
    const song = songs[index];
    if (!song) return;
    setDirection("left");
    heard.current.add(song.id);
    //it's fine if saving the skip fails
    addSkip(userId ?? null, song.id).catch((err) => console.error(err));
    setIndex(index + 1);
  }
  //dragging right is a like, dragging left is a skip
  function handleSwipe(swipeDirection: SwipeDirection) {
    if (swipeDirection === "right") handleLike();
    else handleSkip();
  }
  //they picked a specific artist so stay on that artist's radio
  function startRadio(name: string) {
    startQueue("radio", name, favorites, style);
  }
  //clicking a related artist starts their radio
  function handlePickArtist(artist: Artist) {
    startRadio(artist.name);
  }
  //goes back to their favorites, or popular songs if they don't have any
  function handleBackToMix() {
    const first = favorites[Math.floor(Math.random() * favorites.length)] ?? "";
    startQueue("mix", first, favorites, style);
  }

  //arrow keys like and skip, space plays and pauses
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code === "Space") {
        //stops the page from scrolling, which is what space normally does
        e.preventDefault();
        audio.toggle();
      }
      if (e.key === "ArrowLeft") handleSkip();
      if (e.key === "ArrowRight") handleLike();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [index, songs, liked, userId, audio, mode, favorites]);

  return (
    <main className="flex h-dvh flex-col overflow-hidden">
      {/*the real audio player, hidden since we built our own controls*/}
      <audio ref={audio.audioRef} src={currentSong?.previewUrl} onError={refreshPreview} autoPlay />
      <Header onSearch={startRadio} />
      <section className="flex min-h-0 flex-1 flex-col items-center justify-center-safe gap-[1.6vh] overflow-y-auto px-4 pb-[1.6vh] pt-[3vh]">
        {loading && <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">Loading...</p>}
        {error && <p className="text-accent">{error}</p>}
        {!loading && !error && songs.length === 0 && <p className="text-muted">No songs found</p>}
        {/*shows while more songs are on the way*/}
        {!loading && !error && songs.length > 0 && !currentSong && (
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted">Finding more songs...</p>
        )}
        {!loading && !error && currentSong && (
          <>
            {/*why this song is here, plus a way back from radio mode*/}
            <div className="flex max-w-full items-center gap-3 px-4">
              <ReasonLabel
                reason={currentSong.because ?? { kind: mode === "radio" ? "radio" : "favorite", artist: query }}
              />
              {/*a way back from an artist's radio to their mix, or popular songs for people without favorites*/}
              {mode === "radio" && (
                <button
                  onClick={handleBackToMix}
                  className="shrink-0 font-mono text-[10px] uppercase tracking-[0.3em] text-muted underline underline-offset-4 hover:text-cream"
                >
                  {favorites.length > 0 ? "Back to your mix" : "Back to popular"}
                </button>
              )}
            </div>
            {/*album in the middle with related artists on the right, or underneath on smaller screens*/}
              <div className="flex w-full flex-col items-center gap-[1.6vh] lg:w-auto lg:flex-row lg:gap-7">
              {/*empty space the same width as the artists so the album stays centered*/}
              <div className="hidden w-40 lg:block" />
              <AlbumStage song={currentSong} direction={direction} onSwipe={handleSwipe} />
              <RelatedArtists artists={related} onPick={handlePickArtist} />
            </div>
              {/*title and artist grouped together so they sit close instead of getting the full gap*/}
              <div className="flex w-full flex-col items-center">
                <MarqueeTitle text={currentSong.title} />
                <p className="text-center">
                  {currentSong.artist} ·{" "}
                  <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-muted">
                    {currentSong.album}
                  </span>
                </p>
            </div>
            <Player
              playing={audio.playing}
              currentTime={audio.currentTime}
              duration={audio.duration}
              onToggle={audio.toggle}
              onSeek={audio.seek}
            />
            <div className="flex items-center gap-4 sm:gap-8">
              <ActionButton label="Replay" variant="small" onClick={audio.replay}>
                <ReplayIcon />
              </ActionButton>
              <ActionButton label="Skip" variant="skip" onClick={handleSkip}>
                <XIcon />
              </ActionButton>
              <ActionButton label="Like" variant="like" onClick={handleLike}>
                <HeartIcon />
              </ActionButton>
              <ActionButton label="Open" variant="small" href={spotifyUrl(currentSong)}>
                <OpenIcon />
              </ActionButton>
            </div>
          </>
        )}
      </section>
    </main>
  );
}