import React from 'react';
import StationDetailClient from './StationDetailClient';

export function generateStaticParams() {
  return [
    { id: 'cpcb-drm-office-danapur-patna-bspcb-25-5882-85-0442' },
    { id: '_' },
  ];
}

export default function StationDetailPage() {
  return <StationDetailClient />;
}
