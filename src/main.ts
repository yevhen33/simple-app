import './sass/style.scss';
import { locationHandler } from './modules/router/router.ts';
import { exitBtn } from './modules/services/form-service/auth/exitBtn.ts';

const navigate = () => {
  locationHandler().catch((err: unknown) => console.error('Navigation failed', err));
};

exitBtn();
window.addEventListener('hashchange', navigate);
navigate();
