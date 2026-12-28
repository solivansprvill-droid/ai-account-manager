import { PRODUCT_NAME, RELEASES_URL } from '../../utils/distribution';
import { ArrowUpRight, FileText, Heart, MessageSquare, Store } from 'lucide-react';
import { SettingsDesktopCliSection } from '../../components/SettingsDesktopCliSection';
import { WorkspaceMark } from '../../components/workspace/WorkspaceMark';
import type { SettingsPageViewProps } from '../SettingsPageView';
import './SettingsAboutPanel.css';

type AboutProps = Pick<SettingsPageViewProps,
  'appVersion' | 'handleAboutAvatarTap' | 'availableRelease' | 'handleOpenReleaseHistory' |
  'openLink' | 'releaseHistoryLoading' | 'showUnlockFireworks' | 't'
>;

function InstrumentScale() {
  return (
    <svg viewBox="0 0 136 62" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <path d="M4 31h82m12 0h32 M72 23h28 M61 39h47 M93 15h12 M97 47h11" opacity=".32" />
      <circle cx="92" cy="31" r="2.5" stroke="var(--accent)" strokeWidth="1.6" opacity=".42" />
      <path d="M124 4q-17 26 0 54" opacity=".18" />
      <path d="M116 13l4 2m-6 6l4 1m-4 19l4-1m-2 9l4-2" opacity=".32" />
    </svg>
  );
}

export function SettingsAboutPanel({
  appVersion, handleAboutAvatarTap, availableRelease, handleOpenReleaseHistory,
  openLink, releaseHistoryLoading, showUnlockFireworks, t,
}: AboutProps) {
  const links = [
    { Icon: Store, label: '人工智能小铺', detail: 'wzyp.cn/shop/86CA7TA7', href: 'https://wzyp.cn/shop/86CA7TA7' },
    { Icon: Heart, label: '人工智能小铺2', detail: '16688.com.cn/shop/X8888', href: 'https://www.16688.com.cn/shop/X8888' },
  ];
  return (
    <div className="settings-about">
      <header className="settings-about-intro">
        <div className="settings-about-emblem" dir="ltr">
          <InstrumentScale />
          <button type="button" className={`workspace-plain-btn settings-about-mark${showUnlockFireworks ? ' unlock-fireworks-active' : ''}`}
            aria-label={PRODUCT_NAME} onClick={handleAboutAvatarTap}
            onMouseDown={event => event.preventDefault()}>
            <WorkspaceMark size={104} />
          </button>
          <InstrumentScale />
        </div>
        <h2>{PRODUCT_NAME}</h2>
        <span className="settings-about-version" dir="ltr">{appVersion}</span>
        <div className="settings-about-actions">
          {availableRelease && (
            <button type="button" className="btn btn-primary" onClick={() => openLink(RELEASES_URL + '/tag/v' + availableRelease)}>
              <ArrowUpRight size={15} />{t('settings.about.newVersion', { version: availableRelease })}
            </button>
          )}
          <button type="button" className="btn btn-secondary" data-workspace-field="settings.about.viewReleaseHistory"
            onClick={handleOpenReleaseHistory} disabled={releaseHistoryLoading}>
            <FileText size={15} />{t('settings.about.viewReleaseHistory')}
          </button>
        </div>
      </header>
      <SettingsDesktopCliSection />
      <footer className="settings-about-links">
        {links.map(({ Icon, label, detail, href }) => (
          <button type="button" key={href} className="workspace-plain-btn settings-about-link"
            title={detail} onClick={() => openLink(href)}>
            <Icon size={16} aria-hidden />
            <span>{label}</span>
            <ArrowUpRight className="settings-about-external" size={13} aria-hidden />
          </button>
        ))}
        <span className="settings-about-link"><MessageSquare size={16} aria-hidden /> QQ: 1211650425</span>
        <small className="settings-about-credit">基于 Cockpit Tools 开源项目修改 · jlcodes99 · CC BY-NC-SA 4.0</small>
      </footer>
    </div>
  );
}
