import { useSyncExternalStore, useState } from 'react';
import type { Lang } from '../ledger';
import { cloudAllowed, setCloudAllowed, onCloudConsent } from '../cloud-consent.mjs';
import { str } from '../screens/strings';

/** Same disclosure before first voice use and in Settings. */
export default function CloudConsent({ lang }: { lang: Lang }) {
  const enabled = useSyncExternalStore(onCloudConsent, cloudAllowed, () => false);
  const [failed, setFailed] = useState(false);
  return <div className="card cloud-consent">
    <label className="check"><input type="checkbox" checked={enabled} onChange={e => {
      const want = e.target.checked;
      setFailed(setCloudAllowed(want) !== want);
    }} />{str('cloudVoice', lang)}</label>
    <p className="muted">{str('cloudVoiceDisclosure', lang)}</p>
    <p className="muted">{str('browserVoiceDisclosure', lang)}</p>
    {failed && <div className="note warn" role="alert">{str('cloudConsentFailed', lang)}</div>}
  </div>;
}
