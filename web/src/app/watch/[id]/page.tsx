import React from 'react';
import ConnectionWatchClient from './ConnectionWatchClient';

export function generateStaticParams() {
  return [{ id: 'demo-conn-1' }, { id: '_' }];
}

export default function ConnectionWatchPage() {
  return <ConnectionWatchClient />;
}
