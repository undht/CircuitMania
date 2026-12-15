import React from 'react';

interface CircuitBrandLogoProps {
  hideWordmarkOnMobile?: boolean;
}

export const CircuitBrandLogo = React.memo(function CircuitBrandLogo({
  hideWordmarkOnMobile = false,
}: CircuitBrandLogoProps) {
  return (
    <span
      className="inline-flex items-center gap-2 shrink-0 select-none"
      aria-label="CircuitMania"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="30 255 940 490"
        className="h-[17px] w-auto shrink-0"
        aria-hidden="true"
      >
        {/* Geometric VisualMania-family M in coral (#F67070) */}
        <polygon
          fill="#F67070"
          points="435,260 550,260 680,600 810,260 925,260 965,740 865,740 838,395 722,740 638,740 522,395 495,740 395,740"
        />
        {/* Chamfered PCB-inspired geometric C in cobalt (#3B82F6) */}
        <polygon
          fill="#3B82F6"
          points="135,260 400,260 368,360 162,360 135,388 135,612 162,640 368,640 336,740 135,740 35,640 35,360"
        />
      </svg>
      <span
        className={`text-[15px] font-bold tracking-tight leading-none ${
          hideWordmarkOnMobile ? 'hidden sm:inline' : 'inline'
        }`}
      >
        <span style={{ color: '#3B82F6' }}>Circuit</span>
        <span style={{ color: '#F67070' }}>Mania</span>
      </span>
    </span>
  );
});
