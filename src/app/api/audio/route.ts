import { type NextRequest, NextResponse } from "next/server";
import { audioGenres } from "@/lib/audius";
import { audioCatalog } from "@/lib/server/audius";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const query = params.get("q")?.trim() ?? "";
  const genre = params.get("genre") || "All";
  if (query.length > 160 || !audioGenres.includes(genre)) {
    return NextResponse.json({error: "Invalid music search"}, {status: 400});
  }
  try {
    return NextResponse.json(await audioCatalog(query, genre), {
      headers: {"Cache-Control": query ? "private, max-age=60" : "public, max-age=60, s-maxage=300, stale-while-revalidate=300"},
    });
  } catch {
    return NextResponse.json({error: "Audius is temporarily unavailable"}, {status: 503});
  }
}
