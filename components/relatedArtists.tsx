import { Artist } from "@/lib/types";

type RelatedArtistsProps = {
  artists: Artist[];
  onPick: (artist: Artist) => void;
};
//circles of similar artists, beside the album on wide screens and under it on smaller ones
//on wide screens it stretches from the reason line to the bottom of the album so everything lines up
export default function RelatedArtists({ artists, onPick }: RelatedArtistsProps) {
  //on wide screens this floats beside the album, so nothing shifts while these load
  if (artists.length === 0) return null;
  return (
    <div className="flex items-start justify-center gap-6 lg:absolute lg:inset-y-0 lg:left-full lg:ml-7 lg:w-40 lg:flex-col lg:items-center lg:justify-between lg:gap-0">
      <p className="hidden text-center font-mono text-[10px] uppercase leading-relaxed tracking-[0.3em] text-muted lg:block">
        If you like this
      </p>
      {artists.map((artist) => (
        <button
          key={artist.id}
          onClick={() => onPick(artist)}
          className="group flex flex-col items-center gap-2 text-center"
        >
          <img
            src={artist.pictureUrl}
            alt={artist.name}
            className="size-14 rounded-full border-2 border-line object-cover transition-colors group-hover:border-accent lg:size-[clamp(48px,10vh,104px)]"
          />
          <span className="max-w-24 truncate font-mono text-[10px] uppercase tracking-[0.15em] group-hover:text-accent lg:max-w-36 lg:text-[11px]">
            {artist.name}
          </span>
        </button>
      ))}
    </div>
  );
}