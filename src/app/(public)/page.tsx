import {
  Hero,
  LocationSection,
  ReferrersBand,
  ServicesGrid,
  StepByStep,
  Testimonials,
  TrustStrip,
  TurnaroundBand,
  WhySoteria,
} from "@/components/home-sections";

export default function HomePage() {
  return (
    <>
      <Hero />
      <TrustStrip />
      <ServicesGrid />
      <StepByStep />
      <TurnaroundBand />
      <WhySoteria />
      <Testimonials />
      <ReferrersBand />
      <LocationSection />
    </>
  );
}
