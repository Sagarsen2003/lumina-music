"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";

export type GlassVariant = "default" | "elevated" | "subtle" | "pill";

const VARIANT_CLASS: Record<GlassVariant, string> = {
  default: "liquid-glass",
  elevated: "liquid-glass-elevated",
  subtle: "liquid-glass-subtle",
  pill: "liquid-glass-pill",
};

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
  specular?: boolean;
}

export function GlassPanel({
  variant = "default",
  specular = true,
  className = "",
  children,
  ...props
}: GlassPanelProps) {
  return (
    <div
      className={`${VARIANT_CLASS[variant]} ${specular ? "specular-shine" : ""} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

interface GlassButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassVariant | "ghost" | "accent";
}

export function GlassButton({
  variant = "pill",
  className = "",
  disabled,
  type = "button",
  children,
  ...props
}: GlassButtonProps) {
  const baseStyle =
    variant === "ghost"
      ? "hover:bg-white/10 border border-transparent hover:border-white/15"
      : variant === "accent"
        ? "bg-white text-black shadow-[0_8px_28px_rgba(255,255,255,0.32)] border border-white/60"
        : `${VARIANT_CLASS[variant]} liquid-glass-interactive specular-shine`;

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center transition-[transform,colors] duration-150 ease-out hover:scale-[1.03] active:scale-[0.95] disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${baseStyle} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant;
}

export function GlassCard({
  variant = "subtle",
  className = "",
  children,
  ...props
}: GlassCardProps) {
  const surfaceClass =
    variant === "elevated"
      ? "liquid-glass-elevated liquid-glass-interactive transition-transform duration-200 ease-out hover:-translate-y-0.5 hover:scale-[1.01] active:scale-[0.985]"
      : variant === "pill"
        ? "liquid-glass-pill liquid-glass-interactive transition-transform duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.98]"
        : "liquid-glass-card";

  return (
    <div
      className={`${surfaceClass} specular-shine rounded-[22px] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

interface MarqueeTextProps {
  text: string;
  className?: string;
}

/**
 * Scrolls text smoothly like Apple Music's mini-player when content overflows its container.
 */
export function MarqueeText({ text, className = "" }: MarqueeTextProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  useEffect(() => {
    const measure = () => {
      const container = containerRef.current;
      const span = textRef.current;
      if (!container || !span) return;
      const diff = span.scrollWidth - container.clientWidth;
      setOverflowPx(diff > 4 ? diff + 12 : 0);
    };

    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [text]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden whitespace-nowrap ${
        overflowPx > 0
          ? "[mask-image:linear-gradient(90deg,transparent_0%,black_7%,black_93%,transparent_100%)]"
          : ""
      }`}
    >
      <span
        ref={textRef}
        className={`${overflowPx > 0 ? "animate-marquee" : "inline-block truncate max-w-full"} ${className}`}
        style={
          overflowPx > 0
            ? ({ "--marquee-offset": `-${overflowPx}px` } as React.CSSProperties)
            : undefined
        }
      >
        {text}
      </span>
    </div>
  );
}

interface ArtworkImageProps {
  eager?: boolean;
  src?: string;
  alt: string;
  className?: string;
  roundedClass?: string;
}

export function ArtworkImage({
  eager = false,
  src,
  alt,
  className = "w-full h-full",
  roundedClass = "rounded-xl",
}: ArtworkImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src) && failedSrc === src;

  if (!src || failed) {
    return (
      <div
        className={`${className} ${roundedClass} bg-gradient-to-br from-rose-500/40 via-indigo-500/40 to-cyan-500/40 flex items-center justify-center border border-white/15`}
      >
        <span className="text-muted text-xs font-semibold tracking-wider uppercase">
          Music
        </span>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      width={600}
      height={600}
      unoptimized
      loading={eager ? "eager" : "lazy"}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={`${className} ${roundedClass} object-cover select-none`}
    />
  );
}
