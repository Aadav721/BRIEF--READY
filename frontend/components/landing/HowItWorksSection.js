import PipelinePhases from "@/components/landing/PipelinePhases";
import { ParallaxWatermark, SectionReveal } from "@/components/visual/ScrollReveal";

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="cx-section cx-section--screen">
      <ParallaxWatermark side="left">PIPELINE</ParallaxWatermark>
      <div className="cx-container">
        <SectionReveal>
          <div className="cx-eyebrow">
            <span className="cx-eyebrow__dot" aria-hidden="true" />
            <span className="cx-eyebrow__rule" aria-hidden="true" />
            <span>04 // Manifestation Pipeline</span>
          </div>

          <h2 className="cx-section__title">
            Six phases from <span className="cx-gradient-amber">raw thread</span> to delivery.
          </h2>
        </SectionReveal>

        <SectionReveal delay={0.12}>
          <PipelinePhases />
        </SectionReveal>
      </div>
    </section>
  );
}
