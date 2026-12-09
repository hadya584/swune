import { Song } from "./types";
import { supabase } from "./supabase";

const STORAGE_KEY = "swune-queue";
//only keeps this many songs ahead so the saved queue stays small
const MAX_SAVED = 60;

//everything discover needs to pick back up where they left off
export type SavedQueue = {
  songs: Song[];
  mode: "mix" | "radio";
  query: string;
};
//guests keep their spot in the browser
function loadGuestQueue(): SavedQueue | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}
//gets where they left off from the account if logged in, otherwise from the browser
export async function getSavedQueue(userId: string | null): Promise<SavedQueue | null> {
  if (!userId) return loadGuestQueue();
  const { data, error } = await supabase
    .from("discover_queue")
    .select("songs, mode, query")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}
//saves the songs they haven't heard yet, starting with the one playing now
export async function saveQueue(userId: string | null, queue: SavedQueue) {
  const trimmed = { ...queue, songs: queue.songs.slice(0, MAX_SAVED) };
  if (!userId) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      //storage can be full or blocked, discover still works without it
    }
    return;
  }
  const { error } = await supabase.from("discover_queue").upsert({
    user_id: userId,
    songs: trimmed.songs,
    mode: trimmed.mode,
    query: trimmed.query,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}
//forgets their spot, used after changing preferences so the new ones kick in right away
export async function clearSavedQueue(userId: string | null) {
  if (!userId) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const { error } = await supabase.from("discover_queue").delete().eq("user_id", userId);
  if (error) throw error;
}
