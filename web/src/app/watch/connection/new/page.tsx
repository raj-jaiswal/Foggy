import { ConnectionMode } from '@/components/ConnectionMode';
import { ConnectionSetupScreen } from '@/components/ConnectionSetupScreen';

/** Render the static S4 Connection setup page. */
export default function ConnectionSetupPage() {
  return <ConnectionMode><ConnectionSetupScreen /></ConnectionMode>;
}
