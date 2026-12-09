import { NextRequest, NextResponse } from "next/server";
import { getTrack } from "@/lib/deezer";

//handles GET requests to /api/track?id=3135556, gets one song with a fresh preview link
export async function GET(request: NextRequest) {
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!id) {
    return NextResponse.json({ error: "Add a song id, like /api/track?id=3135556" }, { status: 400 });
  }
  try {
    const song = await getTrack(id);
    if (!song) return NextResponse.json({ error: "Song not found" }, { status: 404 });
    return NextResponse.json(song);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Couldn't reach Deezer right now, try again" }, { status: 502 });
  }
}
