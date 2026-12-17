import React from 'react';
import WakeClient from './WakeClient';

export function generateStaticParams() {
  return [{ id: 'demo-dep-1' }, { id: '_' }];
}

export default function WakePage() {
  return <WakeClient />;
}
