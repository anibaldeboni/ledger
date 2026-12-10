import { useRef, useState } from "react";

export function MarqueeText({ text }: { text: string }) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const [hovered, setHovered] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const marquee = hovered && overflowing;

  return (
    <span
      className="relative block w-full overflow-hidden contain-inline-size"
      onPointerEnter={() => {
        const label = labelRef.current;
        setOverflowing(!!label && label.scrollWidth > label.clientWidth);
        setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <span
        ref={labelRef}
        className={`block truncate ${marquee ? "opacity-0" : ""}`}
      >
        {text}
      </span>
      {marquee ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 flex w-max animate-marquee items-center"
        >
          <span className="whitespace-nowrap pr-6">{text}</span>
          <span className="whitespace-nowrap pr-6">{text}</span>
        </span>
      ) : null}
    </span>
  );
}
