import React from 'react';
import { IonIcon, useIonRouter } from '@ionic/react';
import { home, homeOutline, leaf, leafOutline, people, peopleOutline, person, personOutline, trendingUp, trendingUpOutline } from 'ionicons/icons';
import './Footer.css';

const TABS = [
  { label: 'Home', url: '/home', icon: homeOutline, activeIcon: home },
  { label: 'My Crops', url: '/add-crop', icon: leafOutline, activeIcon: leaf },
  { label: 'Market', url: '/market-price', icon: trendingUpOutline, activeIcon: trendingUp },
  { label: 'Community', url: '/community', icon: peopleOutline, activeIcon: people },
  { label: 'Profile', url: '/profile', icon: personOutline, activeIcon: person },
];

const Footer: React.FC = () => {
  const router = useIonRouter();
  const path = router.routeInfo.pathname;

  return (
    <nav className="footerContainer" aria-label="Main navigation">
      <div className="tabBar">
        {TABS.map((tab) => {
          const active = path === tab.url;
          return (
            <button
              key={tab.url}
              type="button"
              className={`tabButton ${active ? 'active' : ''}`}
              onClick={() => !active && router.push(tab.url, 'root')}
              aria-current={active ? 'page' : undefined}
            >
              <IonIcon className="tabIcon" icon={active ? tab.activeIcon : tab.icon} />
              <span className="tabLabel">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default Footer;
