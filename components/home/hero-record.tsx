import { Hero3DCard } from "./hero-3d-card";

const sampleJob = {
  provider: "Chidi Okafor",
  initials: "CO",
  title: "E-Commerce Web Application & Gateway",
  location: "Lagos",
  service: "Custom Next.js frontend, Supabase database, and Paystack integration with 3 milestone deliveries.",
  price: "₦350,000",
  deadline: "14 Oct 2026",
  revisions: "2 rounds",
  status: "PAYMENT_RECORDED" as const,
  completedJobs: 18,
  rating: "4.9",
};

export function HeroRecord() {
  return (
    <div className="hero-record group relative flex justify-center lg:justify-end" aria-label="Example transaction record">
      <div className="animate-float-slow">
        <Hero3DCard job={sampleJob} />
      </div>
    </div>
  );
}
