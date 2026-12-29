import '@testing-library/jest-dom/vitest';

import { setDictionary } from '../i18n/resources';
import enApp from '../i18n/locales/en/app';
import enForm from '../i18n/locales/en/form';

// The app loads its texts on demand. Tests render components on their own,
// so English is there from the start; other languages are loaded as usual.
setDictionary('form', 'en', enForm);
setDictionary('app', 'en', enApp);
