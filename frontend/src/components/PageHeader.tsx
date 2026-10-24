import React from 'react';
import { useIonRouter } from '@ionic/react';

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Where the back arrow goes; defaults to /home. Pass false to hide it. */
  backTo?: string | false;
  onBack?: () => void;
  actions?: React.ReactNode;
}

const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, backTo = '/home', onBack, actions }) => {
  const router = useIonRouter();

  const handleBack = () => {
    if (onBack) return onBack();
    if (backTo) router.push(backTo, 'back');
  };

  return (
    <header className="fa-header">
      <div className="fa-header-inner">
        {(backTo || onBack) && (
          <button type="button" className="fa-header-back" onClick={handleBack} aria-label="Go back">
            ←
          </button>
        )}
        <div className="fa-header-text">
          <h1 className="fa-header-title">{title}</h1>
          {subtitle && <div className="fa-header-sub">{subtitle}</div>}
        </div>
        {actions && <div className="fa-header-actions">{actions}</div>}
      </div>
    </header>
  );
};

export default PageHeader;
