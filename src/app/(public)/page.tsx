import {
  Hero,
  LocationSection,
  ReferrersBand,
  ServicesGrid,
  StepByStep,
  Testimonials,
  TrustStrip,
  TurnaroundBand,
  VideoAds,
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
      <VideoAds />
      <WhySoteria />
      <Testimonials />
      <ReferrersBand />
      <LocationSection />
    </>
  );
}
