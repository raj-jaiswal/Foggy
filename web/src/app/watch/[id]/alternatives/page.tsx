import React from 'react';
import AlternativesClient from './AlternativesClient';

export function generateStaticParams() {
  return [{ id: 'demo-conn-1' }, { id: '_' }];
}

export default function AlternativesPage() {
  return <AlternativesClient />;
}
