import { coverSrc } from "../lib/format";
import { rgba, useCoverPalette } from "../lib/palette";

interface Props {
  cover?: string | null;
  blur: number;
  enabled: boolean;
}

/** 以專輯封面 + 主色調構成的沉浸式背景，上層加深色遮罩確保文字可讀。 */
export default function ImmersiveBackground({ cover, blur, enabled }: Props) {
  const palette = useCoverPalette(cover);

  if (!enabled) {
    return <div className="pointer-events-none absolute inset-0 bg-zinc-950" />;
  }

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {cover && (
        <img
          key={cover}
          src={coverSrc(cover)}
          alt=""
          className="animate-bg-fade h-full w-full scale-110 object-cover"
          style={{ filter: `blur(${blur}px)` }}
        />
      )}
      <div
        className="absolute inset-0 transition-[background] duration-700"
        style={{
          background: `radial-gradient(circle at 20% 15%, ${rgba(
            palette.primary,
            0.38
          )}, transparent 55%), linear-gradient(160deg, ${rgba(
            palette.secondary,
            0.85
          )} 0%, rgba(9, 9, 11, 0.95) 70%)`,
        }}
      />
      <div className="absolute inset-0 bg-zinc-950/55" />
    </div>
  );
}
