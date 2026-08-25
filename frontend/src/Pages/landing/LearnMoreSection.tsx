import type { RefObject } from "react";

interface LearnMoreSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  onExplore: () => void;
}

export default function LearnMoreSection({
  sectionRef,
  onExplore,
}: LearnMoreSectionProps) {
  return (
    <section
      ref={sectionRef}
      className="
        landing-learn-more-section
        relative
        z-10
        flex
        min-h-[70vh]
        items-center
        justify-center
        px-[30px]
        py-[100px]
      "
    >
      <div className="max-w-[850px] text-center">
        <p className="text-[13px] tracking-[8px] text-[#69d8ff]">
          DISCOVER
        </p>

        <h2 className="landing-learn-more-title">
          Explore infinite possibilities within your own worlds.
        </h2>

        <p className="mx-auto max-w-[650px] text-[17px] leading-[1.8] text-white/65">
          ex: world 1
        </p>

        <p className="mx-auto max-w-[650px] text-[17px] leading-[1.8] text-white/65">
          ex: world 2
        </p>

        <p className="mx-auto max-w-[650px] text-[17px] leading-[1.8] text-white/65">
          ex: world 3
        </p>

        <button
          type="button"
          onClick={onExplore}
          className="landing-learn-more-button"
        >
          START EXPLORING →
        </button>
      </div>
    </section>
  );
}