import React from 'react';

export function Rule({ className = '' }: { className?: string }) {
  return <hr className={`h-px w-full border-0 bg-[var(--line)] ${className}`} />;
}
