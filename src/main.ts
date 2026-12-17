// Served from the app itself: loading it from Google would send every visitor's IP there
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/800.css';
import './sass/style.scss';
import { locationHandler } from './modules/router/router.ts';
import { exitBtn } from './modules/services/form-service/auth/exitBtn.ts';
import { DataService } from './modules/services/dataService.ts';
import { themeToggle } from './modules/services/theme-service/themeService.ts';

const navigate = () => {
  locationHandler().catch((err: unknown) => console.error('Navigation failed', err));
};

/** Resolves to whether the signed-in user is different from before. */
const checkSession = async (): Promise<boolean> => {
  const before = DataService.getCurrent()?._id;
  try {
    await DataService.loadCurrentUser();
  } catch (err) {
    console.error('Could not check the session', err);
  }
  return DataService.getCurrent()?._id !== before;
};

// Another tab may have signed in as someone else, which this tab's memory would not know.
// Re-render only on a real change, so returning to a tab keeps half-written forms.
const recheckSession = () => {
  void checkSession().then(changed => {
    if (changed) navigate();
  });
};

exitBtn();
themeToggle();
// The router's login checks need to know who is signed in, so navigation waits for the first answer
void checkSession().then(() => {
  window.addEventListener('hashchange', navigate);
  DataService.onSessionChangedElsewhere(recheckSession);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recheckSession();
  });
  navigate();
});
