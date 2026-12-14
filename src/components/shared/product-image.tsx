"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageIcon } from "lucide-react";

type ProductImageProps = {
  src: string | null | undefined;
  alt: string;
  className: string;
  fallbackClassName: string;
  iconClassName: string;
};

export function ProductImage({
  src,
  alt,
  className,
  fallbackClassName,
  iconClassName,
}: ProductImageProps) {
  const imageUrl = src?.trim() ?? "";
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!imageUrl || failedUrl === imageUrl) {
    return (
      <div
        className={fallbackClassName}
        role="img"
        aria-label={`${alt}: imagen no disponible`}
      >
        <ImageIcon className={iconClassName} aria-hidden="true" />
      </div>
    );
  }

  return (
    <Image
      src={imageUrl}
      alt={alt}
      className={className}
      width={640}
      height={480}
      unoptimized
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(imageUrl)}
    />
  );
}
