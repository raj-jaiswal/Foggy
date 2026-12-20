import type { CSSProperties, ReactNode } from 'react';

interface DoodleProps {
  className?: string;
}

function SpriteFrame({
  frameA,
  frameB,
  className = 'w-10 h-10',
  ms = 1050,
}: {
  frameA: ReactNode;
  frameB: ReactNode;
  className?: string;
  ms?: number;
}) {
  const styleA = { '--frame-ms': `${ms}ms`, animationDelay: '0ms' } as CSSProperties;
  const styleB = { '--frame-ms': `${ms}ms`, animationDelay: `${-ms / 2}ms` } as CSSProperties;

  // A caller may pass its own display utility (for example hidden sm:block).
  // Only add the default inline-block when the caller has not chosen one, so
  // the two never collide in the cascade.
  const hasDisplay = /(^|\s)(hidden|block|inline-block|inline|flex|inline-flex|grid|contents)(\s|$)/.test(className);
  return (
    <span className={`relative shrink-0 select-none ${hasDisplay ? '' : 'inline-block '}${className}`} aria-hidden="true">
      <span className="block size-full animate-sprite-frame motion-reduce:animate-none" style={styleA}>
        {frameA}
      </span>
      <span className="absolute inset-0 block size-full animate-sprite-frame motion-reduce:hidden" style={styleB}>
        {frameB}
      </span>
    </span>
  );
}

/** Crisp pixel snowflake doodle for winter sky backdrops and badges. */
export function PixelSnowflake({ className = 'w-7 h-7' }: DoodleProps) {
  return (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className={className} aria-hidden="true">
      <g fill="#FFFFFF">
        <rect x="7" y="1" width="2" height="14" />
        <rect x="1" y="7" width="14" height="2" />
        <rect x="3" y="3" width="2" height="2" />
        <rect x="11" y="3" width="2" height="2" />
        <rect x="3" y="11" width="2" height="2" />
        <rect x="11" y="11" width="2" height="2" />
        <rect x="5" y="5" width="2" height="2" />
        <rect x="9" y="5" width="2" height="2" />
        <rect x="5" y="9" width="2" height="2" />
        <rect x="9" y="9" width="2" height="2" />
      </g>
      <rect x="7" y="7" width="2" height="2" fill="#A6D8FA" />
    </svg>
  );
}

/** Cute 2-frame blinking foggy cloud mascot with a cozy ember scarf. */
export function PixelFogMascot({ className = 'w-9 h-9' }: DoodleProps) {
  const base = (blink: boolean) => (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      <rect x="5" y="2" width="6" height="2" fill="#FFFFFF" />
      <rect x="3" y="4" width="10" height="2" fill="#FFFFFF" />
      <rect x="2" y="6" width="12" height="4" fill="#FFFFFF" />
      <rect x="3" y="10" width="10" height="1" fill="#DCEEFB" />
      {/* Eyes */}
      {blink ? (
        <>
          <rect x="5" y="7" width="2" height="1" fill="#0C1A34" />
          <rect x="9" y="7" width="2" height="1" fill="#0C1A34" />
        </>
      ) : (
        <>
          <rect x="5" y="6" width="2" height="2" fill="#0C1A34" />
          <rect x="9" y="6" width="2" height="2" fill="#0C1A34" />
        </>
      )}
      {/* Cheeks */}
      <rect x="4" y="8" width="1" height="1" fill="#F5AF20" />
      <rect x="11" y="8" width="1" height="1" fill="#F5AF20" />
      {/* Cozy winter scarf */}
      <rect x="3" y="11" width="10" height="2" fill="#0D53AF" />
      <rect x="5" y="11" width="2" height="2" fill="#F5AF20" />
      <rect x="9" y="11" width="2" height="2" fill="#F5AF20" />
      <rect x="10" y="13" width="2" height="2" fill="#0D53AF" />
    </svg>
  );

  return <SpriteFrame frameA={base(false)} frameB={base(true)} className={className} ms={1600} />;
}

/** 2-frame chugging pixel winter train doodle. */
export function PixelTrain({ className = 'w-10 h-10' }: DoodleProps) {
  const train = (puffUp: boolean) => (
    <svg viewBox="0 0 18 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      {/* Steam puffs */}
      <rect x={puffUp ? 12 : 11} y={puffUp ? 1 : 2} width="2" height="2" fill="#A6D8FA" />
      <rect x={puffUp ? 14 : 13} y={puffUp ? 0 : 1} width="3" height="2" fill="#FFFFFF" />
      {/* Chimney & roof */}
      <rect x="11" y="4" width="2" height="2" fill="#0C1A34" />
      <rect x="2" y="5" width="10" height="2" fill="#0D53AF" />
      {/* Cab body */}
      <rect x="2" y="7" width="13" height="5" fill="#2784D5" />
      <rect x="4" y="8" width="3" height="2" fill="#DCEEFB" />
      <rect x="8" y="8" width="3" height="2" fill="#DCEEFB" />
      <rect x="1" y="10" width="15" height="2" fill="#F5AF20" />
      {/* Wheels */}
      <rect x="3" y="12" width="3" height="2" fill="#0C1A34" />
      <rect x="7" y="12" width="3" height="2" fill="#0C1A34" />
      <rect x="11" y="12" width="3" height="2" fill="#0C1A34" />
    </svg>
  );

  return <SpriteFrame frameA={train(false)} frameB={train(true)} className={className} ms={900} />;
}

/** 2-frame cozy steaming chai/coffee mug doodle. */
export function PixelMug({ className = 'w-10 h-10' }: DoodleProps) {
  const mug = (altSteam: boolean) => (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      {/* Rising steam */}
      <rect x={altSteam ? 5 : 6} y="1" width="1" height="2" fill="#2784D5" />
      <rect x={altSteam ? 9 : 8} y="2" width="1" height="2" fill="#2784D5" />
      <rect x={altSteam ? 6 : 5} y="3" width="1" height="2" fill="#A6D8FA" />
      <rect x={altSteam ? 8 : 9} y="4" width="1" height="1" fill="#A6D8FA" />
      {/* Rim & coffee */}
      <rect x="3" y="6" width="8" height="2" fill="#FFFFFF" />
      <rect x="4" y="6" width="6" height="1" fill="#9A4A00" />
      {/* Cup body & handle */}
      <rect x="3" y="8" width="8" height="6" fill="#F5AF20" />
      <rect x="5" y="9" width="4" height="3" fill="#FFFFFF" />
      <rect x="11" y="8" width="2" height="1" fill="#0C1A34" />
      <rect x="12" y="9" width="1" height="3" fill="#0C1A34" />
      <rect x="11" y="12" width="2" height="1" fill="#0C1A34" />
      <rect x="3" y="14" width="8" height="1" fill="#0C1A34" />
    </svg>
  );

  return <SpriteFrame frameA={mug(false)} frameB={mug(true)} className={className} ms={1000} />;
}

/** 2-frame breezy air window doodle. */
export function PixelAirBreeze({ className = 'w-10 h-10' }: DoodleProps) {
  const breeze = (shift: boolean) => (
    <svg viewBox="0 0 18 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      <rect x={shift ? 2 : 3} y="4" width="10" height="2" fill="#2784D5" />
      <rect x={shift ? 12 : 13} y="3" width="2" height="2" fill="#0D53AF" />
      <rect x={shift ? 4 : 2} y="8" width="11" height="2" fill="#0F764A" />
      <rect x={shift ? 15 : 13} y="7" width="2" height="2" fill="#0F764A" />
      <rect x={shift ? 3 : 5} y="12" width="8" height="2" fill="#A6D8FA" />
      {/* Tiny pixel leaf/sparkle */}
      <rect x={shift ? 13 : 14} y={shift ? 11 : 12} width="2" height="2" fill="#F5AF20" />
    </svg>
  );

  return <SpriteFrame frameA={breeze(false)} frameB={breeze(true)} className={className} ms={950} />;
}

/** 2-frame warm ember fog lantern doodle. */
export function PixelLantern({ className = 'w-9 h-9' }: DoodleProps) {
  const lantern = (glow: boolean) => (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      <rect x="6" y="1" width="4" height="2" fill="#0C1A34" />
      <rect x="4" y="3" width="8" height="2" fill="#0C1A34" />
      <rect x="4" y="5" width="8" height="7" fill={glow ? '#F5AF20' : '#FFD36B'} />
      <rect x="6" y="6" width="4" height="5" fill={glow ? '#FFF8DC' : '#F5AF20'} />
      <rect x="4" y="5" width="1" height="7" fill="#0C1A34" />
      <rect x="11" y="5" width="1" height="7" fill="#0C1A34" />
      <rect x="3" y="12" width="10" height="2" fill="#0C1A34" />
      {glow && (
        <>
          <rect x="2" y="7" width="1" height="2" fill="#F5AF20" />
          <rect x="13" y="7" width="1" height="2" fill="#F5AF20" />
        </>
      )}
    </svg>
  );

  return <SpriteFrame frameA={lantern(false)} frameB={lantern(true)} className={className} ms={1100} />;
}

/** 2-frame playful pixel alarm clock doodle. */
export function PixelAlarm({ className = 'w-9 h-9' }: DoodleProps) {
  const alarm = (ring: boolean) => (
    <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="size-full" aria-hidden="true">
      <rect x={ring ? 2 : 3} y="2" width="3" height="2" fill="#F5AF20" />
      <rect x={ring ? 11 : 10} y="2" width="3" height="2" fill="#F5AF20" />
      <rect x="4" y="4" width="8" height="9" fill="#0D53AF" />
      <rect x="5" y="5" width="6" height="7" fill="#FFFFFF" />
      <rect x="7" y="6" width="1" height="3" fill="#0C1A34" />
      <rect x="7" y="8" width="3" height="1" fill="#C81E32" />
      <rect x="4" y="13" width="2" height="2" fill="#0C1A34" />
      <rect x="10" y="13" width="2" height="2" fill="#0C1A34" />
    </svg>
  );

  return <SpriteFrame frameA={alarm(false)} frameB={alarm(true)} className={className} ms={850} />;
}
