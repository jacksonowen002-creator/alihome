import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";

/**
 * The frames paint photos as `background-image` on a sized box (`.ph`, `.sph`, `.oph`, `.avs`).
 * This keeps that exact box and its children, and draws the photo with next/image underneath
 * so it gets alt text, lazy loading, responsive sizes and AVIF/WebP.
 */
export function Photo({
  src,
  alt,
  className = "ph",
  style,
  sizes = "400px",
  priority = false,
  position,
  children,
  as: Tag = "div",
}: {
  src: string;
  alt: string;
  className?: string;
  style?: CSSProperties;
  sizes?: string;
  priority?: boolean;
  position?: string;
  children?: ReactNode;
  as?: "div" | "span";
}) {
  const avatar = className.split(" ").includes("avs");
  return (
    <Tag
      className={`${className} photo`}
      style={style}
    >
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        // Uploaded photos (/v1/files) are already resized WebP served by the API.
        unoptimized={src.startsWith("data:") || src.startsWith("blob:") || src.startsWith("/v1/")}
        style={{ objectFit: "cover", objectPosition: position ?? (avatar ? "center top" : "center"), zIndex: -1 }}
      />
      {children}
    </Tag>
  );
}
