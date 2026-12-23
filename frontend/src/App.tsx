import React from 'react';
import { Redirect, Route } from 'react-router-dom';
import { IonApp, IonRouterOutlet, IonPage, IonContent, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';

/* Core CSS required for Ionic components to work properly */
import '@ionic/react/css/core.css';

/* Basic CSS for apps built with Ionic */
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';

/* Optional CSS utils that can be commented out */
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';

/* Theme variables + shared UI primitives */
import './theme/variables.css';
import './theme/ui.css';

import Home from './pages/Home';
import AddCropScreen from './pages/add-crop/AddCrop';
import DiseaseResult from './pages/DiseaseDetection/DiseaseResult';
import CommunityExpertsScreen from './pages/community/community';
import FertilizerApp from './pages/fertilizer-prediction/FertilizerPrediction';
import WeatherForecast from './pages/weather/Weather';
import MarketPrices from './pages/market-price-prediction/MarketPrice';
import Profile from './pages/Profile/UserProfile';
import GovernmentSchemes from './pages/GovernmentSchemes/GovernmentSchemes';
import BuySell from './pages/BuySell/BuySell';
import CropCalendar from './pages/CropCalendar/CropCalendar';
import DiseaseDetection from './pages/DiseaseDetection/DiseaseDetection';
import YeildPrediction from './pages/YeildPrediction/YeildPrediction';
import Login from './pages/Login/Login';
import SignUp from './pages/Signup/Signup';
import ForgotPassword from './pages/ForgotPassword/ForgotPassword';
import ResetPassword from './pages/ForgotPassword/ResetPassword';
import ChangePassword from './pages/ForgotPassword/ChangePassword';
import CropReports from './pages/CropReports/CropReports';
import { isLoggedIn } from './utils/auth';

setupIonicReact();

const PageWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <IonPage>
    <IonContent fullscreen>{children}</IonContent>
  </IonPage>
);

/** Pages that need a logged-in farmer */
const PRIVATE_ROUTES: [string, React.FC][] = [
  ['/home', Home],
  ['/add-crop', AddCropScreen],
  ['/fertilizer', FertilizerApp],
  ['/community', CommunityExpertsScreen],
  ['/weather', WeatherForecast],
  ['/market-price', MarketPrices],
  ['/profile', Profile],
  ['/gov-schemes', GovernmentSchemes],
  ['/buy-sell', BuySell],
  ['/crop-calendar', CropCalendar],
  ['/disease-detection', DiseaseDetection],
  ['/disease-result', DiseaseResult],
  ['/yeild-prediction', YeildPrediction],
  ['/crop-reports', CropReports],
  ['/change-password', ChangePassword],
];

/** Auth pages (see useRedirectIfLoggedIn) */
const PUBLIC_ROUTES: [string, React.FC][] = [
  ['/login', Login],
  ['/signup', SignUp],
  ['/forgot-password', ForgotPassword],
];

const App: React.FC = () => (
  <IonApp>
    <IonReactRouter>
      <IonRouterOutlet>
        {PRIVATE_ROUTES.map(([path, Component]) => (
          <Route
            key={path}
            exact
            path={path}
            render={() =>
              isLoggedIn() ? (
                <PageWrapper>
                  <Component />
                </PageWrapper>
              ) : (
                <Redirect to="/login" />
              )
            }
          />
        ))}

        {/* Auth pages stay mounted in Ionic's stack, so redirecting here on re-render would hijack
            post-login navigation. Each page redirects logged-in users itself when entered. */}
        {PUBLIC_ROUTES.map(([path, Component]) => (
          <Route key={path} exact path={path}>
            <PageWrapper>
              <Component />
            </PageWrapper>
          </Route>
        ))}

        <Route exact path="/reset-password/:token">
          <PageWrapper>
            <ResetPassword />
          </PageWrapper>
        </Route>

        {/* Old spelling kept working for bookmarked links */}
        <Route exact path="/yield-prediction">
          <Redirect to="/yeild-prediction" />
        </Route>

        <Route exact path="/">
          <Redirect to={isLoggedIn() ? '/home' : '/login'} />
        </Route>
      </IonRouterOutlet>
    </IonReactRouter>
  </IonApp>
);

export default App;
