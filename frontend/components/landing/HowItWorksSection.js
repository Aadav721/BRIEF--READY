import PipelinePhases from "@/components/landing/PipelinePhases";

export default function HowItWorksSection() {
  return (
    <section id="how-it-works" className="cx-section">
      <div className="cx-watermark cx-watermark--left" aria-hidden="true">
        PIPELINE
      </div>
      <div className="cx-container">
        <div className="cx-eyebrow">
          <span className="cx-eyebrow__dot" aria-hidden="true" />
          <span className="cx-eyebrow__rule" aria-hidden="true" />
          <span>03 // Manifestation Pipeline</span>
        </div>

        <h2 className="cx-section__title">
          Six disciplined phases from <span className="cx-gradient-amber">raw thread</span> to delivery.
        </h2>

        <PipelinePhases />
      </div>
    </section>
  );
}
