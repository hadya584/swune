import { NextResponse } from "next/server";
import { getChartSongs } from "@/lib/deezer";

//handles GET requests to /api/popular, the top songs on deezer right now
export async function GET() {
  try {
    const songs = await getChartSongs();
    return NextResponse.json(songs);
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Couldn't reach Deezer right now, try again" }, { status: 502 });
  }
}
