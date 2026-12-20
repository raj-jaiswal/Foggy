import { Suspense } from 'react';
import { StationScreen } from '@/components/StationScreen';
import { Skeleton } from '@/components/Skeleton';

export default function AirStationPage() {
  return <Suspense fallback={<Skeleton />}><StationScreen detail /></Suspense>;
}
