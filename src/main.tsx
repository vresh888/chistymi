import '@fontsource/onest/400.css';
import '@fontsource/onest/500.css';
import '@fontsource/onest/600.css';
import '@fontsource/onest/700.css';
import '@fontsource/unbounded/700.css';
import './styles.css';

import { render } from 'preact';
import { App } from './app/App';
import { init } from './app/store';
import { restoreNav } from './app/nav';

// После обновления страницы — тот же раздел, карточка, план и день.
restoreNav();
void init();
render(<App />, document.getElementById('app')!);

// Работа без интернета — только в опубликованной версии, при разработке мешала бы видеть изменения.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').catch(() => {});
  // Заранее загрузить библиотеку PDF: она попадёт в память телефона, и PDF плана соберётся и без интернета.
  setTimeout(() => {
    void import('./app/planPdf').then((m) => m.preloadPdf()).catch(() => {});
  }, 8000);
}
