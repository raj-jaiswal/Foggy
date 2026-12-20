import { connectionResponse } from '../../../../lambda/api/connection';
import { ConnectionScreen } from '@/components/ConnectionScreen';

/** Render the static Connection preview page. */
export default function ConnectionPage() {
  // Evaluate once during static export. The browser receives only the synthetic result.
  const example = connectionResponse({ example: 'ddu' }, 'fixtures');
  return <ConnectionScreen initialPreview={example} />;
}
