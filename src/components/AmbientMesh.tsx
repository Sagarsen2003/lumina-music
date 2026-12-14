import type { PaletteColors } from "@/types/music";

interface AmbientMeshProps {
  palette: PaletteColors;
  isPlaying: boolean;
}

export function AmbientMesh({ palette, isPlaying }: AmbientMeshProps) {
  return (
    <div className="silver-wallpaper" aria-hidden="true">
      <div
        className="absolute inset-0 transition-opacity duration-[1200ms]"
        style={{
          background: `radial-gradient(ellipse at 10% 90%, ${palette.vibrant}, transparent 50%), radial-gradient(ellipse at 90% 80%, ${palette.accent}, transparent 55%)`,
          opacity: isPlaying ? 0.13 : 0,
        }}
      />
    </div>
  );
}
