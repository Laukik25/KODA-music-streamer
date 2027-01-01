// @ts-check
import { registerRootComponent } from 'expo';
import App from './App';

// RNTP 5 handles the media session natively, including when JS is suspended.
registerRootComponent(App);
