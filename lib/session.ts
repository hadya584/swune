import { supabase } from "./supabase";
import { clearGuestLiked } from "./likes";
import { clearGuestSkips } from "./skips";
import { clearSavedQueue } from "./savedQueue";

//logs out, wipes everything saved in this browser, and starts the app over fresh
export async function logOut() {
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.error(err);
  }
  //the account's data is safe in the database, this only clears the browser copy
  clearGuestLiked();
  clearGuestSkips();
  clearSavedQueue(null);
  //a full reload clears anything the page was still holding onto
  window.location.href = "/";
}
