import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/utils";

type CharacterSpriteProps = {
  src: StaticImageData;
  className?: string;
  priority?: boolean;
  sizes?: string;
};

/** 소개 페이지 장식용 캐릭터 이미지 */
export function CharacterSprite({
  src,
  className,
  priority = false,
  sizes = "(min-width: 1024px) 320px, 40vw",
}: CharacterSpriteProps) {
  return (
    <Image
      src={src}
      alt=""
      aria-hidden="true"
      priority={priority}
      sizes={sizes}
      draggable={false}
      className={cn("pointer-events-none absolute h-auto select-none", className)}
      style={{ maxWidth: src.width }}
    />
  );
}
